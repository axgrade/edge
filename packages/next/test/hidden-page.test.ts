import { type NextMiddleware, NextRequest, NextResponse } from 'next/server.js';
import { describe, expect, it, vi } from 'vitest';
import { AxgradeMiddleware } from '../src/axgrade-middleware.js';
import { letsThrough } from '../src/same-page.js';
import {
  ALTERNATE_LINK,
  APPROVED_PATH,
  hostWith,
  htmlVisit,
  MARKDOWN,
  markdownVisit,
  OUTSIDE_PATH,
  SITE,
  testEdge,
  visit,
  WEBMCP_MANIFEST,
} from './support/fixtures.js';

interface SiteConfig {
  basePath?: string;
  i18n?: typeof I18N;
}

interface Rewrite {
  asked: string;
  target: string;
  nextConfig?: SiteConfig;
}

const I18N = { defaultLocale: 'en', locales: ['en', 'pt'] };
const IN_SHOP = { basePath: '/shop' };
const TWIN_PATH = `${APPROVED_PATH}.md`;
const SIGNED_OUT = 401;

const rewriteTo =
  (target: string): NextMiddleware =>
  () =>
    NextResponse.rewrite(new URL(target, SITE));

const twinVisit = () =>
  visit(TWIN_PATH, { headers: { accept: '*/*', cookie: 'session=1' } });

async function answerOf(
  middleware: NextMiddleware,
  { request, event } = twinVisit(),
): Promise<Response> {
  return hostWith({ middleware }).handle(request, event);
}

function isShown({ asked, target, nextConfig = {} }: Rewrite): boolean {
  const request = new NextRequest(new URL(asked, SITE), { nextConfig });

  const answer = new Response(null, {
    headers: { 'x-middleware-rewrite': target },
  });

  return letsThrough(request, answer);
}

function closing(path: string): NextMiddleware {
  return ({ nextUrl }) =>
    nextUrl.pathname === path
      ? new Response('sign in', { status: SIGNED_OUT })
      : NextResponse.next();
}

describe('a page the customer middleware hides with a rewrite', () => {
  it.each([
    ['asked as markdown', markdownVisit],
    ['asked by its .md twin', twinVisit],
    ['asked as html', htmlVisit],
  ])('gets the answer of the middleware, untouched, %s', async (_, visitOf) => {
    const denied = NextResponse.rewrite(new URL('/denied', SITE));

    const response = await answerOf(() => denied, visitOf(APPROVED_PATH));

    expect(response).toBe(denied);
    expect(response.headers.get('link')).toBeNull();
  });

  it('stays hidden when the middleware changes request.nextUrl itself', async () => {
    const response = await answerOf(
      ({ nextUrl }) =>
        NextResponse.rewrite(Object.assign(nextUrl, { pathname: '/denied' })),
      markdownVisit(APPROVED_PATH),
    );

    expect(await response.text()).not.toContain(MARKDOWN);
  });

  it('keeps the text of a page shown in a language', async () => {
    const middleware = rewriteTo(`/pt${APPROVED_PATH}`);

    const html = await answerOf(middleware, htmlVisit(APPROVED_PATH));
    const markdown = await answerOf(middleware, markdownVisit(APPROVED_PATH));

    expect(html.headers.get('link')).toBe(ALTERNATE_LINK);
    expect(await markdown.text()).toBe(MARKDOWN);
  });
});

