import {
  ConformanceProfile,
  describeConformance,
} from '@axgrade/edge-conformance';
import { axgradeDiscoveryRoute, withAxgrade } from '../src/index.js';
import { NextServer } from './support/next-server.js';

// Constraint: the fixture origin's Link stands for a next.config.js headers() entry, the usual place for a static Link.
const CONFIGURED_HEADERS = ['link'];

// Constraint: AXG-589 — the Next host passes the suite every host runs, behind a model of Next's router.
describeConformance(
  ({ originUrl, gatewayUrl, key }) => {
    const options = { key, gatewayUrl };

    const server = new NextServer({
      middleware: withAxgrade(undefined, options),
      originUrl,
      configuredHeaders: CONFIGURED_HEADERS,
      discoveryRoute: axgradeDiscoveryRoute(options),
    });

    return { fetch: (request) => server.fetch(request) };
  },
  { profile: ConformanceProfile.Middleware },
);
