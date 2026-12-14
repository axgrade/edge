import { AGENT_CONFIDENCE } from '../../src/contract.js';
import { AgentClass } from '../../src/enums/agent-class.enum.js';
import { AgentVisitRepresentation } from '../../src/enums/agent-visit-representation.enum.js';
import {
  completeOf,
  entriesOf,
  fieldsOf,
  parseJson,
  secondsOf,
  textOf,
} from '../../src/web/parse-json.js';
import {
  type AgentVisitPayload,
  type VisitEvent,
} from '../../src/web/visit-event.js';

export interface TelemetryBatch {
  adapterVersion: string;
  events: VisitEvent[];
}

function payloadOf(payload: unknown): AgentVisitPayload | undefined {
  const fields = fieldsOf<keyof AgentVisitPayload>(payload);

  return completeOf({
    class: Object.values(AgentClass).find((name) => name === fields.class),
    confidence:
      fields.confidence === AGENT_CONFIDENCE ? AGENT_CONFIDENCE : undefined,
    pathTemplate: textOf(fields.pathTemplate),
    representation: Object.values(AgentVisitRepresentation).find(
      (name) => name === fields.representation,
    ),
    status: secondsOf(fields.status),
    bytes: secondsOf(fields.bytes),
    count: secondsOf(fields.count),
    windowSeconds: secondsOf(fields.windowSeconds),
  });
}

function eventOf(event: unknown): VisitEvent | undefined {
  const { eventId, occurredAt, payload } = fieldsOf<keyof VisitEvent>(event);

  return completeOf({
    eventId: textOf(eventId),
    occurredAt: textOf(occurredAt),
    payload: payloadOf(payload),
  });
}

export function parseTelemetryBatch(body: string): TelemetryBatch {
  const { adapterVersion, events } = fieldsOf<keyof TelemetryBatch>(
    parseJson(body),
  );

  const version = textOf(adapterVersion);
  const parsed = entriesOf(events, eventOf) ?? [];
  // Constraint: entriesOf drops a malformed event, so the count proves every event parsed.
  const isWhole = Array.isArray(events) && parsed.length === events.length;

  if (version === undefined || !isWhole) {
    throw new Error(`the adapter sent a malformed telemetry body: ${body}`);
  }

  return { adapterVersion: version, events: parsed };
}
