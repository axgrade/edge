import { createEdgeHandler } from '@axgrade/edge-core';
import { ConformanceProfile, describeConformance } from '../src/index.js';
import { originWithoutLink } from './support/configured-link-origin.js';

// Constraint: the middleware profile asserts the documented middleware Link behaviour against an adapter that has it.
describeConformance(
  ({ originUrl, gatewayUrl, key }) => {
    const handler = createEdgeHandler({
      gatewayUrl,
      key,
      runtime: 'conformance-middleware',
      version: '0.0.0',
      build: '0'.repeat(64),
    });

    return {
      fetch: (request) =>
        handler.handle(request, {
          next: (forwarded) => originWithoutLink(forwarded, originUrl),
        }),
    };
  },
  { profile: ConformanceProfile.Middleware },
);
