import { createEdgeHandler } from '@axgrade/edge-core';
import { describeConformance } from '../src/index.js';
import { forwardToOrigin } from './support/origin-forward.js';

// Constraint: AXG-591 — the core passes the same suite every host runs.
describeConformance(({ originUrl, gatewayUrl, credential }) => {
  const handler = createEdgeHandler({
    gatewayUrl,
    credential,
    runtime: 'conformance-core',
    version: '0.0.0',
    build: '0'.repeat(64),
  });

  return {
    fetch: (request) =>
      handler.handle(request, {
        next: (forwarded) => forwardToOrigin(forwarded, originUrl),
      }),
  };
});
