import { describeConformance } from '@axgrade/edge-conformance';
import { beforeEach } from 'vitest';
import { AxGradeWorker } from '../src/axgrade-worker.js';
import { MemoryCacheApi } from './support/memory-cache-api.js';
import { forwardToOrigin } from './support/origin-forward.js';

// Constraint: the named cache is shared by every installation on a zone, so the suite's installations share one.
let zoneCache = new MemoryCacheApi();

beforeEach(() => {
  zoneCache = new MemoryCacheApi();
});

describeConformance(({ originUrl, gatewayUrl, key }) => {
  const worker = new AxGradeWorker({
    fetch: (input, init) =>
      forwardToOrigin({
        request: new Request(input, init),
        originUrl,
        signal: init?.signal,
      }),
    cache: () => Promise.resolve(zoneCache),
    // Constraint: Node has no HTMLRewriter; the head tags are checked on workerd (e2e/cloudflare, html-rewriter profile).
    injectHead: undefined,
  });

  const env = {
    AXGRADE_EDGE_KEY: key,
    AXGRADE_EDGE_GATEWAY_URL: gatewayUrl,
  };

  return {
    fetch: (request) =>
      worker.fetch([request, env, { waitUntil: () => undefined }]),
  };
});
