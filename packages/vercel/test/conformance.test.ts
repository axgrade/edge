import {
  ConformanceProfile,
  describeConformance,
} from '@axgrade/edge-conformance';
import { createEdgeHandler } from '@axgrade/edge-core';
import { next } from '@vercel/functions/middleware';
import { BUILD, RUNTIME, VERSION } from '../src/contract.js';
import { VercelMiddleware } from '../src/vercel-middleware.js';
import { VercelPlatform } from './support/vercel-platform.js';

// Constraint: AXG-589 — the real middleware (next() from @vercel/functions) behind a model of Vercel's
// continuation; its origin check for discovery files goes back through that model. The middleware profile:
// the middleware runs before the site and never sees its answer, and the site's own Link wins (AXG-599 decides).
describeConformance(
  ({ originUrl, gatewayUrl, key }) => {
    const platform = new VercelPlatform({
      createMiddleware: (fetchOrigin) => {
        const middleware = new VercelMiddleware({
          handler: createEdgeHandler({
            key,
            gatewayUrl,
            runtime: RUNTIME,
            version: VERSION,
            build: BUILD,
          }),
          origin: () => Promise.resolve(next()),
          fetchOrigin,
        });

        return (request, context) => middleware.handle(request, context);
      },
      originUrl,
    });

    return { fetch: (request) => platform.fetch(request) };
  },
  { profile: ConformanceProfile.MiddlewareOriginLink },
);
