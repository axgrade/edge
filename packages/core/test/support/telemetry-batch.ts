import { type AgentVisitCount } from '../../src/visit-telemetry.js';

export interface TelemetryBatch {
  events: AgentVisitCount[];
}

export function isTelemetryBatch(body: unknown): body is TelemetryBatch {
  return (
    typeof body === 'object' &&
    body !== null &&
    'events' in body &&
    Array.isArray(body.events)
  );
}

export function parseTelemetryBatch(body: string): TelemetryBatch {
  const batch: unknown = JSON.parse(body);

  if (!isTelemetryBatch(batch)) {
    throw new Error(`the adapter sent a malformed telemetry body: ${body}`);
  }

  return batch;
}
