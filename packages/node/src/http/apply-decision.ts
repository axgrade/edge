import { type ServerResponse } from 'node:http';
import { NodeDecisionKind } from '../enums/node-decision-kind.enum.js';
import { type NodeDecision } from '../node-edge.js';
import { linkWhenHtml, writeAnswer } from './node-response.js';

export function continuesToOrigin(
  native: ServerResponse,
  decision: NodeDecision,
): boolean {
  switch (decision.kind) {
    case NodeDecisionKind.Settled:
      return false;
    case NodeDecisionKind.Respond:
      writeAnswer(native, decision);

      return false;
    case NodeDecisionKind.Origin:
      if (decision.alternateLink !== undefined) {
        linkWhenHtml(native, decision.alternateLink);
      }

      return true;
  }
}
