import { describe, expect, it } from 'vitest';
import { HEADER } from '../src/contract.js';
import { MANIFEST_PATH, REPRESENTATIONS_PATH } from './support/fake-gateway.js';
import {
  contextWith,
  createHarness,
  expectOriginAnswer,
  manifestFixture,
  MARKDOWN,
  markdownRequest,
  servingGateway,
  siteRequest,
  START_PATH,
  startRequest,
  ORIGIN_HTML,
} from './support/fixtures.js';

type HeaderMap = Record<string, string>;

const ASSISTANT_USER_AGENT = 'Mozilla/5.0 ChatGPT-User/1.0';
const MARKDOWN_TYPE = 'text/markdown; charset=utf-8';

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

    const response = await harness.serve(startRequest());

    expect(response.status).toBe(200);

    expect(Object.fromEntries(response.headers)).toEqual({
      [HEADER.contentType]: MARKDOWN_TYPE,
      etag: '"gen_1"',
      'cache-control': 'private, max-age=300',
      vary: 'Accept',
      link: '<https://shop.example/docs/start>; rel="canonical"',
      [HEADER.generation]: 'gen_1',
    } satisfies HeaderMap);

    expect(await response.text()).toBe(MARKDOWN);
    expect(harness.origin.requests).toHaveLength(0);
  });

  it.each(['GET', 'HEAD'])(
    'answers %s with 304 and no body when If-None-Match matches the ETag',
    async (method) => {
      const harness = createHarness(servingGateway());

      const response = await harness.serve(
        startRequest({
          method,
          headers: { 'if-none-match': 'W/"gen_1", "x"' },
        }),
      );

      expect(response.status).toBe(304);
      expect(response.body).toBeNull();
      expect(response.headers.get('etag')).toBe('"gen_1"');
      expect(response.headers.get('vary')).toBe('Accept');
      expect(response.headers.get(HEADER.generation)).toBe('gen_1');
    },
  );

  it('answers 304 to If-None-Match: *', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.serve(
      startRequest({ headers: { 'if-none-match': '*' } }),
    );

    expect(response.status).toBe(304);
  });

  it('answers 200 with the body when If-None-Match does not match', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.serve(
      startRequest({ headers: { 'if-none-match': '"gen_0"' } }),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(MARKDOWN);
  });

  it('gives a new generation a new ETag', async () => {
    const harness = createHarness(
      servingGateway(manifestFixture({ generationId: 'gen_2' })),
    );

    const response = await harness.serve(
      startRequest({ headers: { 'if-none-match': '"gen_1"' } }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('etag')).toBe('"gen_2"');
  });

  it('serves the .md twin of an approved path even when Accept asks for html', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    const response = await harness.serve(
      siteRequest('/docs/start.md', { headers: { accept: 'text/html' } }),
    );

    expect(await response.text()).toBe(MARKDOWN);

    expect(response.headers.get('link')).toBe(
      '<https://shop.example/docs/start>; rel="canonical"',
    );

    const [, representationCall] = gateway.receivedRequests();

    expect(representationCall?.url).toBe(
      `https://gateway.test${REPRESENTATIONS_PATH}${await sha256Hex('/docs/start')}?host=shop.example&format=markdown`,
    );
  });

  it('answers HEAD with the markdown headers and no body', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.serve(startRequest({ method: 'HEAD' }));

    expect(response.headers.get(HEADER.contentType)).toBe(MARKDOWN_TYPE);

    expect(response.body).toBeNull();
  });

  it('approves a path listed by the SHA-256 hash of its normalised path', async () => {
    const pathHashes = [await sha256Hex('/pricing')];

    const harness = createHarness(
      servingGateway(manifestFixture({ pathHashes })),
    );

    const response = await harness.serve(markdownRequest('/pricing/'));

    expect(await response.text()).toBe(MARKDOWN);
  });

  it('serves an opted-in classified agent without it asking for markdown', async () => {
    const manifest = manifestFixture({
      classifiedAgentOptIn: ['assistant_user'],
    });

    const harness = createHarness(servingGateway(manifest));

    const response = await harness.serve(
      siteRequest(START_PATH, {
        headers: {
          accept: 'text/html',
          'user-agent': 'Mozilla/5.0 ChatGPT-User/1.0',
        },
      }),
    );

    expect(await response.text()).toBe(MARKDOWN);
  });

  it('answers an opted-in agent that did not name markdown as text/plain, varying on Accept and User-Agent', async () => {
    const manifest = manifestFixture({
      classifiedAgentOptIn: ['assistant_user'],
    });

    const harness = createHarness(servingGateway(manifest));

    const response = await harness.serve(
      siteRequest(START_PATH, {
        headers: {
          accept: 'text/html, application/xhtml+xml, */*;q=0.8',
          'user-agent': ASSISTANT_USER_AGENT,
        },
      }),
    );

    expect(response.headers.get(HEADER.contentType)).toBe(
      'text/plain; charset=utf-8',
    );

    expect(response.headers.get(HEADER.vary)).toBe('Accept, User-Agent');
    expect(await response.text()).toBe(MARKDOWN);
  });

  it.each([
    {
      name: 'an Accept naming text/markdown',
      path: START_PATH,
      accept: 'text/html, text/markdown',
    },
    { name: 'a .md twin', path: `${START_PATH}.md`, accept: 'text/html' },
  ])(
    'keeps text/markdown for an opted-in agent with $name',
    async ({ path, accept }) => {
      const manifest = manifestFixture({
        classifiedAgentOptIn: ['assistant_user'],
      });

      const harness = createHarness(servingGateway(manifest));

      const response = await harness.serve(
        siteRequest(path, {
          headers: { accept, 'user-agent': ASSISTANT_USER_AGENT },
        }),
      );

      expect(response.headers.get(HEADER.contentType)).toBe(MARKDOWN_TYPE);
      expect(await response.text()).toBe(MARKDOWN);
    },
  );

  it.each([
    [['assistant_user'], 'Accept, User-Agent'],
    [['agent_browser'], 'Accept'],
    [[], 'Accept'],
  ])(
    'varies the html of an approved path with opt-in %j on %s',
    async (classifiedAgentOptIn, vary) => {
      const harness = createHarness(
        servingGateway(manifestFixture({ classifiedAgentOptIn })),
      );

      const response = await harness.serve(
        siteRequest(START_PATH, { headers: { accept: 'text/html' } }),
      );

      expect(response.headers.get(HEADER.vary)).toBe(vary);
      expect(await response.text()).toBe(ORIGIN_HTML);
    },
  );

  it('never opts in agent browsers even when the manifest lists them', async () => {
    const manifest = manifestFixture({
      classifiedAgentOptIn: ['agent_browser'],
    });

    const harness = createHarness(servingGateway(manifest));

    const response = await harness.serve(
      siteRequest(START_PATH, { headers: { accept: 'text/html' } }),
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('serves a repeated request from the cache without calling the gateway', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(startRequest());

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(MARKDOWN);

    expect(gateway.calledPaths()).toEqual([
      MANIFEST_PATH,
      REPRESENTATIONS_PATH,
    ]);
  });
});

