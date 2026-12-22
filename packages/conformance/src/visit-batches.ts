import { expect, vi } from 'vitest';
import { GATEWAY_PATH } from './contract.js';
import { SLOW_TEST_TIMEOUT_MS } from './defaults.js';
import { type GatewayServer } from './gateway-server.js';
import { telemetryBatchOf, type TelemetryBatch } from './wire-shapes.js';

// Constraint: one flush alone takes up to ~8 s on WordPress in CI; each poll parses every batch, on the thread an
// in-process adapter shares.
export const FLUSH_POLL = { timeout: SLOW_TEST_TIMEOUT_MS, interval: 250 };

export function visitBatches(gatewayServer: GatewayServer): TelemetryBatch[] {
  return gatewayServer.callsTo(GATEWAY_PATH.telemetry).map(telemetryBatchOf);
}

export function visitBatchesOf(
  gatewayServer: GatewayServer,
  path: string,
): TelemetryBatch[] {
  // Constraint: an instance a previous case discarded may still send its visits seconds later (the burst flush), so a
  // case never counts telemetry calls: it gives its visits a path of its own and looks for those.
  return visitBatches(gatewayServer).filter(({ events }) =>
    events.some(({ payload }) => payload.pathTemplate.startsWith(`${path}-`)),
  );
}

export function untilVisitsSent(
  gatewayServer: GatewayServer,
  path: string,
): Promise<void> {
  return vi.waitFor(() => {
    expect(visitBatchesOf(gatewayServer, path)).not.toEqual([]);
  }, FLUSH_POLL);
}
