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
