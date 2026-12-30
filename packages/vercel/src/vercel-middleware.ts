import { type EdgeContext, type EdgeHandler } from '@axgrade/edge-core';
import {
  markContinuationAsHtml,
  unmarkContinuation,
} from './continuation-marker.js';
import { CLIENT_IP_HEADER } from './contract.js';
import { type VercelRequestContext } from './options.js';
import {
  checkOrigin,
  type FetchOrigin,
  isDiscoveryPath,
  isOriginCheck,
} from './origin-check.js';
import { type VercelIdentity } from './vercel-identity.js';

export interface VercelMiddlewareDeps {
  handler: EdgeHandler;
  // Constraint: set only on a site without a key.
  identity?: VercelIdentity | undefined;
  origin: EdgeContext['next'];
  fetchOrigin: FetchOrigin;
}

export class VercelMiddleware {
  constructor(private readonly deps: VercelMiddlewareDeps) {}

  async handle(
    request: Request,
    context: VercelRequestContext,
  ): Promise<Response> {
    const { handler, identity, origin } = this.deps;

    // Constraint: our own origin check re-enters the middleware; it goes straight on, or it would loop.
    if (isOriginCheck(request)) {
      return origin(request);
    }

    try {
      identity?.observe(request);

      const response = await handler.handle(request, {
        clientIp: request.headers.get(CLIENT_IP_HEADER) ?? undefined,
        next: (forwarded) => this.continueTo(forwarded),
        waitUntil: (work) => {
          context.waitUntil(work);
        },
      });

      // Constraint: the origin check answer has no body; when the core keeps it, Vercel serves the origin.
      return isOriginCheck(response)
        ? await origin(request)
        : unmarkContinuation(response);
    } catch {
      // Constraint: never break the customer's site. Unlike Netlify there is no onError bypass, and next()
      // is only a signal that never calls the origin, so a fresh unmarked next() is always safe to return.
      return origin(request);
    }
  }

  private async continueTo(forwarded: Request): Promise<Response> {
    const { origin, fetchOrigin } = this.deps;

    const checked = isDiscoveryPath(forwarded.url)
      ? await checkOrigin(forwarded, fetchOrigin)
      : undefined;

    return checked ?? markContinuationAsHtml(await origin(forwarded));
  }
}
