import { type HeadLink, HeadLinkRelation } from '@axgrade/edge-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeadReader } from '../src/head-reader.js';
import { AxgradeHead } from '../src/index.js';
import {
  APPROVED_PATH,
  gatewayFetch,
  KEY,
  OUTSIDE_PATH,
  testEdge,
} from './support/fixtures.js';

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

    expect(await reader.linksFor(APPROVED_PATH)).toEqual([
      TWIN_LINK,
    ] satisfies HeadLink[]);
  });

  it.each([OUTSIDE_PATH, '/docs/unlisted', `//evil.test${APPROVED_PATH}`])(
    'reads nothing for %s',
    async (path) => {
      const reader = new HeadReader({ edge: testEdge() });

      expect(await reader.linksFor(path)).toEqual([]);
    },
  );

  it('reads nothing without an edge key', async () => {
    const reader = new HeadReader({ edge: undefined });

    expect(await reader.linksFor(APPROVED_PATH)).toEqual([]);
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
});
