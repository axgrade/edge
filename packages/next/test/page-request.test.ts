import { NextRequest } from 'next/server.js';
import { describe, expect, it } from 'vitest';
import { isPageText, pageRequestOf } from '../src/page-request.js';
import { SITE } from './support/fixtures.js';

const TWIN = '/account.md';
const GENERATION = { 'x-axgrade-generation': 'generation-1' };

function pageOf(path: string, nextConfig = {}): NextRequest | undefined {
  return pageRequestOf(new NextRequest(new URL(path, SITE), { nextConfig }));
}

function isText(path: string, headers = {}): boolean {
  return isPageText(
    new Request(new URL(path, SITE)),
    new Response('text', { headers }),
  );
}

describe('the page a .md twin stands for', () => {
  it.each([
    [TWIN, '/account'],
    ['/account.md/', '/account'],
    ['/a/b.md?x=1', '/a/b?x=1'],
    ['/index.md', '/'],
    ['/a/index.md', '/a/index'],
  ])('of %s is %s', (twin, page) => {
    expect(pageOf(twin)?.url).toBe(SITE + page);
  });

  it.each(['/account', '/', '/.md', '/a.mdx'])('is none for %s', (path) => {
    expect(pageOf(path)).toBeUndefined();
  });

  it('has the URL the site gives the page', () => {
    const i18n = { defaultLocale: 'en', locales: ['en', 'pt'] };

    expect(pageOf(TWIN, { trailingSlash: true })?.nextUrl.pathname).toBe(
      '/account/',
    );

    expect(
      pageOf('/shop/account.md', { basePath: '/shop', trailingSlash: true })
        ?.nextUrl,
    ).toMatchObject({ basePath: '/shop', pathname: '/account/' });

    expect(pageOf('/pt/account.md', { i18n })?.nextUrl).toMatchObject({
      locale: 'pt',
      pathname: '/account',
    });
  });
});

describe('the text of a page', () => {
  it('is any markdown but a discovery file', () => {
    expect(isText(TWIN)).toBe(true);
    expect(isText('/index.md')).toBe(true);
    expect(isText('/agents.md', GENERATION)).toBe(true);
    expect(isText('/agents.md')).toBe(false);
  });
});