describe('html of an approved path', () => {
  it('adds only the Link alternate header and keeps the origin body and headers', async () => {
    const pathHashes = [await sha256Hex(START_PATH)];

    const harness = createHarness(
      servingGateway(manifestFixture({ pathHashes })),
    );

    const response = await harness.serve(
      siteRequest(START_PATH, { headers: { accept: 'text/html' } }),
    );

    expect(response.headers.get('link')).toBe(
      '</docs/start.md>; rel="alternate"; type="text/markdown"',
    );

    expect(response.headers.get('set-cookie')).toBe('session=abc');
    expect(response.headers.get('x-origin')).toBe('yes');
    await expectOriginAnswer(response);
  });

  it('announces no Link alternate for a path approved only by its prefix, and still serves its markdown', async () => {
    const harness = createHarness(servingGateway());

    const html = await harness.serve(
      siteRequest(START_PATH, { headers: { accept: 'text/html' } }),
    );

    expect(html.headers.get('link')).toBeNull();
    expect(html.headers.get('vary')).toBe('Accept');
    await expectOriginAnswer(html);

    const markdown = await harness.serve(startRequest());

    expect(await markdown.text()).toBe(MARKDOWN);
  });

  it('keeps the origin body a stream instead of buffering it', async () => {
    const harness = createHarness(servingGateway());
    const stream = new ReadableStream<Uint8Array>();

    const streamed = new Response(stream, {
      headers: { [HEADER.contentType]: 'text/html' },
    });

    const response = await harness.handler.handle(
      siteRequest(START_PATH),
      contextWith(streamed),
    );

    // Order: the origin stream is piped, not read, so it stays locked and nothing is buffered.
    expect(stream.locked).toBe(true);
    expect(response.body).toBeInstanceOf(ReadableStream);
  });

  it('points the listed root page to /index.md', async () => {
    const manifest = manifestFixture({
      approvedPrefixes: ['/'],
      pathHashes: [await sha256Hex('/')],
    });

    const harness = createHarness(servingGateway(manifest));

    const response = await harness.serve(siteRequest('/'));

    expect(response.headers.get('link')).toBe(
      '</index.md>; rel="alternate"; type="text/markdown"',
    );
  });

  it('leaves an origin error page without the alternate link', async () => {
    const harness = createHarness(servingGateway());

    const notFound = new Response('missing', {
      status: 404,
      headers: { [HEADER.contentType]: 'text/html' },
    });

    const response = await harness.handler.handle(
      siteRequest('/docs/gone'),
      contextWith(notFound),
    );

    expect(response).toBe(notFound);
  });
});

describe('pass-through', () => {
  it('hands a POST to the origin as the same request without calling the gateway', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    const request = startRequest({
      method: 'POST',
      body: 'payload',
    });

    const response = await harness.serve(request);

    expect(harness.origin.requests).toEqual([request]);
    await expectOriginAnswer(response);
    expect(gateway.calledPaths()).toEqual([]);
  });

  it('hands an OPTIONS request to the origin without calling the gateway', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);
    const request = startRequest({ method: 'OPTIONS' });

    await harness.serve(request);

    expect(harness.origin.requests).toEqual([request]);
    expect(gateway.calledPaths()).toEqual([]);
  });

  it('never asks the gateway for a representation outside the manifest', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    const response = await harness.serve(markdownRequest('/cart'));

    await expectOriginAnswer(response);
    expect(response.headers.get('link')).toBeNull();
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });
});
