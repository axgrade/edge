import { next } from '@vercel/functions/middleware';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { GATEWAY_URL_VARIABLE, KEY_VARIABLE } from '../src/contract.js';
import { createVercelMiddleware } from '../src/index.js';
import { type FetchOrigin } from '../src/origin-check.js';
import { VercelMiddleware } from '../src/vercel-middleware.js';
import {
  AGENT_VISITS_PATH,
  FakeGateway,
  GATEWAY_URL,
  KEY,
  LLMS_PATH,
  LLMS_TEXT,
  LLMS_TYPE,
} from './support/fake-gateway.js';
import {
  agentVisit,
  DOCS_URL,
  handlerWith,
  originPage,
  SITE,
} from './support/fixtures.js';
import { MARKDOWN } from './support/representation.js';

const CONTINUE_HEADER = 'x-middleware-next';
const ORIGIN_CHECK = 'x-axgrade-origin-check';
const CONTENT_TYPE = 'content-type';

const NO_ORIGIN_CHECK: FetchOrigin = () =>
  Promise.reject(new Error('unexpected origin check'));

function middlewareWith(isGatewayUp: boolean): VercelMiddleware {
  return new VercelMiddleware({
    handler: handlerWith(new FakeGateway(isGatewayUp)),
    origin: () => Promise.resolve(next()),
    fetchOrigin: NO_ORIGIN_CHECK,
  });
}

describe('origin', () => {
  it('continues a request it does not answer with next()', async () => {
    const middleware = createVercelMiddleware({
      [KEY_VARIABLE]: KEY,
      [GATEWAY_URL_VARIABLE]: GATEWAY_URL,
    });

    const response = await middleware(
      new Request(DOCS_URL, { method: 'POST', body: 'form=1' }),
      { waitUntil: vi.fn() },
    );

    expect(response.headers.get(CONTINUE_HEADER)).toBe('1');
  });

  it.for([{}, { [KEY_VARIABLE]: '' }])(
    'continues every request without calling the gateway when the key is missing (%o)',
    async (env) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      onTestFinished(() => {
        fetchSpy.mockRestore();
      });

      const response = await createVercelMiddleware(env)(
        new Request(DOCS_URL),
        {
          waitUntil: vi.fn(),
        },
      );

      expect([...response.headers]).toEqual([[CONTINUE_HEADER, '1']]);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );
});

describe('HTML of an approved path', () => {
  it('adds the Link alternate and Vary: Accept to the continuation and leaves no content type', async () => {
    const middleware = new VercelMiddleware({
      handler: handlerWith(new FakeGateway(true)),
      origin: () => Promise.resolve(next()),
      fetchOrigin: NO_ORIGIN_CHECK,
    });

    const response = await middleware.handle(new Request(DOCS_URL), {
      waitUntil: vi.fn(),
    });

    expect([...response.headers]).toEqual([
      ['link', '</docs.md>; rel="alternate"; type="text/markdown"'],
      ['vary', 'Accept'],
      [CONTINUE_HEADER, '1'],
    ]);
  });

  it('keeps a pass-through continuation as next() sent it', async () => {
    const middleware = new VercelMiddleware({
      handler: handlerWith(new FakeGateway(false)),
      origin: () => Promise.resolve(next()),
      fetchOrigin: NO_ORIGIN_CHECK,
    });

    const response = await middleware.handle(new Request(DOCS_URL), {
      waitUntil: vi.fn(),
    });

    expect([...response.headers]).toEqual([[CONTINUE_HEADER, '1']]);
  });
});

describe('discovery files', () => {
  const LLMS_URL = `${SITE}${LLMS_PATH}`;

  // Constraint: AxGrade's scan asks the origin first, as every request for another discovery file does.
  const scanRequest = (): Request =>
    new Request(LLMS_URL, { headers: { 'user-agent': 'AxGradeBot/1.0' } });

  function discoveryWith(fetchOrigin: FetchOrigin): VercelMiddleware {
    return new VercelMiddleware({
      handler: handlerWith(new FakeGateway(true)),
      origin: () => Promise.resolve(next()),
      fetchOrigin,
    });
  }

  it('continues its own origin check at once, without the core', async () => {
    const handler = handlerWith(new FakeGateway(true));
    const handle = vi.spyOn(handler, 'handle');
    const fetchOrigin = vi.fn<FetchOrigin>();

    const middleware = new VercelMiddleware({
      handler,
      origin: () => Promise.resolve(next()),
      fetchOrigin,
    });

    const response = await middleware.handle(
      new Request(LLMS_URL, {
        method: 'HEAD',
        headers: { [ORIGIN_CHECK]: '1' },
      }),
      { waitUntil: vi.fn() },
    );

    expect([...response.headers]).toEqual([[CONTINUE_HEADER, '1']]);
    expect(handle).not.toHaveBeenCalled();
    expect(fetchOrigin).not.toHaveBeenCalled();
  });

  it('serves our /llms.txt without an origin check', async () => {
    const response = await discoveryWith(NO_ORIGIN_CHECK).handle(
      new Request(LLMS_URL),
      { waitUntil: vi.fn() },
    );

    expect(await response.text()).toBe(LLMS_TEXT);
    expect(response.headers.has(CONTINUE_HEADER)).toBe(false);
  });

  it('serves the file when the origin check answers 404', async () => {
    const fetchOrigin = vi.fn<FetchOrigin>(() =>
      Promise.resolve(new Response(null, { status: 404 })),
    );

    const response = await discoveryWith(fetchOrigin).handle(scanRequest(), {
      waitUntil: vi.fn(),
    });

    const [check] = fetchOrigin.mock.calls.map(([request]) => request);

    expect([
      check?.method,
      check?.url,
      check?.headers.get(ORIGIN_CHECK),
    ]).toEqual(['HEAD', LLMS_URL, '1']);

    expect(response.status).toBe(200);
    expect(response.headers.get(CONTENT_TYPE)).toBe(LLMS_TYPE);
    expect(await response.text()).toBe(LLMS_TEXT);
  });

  it('lets Vercel serve the origin when the origin check answers 200', async () => {
    const response = await discoveryWith(() =>
      Promise.resolve(new Response(null, { status: 200 })),
    ).handle(scanRequest(), { waitUntil: vi.fn() });

    expect([...response.headers]).toEqual([[CONTINUE_HEADER, '1']]);
  });

  it('lets Vercel serve the origin when the origin check times out', async () => {
    const response = await discoveryWith(() =>
      Promise.reject(new DOMException('timed out', 'TimeoutError')),
    ).handle(scanRequest(), { waitUntil: vi.fn() });

    expect([...response.headers]).toEqual([[CONTINUE_HEADER, '1']]);
  });

  it('checks the origin only on discovery paths', async () => {
    const fetchOrigin = vi.fn<FetchOrigin>();

    await discoveryWith(fetchOrigin).handle(new Request(DOCS_URL), {
      waitUntil: vi.fn(),
    });

    expect(fetchOrigin).not.toHaveBeenCalled();
  });
});

