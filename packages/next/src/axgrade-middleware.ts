import { type EdgeHandler } from '@axgrade/edge-core';
import {
  type NextFetchEvent,
  type NextMiddleware,
  type NextRequest,
  NextResponse,
} from 'next/server.js';
import { clientIpFrom } from './options.js';
import {
  checkOrigin,
  type FetchOrigin,
  isDiscoveryPath,
  isOriginCheck,
} from './origin-check.js';
import { isPageText, pageRequestOf } from './page-request.js';
import {
  isContinuation,
  markRouteAsHtml,
  unmarkRoute,
} from './route-marker.js';
import { letsThrough } from './same-page.js';
import { siteRequest } from './site-request.js';
import { type VercelIdentity } from './vercel-identity.js';

// Constraint: next-auth types its answer as a promise of a promise.
export type CustomerAnswer =
  ReturnType<NextMiddleware> | Promise<ReturnType<NextMiddleware>>;

interface CustomerSite {
  // Constraint: a method, because TypeScript compares its parameters loosely, so the type of any library fits without an assertion.
  answer(request: NextRequest, event: NextFetchEvent): CustomerAnswer;
}

export type CustomerMiddleware = CustomerSite['answer'];

export interface AxgradeMiddlewareDeps {
  edge: EdgeHandler;
  // Constraint: set only on a site without a key.
  identity?: VercelIdentity | undefined;
  middleware: CustomerMiddleware | undefined;
  hosts: readonly string[];
  fetchOrigin: FetchOrigin;
}

interface CoreCall {
  request: NextRequest;
  event: NextFetchEvent;
  site: Request;
  customer: Response;
}

interface TextAnswer {
  request: NextRequest;
  event: NextFetchEvent;
  response: Response;
}

export class AxgradeMiddleware {
  constructor(private readonly deps: AxgradeMiddlewareDeps) {}

  async handle(request: NextRequest, event: NextFetchEvent): Promise<Response> {
    // Order: the customer middleware runs first on every request, so its gating (auth, paywall, geo)
    // also covers the markdown; a redirect, 401 or custom answer is returned without asking the core.
    const customer = await this.customerAnswer(request, event);

    // Constraint: our own origin check re-enters the middleware; it takes the site's answer at once, or it would loop.
    if (isOriginCheck(request)) {
      return customer;
    }

    // Constraint: a host outside the verified hosts, or a malformed one, passes through like any other answer.
    const site = letsThrough(request, customer)
      ? siteRequest(request, this.deps.hosts)
      : undefined;

    if (site === undefined) {
      return customer;
    }

    // Constraint: never break the customer's site; any failure returns the customer's continuation, never a 500.
    try {
      return await this.coreAnswer({ request, event, site, customer });
    } catch {
      return customer;
    }
  }

  private async coreAnswer({
    request,
    event,
    site,
    customer,
  }: CoreCall): Promise<Response> {
    this.deps.identity?.observe(request);

    const route = markRouteAsHtml(customer, site);

    const response = await this.deps.edge.handle(site, {
      clientIp: clientIpFrom(request),
      next: () => this.continueTo(site, route.response),
      waitUntil: (work) => {
        event.waitUntil(work);
      },
    });

    // Constraint: the origin check answer has no body; when the core keeps it, Next serves the route.
    if (isOriginCheck(response)) {
      return customer;
    }

    if (isContinuation(response)) {
      return route.marked ? unmarkRoute(response) : response;
    }

    return (await this.pageRefusal({ request, event, response })) ?? response;
  }

  private async pageRefusal({
    request,
    event,
    response,
  }: TextAnswer): Promise<Response | undefined> {
    // Order: only now is there text to deliver, so the customer middleware runs a second time for no other request.
    const page =
      this.deps.middleware !== undefined && isPageText(request, response)
        ? pageRequestOf(request)
        : undefined;

    if (page === undefined) {
      return undefined;
    }

    // Constraint: a gate may name the page's exact path, so a `.md` twin goes out only if the page itself would.
    const answer = await this.customerAnswer(page, event);

    return letsThrough(page, answer) ? undefined : answer;
  }

  private async continueTo(site: Request, route: Response): Promise<Response> {
    const checked = isDiscoveryPath(site.url)
      ? await checkOrigin(site, this.deps.fetchOrigin)
      : undefined;

    return checked ?? route;
  }

  private async customerAnswer(
    request: NextRequest,
    event: NextFetchEvent,
  ): Promise<Response> {
    const customer = await this.deps.middleware?.(request, event);

    return customer ?? NextResponse.next();
  }
}
