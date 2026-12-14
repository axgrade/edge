import {
  AGENT_CONFIDENCE,
  ISO_MINUTE_START,
  VISIT_WINDOW_SECONDS,
} from '../contract.js';
import { type AgentClass } from '../enums/agent-class.enum.js';
import { type AgentVisitRepresentation } from '../enums/agent-visit-representation.enum.js';
import { compositeKey } from './cache-key.js';
import { type AgentClassification } from './classify-agent.js';
import { pathTemplateOf } from './path-template.js';
import { sha256Hex } from './request-path.js';

export interface VisitRecord {
  htmlPath: string;
  classification: AgentClassification;
  representation: AgentVisitRepresentation;
  bytes: number;
}

export interface RecordedVisit {
  visit: VisitRecord;
  status: number;
  minute: string;
}

export interface AgentVisitPayload {
  class: AgentClass;
  confidence: typeof AGENT_CONFIDENCE;
  pathTemplate: string;
  representation: AgentVisitRepresentation;
  status: number;
  bytes: number;
  count: number;
  windowSeconds: number;
}

export interface VisitAggregate {
  minute: string;
  payload: AgentVisitPayload;
}

export interface VisitEvent {
  eventId: string;
  occurredAt: string;
  payload: AgentVisitPayload;
}

export function aggregateOf({
  visit,
  status,
  minute,
}: RecordedVisit): VisitAggregate {
  const { htmlPath, classification, representation, bytes } = visit;

  return {
    minute,
    payload: {
      class: classification.agentClass,
      // Constraint: verified classification is not implemented; a markdown request declares agent intent itself.
      confidence: AGENT_CONFIDENCE,
      pathTemplate: pathTemplateOf(htmlPath),
      representation,
      status,
      bytes,
      count: 1,
      windowSeconds: VISIT_WINDOW_SECONDS,
    },
  };
}

export function aggregateKeyOf({ minute, payload }: VisitAggregate): string {
  return compositeKey([
    minute,
    payload.pathTemplate,
    payload.class,
    payload.representation,
    String(payload.status),
  ]);
}

export async function visitEventOf(
  batchId: string,
  aggregate: VisitAggregate,
): Promise<VisitEvent> {
  // Constraint: ADR-380 dedupes by eventId; the batch id keeps two isolates or two flushes of one minute apart.
  const eventId = await sha256Hex(
    compositeKey([batchId, aggregateKeyOf(aggregate)]),
  );

  return {
    eventId,
    occurredAt: aggregate.minute + ISO_MINUTE_START,
    payload: aggregate.payload,
  };
}
