// Workaround: next/server exports NextFetchEvent as a type only; Next builds it from this module.
import { NextFetchEvent } from 'next/dist/server/web/spec-extension/fetch-event.js';
import { type NextMiddleware, NextRequest } from 'next/server.js';
import { mergedHeaders, rewritten } from './forwarded-headers.js';

export interface NextServerDeps {
  middleware: NextMiddleware;
  originUrl: string;
  // Constraint: headers the site declares in next.config.js headers(); Next applies them before the
  // middleware, so a middleware header of the same name replaces them (resolve-routes resHeaders).
  configuredHeaders: readonly string[];
}

const MIDDLEWARE_NEXT = 'x-middleware-next';
const MIDDLEWARE_REWRITE = 'x-middleware-rewrite';
const MIDDLEWARE_PAGE = '/middleware';
const HTML = 'text/html';
const VARY = 'vary';

export class NextServer {
  constructor(private readonly deps: NextServerDeps) {}

  async fetch(request: Request): Promise<Response> {
    const nextRequest = new NextRequest(request.clone());

    const event = new NextFetchEvent({
      request: nextRequest,
      page: MIDDLEWARE_PAGE,
      context: undefined,
    });

    const answer = await this.deps.middleware(nextRequest, event);

    if (answer === undefined || answer === null) {
      return this.route(request, new Headers());
    }

    if (answer.headers.has(MIDDLEWARE_REWRITE)) {
      return this.route(rewritten(request, answer.headers), answer.headers);
    }

    if (answer.headers.has(MIDDLEWARE_NEXT)) {
      return this.route(request, answer.headers);
    }

    return answer;
  }

  private async route(
    request: Request,
    middlewareHeaders: Headers,
  ): Promise<Response> {
    const rendered = await this.render(request);

    const headers = mergedHeaders({
      route: rendered.headers,
      middleware: middlewareHeaders,
      configured: this.deps.configuredHeaders,
    });

    // Constraint: Next 15 app-page template — an App Router page sets its own Vary after the middleware's and
    // next.config.js headers, so the page's Vary always wins on html; the fixture origin stands for that page.
    const pageVary = rendered.headers.get(VARY);

    if (rendered.headers.get('content-type')?.startsWith(HTML)) {
      headers.delete(VARY);
    }

    if (pageVary !== null) {
      headers.set(VARY, pageVary);
    }

    // Workaround: Node's fetch cancels the body of a garbage-collected Response whose stream is still
    // unlocked, so re-wrapping the body and dropping its Response loses it under GC; piping locks it.
    const body = rendered.body?.pipeThrough(new TransformStream()) ?? null;

    return new Response(body, {
      status: rendered.status,
      statusText: rendered.statusText,
      headers,
    });
  }

  private async render(request: Request): Promise<Response> {
    const { pathname, search } = new URL(request.url);

    return fetch(
      new Request(new URL(`${pathname}${search}`, this.deps.originUrl), {
        method: request.method,
        headers: request.headers,
        body: request.body,
        redirect: 'manual',
        duplex: 'half',
      }),
    );
  }
}
