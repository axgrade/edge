import {
  type HeadLink,
  HeadLinkRelation,
  type HeadTag,
} from '@axgrade/edge-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeadReader } from '../src/head-reader.js';
import { AxgradeHead } from '../src/index.js';
import {
  APPROVED_PATH,
  gatewayFetch,
  KEY,
  OUTSIDE_PATH,
  testEdge,
  WEBMCP_PATH,
  webMcpGatewayFetch,
} from './support/fixtures.js';

interface ScriptProps {
  src: string;
  defer: boolean;
  nonce: string;
}

const TWIN_LINK: HeadLink = {
  rel: HeadLinkRelation.Alternate,
  type: 'text/markdown',
  href: `${APPROVED_PATH}.md`,
};

describe('head links read by AxgradeHead', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('reads the markdown twin of a page listed in pathHashes', async () => {
    const reader = new HeadReader({ edge: testEdge() });

    expect(await reader.tagsFor(APPROVED_PATH)).toEqual([
      TWIN_LINK,
    ] satisfies HeadLink[]);
  });

  it.each([OUTSIDE_PATH, '/docs/unlisted', `//evil.test${APPROVED_PATH}`])(
    'reads nothing for %s',
    async (path) => {
      const reader = new HeadReader({ edge: testEdge() });

      expect(await reader.tagsFor(path)).toEqual([]);
    },
  );

  it('reads nothing without an edge key', async () => {
    const reader = new HeadReader({ edge: undefined });

    expect(await reader.tagsFor(APPROVED_PATH)).toEqual([]);
  });

  it('renders one <link> element per head link, with the edge key from the environment', async () => {
    vi.stubEnv('AXGRADE_EDGE_KEY', KEY);
    vi.stubGlobal('fetch', gatewayFetch);

    const elements = await AxgradeHead({ path: APPROVED_PATH });

    expect(elements.map(({ props }) => props)).toEqual([
      { ...TWIN_LINK },
    ] satisfies HeadLink[]);

    expect(elements.map(({ type }) => type)).toEqual(['link']);
  });

  it('reads the WebMCP script for a page approved only by its prefix', async () => {
    const reader = new HeadReader({ edge: testEdge(Date, webMcpGatewayFetch) });

    expect(await reader.tagsFor('/docs/unlisted')).toEqual([
      { src: WEBMCP_PATH },
    ] satisfies HeadTag[]);
  });

  it.each([OUTSIDE_PATH, '/'])(
    'reads no WebMCP script for %s, even from a layout, as it is not approved',
    async (path) => {
      const reader = new HeadReader({
        edge: testEdge(Date, webMcpGatewayFetch),
      });

      expect(await reader.tagsFor(path)).toEqual([]);
    },
  );
});

describe('first render of a process', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.resetModules();
  });

  it.each([
    { delayMs: 1000, tags: [{ ...TWIN_LINK }] },
    { delayMs: 1800, tags: [] },
  ])(
    'reads $tags.length tags when the manifest takes $delayMs ms',
    async ({ delayMs, tags }) => {
      vi.useFakeTimers();
      vi.stubEnv('AXGRADE_EDGE_KEY', KEY);

      vi.stubGlobal('fetch', (async (input, init) => {
        await new Promise((resolve) => {
          setTimeout(resolve, delayMs);
        });

        return gatewayFetch(input, init);
      }) satisfies typeof fetch);

      // Order: the component keeps one reader per process, so a fresh module starts without a manifest.
      vi.resetModules();

      const fresh = await import('../src/index.js');
      const rendering = fresh.AxgradeHead({ path: APPROVED_PATH });

      await vi.advanceTimersByTimeAsync(delayMs);

      expect((await rendering).map(({ props }) => props)).toEqual(tags);
    },
  );
});

describe('WebMCP script rendered by AxgradeHead', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('renders one deferred same-origin <script>, with the nonce the page passes', async () => {
    vi.stubEnv('AXGRADE_EDGE_KEY', KEY);
    vi.stubGlobal('fetch', webMcpGatewayFetch);
    // Order: the component keeps one reader per process, so a fresh module reads this manifest.
    vi.resetModules();

    const fresh = await import('../src/index.js');

    const elements = await fresh.AxgradeHead({
      path: APPROVED_PATH,
      nonce: 'abc',
    });

    expect(elements.map(({ type }) => type)).toEqual(['link', 'script']);

    expect(elements.at(-1)?.props).toEqual({
      src: WEBMCP_PATH,
      defer: true,
      nonce: 'abc',
    } satisfies ScriptProps);
  });
});
