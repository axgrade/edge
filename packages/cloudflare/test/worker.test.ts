import {
  type HeadLink,
  HeadLinkRelation,
  type HeadTag,
} from '@axgrade/edge-core';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GATEWAY_URL,
  DOCS_PATH,
  KEY,
  MARKDOWN,
  ORIGIN_HTML,
} from './support/fixtures.js';
import {
  createWorkerHarness,
  markdownRequest,
  siteRequest,
} from './support/worker-harness.js';

// Constraint: the core flushes once this many visit aggregates are buffered.
const TELEMETRY_FLUSH_VISITS = 500;

describe('worker entry', () => {
  it('serves the markdown representation of an approved path', async () => {
    const harness = createWorkerHarness();

    const response = await harness.serve(markdownRequest(DOCS_PATH));

    expect(response.status).toBe(200);

    expect(response.headers.get('content-type')).toBe(
      'text/markdown; charset=utf-8',
    );

    expect(response.headers.get('x-axgrade-generation')).toBe('gen_1');
    expect(await response.text()).toBe(MARKDOWN);
    expect(harness.network.receivedByOrigin()).toHaveLength(0);
  });

  it('passes html of an approved path through with the markdown alternate link', async () => {
    const harness = createWorkerHarness();

    const response = await harness.serve(siteRequest(DOCS_PATH));

    expect(await response.text()).toBe(ORIGIN_HTML);

    expect(response.headers.get('link')).toBe(
      '</docs/start.md>; rel="alternate"; type="text/markdown"',
    );
  });

  it('hands the head links of a listed html page to the HTML rewriter', async () => {
    const injected: (readonly HeadTag[])[] = [];

    const harness = createWorkerHarness({
      injectHead: (response, head) => {
        injected.push(head);

        return response;
      },
    });

    await harness.serve(siteRequest(DOCS_PATH));

    expect(injected).toEqual([
      [
        {
          rel: HeadLinkRelation.Alternate,
          type: 'text/markdown',
          href: '/docs/start.md',
        },
        {
          rel: HeadLinkRelation.DescribedBy,
          type: 'text/plain; charset=utf-8',
          href: '/llms.txt',
        },
      ],
    ] satisfies HeadLink[][]);
  });

  it('keeps one handler per isolate, so the manifest is fetched once', async () => {
    const harness = createWorkerHarness();

    await harness.serve(siteRequest(DOCS_PATH));
    await harness.serve(siteRequest(DOCS_PATH));

    const manifestCalls = harness.network
      .receivedByGateway()
      .filter((request) => request.url.endsWith('/v1/edge/manifest'));

    expect(manifestCalls).toHaveLength(1);
  });

  it('hands the telemetry flush to ctx.waitUntil', async () => {
    const harness = createWorkerHarness();

    const paths = Array.from(
      { length: TELEMETRY_FLUSH_VISITS },
      (_, index) => `/docs/page-${String(index)}`,
    );

    await Promise.all(
      paths.map((path) => harness.serve(markdownRequest(path))),
    );

    await Promise.all(harness.pending);

    const telemetry = harness.network
      .receivedByGateway()
      .filter((request) => request.url.endsWith('/v1/edge/agent-visits'));

    expect(harness.pending.length).toBeGreaterThan(0);
    expect(telemetry).toHaveLength(1);
  });

  it('forwards the install probe to the gateway with the edge key', async () => {
    const harness = createWorkerHarness();

    const response = await harness.serve(siteRequest('/_axgrade/probe/abc'));

    const [probe] = harness.network
      .receivedByGateway()
      .filter((request) => request.url.includes('/v1/edge/probe/abc'));

    expect(response.status).toBe(200);
    expect(probe?.headers.get('authorization')).toBe(`Bearer ${KEY}`);
  });

  it('calls the default gateway when AXGRADE_EDGE_GATEWAY_URL is unset', async () => {
    const harness = createWorkerHarness({ env: { AXGRADE_EDGE_KEY: KEY } });

    const response = await harness.serve(markdownRequest(DOCS_PATH));

    const gatewayHosts = new Set(
      harness.network
        .receivedByGateway()
        .map((request) => new URL(request.url).origin),
    );

    expect(await response.text()).toBe(MARKDOWN);
    expect([...gatewayHosts]).toEqual([DEFAULT_GATEWAY_URL]);
  });

  it('passes the request to the origin when the cache cannot be opened', async () => {
    const harness = createWorkerHarness({
      cache: () => Promise.reject(new Error('no Cache API in this zone')),
    });

    const response = await harness.serve(markdownRequest(DOCS_PATH));

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(harness.network.receivedByOrigin()).toHaveLength(1);
  });
});
