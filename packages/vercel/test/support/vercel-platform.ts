import { type VercelMiddlewareFunction } from '../../src/index.js';
import { type FetchOrigin } from '../../src/origin-check.js';
import { continuedHeaders } from './continued-headers.js';

export interface VercelPlatformDeps {
  // Constraint: the middleware's own fetches to the site come back through the platform, as on Vercel.
  createMiddleware: (fetchSite: FetchOrigin) => VercelMiddlewareFunction;
  originUrl: string;
}

const CONTINUE_HEADER = 'x-middleware-next';

export class VercelPlatform {
  private readonly pending: Promise<unknown>[] = [];
  private readonly middleware: VercelMiddlewareFunction;

  constructor(private readonly deps: VercelPlatformDeps) {
    this.middleware = deps.createMiddleware((request) => this.fetch(request));
  }

  async fetch(request: Request): Promise<Response> {
    const answer = await this.middleware(request.clone(), {
      waitUntil: (work) => this.pending.push(work),
    });

    if (!answer.headers.has(CONTINUE_HEADER)) {
      return answer;
    }

    return this.serveOrigin(request, continuedHeaders(answer));
  }

  private async serveOrigin(
    request: Request,
    continued: Headers,
  ): Promise<Response> {
    const { pathname, search } = new URL(request.url);
    const forwarded = new Headers(request.headers);

    continued.forEach((text, name) => {
      forwarded.set(name, text);
    });

    const origin = await fetch(
      new Request(new URL(`${pathname}${search}`, this.deps.originUrl), {
        method: request.method,
        headers: forwarded,
        body: request.body === null ? null : await request.arrayBuffer(),
        redirect: 'manual',
      }),
    );

    const headers = new Headers(origin.headers);

    // Constraint: the origin's own headers overwrite the middleware's (res.setHeader, no append).
    continued.forEach((text, name) => {
      if (!headers.has(name)) {
        headers.set(name, text);
      }
    });

    // Workaround: undici cancels an unlocked body when its Response is garbage-collected; piping locks it.
    const body = origin.body?.pipeThrough(new TransformStream()) ?? null;

    return new Response(body, {
      status: origin.status,
      statusText: origin.statusText,
      headers,
    });
  }
}
