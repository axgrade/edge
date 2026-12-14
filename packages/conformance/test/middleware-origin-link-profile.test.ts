import { createEdgeHandler } from '@axgrade/edge-core';
import { HEADER } from '../src/contract.js';
import { ConformanceProfile, describeConformance } from '../src/index.js';
import { forwardToOrigin } from './support/origin-forward.js';
import { withOriginLink } from './support/origin-link-wins.js';

// Constraint: the middleware origin-link profile asserts its Link behaviour against an adapter that has it.
describeConformance(
  ({ originUrl, gatewayUrl, key }) => {
    const handler = createEdgeHandler({
      gatewayUrl,
      key,
      runtime: 'conformance-middleware-origin-link',
      version: '0.0.0',
      build: '0'.repeat(64),
    });

    return {
      fetch: async (request) => {
        const originLinks: (string | null)[] = [];

        const response = await handler.handle(request, {
          next: async (forwarded) => {
            const answer = await forwardToOrigin(forwarded, originUrl);

            originLinks.push(answer.headers.get(HEADER.link));

            return answer;
          },
        });

        return withOriginLink(response, originLinks[0] ?? null);
      },
    };
  },
  { profile: ConformanceProfile.MiddlewareOriginLink },
);
