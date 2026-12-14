import { createEdgeHandler } from '@axgrade/edge-core';
import { describeConformance } from '../src/index.js';
import { forwardToOrigin } from './support/origin-forward.js';

// Constraint: AXG-591 — the core passes the same suite every host runs.
describeConformance(({ originUrl, gatewayUrl, key }) => {
  const handler = createEdgeHandler({
    gatewayUrl,
    key,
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
