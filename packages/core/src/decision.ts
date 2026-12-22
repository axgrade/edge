import { AgentVisitRepresentation } from './enums/agent-visit-representation.enum.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import type { PassThroughReason } from './enums/pass-through-reason.enum.js';
import type { EdgeContext } from './ports.js';
import { type HeadLink, withHead } from './web/head-links.js';
import { isAgentVisit, type Negotiation } from './web/negotiate.js';
import { alternateLinkOf, withLinks } from './web/responses.js';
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
  links: readonly string[];
  head: readonly HeadLink[];
  vary: string;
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

export interface PageAnnouncements {
  homeLinks: readonly string[];
  head: readonly HeadLink[];
}

export function alternateFor(
  negotiation: Negotiation,
  { homeLinks, head }: PageAnnouncements,
): Alternate {
  const { htmlPath, classification, isListed, vary } = negotiation;

  // Constraint: a person reading html is not an agent visit; a declared agent is.
  const visit = isAgentVisit(negotiation)
    ? {
        htmlPath,
        classification,
        representation: AgentVisitRepresentation.Origin,
        bytes: 0,
      }
    : undefined;

  // Constraint: announcing a twin the backend lacks sends scanners to a 404, so a path approved only by its
  // prefix still negotiates but is not announced.
  const alternate = isListed ? [alternateLinkOf(htmlPath)] : [];

  // Order: the home lists its markdown twin among its links, so the Set keeps one copy.
  const links = [...new Set([...alternate, ...homeLinks])];

  return { kind: DecisionKind.Alternate, links, head, vary, visit };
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
      return withHead(withLinks(await context.next(request), decision), {
        head: decision.head,
        injectHead: context.injectHead,
      });
  }
}
