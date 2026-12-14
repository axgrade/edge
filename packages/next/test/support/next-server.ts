// Workaround: next/server exports NextFetchEvent as a type only; Next builds it from this module.
import { NextFetchEvent } from 'next/dist/server/web/spec-extension/fetch-event.js';
import { type NextMiddleware, NextRequest } from 'next/server.js';
import { type RouteHandler } from '../../src/index.js';
import {
  isDiscoveryRoutePath,
  mergedHeaders,
  rewritten,
} from './forwarded-headers.js';

export interface NextServerDeps {
  middleware: NextMiddleware;
  originUrl: string;
  // Constraint: headers the site declares in next.config.js headers(); Next applies them before the
  // middleware, so a middleware header of the same name replaces them (resolve-routes resHeaders).
  configuredHeaders: readonly string[];
  // Constraint: the documented app/llms.txt, app/agents.md and app/.well-known/[...path] route handlers;
  // Next reaches them only when no public file or more specific route owns the path.
  discoveryRoute: RouteHandler;
}

const MIDDLEWARE_NEXT = 'x-middleware-next';
const MIDDLEWARE_REWRITE = 'x-middleware-rewrite';
const MIDDLEWARE_PAGE = '/middleware';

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

    const origin = await fetch(
      new Request(new URL(`${pathname}${search}`, this.deps.originUrl), {
        method: request.method,
        headers: request.headers,
        body: request.body,
        redirect: 'manual',
        duplex: 'half',
      }),
    );

    if (origin.status !== 404 || !isDiscoveryRoutePath(pathname)) {
      return origin;
    }

    await origin.body?.cancel();

    return this.deps.discoveryRoute(request);
  }
}
