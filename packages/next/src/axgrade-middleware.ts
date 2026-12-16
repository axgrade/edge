import { type EdgeHandler } from '@axgrade/edge-core';
import {
  type NextFetchEvent,
  type NextMiddleware,
  type NextRequest,
  NextResponse,
} from 'next/server.js';
import { clientIpFrom } from './options.js';
import {
  isContinuation,
  markRouteAsHtml,
  unmarkRoute,
} from './route-marker.js';
import { siteRequest } from './site-request.js';

export interface AxgradeMiddlewareDeps {
  edge: EdgeHandler;
  middleware: NextMiddleware | undefined;
  hosts: readonly string[];
}

export class AxgradeMiddleware {
  constructor(private readonly deps: AxgradeMiddlewareDeps) {}

  async handle(request: NextRequest, event: NextFetchEvent): Promise<Response> {
    // Order: the customer middleware runs first on every request, so its gating (auth, paywall, geo)
    // also covers the markdown; a redirect, 401 or custom answer is returned without asking the core.
    const customer = await this.customerAnswer(request, event);

    // Constraint: a host outside the verified hosts, or a malformed one, passes through like any other answer.
    const site = isContinuation(customer)
      ? siteRequest(request, this.deps.hosts)
      : undefined;

    if (site === undefined) {
      return customer;
    }

    // Constraint: never break the customer's site; any failure returns the customer's continuation, never a 500.
    try {
      const route = markRouteAsHtml(customer, site);

      const response = await this.deps.edge.handle(site, {
        clientIp: clientIpFrom(request),
        next: () => Promise.resolve(route.response),
        waitUntil: (work) => {
          event.waitUntil(work);
        },
      });

      return route.marked ? unmarkRoute(response) : response;
    } catch {
      return customer;
    }
  }

  private async customerAnswer(
    request: NextRequest,
    event: NextFetchEvent,
  ): Promise<Response> {
    const customer = await this.deps.middleware?.(request, event);

    return customer ?? NextResponse.next();
  }
}
