import { setImmediate as nextTurn } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { GATEWAY_PATH, TELEMETRY_LIMITS } from '../contract.js';
import {
  PAGE,
  SLOW_TEST_TIMEOUT_MS,
  TELEMETRY_FLUSH_VISITS,
  WARM_UP_PATH,
} from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { markdownRequest, telemetryVisits } from '../visitor-requests.js';
import { telemetryBatchOf, type TelemetryBatch } from '../wire-shapes.js';
import { type ConformanceSuite } from './suite.js';

// Constraint: during the hold the adapter buffers more aggregates than one batch may carry.
const HELD_VISITS = TELEMETRY_FLUSH_VISITS + 1;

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

  const holdOneFlush = async (): Promise<number> => {
    gateway.serveManifest({ ttlSeconds: SLOW_TEST_TIMEOUT_MS / 1000 });
    await adapter.prepareManifest();
    await checks.servesMarkdownAt(WARM_UP_PATH);
    gateway.fail(GatewayFault.TelemetrySlow);
    // Order: 500 visits flush by count; the gateway holds that flush while more than one batch accumulates.
    await adapter.sendAll(telemetryVisits());
    await gatewayServer.untilCalls(GATEWAY_PATH.telemetry, 1);
    await adapter.sendAll(telemetryVisits(PAGE.telemetrySplit, HELD_VISITS));

    return telemetryCalls();
  };

  // Order: one visit at a time until the adapter, once its held flush settles, flushes by count; only the test timeout bounds it.
  const triggerUntilFlushed = async (heldCalls: number): Promise<void> => {
    if (telemetryCalls() > heldCalls) {
      return;
    }

    await adapter.send(markdownRequest(WARM_UP_PATH));
    // Constraint: an in-memory adapter answers in microtasks; one event-loop turn lets its held flush settle.
    await nextTurn();
    await triggerUntilFlushed(heldCalls);
  };

  describe('telemetry batch size', () => {
    it(
      'never sends more than 500 events in one batch',
      async () => {
        const heldCalls = await holdOneFlush();

        gateway.recover();
        gatewayServer.releaseHeld();
        await triggerUntilFlushed(heldCalls);
        // Order: the buffered aggregates exceed one batch, so the flush arrives as two requests.
        await gatewayServer.untilCalls(GATEWAY_PATH.telemetry, heldCalls + 2);

        const sentAfterHold = batches()
          .slice(heldCalls)
          .flatMap((batch) => batch.events);

        expect(sentAfterHold.length).toBeGreaterThan(
          TELEMETRY_LIMITS.maxBatchEvents,
        );

        expect(
          batches().filter(
            ({ events }) => events.length > TELEMETRY_LIMITS.maxBatchEvents,
          ),
        ).toEqual([]);
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  });
}
