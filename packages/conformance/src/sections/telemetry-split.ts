import { describe, expect, it } from 'vitest';
import { GATEWAY_PATH, TELEMETRY_LIMITS } from '../contract.js';
import {
  PAGE,
  SLOW_TEST_TIMEOUT_MS,
  TELEMETRY_FLUSH_VISITS,
  WARM_UP_PATH,
} from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { telemetryVisits } from '../visitor-requests.js';
import { telemetryBatchOf, type TelemetryBatch } from '../wire-shapes.js';
import { type ConformanceSuite } from './suite.js';

// Constraint: the queued retries plus these fresh aggregates exceed what one batch may carry.
const EXTRA_VISITS = TELEMETRY_FLUSH_VISITS + 1;
// Constraint: two flushes' worth of visits plus three batches; one flush alone takes up to ~8 s on WordPress in CI.
const TWO_FLUSHES_TIMEOUT_MS = 3 * SLOW_TEST_TIMEOUT_MS;

export function describeTelemetrySplit({
  gateway,
  gatewayServer,
  adapter,
  checks,
}: ConformanceSuite): void {
  const telemetryCalls = (): number =>
    gatewayServer.callsTo(GATEWAY_PATH.telemetry).length;

  const batches = (): TelemetryBatch[] =>
    gatewayServer.callsTo(GATEWAY_PATH.telemetry).map(telemetryBatchOf);

  const failFirstFlush = async (): Promise<number> => {
    // Constraint: WordPress never waits on an expired manifest and refreshes it via WP-Cron, so it must outlive the test's timeout.
    gateway.serveManifest({ ttlSeconds: TWO_FLUSHES_TIMEOUT_MS / 1000 });
    await adapter.prepareManifest();
    await checks.servesMarkdownAt(WARM_UP_PATH);
    gateway.fail(GatewayFault.TelemetryError);
    // Order: 500 visits flush by count; the gateway answers that flush 5xx, so its events are queued as retries.
    await adapter.sendAll(telemetryVisits());
    await gatewayServer.untilCalls(GATEWAY_PATH.telemetry, 1);
    // Order: counted before the extra visits, whose flush may already be sent when sendAll returns.
    const failedCalls = telemetryCalls();

    // Constraint: recover before the next flush so it can succeed; no hold, so no timeout race over HTTP.
    gateway.recover();
    await adapter.sendAll(telemetryVisits(PAGE.telemetrySplit, EXTRA_VISITS));

    return failedCalls;
  };

  describe('telemetry batch size', () => {
    it(
      'never sends more than 500 events in one batch',
      async () => {
        const failedCalls = await failFirstFlush();

        // Order: retries plus fresh aggregates exceed one batch, so the next flush arrives as two requests.
        await gatewayServer.untilCalls(GATEWAY_PATH.telemetry, failedCalls + 2);

        const sentAfterFailure = batches()
          .slice(failedCalls)
          .flatMap((batch) => batch.events);

        expect(sentAfterFailure.length).toBeGreaterThan(
          TELEMETRY_LIMITS.maxBatchEvents,
        );

        expect(
          batches().filter(
            ({ events }) => events.length > TELEMETRY_LIMITS.maxBatchEvents,
          ),
        ).toEqual([]);
      },
      TWO_FLUSHES_TIMEOUT_MS,
    );
  });
}