describe('a rewrite shows the page that was asked for', () => {
  it.each([
    ['/about', `${SITE}/about?from=1`],
    ['/about', `${SITE}/pt/about/`],
    ['/a/b', '/_sites/x/a/b'],
    ['/about.md', '/pt/about.md'],
    ['/about.md', '/pt/about'],
    ['/index.md', '/pt/index.md'],
    ['/', '/'],
    ['/', '/pt'],
    ['/', '/pt-BR'],
    ['/', '/es-419'],
  ])('%s at %s', (asked, target) => {
    expect(isShown({ asked, target })).toBe(true);
  });

  it.each([
    ['/about', '/denied'],
    ['/about', '/'],
    ['/about', '/pt-about'],
    ['/about', '/about/denied'],
    ['/a/b', '/b'],
    ['/about', '/login?next=/about'],
    ['/about', 'http://['],
    ['/', '/denied'],
    ['/', '/pt/denied'],
    ['/', '/_sites/x'],
  ])('but not %s at %s', (asked, target) => {
    expect(isShown({ asked, target })).toBe(false);
  });

  it.each([
    { asked: '/pt/about', target: '/pt/about', nextConfig: { i18n: I18N } },
    { asked: '/shop/a', target: '/shop/pt/a', nextConfig: IN_SHOP },
  ])('$asked at $target, without the prefix of the site', (rewrite) => {
    expect(isShown(rewrite)).toBe(true);
  });

  it.each([
    { asked: '/pt/about', target: '/pt/denied', nextConfig: { i18n: I18N } },
    { asked: '/shop/a', target: '/shop/denied', nextConfig: IN_SHOP },
  ])('but not $asked at $target, without the prefix of the site', (rewrite) => {
    expect(isShown(rewrite)).toBe(false);
  });
});

const homeGateway: typeof fetch = (input) =>
  Promise.resolve(
    new Request(input).url.includes('/v1/edge/manifest')
      ? Response.json({
          ...WEBMCP_MANIFEST,
          files: [
            {
              path: '/index.md',
              url: 'https://public.axgrade.test/index.md',
              contentType: 'text/markdown; charset=utf-8',
            },
          ],
        })
      : new Response(MARKDOWN),
  );

function homeAnswer(middleware: NextMiddleware): Promise<Response> {
  const { request, event } = visit('/index.md', { headers: {} });

  return new AxgradeMiddleware({
    edge: testEdge(Date, homeGateway),
    middleware,
    hosts: [],
    fetchOrigin: () => Promise.resolve(new Response(null, { status: 404 })),
  }).handle(request, event);
}

describe('/index.md, the text of the home', () => {
  it('goes out when the middleware lets the home through', async () => {
    const response = await homeAnswer(() => NextResponse.next());

    expect(await response.text()).toBe(MARKDOWN);
  });

  it('gets the answer of a closed home', async () => {
    expect((await homeAnswer(closing('/'))).status).toBe(SIGNED_OUT);
  });
});

describe('a .md twin of a page the customer middleware closes by its exact path', () => {
  it('gets the answer the page gets', async () => {
    const response = await answerOf(closing(APPROVED_PATH));

    expect(response.status).toBe(SIGNED_OUT);
    expect(await response.text()).toBe('sign in');
  });

  it('is also closed by a rewrite of the page alone', async () => {
    const response = await answerOf(({ nextUrl }) =>
      nextUrl.pathname === APPROVED_PATH
        ? NextResponse.rewrite(new URL('/denied', SITE))
        : NextResponse.next(),
    );

    expect(response.headers.get('x-middleware-rewrite')).toBe(`${SITE}/denied`);
  });

  it('asks for the page with the headers and cookies of the visitor', async () => {
    const seen: (string | null | undefined)[][] = [];

    const response = await answerOf(({ url, nextUrl, headers, cookies }) => {
      seen.push([
        url,
        nextUrl.pathname,
        headers.get('accept'),
        cookies.get('session')?.value,
      ]);

      return NextResponse.next();
    });

    expect(await response.text()).toBe(MARKDOWN);

    expect(seen).toEqual([
      [SITE + TWIN_PATH, TWIN_PATH, '*/*', '1'],
      [SITE + APPROVED_PATH, APPROVED_PATH, '*/*', '1'],
    ]);
  });

  it('is not delivered when the middleware fails on the page', async () => {
    const response = await answerOf(({ nextUrl }) => {
      if (nextUrl.pathname === APPROVED_PATH) {
        throw new Error('customer middleware failed');
      }

      return NextResponse.next();
    });

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.body).toBeNull();
  });

  it.each([
    ['a twin with no text', visit(`${OUTSIDE_PATH}.md`, { headers: {} })],
    ['a page asked as markdown', markdownVisit(APPROVED_PATH)],
    ['a page asked as html', htmlVisit(APPROVED_PATH)],
  ])('asks the middleware once for %s', async (_, call) => {
    const middleware = vi.fn(() => NextResponse.next());

    await answerOf(middleware, call);

    expect(middleware).toHaveBeenCalledTimes(1);
  });
});
