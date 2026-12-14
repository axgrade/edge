import { describe, expect, it } from 'vitest';
import { REPRESENTATION_PATH } from './support/fake-gateway.js';
import {
  createHarness,
  manifestFixture,
  MARKDOWN,
  markdownRequest,
  ORIGIN_HTML,
  servingGateway,
  siteRequest,
} from './support/fixtures.js';

type HeaderMap = Record<string, string>;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

describe('markdown representation', () => {
  it('serves markdown with the ADR-133 headers when Accept ranks markdown first', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(response.status).toBe(200);

    expect(Object.fromEntries(response.headers)).toEqual({
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'private, max-age=300',
      vary: 'Accept',
      link: '<https://shop.example/docs/start>; rel="canonical"',
      'x-axgrade-generation': 'gen_1',
    } satisfies HeaderMap);

    expect(await response.text()).toBe(MARKDOWN);
    expect(harness.origin.requests).toHaveLength(0);
  });

  it('serves the .md twin of an approved path even when Accept asks for html', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      siteRequest('/docs/start.md', { headers: { accept: 'text/html' } }),
      harness.context,
    );

    expect(await response.text()).toBe(MARKDOWN);

    expect(response.headers.get('link')).toBe(
      '<https://shop.example/docs/start>; rel="canonical"',
    );

    const [, representationCall] = gateway.receivedRequests();

    expect(representationCall?.url).toContain(REPRESENTATION_PATH);
    expect(representationCall?.url).toContain('path=%2Fdocs%2Fstart&');
  });

  it('answers HEAD with the markdown headers and no body', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.handler.handle(
      markdownRequest('/docs/start', { method: 'HEAD' }),
      harness.context,
    );

    expect(response.headers.get('content-type')).toBe(
      'text/markdown; charset=utf-8',
    );

    expect(response.body).toBeNull();
  });

  it('approves a path listed by the SHA-256 hash of its normalised path', async () => {
    const pathHashes = [await sha256Hex('/pricing')];
    const harness = createHarness(
      servingGateway(manifestFixture({ pathHashes })),
    );

    const response = await harness.handler.handle(
      markdownRequest('/pricing/'),
      harness.context,
    );

    expect(await response.text()).toBe(MARKDOWN);
  });

  it('serves an opted-in classified agent without it asking for markdown', async () => {
    const manifest = manifestFixture({
      classifiedAgentOptIn: ['assistant_fetcher'],
    });
    const harness = createHarness(servingGateway(manifest));

    const response = await harness.handler.handle(
      siteRequest('/docs/start', {
        headers: {
          accept: 'text/html',
          'user-agent': 'Mozilla/5.0 ChatGPT-User/1.0',
        },
      }),
      harness.context,
    );

    expect(await response.text()).toBe(MARKDOWN);
  });

  it('never opts in agent browsers even when the manifest lists them', async () => {
    const manifest = manifestFixture({
      classifiedAgentOptIn: ['agent_browser'],
    });
    const harness = createHarness(servingGateway(manifest));

    const response = await harness.handler.handle(
      siteRequest('/docs/start', { headers: { accept: 'text/html' } }),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('serves a repeated request from the cache without calling the gateway', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(MARKDOWN);

    expect(gateway.calledPaths()).toEqual([
      '/v1/edge/manifest',
      REPRESENTATION_PATH,
    ]);
  });
});

describe('html of an approved path', () => {
  it('adds only the Link alternate header and keeps the origin body and headers', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.handler.handle(
      siteRequest('/docs/start', { headers: { accept: 'text/html' } }),
      harness.context,
    );

    expect(response.headers.get('link')).toBe(
      '</docs/start.md>; rel="alternate"; type="text/markdown"',
    );

    expect(response.headers.get('set-cookie')).toBe('session=abc');
    expect(response.headers.get('x-origin')).toBe('yes');
    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('keeps the origin body a stream instead of buffering it', async () => {
    const harness = createHarness(servingGateway());
    const stream = new ReadableStream<Uint8Array>();
    const streamed = new Response(stream, {
      headers: { 'content-type': 'text/html' },
    });

    const response = await harness.handler.handle(siteRequest('/docs/start'), {
      next: () => Promise.resolve(streamed),
    });

    expect(response.body).toBe(stream);
  });

  it('points the root page to /index.md', async () => {
    const manifest = manifestFixture({ approvedPrefixes: ['/'] });
    const harness = createHarness(servingGateway(manifest));

    const response = await harness.handler.handle(
      siteRequest('/'),
      harness.context,
    );

    expect(response.headers.get('link')).toBe(
      '</index.md>; rel="alternate"; type="text/markdown"',
    );
  });

  it('leaves an origin error page without the alternate link', async () => {
    const harness = createHarness(servingGateway());
    const notFound = new Response('missing', {
      status: 404,
      headers: { 'content-type': 'text/html' },
    });

    const response = await harness.handler.handle(siteRequest('/docs/gone'), {
      next: () => Promise.resolve(notFound),
    });

    expect(response).toBe(notFound);
  });
});

describe('pass-through', () => {
  it('hands a POST to the origin as the same request without calling the gateway', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);
    const request = markdownRequest('/docs/start', {
      method: 'POST',
      body: 'payload',
    });

    const response = await harness.handler.handle(request, harness.context);

    expect(harness.origin.requests).toEqual([request]);
    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(gateway.calledPaths()).toEqual([]);
  });

  it('hands an OPTIONS request to the origin without calling the gateway', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);
    const request = markdownRequest('/docs/start', { method: 'OPTIONS' });

    await harness.handler.handle(request, harness.context);

    expect(harness.origin.requests).toEqual([request]);
    expect(gateway.calledPaths()).toEqual([]);
  });

  it('never asks the gateway for a representation outside the manifest', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/cart'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(response.headers.get('link')).toBeNull();
    expect(gateway.calledPaths()).toEqual(['/v1/edge/manifest']);
  });
});
