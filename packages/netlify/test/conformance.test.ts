import { describeConformance } from '@axgrade/edge-conformance';
import { GATEWAY_URL_VARIABLE, KEY_VARIABLE } from '../src/contract.js';
import { createNetlifyEdgeFunction } from '../src/index.js';
import { forwardToOrigin } from './support/fixtures.js';

// Constraint: AXG-589 — the host passes the suite with context.next() mapped to the fixture origin.
describeConformance(({ originUrl, gatewayUrl, key }) => {
  const edgeFunction = createNetlifyEdgeFunction(
    new Map([
      [KEY_VARIABLE, key],
      [GATEWAY_URL_VARIABLE, gatewayUrl],
    ]),
  );

  const pending: Promise<unknown>[] = [];

  return {
    fetch: (request) =>
      edgeFunction(request, {
        next: () => forwardToOrigin(request, originUrl),
        waitUntil: (work) => pending.push(work),
      }),
  };
});
