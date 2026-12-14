import { NextResponse } from 'next/server.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withAxgrade } from '../src/index.js';
import {
  ALTERNATE_LINK,
  APPROVED_PATH,
  KEY,
  hostWith,
  htmlVisit,
  MARKDOWN,
  markdownVisit,
  OUTSIDE_PATH,
  SITE,
  visit,
} from './support/fixtures.js';
import { TestClock } from './support/test-clock.js';

const CUSTOMER_HEADER = 'x-customer';
const MIDDLEWARE_NEXT = 'x-middleware-next';
const ONE_MINUTE_MS = 60_000;
const LINK = 'link';
const CONTENT_TYPE = 'content-type';
const LOCALIZED_PATH = '/en/docs/guide';

const customerNext = (): NextResponse =>
  NextResponse.next({ headers: { [CUSTOMER_HEADER]: 'kept' } });

describe('composition with the customer middleware', () => {
  it('calls the customer middleware with the request and event and returns its answer', async () => {
    const customer = vi.fn(customerNext);
    const { request, event } = htmlVisit(OUTSIDE_PATH);

    const response = await hostWith({ middleware: customer }).handle(
      request,
      event,
    );

    expect(customer).toHaveBeenCalledWith(request, event);
    expect(response.headers.get(CUSTOMER_HEADER)).toBe('kept');
    expect(response.headers.get(MIDDLEWARE_NEXT)).toBe('1');
  });

  it('returns a customer redirect unchanged on an approved path', async () => {
    const redirect = NextResponse.redirect('https://shop.example.test/login');
    const { request, event } = htmlVisit(APPROVED_PATH);

    const response = await hostWith({ middleware: () => redirect }).handle(
      request,
      event,
    );

    expect(response).toBe(redirect);
    expect(response.headers.get(LINK)).toBeNull();
  });

  it('continues to the route with NextResponse.next() without a customer middleware', async () => {
    const { request, event } = htmlVisit(OUTSIDE_PATH);

    const response = await hostWith().handle(request, event);

    expect(response.headers.get(MIDDLEWARE_NEXT)).toBe('1');
  });
});

describe('pass-through', () => {
  it('passes a POST on an approved path through with no header added', async () => {
    const { request, event } = visit(APPROVED_PATH, {
      method: 'POST',
      headers: { accept: 'text/markdown' },
    });

    const response = await hostWith({ middleware: customerNext }).handle(
      request,
      event,
    );

    expect([...response.headers.keys()].sort()).toEqual([
      CUSTOMER_HEADER,
      MIDDLEWARE_NEXT,
    ]);
  });

  it('passes a GET outside the manifest through with no content type', async () => {
    const { request, event } = markdownVisit(OUTSIDE_PATH);

    const response = await hostWith().handle(request, event);

    expect(response.headers.get(CONTENT_TYPE)).toBeNull();
    expect(response.headers.get(LINK)).toBeNull();
  });
});

describe('HTML of an approved path', () => {
  it('adds only the Link alternate header and lets the route render the body', async () => {
    const { request, event } = htmlVisit(APPROVED_PATH);

    const response = await hostWith({ middleware: customerNext }).handle(
      request,
      event,
    );

    expect(response.headers.get(LINK)).toBe(ALTERNATE_LINK);
    expect(response.headers.get(CONTENT_TYPE)).toBeNull();
    expect(response.headers.get(CUSTOMER_HEADER)).toBe('kept');
    expect(response.headers.get(MIDDLEWARE_NEXT)).toBe('1');
    expect(response.body).toBeNull();
  });

  it('adds the Link alternate to a customer rewrite, which still renders a page', async () => {
    const rewrite = NextResponse.rewrite(new URL(LOCALIZED_PATH, SITE));
    const { request, event } = htmlVisit(APPROVED_PATH);

    const response = await hostWith({ middleware: () => rewrite }).handle(
      request,
      event,
    );

    expect(response.headers.get(LINK)).toBe(ALTERNATE_LINK);
    expect(response.headers.get(CONTENT_TYPE)).toBeNull();

    expect(response.headers.get('x-middleware-rewrite')).toBe(
      `${SITE}${LOCALIZED_PATH}`,
    );
  });

  it('adds no Link to an App Router RSC request, whose payload is not HTML', async () => {
    const { request, event } = visit(APPROVED_PATH, {
      headers: { accept: '*/*', rsc: '1', 'next-router-prefetch': '1' },
    });

    const response = await hostWith().handle(request, event);

    expect(response.headers.get(LINK)).toBeNull();
    expect(response.headers.get(CONTENT_TYPE)).toBeNull();
    expect(response.headers.get(MIDDLEWARE_NEXT)).toBe('1');
  });
});

describe('markdown representation', () => {
  it('answers from the middleware, private and varying on Accept', async () => {
    const { request, event } = markdownVisit(APPROVED_PATH);

    const response = await hostWith({ middleware: customerNext }).handle(
      request,
      event,
    );

    expect(response.headers.get(MIDDLEWARE_NEXT)).toBeNull();
    expect(response.headers.get('cache-control')).toBe('private, max-age=300');
    expect(response.headers.get('vary')).toBe('Accept');
    expect(await response.text()).toBe(MARKDOWN);
  });

  it('hands the telemetry flush to event.waitUntil', async () => {
    const clock = new TestClock();
    const host = hostWith({ clock });
    const first = markdownVisit(APPROVED_PATH);
    const { request, event } = markdownVisit(APPROVED_PATH);
    const waitUntil = vi.spyOn(event, 'waitUntil');

    await host.handle(first.request, first.event);
    clock.advance(ONE_MINUTE_MS);
    await host.handle(request, event);

    expect(waitUntil).toHaveBeenCalled();
  });
});

describe('turning it off', () => {
  it('returns the customer middleware itself without an edge key', () => {
    const customer = vi.fn(customerNext);

    expect(withAxgrade(customer, {})).toBe(customer);
  });

  it('continues to the route without an edge key or a middleware', async () => {
    const { request, event } = htmlVisit(APPROVED_PATH);
    const middleware = withAxgrade(undefined, {});

    const response = await middleware(request, event);

    expect(response?.headers.get(MIDDLEWARE_NEXT)).toBe('1');
    expect(response?.headers.get(LINK)).toBeNull();
  });
});

describe('environment', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads AXGRADE_EDGE_KEY and stays off while it is empty', () => {
    const customer = vi.fn(customerNext);

    vi.stubEnv('AXGRADE_EDGE_KEY', '');

    expect(withAxgrade(customer)).toBe(customer);
  });

  it('turns on once AXGRADE_EDGE_KEY is set', () => {
    const customer = vi.fn(customerNext);

    vi.stubEnv('AXGRADE_EDGE_KEY', KEY);

    expect(withAxgrade(customer)).not.toBe(customer);
  });
});
