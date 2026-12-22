import { describe, expect, it } from 'vitest';
import { type DiscoveryFileEntry, type EdgeManifest } from '../src/contract.js';
import { type HeadTag, headHtmlOf } from '../src/index.js';
import { parseManifest } from '../src/web/gateway-input.js';
import { type FakeGateway } from './support/fake-gateway.js';
import {
  createHarness,
  type Harness,
  manifestFixture,
  MINUTE_MS,
  ORIGIN_HTML,
  servingGateway,
  settle,
  siteRequest,
  START_PATH,
} from './support/fixtures.js';

interface TaggedSite extends Harness {
  gateway: FakeGateway;
  visitPage: (path: string) => Promise<Response>;
  loadScript: (init?: RequestInit) => Promise<Response>;
  injected: (readonly HeadTag[])[];
}

const SCRIPT_PATH = '/.well-known/axgrade/webmcp.js';
const SCRIPT_ROUTE = '/v1/agent-surface/acme-shop/webmcp.js';
const SCRIPT_TYPE = 'text/javascript; charset=utf-8';
const SCRIPT = 'navigator.modelContext?.registerTool({});\n';
const OUTSIDE_PATH = '/checkout';
const TELEMETRY_ROUTE = '/v1/edge/agent-visits';
const SCRIPT_TAG: HeadTag = { src: SCRIPT_PATH };

const SCRIPT_FILE: DiscoveryFileEntry = {
  path: SCRIPT_PATH,
  url: `https://public.axgrade.test${SCRIPT_ROUTE}`,
  contentType: SCRIPT_TYPE,
};

const WEBMCP_MANIFEST = {
  ...manifestFixture({ files: [SCRIPT_FILE] }),
  webMcp: { scriptPath: SCRIPT_PATH },
};

function siteWith(
  manifest: EdgeManifest = WEBMCP_MANIFEST,
  scriptStatus = 404,
): TaggedSite {
  const gateway = servingGateway(manifest);
  const harness = createHarness(gateway);
  const injected: (readonly HeadTag[])[] = [];

  gateway.answerWith(SCRIPT_ROUTE, () => Promise.resolve(new Response(SCRIPT)));

  return {
    ...harness,
    gateway,
    injected,
    visitPage: (path) =>
      harness.handler.handle(siteRequest(path), {
        ...harness.context,
        injectHead: (response, head) => {
          injected.push(head);

          return response;
        },
      }),
    loadScript: (init) =>
      harness.handler.handle(siteRequest(SCRIPT_PATH, init), {
        ...harness.context,
        next: () =>
          Promise.resolve(new Response(ORIGIN_HTML, { status: scriptStatus })),
      }),
  };
}

function parsed(changes: Record<string, unknown>) {
  return parseManifest(JSON.stringify({ ...WEBMCP_MANIFEST, ...changes }));
}

describe('webMcp in the manifest', () => {
  it('is on with the contract path and its file', () => {
    const manifest = parsed({});

    expect(manifest?.files).toEqual([SCRIPT_FILE]);
  });

  it.each([
    undefined,
    null,
    true,
    SCRIPT_PATH,
    {},
    { scriptPath: 1 },
    { scriptPath: 'https://evil.example/.well-known/axgrade/webmcp.js' },
    { scriptPath: '//evil.example/.well-known/axgrade/webmcp.js' },
    { scriptPath: '/.well-known/axgrade/../evil.js' },
    { scriptPath: `${SCRIPT_PATH}?v=2` },
    { scriptPath: '/llms.txt' },
  ])('is off, keeping the rest of the manifest, for %j', (webMcp) => {
    const manifest = parsed({ webMcp });

    expect(manifest?.files).toEqual([]);
    expect(manifest?.generationId).toBe(WEBMCP_MANIFEST.generationId);
  });

  it.each([
    { url: 'http://public.axgrade.test/webmcp.js' },
    { contentType: 'text/html; charset=utf-8' },
    { contentType: 'text/plain; charset=utf-8' },
    { contentType: `${SCRIPT_TYPE}\r\nSet-Cookie: a=b` },
  ])('is off when its file entry has %j', (changes) => {
    const files = [{ ...SCRIPT_FILE, ...changes }];

    expect(parsed({ files })?.files).toEqual([]);
  });

  it('never takes JavaScript at another path', () => {
    const files = [{ ...SCRIPT_FILE, path: '/.well-known/other.js' }];

    expect(parsed({ files })?.files).toEqual([]);
  });
});

