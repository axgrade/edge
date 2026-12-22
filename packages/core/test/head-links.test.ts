import { describe, expect, it } from 'vitest';
import { HeadLinkRelation } from '../src/enums/head-link-relation.enum.js';
import { headHtmlOf, type HeadLink, type HeadTag } from '../src/index.js';
import { sha256Hex } from '../src/web/request-path.js';
import {
  createHarness,
  manifestFixture,
  ORIGIN_HTML,
  servingGateway,
  siteRequest,
  START_PATH,
} from './support/fixtures.js';

interface HeadCapture {
  serve: (request: Request) => Promise<Response>;
  injected: (readonly HeadTag[])[];
}

interface OriginPage {
  status?: number;
  contentType?: string;
  cacheControl?: string;
}

const PUBLIC_BASE = 'https://public.axgrade.test/v1/agent-surface/acme-shop';
const UNLISTED_PATH = '/docs/unlisted';
const OUTSIDE_PATH = '/checkout';
const LLMS_TYPE = 'text/plain; charset=utf-8';
const CARD_TYPE = 'application/json; charset=utf-8';
const MARKDOWN_TYPE = 'text/markdown; charset=utf-8';
const HTML_TYPE = 'text/html; charset=utf-8';
const MARKDOWN_MEDIA = 'text/markdown';

const FILES = [
  { path: '/llms.txt', url: `${PUBLIC_BASE}/llms.txt`, contentType: LLMS_TYPE },
  {
    path: '/.well-known/mcp/server-card.json',
    url: `${PUBLIC_BASE}/server-card.json`,
    contentType: CARD_TYPE,
  },
];

const SITE_HEAD: HeadLink[] = [
  { rel: HeadLinkRelation.DescribedBy, type: LLMS_TYPE, href: '/llms.txt' },
  {
    rel: HeadLinkRelation.Mcp,
    type: CARD_TYPE,
    href: '/.well-known/mcp/server-card.json',
  },
];

async function headHarness(
  files = FILES,
  page: OriginPage = {},
): Promise<HeadCapture> {
  const manifest = manifestFixture({
    pathHashes: [await sha256Hex(START_PATH)],
    files,
  });

  const harness = createHarness(servingGateway(manifest));
  const injected: (readonly HeadTag[])[] = [];

  const headers = new Headers({
    'content-type': page.contentType ?? HTML_TYPE,
  });

  if (page.cacheControl !== undefined) {
    headers.set('cache-control', page.cacheControl);
  }

  return {
    injected,
    serve: (request) =>
      harness.handler.handle(request, {
        next: () =>
          Promise.resolve(
            new Response(ORIGIN_HTML, { status: page.status ?? 200, headers }),
          ),
        injectHead: (response, head) => {
          injected.push(head);

          return response;
        },
      }),
  };
}

describe('<head> links of an html page', () => {
  it('hands the host the markdown twin, llms.txt and the MCP server card for a page listed in pathHashes', async () => {
    const capture = await headHarness();

    await capture.serve(siteRequest(START_PATH));

    expect(capture.injected).toEqual([
      [
        {
          rel: HeadLinkRelation.Alternate,
          type: MARKDOWN_MEDIA,
          href: `${START_PATH}.md`,
        },
        ...SITE_HEAD,
      ],
    ] satisfies HeadLink[][]);
  });

  it('names only the discovery files the manifest serves', async () => {
    const capture = await headHarness([]);

    await capture.serve(siteRequest(START_PATH));

    expect(capture.injected).toEqual([
      [
        {
          rel: HeadLinkRelation.Alternate,
          type: MARKDOWN_MEDIA,
          href: `${START_PATH}.md`,
        },
      ],
    ] satisfies HeadLink[][]);
  });

  it('announces the home through the manifest /index.md file', async () => {
    const capture = await headHarness([
      ...FILES,
      {
        path: '/index.md',
        url: `${PUBLIC_BASE}/index.md`,
        contentType: MARKDOWN_TYPE,
      },
    ]);

    await capture.serve(siteRequest('/'));

    expect(capture.injected).toEqual([
      [
        {
          rel: HeadLinkRelation.Alternate,
          type: MARKDOWN_MEDIA,
          href: '/index.md',
        },
        ...SITE_HEAD,
      ],
    ] satisfies HeadLink[][]);
  });

  it.each([UNLISTED_PATH, OUTSIDE_PATH, '/'])(
    'adds nothing to %s, which has no announced markdown twin',
    async (path) => {
      const capture = await headHarness();

      const response = await capture.serve(siteRequest(path));

      expect(capture.injected).toEqual([]);
      expect(await response.text()).toBe(ORIGIN_HTML);
    },
  );

  it.each<OriginPage>([
    { contentType: 'application/json' },
    { status: 404 },
    { status: 500 },
    { cacheControl: 'public, no-transform' },
    { cacheControl: 'No-Transform' },
  ])('leaves the origin answer %j untouched', async (page) => {
    const capture = await headHarness(FILES, page);

    await capture.serve(siteRequest(START_PATH));

    expect(capture.injected).toEqual([]);
  });

  it('adds nothing when the visitor asks for markdown', async () => {
    const capture = await headHarness();

    await capture.serve(
      siteRequest(START_PATH, { headers: { accept: MARKDOWN_MEDIA } }),
    );

    expect(capture.injected).toEqual([]);
  });
});

describe('headHtmlOf', () => {
  it('writes one <link> per head link, escaping its attribute values', () => {
    expect(
      headHtmlOf([
        {
          rel: HeadLinkRelation.Alternate,
          type: MARKDOWN_MEDIA,
          href: '/a&b"<x>.md',
        },
        ...SITE_HEAD,
      ]),
    ).toBe(
      '<link rel="alternate" type="text/markdown" href="/a&#38;b&#34;&#60;x&#62;.md">' +
        '<link rel="describedby" type="text/plain; charset=utf-8" href="/llms.txt">' +
        '<link rel="mcp" type="application/json; charset=utf-8" href="/.well-known/mcp/server-card.json">',
    );
  });
});
