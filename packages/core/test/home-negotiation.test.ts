import { describe, expect, it } from 'vitest';
import { type EdgeManifest } from '../src/index.js';
import {
  createHarness,
  manifestFixture,
  MARKDOWN,
  ORIGIN_HTML,
  servingGateway,
  siteRequest,
} from './support/fixtures.js';

const PUBLIC_BASE = 'https://public.axgrade.test/v1/agent-surface/acme-shop';
const HOME_MARKDOWN = '# Acme shop\n\nEverything agents need.\n';
const MARKDOWN_TYPE = 'text/markdown; charset=utf-8';

const BROWSER_ACCEPT =
  'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

const ALTERNATE = '</index.md>; rel="alternate"; type="text/markdown"';

function fileAt(path: string, contentType = 'text/plain; charset=utf-8') {
  return { path, url: `${PUBLIC_BASE}${path}`, contentType };
}

const HOME_FILES = [
  fileAt('/index.md', MARKDOWN_TYPE),
  fileAt('/sitemap.xml', 'application/xml; charset=utf-8'),
  fileAt('/.well-known/ard.json', 'application/json; charset=utf-8'),
  fileAt('/llms.txt'),
];

function homeHarness(overrides: Partial<EdgeManifest> = {}) {
  const gateway = servingGateway(
    manifestFixture({ files: HOME_FILES, ...overrides }),
  );

  gateway.answerWith('/v1/agent-surface/acme-shop/index.md', () =>
    Promise.resolve(new Response(HOME_MARKDOWN)),
  );

  return createHarness(gateway);
}

function home(accept: string, method = 'GET'): Request {
  return siteRequest('/', { method, headers: { accept } });
}

describe('the home page', () => {
  it('answers markdown from /index.md, private and with Vary: Accept, when Accept prefers it', async () => {
    const harness = homeHarness();

    const response = await harness.serve(home('text/markdown'));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(MARKDOWN_TYPE);
    expect(response.headers.get('cache-control')).toBe('private, max-age=300');
    expect(response.headers.get('vary')).toBe('Accept');
    expect(await response.text()).toBe(HOME_MARKDOWN);
    expect(harness.origin.requests).toEqual([]);
  });

  it.each([
    BROWSER_ACCEPT,
    'text/markdown;q=0.5, text/html',
    'text/html, text/markdown',
    '',
  ])('serves the html home to Accept %j', async (accept) => {
    const response = await homeHarness().serve(home(accept));

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('adds Link headers only for the discovery files the manifest serves, and Vary: Accept', async () => {
    const response = await homeHarness().serve(home(BROWSER_ACCEPT));

    expect(response.headers.get('link')).toBe(
      [
        ALTERNATE,
        '</sitemap.xml>; rel="sitemap"',
        '</.well-known/ard.json>; rel="ard"',
      ].join(', '),
    );

    expect(response.headers.get('vary')).toBe('Accept');
  });

  it('links the markdown alternate once when the home is also an approved page', async () => {
    const harness = homeHarness({ approvedPrefixes: ['/'] });

    const response = await harness.serve(home(BROWSER_ACCEPT));

    expect(response.headers.get('link')?.split(ALTERNATE)).toHaveLength(2);
  });

  it('keeps a home the manifest says nothing about untouched', async () => {
    const harness = createHarness(servingGateway(manifestFixture()));

    const response = await harness.serve(home(BROWSER_ACCEPT));

    expect(response.headers.get('link')).toBeNull();
    expect(response.headers.get('vary')).toBeNull();
  });

  it('serves the approved home representation when /index.md is not listed', async () => {
    const harness = createHarness(
      servingGateway(manifestFixture({ approvedPrefixes: ['/'] })),
    );

    const response = await harness.serve(home('text/markdown'));

    expect(await response.text()).toBe(MARKDOWN);
    expect(response.headers.get('vary')).toBe('Accept');
  });

  it('adds Vary: Accept to the html of an approved page', async () => {
    const harness = createHarness(servingGateway(manifestFixture()));

    const response = await harness.serve(
      siteRequest('/docs/start', { headers: { accept: BROWSER_ACCEPT } }),
    );

    expect(response.headers.get('vary')).toBe('Accept');
  });
});
