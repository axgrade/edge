import { NextRequest } from 'next/server.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { siteRequest } from '../src/site-request.js';
import {
  APPROVED_PATH,
  hostWith,
  MARKDOWN,
  SITE_HOST,
  visit,
} from './support/fixtures.js';

// Constraint: `next start` builds request.url from its own listening hostname, not from the visitor's Host.
const NEXT_START_URL = `http://localhost:3000${APPROVED_PATH}`;
const MARKDOWN_ACCEPT = 'text/markdown, text/html;q=0.5';
const OTHER_HOST = 'other.example';

const nextStart = (headers: Record<string, string>): Request =>
  new Request(NEXT_START_URL, { headers });

const siteUrlOf = (
  request: Request,
  hosts: readonly string[] = [],
): string | undefined => siteRequest(request, hosts)?.url;

describe('site host on next start', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('takes the host from the Host header, not from the listening hostname', () => {
    expect(siteUrlOf(nextStart({ host: SITE_HOST }))).toBe(
      `http://${SITE_HOST}${APPROVED_PATH}`,
    );
  });

  it('keeps the port of the Host header', () => {
    expect(siteUrlOf(nextStart({ host: '127.0.0.1:8787' }))).toBe(
      `http://127.0.0.1:8787${APPROVED_PATH}`,
    );
  });

  it('ignores X-Forwarded-Host and X-Forwarded-Proto without hosts', () => {
    const request = nextStart({
      host: SITE_HOST,
      'x-forwarded-host': 'attacker.example',
      'x-forwarded-proto': 'https',
    });

    expect(siteUrlOf(request)).toBe(`http://${SITE_HOST}${APPROVED_PATH}`);
  });

  it('takes X-Forwarded-Host and X-Forwarded-Proto when the host is one of hosts', () => {
    const request = nextStart({
      host: 'localhost:3000',
      'x-forwarded-host': 'Shop.Example.Test, proxy.internal',
      'x-forwarded-proto': 'https, http',
    });

    expect(siteUrlOf(request, [SITE_HOST])).toBe(
      `https://${SITE_HOST}${APPROVED_PATH}`,
    );
  });

  it('ignores a forwarded host outside hosts and refuses a Host outside hosts', () => {
    const request = nextStart({
      host: 'random.example',
      'x-forwarded-host': 'attacker.example',
    });

    expect(siteUrlOf(request, [SITE_HOST])).toBeUndefined();
  });

  it.each(['user@attacker.example', 'attacker.example/x', 'a b', ''])(
    'refuses a malformed Host %j',
    (host) => {
      expect(siteUrlOf(nextStart({ host }))).toBeUndefined();
    },
  );

  it('keeps the chosen host for a path that starts with two slashes', () => {
    const request = new Request('http://localhost:3000//attacker.example/x', {
      headers: { host: SITE_HOST },
    });

    expect(siteUrlOf(request)).toBe(`http://${SITE_HOST}//attacker.example/x`);
  });

  it('returns the request itself when its URL already carries the site host', () => {
    const request = new Request(`https://${SITE_HOST}${APPROVED_PATH}`, {
      headers: { host: SITE_HOST },
    });

    expect(siteRequest(request, [])).toBe(request);
  });

  it('keeps request.url on Vercel, which builds it from the real host', () => {
    vi.stubEnv('VERCEL', '1');

    const request = new Request(`https://${SITE_HOST}${APPROVED_PATH}`, {
      headers: { host: OTHER_HOST, 'x-forwarded-host': OTHER_HOST },
    });

    expect(siteRequest(request, [])).toBe(request);
    expect(siteRequest(request, [OTHER_HOST])).toBeUndefined();
  });
});

describe('site host through the middleware', () => {
  it('answers markdown for the Host header when request.url says localhost', async () => {
    const request = new NextRequest(NEXT_START_URL, {
      headers: { host: SITE_HOST, accept: MARKDOWN_ACCEPT },
    });

    const { event } = visit(APPROVED_PATH, { headers: {} });

    const response = await hostWith().handle(request, event);

    expect(await response.text()).toBe(MARKDOWN);

    expect(response.headers.get('link')).toContain(
      `<http://${SITE_HOST}${APPROVED_PATH}>; rel="canonical"`,
    );
  });

  it('passes a host outside hosts through to the route', async () => {
    const { request, event } = visit(APPROVED_PATH, {
      headers: { host: 'random.example', accept: MARKDOWN_ACCEPT },
    });

    const response = await hostWith({ hosts: [SITE_HOST] }).handle(
      request,
      event,
    );

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('content-type')).toBeNull();
  });
});
