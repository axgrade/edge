import { describe, expect, it, vi } from 'vitest';
import { TELEMETRY_LIMITS } from '../contract.js';
import {
  PAGE,
  SLOW_TEST_TIMEOUT_MS,
  TELEMETRY_FLUSH_VISITS,
  WARM_UP_PATH,
} from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import {
  FLUSH_POLL,
  untilVisitsSent,
  visitBatches,
  visitBatchesOf,
} from '../visit-batches.js';
import { telemetryVisits } from '../visitor-requests.js';
import { type TelemetryBatch } from '../wire-shapes.js';
import { type ConformanceSuite } from './suite.js';

// Constraint: the queued retries plus these fresh aggregates exceed what one batch may carry.
const EXTRA_VISITS = TELEMETRY_FLUSH_VISITS + 1;
// Constraint: two flushes' worth of visits plus three batches; one flush alone takes up to ~8 s on WordPress in CI.
const TWO_FLUSHES_TIMEOUT_MS = 3 * SLOW_TEST_TIMEOUT_MS;
// Constraint: the wait for the overflowing flush gets what the first flush leaves of the test's time.
const TWO_FLUSHES_POLL = { ...FLUSH_POLL, timeout: 2 * SLOW_TEST_TIMEOUT_MS };
const RETRIED_PATH = `${PAGE.telemetrySplit}-retried`;
const FRESH_PATH = `${PAGE.telemetrySplit}-fresh`;

const eventIdsOf = (batches: TelemetryBatch[]): string[] =>
  batches.flatMap(({ events }) => events.map(({ eventId }) => eventId));

export function describeTelemetrySplit({
  gateway,
  gatewayServer,
  adapter,
  checks,
}: ConformanceSuite): void {
  const failFirstFlush = async (): Promise<TelemetryBatch[]> => {
    // Constraint: WordPress never waits on an expired manifest and refreshes it via WP-Cron, so it must outlive the test's timeout.
    gateway.serveManifest({ ttlSeconds: TWO_FLUSHES_TIMEOUT_MS / 1000 });
    await adapter.prepareManifest();
    await checks.servesMarkdownAt(WARM_UP_PATH);
    gateway.fail(GatewayFault.TelemetryError);
    // Order: 500 visits flush by count; the gateway answers that flush 5xx, so its events are queued as retries.
    await adapter.sendAll(telemetryVisits(RETRIED_PATH));
    await untilVisitsSent(gatewayServer, RETRIED_PATH);
    const failed = visitBatchesOf(gatewayServer, RETRIED_PATH);

    // Constraint: recover before the next flush so it can succeed; no hold, so no timeout race over HTTP.
    gateway.recover();
    await adapter.sendAll(telemetryVisits(FRESH_PATH, EXTRA_VISITS));

    return failed;
  };

  describe('telemetry batch size', () => {
    it(
      'never sends more than 500 events in one batch',
      async () => {
        const failed = await failFirstFlush();
        const failedIds = new Set(eventIdsOf(failed));

        // Order: a flush sends the retries first, so a full batch that resends some, with more events after it,
        // is a flush that held more than one batch may carry.
        await vi.waitFor(() => {
          const sent = visitBatchesOf(gatewayServer, PAGE.telemetrySplit).slice(
            failed.length,
          );

          const overflowing = sent.findIndex(
            (batch) =>
              batch.events.length >= TELEMETRY_LIMITS.maxBatchEvents &&
              eventIdsOf([batch]).some((eventId) => failedIds.has(eventId)),
          );

          expect(overflowing).not.toBe(-1);

          expect(eventIdsOf(sent.slice(overflowing)).length).toBeGreaterThan(
            TELEMETRY_LIMITS.maxBatchEvents,
          );
        }, TWO_FLUSHES_POLL);

        expect(
          visitBatches(gatewayServer).filter(
            ({ events }) => events.length > TELEMETRY_LIMITS.maxBatchEvents,
          ),
        ).toEqual([]);
      },
      TWO_FLUSHES_TIMEOUT_MS,
    );
  });
}
