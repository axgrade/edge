import { describe, expect, it } from 'vitest';
import { type EdgeCache } from '../src/cache-api-cache.js';
import {
  DEFAULT_GATEWAY_URL,
  DOCS_PATH,
  KEY,
  MARKDOWN,
  ORIGIN_HTML,
} from './support/fixtures.js';
import { MemoryCacheApi } from './support/memory-cache-api.js';
import {
  createWorkerHarness,
  markdownRequest,
  siteRequest,
} from './support/worker-harness.js';

const ORIGIN_DOWN = new Error('origin unreachable');
const CACHE_DOWN = new Error('cache unavailable');

function failingCache(failing: keyof EdgeCache): EdgeCache {
  const store = new MemoryCacheApi();

  return {
    match: (url) =>
      failing === 'match' ? Promise.reject(CACHE_DOWN) : store.match(url),
    put: (url, response) =>
      failing === 'put' ? Promise.reject(CACHE_DOWN) : store.put(url, response),
  };
}

describe('security: origin and setup failures', () => {
  it.each([
    ['POST', siteRequest(DOCS_PATH, { method: 'POST', body: 'form=1' })],
    ['GET', siteRequest(DOCS_PATH)],
  ])(
    'asks a failing origin once on %s and surfaces its error, not a TypeError',
    async (_method, request) => {
      const harness = createWorkerHarness();

      harness.network.answerFromOrigin(() => Promise.reject(ORIGIN_DOWN));

      await expect(harness.serve(request)).rejects.toBe(ORIGIN_DOWN);
      expect(harness.network.receivedByOrigin()).toHaveLength(1);
    },
  );

  it('retries a failed setup on the next request', async () => {
    const store = new MemoryCacheApi();
    let opens = 0;

    const harness = createWorkerHarness({
      cache: () => {
        opens += 1;

        return opens === 1
          ? Promise.reject(CACHE_DOWN)
          : Promise.resolve(store);
      },
    });

    const first = await harness.serve(markdownRequest(DOCS_PATH));
    const second = await harness.serve(markdownRequest(DOCS_PATH));

    expect(await first.text()).toBe(ORIGIN_HTML);
    expect(await second.text()).toBe(MARKDOWN);
  });

  it('passes concurrent requests through during a failed setup and retries it afterwards', async () => {
    const store = new MemoryCacheApi();
    let opens = 0;

    const harness = createWorkerHarness({
      cache: () => {
        opens += 1;

        return opens === 1
          ? Promise.reject(CACHE_DOWN)
          : Promise.resolve(store);
      },
    });

    const concurrent = await Promise.all([
      harness.serve(markdownRequest(DOCS_PATH)),
      harness.serve(markdownRequest(DOCS_PATH)),
    ]);

    const later = await harness.serve(markdownRequest(DOCS_PATH));

    expect(
      await Promise.all(concurrent.map((response) => response.text())),
    ).toEqual([ORIGIN_HTML, ORIGIN_HTML]);

    expect(await later.text()).toBe(MARKDOWN);
    expect(opens).toBe(2);
  });

  it.each(['match', 'put'] as const)(
    'serves the downloaded markdown when cache.%s rejects',
    async (failing) => {
      const harness = createWorkerHarness({
        cache: () => Promise.resolve(failingCache(failing)),
      });

      const response = await harness.serve(markdownRequest(DOCS_PATH));

      expect(await response.text()).toBe(MARKDOWN);
      await expect(Promise.all(harness.pending)).resolves.toBeDefined();
    },
  );

  it('answers from the origin without building a handler when the key is empty', async () => {
    let opens = 0;

    const harness = createWorkerHarness({
      env: { AXGRADE_EDGE_KEY: '' },
      cache: () => {
        opens += 1;

        return Promise.resolve(new MemoryCacheApi());
      },
    });

    const response = await harness.serve(markdownRequest(DOCS_PATH));

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(harness.network.receivedByGateway()).toHaveLength(0);
    expect(opens).toBe(0);
  });

  it.each(['http://gateway.test', 'not a url', ''])(
    'never sends the key to the gateway URL %j and uses the default gateway instead',
    async (gatewayUrl) => {
      const harness = createWorkerHarness({
        env: { AXGRADE_EDGE_KEY: KEY, AXGRADE_EDGE_GATEWAY_URL: gatewayUrl },
      });

      await harness.serve(markdownRequest(DOCS_PATH));

      const keyedOrigins = new Set(
        harness.network
          .receivedByGateway()
          .filter((request) => request.headers.has('authorization'))
          .map((request) => new URL(request.url).origin),
      );

      expect([...keyedOrigins]).toEqual([DEFAULT_GATEWAY_URL]);
    },
  );

  it('accepts a cleartext gateway on loopback for local runs', async () => {
    const harness = createWorkerHarness({
      env: {
        AXGRADE_EDGE_KEY: KEY,
        AXGRADE_EDGE_GATEWAY_URL: 'http://127.0.0.1:8787',
      },
    });

    const response = await harness.serve(markdownRequest(DOCS_PATH));

    expect(await response.text()).toBe(MARKDOWN);

    expect(harness.network.receivedByGateway()[0]?.url).toMatch(
      /^http:\/\/127\.0\.0\.1:8787\//,
    );
  });
});
