import { type EdgeFunction } from '@netlify/edge-functions';
import { describe, expect, expectTypeOf, it, onTestFinished, vi } from 'vitest';
import { GATEWAY_URL_VARIABLE, KEY_VARIABLE } from '../src/contract.js';
import {
  type ApprovedPrefix,
  createNetlifyEdgeFunction,
  type EdgeFunctionConfig,
  edgeFunctionConfig,
} from '../src/index.js';
import { NetlifyEdgeFunction } from '../src/netlify-edge-function.js';
import {
  type NetlifyContext,
  type NetlifyEnvironment,
} from '../src/options.js';
import {
  AGENT_VISITS_PATH,
  FakeGateway,
  GATEWAY_URL,
  KEY,
} from './support/fake-gateway.js';
import {
  agentVisit,
  DOCS_URL,
  handlerWith,
  ORIGIN_HTML,
  originPage,
} from './support/fixtures.js';
import { MARKDOWN } from './support/representation.js';

const PROBE = '/_axgrade/probe/*';

const DISCOVERY: ApprovedPrefix[] = [
  '/llms.txt',
  '/agents.md',
  '/AGENTS.md',
  '/openapi.json',
  '/robots.txt',
  '/sitemap.xml',
  '/auth.md',
  '/index.md',
  '/mcp',
  '/.well-known/*',
];

const ENV = new Map([
  [KEY_VARIABLE, KEY],
  [GATEWAY_URL_VARIABLE, GATEWAY_URL],
]);

const PATTERN_SYNTAX = ['*', ':', '(', ')', '{', '}', '?', '+'];

function contextWith(next: NetlifyContext['next']): NetlifyContext {
  return { next, waitUntil: vi.fn() };
}

function functionWith(gateway: FakeGateway): NetlifyEdgeFunction {
  return new NetlifyEdgeFunction({ handler: handlerWith(gateway) });
}

describe('config', () => {
  it('runs GET, HEAD and the MCP methods on each approved prefix, its markdown twin, the discovery files, /mcp and the probe', () => {
    const config = edgeFunctionConfig(['/docs/', '/blog']);

    expect(config).toEqual({
      cache: 'off',
      onError: 'bypass',
      method: ['GET', 'HEAD', 'POST', 'DELETE'],
      path: [
        '/docs',
        '/docs/*',
        '/docs.md',
        '/blog',
        '/blog/*',
        '/blog.md',
        ...DISCOVERY,
        PROBE,
      ],
    } satisfies EdgeFunctionConfig);
  });

  it('runs on every path when the whole site is approved', () => {
    const { path } = edgeFunctionConfig(['/']);

    expect(path).toEqual(['/*', ...DISCOVERY, PROBE]);
  });

  it('accepts plain path characters', () => {
    const { path } = edgeFunctionConfig(['/a-b_c.d~e%20f/g']);

    expect(path[0]).toBe('/a-b_c.d~e%20f/g');
  });

  it.for(PATTERN_SYNTAX)(
    'rejects a prefix holding pattern syntax %s',
    (character) => {
      expect(() => edgeFunctionConfig([`/docs${character}`])).toThrow(
        TypeError,
      );
    },
  );
});

describe('origin', () => {
  it('is a Netlify edge function', () => {
    const edgeFunction = createNetlifyEdgeFunction(ENV) satisfies EdgeFunction;

    expect(edgeFunction).toBeTypeOf('function');
  });

  it('reads its variables from Netlify.env', () => {
    expectTypeOf<typeof Netlify.env>().toExtend<NetlifyEnvironment>();
  });

  it('continues with the conditional request kept', async () => {
    const next = vi.fn(() => Promise.resolve(originPage()));

    const edgeFunction = createNetlifyEdgeFunction(ENV);

    const response = await edgeFunction(
      new Request(DOCS_URL, { method: 'POST', body: 'form=1' }),
      contextWith(next),
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(next).toHaveBeenCalledWith({ sendConditionalRequest: true });
  });
});

describe('without a key', () => {
  it.for([new Map<string, string>(), new Map([[KEY_VARIABLE, '']])])(
    'continues every request without calling the gateway (%o)',
    async (env) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      onTestFinished(() => {
        fetchSpy.mockRestore();
      });

      const next = vi.fn(() => Promise.resolve(originPage()));

      const response = await createNetlifyEdgeFunction(env)(
        new Request(DOCS_URL),
        contextWith(next),
      );

      expect(await response.text()).toBe(ORIGIN_HTML);
      expect(next).toHaveBeenCalledWith({ sendConditionalRequest: true });
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );
});

describe('security', () => {
  it('continues once when the handler fails before reaching the origin', async () => {
    const handler = handlerWith(new FakeGateway(true));
    const next = vi.fn(() => Promise.resolve(originPage()));

    vi.spyOn(handler, 'handle').mockRejectedValue(new Error('handler failed'));

    const response = await new NetlifyEdgeFunction({ handler }).handle(
      new Request(DOCS_URL),
      contextWith(next),
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(next).toHaveBeenCalledOnce();
  });

  it('calls next exactly once when a POST continuation rejects', async () => {
    const next = vi.fn(() => Promise.reject(new Error('origin unreachable')));

    const handling = functionWith(new FakeGateway(false)).handle(
      new Request(DOCS_URL, { method: 'POST', body: 'form=1' }),
      contextWith(next),
    );

    await expect(handling).rejects.toThrow('origin unreachable');
    expect(next).toHaveBeenCalledOnce();
  });

  it('passes a 304 from next() through unchanged, with no Link', async () => {
    const notModified = new Response(null, {
      status: 304,
      headers: { etag: '"v1"' },
    });

    const response = await functionWith(new FakeGateway(true)).handle(
      new Request(DOCS_URL, { headers: { 'if-none-match': '"v1"' } }),
      contextWith(() => Promise.resolve(notModified)),
    );

    expect(response).toBe(notModified);
    expect(response.headers.has('link')).toBe(false);
  });

  it('answers markdown privately, varying on Accept', async () => {
    const next = vi.fn(() => Promise.resolve(originPage()));

    const response = await functionWith(new FakeGateway(true)).handle(
      new Request(DOCS_URL, { headers: { accept: 'text/markdown' } }),
      contextWith(next),
    );

    expect(await response.text()).toBe(MARKDOWN);
    expect(response.headers.get('cache-control')).toBe('private, max-age=300');
    expect(response.headers.get('vary')).toBe('Accept');
    expect(next).not.toHaveBeenCalled();
  });
});

describe('telemetry', () => {
  it('flushes visits through context.waitUntil', async () => {
    const gateway = new FakeGateway(true);
    const waitUntil = vi.fn<(work: Promise<unknown>) => void>();

    await functionWith(gateway).handle(agentVisit(), {
      next: () => Promise.resolve(originPage()),
      waitUntil,
    });

    await Promise.all(waitUntil.mock.calls.map(([work]) => work));

    expect(gateway.paths).toContain(AGENT_VISITS_PATH);
  });
});

describe('client IP', () => {
  it('passes the context IP Netlify reads to the core', async () => {
    const handler = handlerWith(new FakeGateway(true));
    const handle = vi.spyOn(handler, 'handle');

    await new NetlifyEdgeFunction({ handler }).handle(new Request(DOCS_URL), {
      ...contextWith(() => Promise.resolve(originPage())),
      ip: '2a01:4f8::1',
    });

    expect(handle.mock.calls[0]?.[1].clientIp).toBe('2a01:4f8::1');
  });
});
