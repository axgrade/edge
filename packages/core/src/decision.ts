import { AgentVisitRepresentation } from './enums/agent-visit-representation.enum.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import type { PassThroughReason } from './enums/pass-through-reason.enum.js';
import type { EdgeContext } from './ports.js';
import { isAgentVisit, type Negotiation } from './web/negotiate.js';
import { withAlternateLink } from './web/responses.js';
import type { VisitRecord } from './web/visit-event.js';

export interface PassThrough {
  kind: DecisionKind.PassThrough;
  reason: PassThroughReason;
  visit?: VisitRecord | undefined;
}

export interface Respond {
  kind: DecisionKind.Respond;
  response: Response;
  visit?: VisitRecord | undefined;
}

export interface Alternate {
  kind: DecisionKind.Alternate;
  htmlPath: string;
  visit?: VisitRecord | undefined;
}

export type EdgeDecision = PassThrough | Respond | Alternate;

export interface Exchange {
  request: Request;
  context: EdgeContext;
}

export function passThrough(
  reason: PassThroughReason,
  visit?: VisitRecord,
): PassThrough {
  return { kind: DecisionKind.PassThrough, reason, visit };
}

export function alternateFor(negotiation: Negotiation): Alternate {
  const { htmlPath, classification } = negotiation;

  // Constraint: a person reading html is not an agent visit; a declared agent is.
  const visit = isAgentVisit(negotiation)
    ? {
        htmlPath,
        classification,
        representation: AgentVisitRepresentation.Origin,
        bytes: 0,
      }
    : undefined;

  return { kind: DecisionKind.Alternate, htmlPath, visit };
}

export async function responseFor(
  decision: EdgeDecision,
  { request, context }: Exchange,
): Promise<Response> {
  switch (decision.kind) {
    case DecisionKind.PassThrough:
      return context.next(request);
    case DecisionKind.Respond:
      return decision.response;
    case DecisionKind.Alternate:
      return withAlternateLink(await context.next(request), decision.htmlPath);
  }
}