describe('security', () => {
  it('answers markdown privately, varying on Accept, without continuing', async () => {
    const response = await middlewareWith(true).handle(
      new Request(DOCS_URL, { headers: { accept: 'text/markdown' } }),
      { waitUntil: vi.fn() },
    );

    expect(await response.text()).toBe(MARKDOWN);

    expect(response.headers.get(CONTENT_TYPE)).toBe(
      'text/markdown; charset=utf-8',
    );

    expect(response.headers.get('cache-control')).toBe('private, max-age=300');
    expect(response.headers.get('vary')).toBe('Accept');
    expect(response.headers.has(CONTINUE_HEADER)).toBe(false);
  });

  it('falls back to a bare next() when the handler throws after continuing', async () => {
    const handler = handlerWith(new FakeGateway(true));

    vi.spyOn(handler, 'handle').mockImplementation(async (request, context) => {
      await context.next(request);

      throw new Error('handler failed');
    });

    const middleware = new VercelMiddleware({
      handler,
      origin: () => Promise.resolve(next()),
      fetchOrigin: NO_ORIGIN_CHECK,
    });

    const response = await middleware.handle(new Request(DOCS_URL), {
      waitUntil: vi.fn(),
    });

    expect([...response.headers]).toEqual([[CONTINUE_HEADER, '1']]);
  });

  it('leaves a continuation with its own content type untouched', async () => {
    const middleware = new VercelMiddleware({
      handler: handlerWith(new FakeGateway(true)),
      origin: () =>
        Promise.resolve(next({ headers: { [CONTENT_TYPE]: 'text/plain' } })),
      fetchOrigin: NO_ORIGIN_CHECK,
    });

    const response = await middleware.handle(new Request(DOCS_URL), {
      waitUntil: vi.fn(),
    });

    expect([...response.headers]).toEqual([
      [CONTENT_TYPE, 'text/plain'],
      [CONTINUE_HEADER, '1'],
    ]);
  });

  it('answers the probe with no-store and no continuation', async () => {
    const response = await middlewareWith(true).handle(
      new Request(`${SITE}/_axgrade/probe/nonce-1`),
      { waitUntil: vi.fn() },
    );

    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.has(CONTINUE_HEADER)).toBe(false);
  });
});

describe('telemetry', () => {
  it('flushes visits through the platform waitUntil', async () => {
    const gateway = new FakeGateway(true);
    const waitUntil = vi.fn<(work: Promise<unknown>) => void>();

    const middleware = new VercelMiddleware({
      handler: handlerWith(gateway),
      origin: () => Promise.resolve(originPage()),
      fetchOrigin: NO_ORIGIN_CHECK,
    });

    await middleware.handle(agentVisit(), { waitUntil });
    await Promise.all(waitUntil.mock.calls.map(([work]) => work));

    expect(gateway.paths).toContain(AGENT_VISITS_PATH);
  });
});

describe('client IP', () => {
  it('passes the x-real-ip Vercel sets to the core, never X-Forwarded-For', async () => {
    const handler = handlerWith(new FakeGateway(true));
    const handle = vi.spyOn(handler, 'handle');

    const middleware = new VercelMiddleware({
      handler,
      origin: () => Promise.resolve(next()),
      fetchOrigin: vi.fn<FetchOrigin>(),
    });

    await middleware.handle(
      new Request(DOCS_URL, {
        headers: {
          'x-real-ip': '23.98.142.180',
          'x-forwarded-for': '198.51.100.9',
        },
      }),
      { waitUntil: vi.fn() },
    );

    expect(handle.mock.calls[0]?.[1].clientIp).toBe('23.98.142.180');
  });
});
