import { describe, expect, it } from 'vitest';
import { DOCS_PATH, KEY, ORIGIN_HTML } from './support/fixtures.js';
import {
  createWorkerHarness,
  markdownRequest,
  siteRequest,
} from './support/worker-harness.js';

const PROBE_PATH = '/_axgrade/probe/abc';

const VISITOR_HEADERS = {
  cookie: 'session=visitor',
  authorization: 'Basic dmlzaXRvcg==',
  'user-agent': 'GPTBot/1.0',
  'cf-connecting-ip': '203.0.113.7',
};

describe('security', () => {
  it('sends no visitor cookie, Authorization, IP or User-Agent to the gateway', async () => {
    const harness = createWorkerHarness();

    await harness.serve(markdownRequest(DOCS_PATH, VISITOR_HEADERS));

    await harness.serve(siteRequest(PROBE_PATH, { headers: VISITOR_HEADERS }));

    await Promise.all(harness.pending);

    const sent = harness.network
      .receivedByGateway()
      .flatMap((request) => [...request.headers.entries()]);

    expect(sent.map(([name]) => name)).not.toContain('cookie');
    expect(sent.map(([name]) => name)).not.toContain('cf-connecting-ip');

    expect(sent.map(([, headerValue]) => headerValue)).not.toContain(
      'GPTBot/1.0',
    );

    expect(sent).toContainEqual(['authorization', `Bearer ${KEY}`]);
  });

  it.each(['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'])(
    'passes %s through to the origin untouched, body and cookies included',
    async (method) => {
      const harness = createWorkerHarness();

      const response = await harness.serve(
        siteRequest(DOCS_PATH, {
          method,
          body: method === 'OPTIONS' ? null : 'form=1',
          headers: { ...VISITOR_HEADERS, accept: 'text/markdown' },
        }),
      );

      const [forwarded] = harness.network.receivedByOrigin();

      expect(forwarded?.method).toBe(method);
      expect(forwarded?.headers.get('cookie')).toBe('session=visitor');

      expect(await forwarded?.text()).toBe(
        method === 'OPTIONS' ? '' : 'form=1',
      );

      expect(response.headers.get('set-cookie')).toBe('session=abc');
      expect(harness.network.receivedByGateway()).toHaveLength(0);
    },
  );

  it('neither serves nor caches a representation of another tenant', async () => {
    const harness = createWorkerHarness();

    harness.network.serveRepresentationAs({
      installationId: 'inst_other',
      generationId: 'gen_1',
    });

    const response = await harness.serve(markdownRequest(DOCS_PATH));

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(harness.cache.urls()).toEqual([]);
  });

  it('neither serves nor caches a representation of another generation', async () => {
    const harness = createWorkerHarness();

    harness.network.serveRepresentationAs({
      installationId: 'inst_1',
      generationId: 'gen_old',
    });

    const response = await harness.serve(markdownRequest(DOCS_PATH));

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(harness.cache.urls()).toEqual([]);
  });

  it("never puts the visitor's Authorization value in a gateway request", async () => {
    const harness = createWorkerHarness();

    await harness.serve(markdownRequest(DOCS_PATH, VISITOR_HEADERS));

    await harness.serve(siteRequest(PROBE_PATH, { headers: VISITOR_HEADERS }));

    const sent = harness.network
      .receivedByGateway()
      .map(
        (request) => `${request.url} ${JSON.stringify([...request.headers])}`,
      )
      .join('\n');

    expect(sent).not.toContain(VISITOR_HEADERS.authorization);
    expect(sent).not.toContain('dmlzaXRvcg==');
  });

  it('leaks the edge key into no cache URL, cached entry or response', async () => {
    const harness = createWorkerHarness();

    const served = [
      await harness.serve(markdownRequest(DOCS_PATH)),
      await harness.serve(markdownRequest(DOCS_PATH)),
      await harness.serve(siteRequest(PROBE_PATH)),
    ];

    harness.network.answerFromGateway(503);

    const failing = createWorkerHarness({ store: harness.cache });

    failing.network.answerFromGateway(401);

    served.push(
      await failing.serve(markdownRequest('/docs/other')),
      await failing.serve(siteRequest('/_axgrade/probe/def')),
    );

    const exposed = await Promise.all(
      [...served, ...harness.cache.storedEntries()].map(
        async (response) =>
          `${JSON.stringify([...response.headers])} ${await response.text()}`,
      ),
    );

    expect([...harness.cache.urls(), ...exposed].join('\n')).not.toContain(KEY);
  });
});
