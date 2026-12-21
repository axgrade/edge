import {
  ConformanceProfile,
  describeConformance,
} from '@axgrade/edge-conformance';
import { createEdgeHandler } from '@axgrade/edge-core';
import { AxgradeMiddleware } from '../src/axgrade-middleware.js';
import { EDGE_BUILD } from '../src/contract.js';
import { NextServer } from './support/next-server.js';

// Constraint: the fixture origin's Link stands for a next.config.js headers() entry, the usual place for a static Link.
const CONFIGURED_HEADERS = ['link'];

// Constraint: AXG-589 — the Next host passes the suite every host runs, behind a model of Next's router; its origin
// check for discovery files goes back through that model, as a HEAD to the deployment does on Vercel.
describeConformance(
  ({ originUrl, gatewayUrl, key }) => {
    const host: AxgradeMiddleware = new AxgradeMiddleware({
      edge: createEdgeHandler({ key, gatewayUrl, ...EDGE_BUILD }),
      middleware: undefined,
      hosts: [],
      fetchOrigin: (request): Promise<Response> => server.fetch(request),
    });

    const server: NextServer = new NextServer({
      middleware: (request, event): Promise<Response> =>
        host.handle(request, event),
      originUrl,
      configuredHeaders: CONFIGURED_HEADERS,
    });

    return { fetch: (request) => server.fetch(request) };
  },
  { profile: ConformanceProfile.Middleware },
);