describe('WebMCP tag', () => {
  it('goes to a page approved by its prefix', async () => {
    const site = siteWith();

    await site.visitPage(START_PATH);

    expect(site.injected).toEqual([[SCRIPT_TAG]] satisfies HeadTag[][]);
  });

  it.each([OUTSIDE_PATH, '/'])(
    'leaves %s, which is not approved, as the origin sent it',
    async (path) => {
      const site = siteWith();

      const response = await site.visitPage(path);

      expect(site.injected).toEqual([]);
      expect(response.headers.get('vary')).toBeNull();
      expect(await response.text()).toBe(ORIGIN_HTML);
    },
  );

  it('is absent with a manifest that has no webMcp', async () => {
    const site = siteWith(manifestFixture({ files: [SCRIPT_FILE] }));

    await site.visitPage(START_PATH);

    expect(site.injected).toEqual([]);
  });

  it('stops once the origin is known to answer the path itself', async () => {
    const site = siteWith(WEBMCP_MANIFEST, 200);

    const script = await site.loadScript();

    await site.visitPage(START_PATH);

    expect(await script.text()).toBe(ORIGIN_HTML);
    expect(site.injected).toEqual([]);
  });

  it('is written external and deferred', () => {
    expect(headHtmlOf([SCRIPT_TAG])).toBe(
      '<script src="/.well-known/axgrade/webmcp.js" defer></script>',
    );
  });
});

describe('WebMCP script', () => {
  it('is served unchanged with its type, an ETag and a browser cache', async () => {
    const response = await siteWith().loadScript();

    expect(await response.text()).toBe(SCRIPT);
    expect(response.headers.get('content-type')).toBe(SCRIPT_TYPE);
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    expect(response.headers.get('etag')).toMatch(/^"[\da-f]{64}"$/);
  });

  it('answers 304 without a body to the ETag it sent', async () => {
    const site = siteWith();
    const first = await site.loadScript();
    const etag = String(first.headers.get('etag'));

    const again = await site.loadScript({
      headers: { 'if-none-match': `W/${etag}` },
    });

    expect(again.status).toBe(304);
    expect(again.headers.get('etag')).toBe(etag);
    expect(await again.text()).toBe('');
  });

  it('is downloaded once for many page views and never counted as an agent visit', async () => {
    const site = siteWith();

    await site.loadScript();
    await site.loadScript();
    await site.loadScript();
    site.clock.advance(MINUTE_MS);
    await settle(site);

    expect(site.gateway.callsTo(SCRIPT_ROUTE)).toBe(1);
    expect(site.gateway.callsTo(TELEMETRY_ROUTE)).toBe(0);
  });

  it.each(['down', 'slow', 'error'])(
    "answers the origin's 404 when the script's host is %s",
    async (fault) => {
      const site = siteWith();

      await site.visitPage(START_PATH);

      if (fault === 'slow') {
        site.gateway.answerSlowly(SCRIPT_ROUTE);
      } else {
        site.gateway.answerWith(SCRIPT_ROUTE, () =>
          fault === 'down'
            ? Promise.reject(new TypeError('fetch failed'))
            : Promise.resolve(new Response('no', { status: 500 })),
        );
      }

      const response = await site.loadScript();

      expect(response.status).toBe(404);
      expect(await response.text()).toBe(ORIGIN_HTML);
    },
  );
});
