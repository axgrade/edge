import { DecisionKind } from './enums/decision-kind.enum.js';
import { type PassThroughReason } from './enums/pass-through-reason.enum.js';
import { type EdgeContext } from './ports.js';
import { withAlternateLink } from './web/responses.js';

export interface PassThrough {
  kind: DecisionKind.PassThrough;
  reason: PassThroughReason;
}

export interface Respond {
  kind: DecisionKind.Respond;
  response: Response;
}

export interface Alternate {
  kind: DecisionKind.Alternate;
  htmlPath: string;
}

export type EdgeDecision = PassThrough | Respond | Alternate;

export interface Exchange {
  request: Request;
  context: EdgeContext;
}

export function passThrough(reason: PassThroughReason): PassThrough {
  return { kind: DecisionKind.PassThrough, reason };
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
