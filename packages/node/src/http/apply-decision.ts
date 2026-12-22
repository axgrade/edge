import { type ServerResponse } from 'node:http';
import { HEADER } from '../contract.js';
import { NodeDecisionKind } from '../enums/node-decision-kind.enum.js';
import { type NodeDecision } from '../node-edge.js';
import { rememberHead } from './head-tags.js';
import { linkWhenHtml, streamAnswer, writeAnswer } from './node-response.js';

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
    case NodeDecisionKind.Stream:
      streamAnswer(native, decision.response);

      return false;
    case NodeDecisionKind.Origin:
      // Constraint: the core adds Vary to every html it negotiates, and a Link alternate only to a listed page.
      if (decision.coreHeaders?.has(HEADER.vary) === true) {
        linkWhenHtml(native, decision.coreHeaders);
      }

      if (decision.head !== undefined) {
        rememberHead(native.req, decision.head);
      }

      return true;
  }
}
