const INTERNAL_PREFIX = 'x-middleware-';
const SKIPPED_HEADERS = new Set(['content-length']);
const DISCOVERY_ROUTES = new Set(['/llms.txt', '/agents.md']);
const WELL_KNOWN_PREFIX = '/.well-known/';

export interface HeaderLayers {
  route: Headers;
  middleware: Headers;
  configured: readonly string[];
}

export function mergedHeaders({
  route,
  middleware,
  configured,
}: HeaderLayers): Headers {
  const headers = new Headers(route);

  // Constraint: Next 15 resolve-routes — a middleware header replaces a next.config.js header of the
  // same name, and every header the route sets itself overwrites the middleware's (no append).
  middleware.forEach((text, name) => {
    const isRouteOwned = headers.has(name) && !configured.includes(name);

    if (isForwarded(name) && !isRouteOwned) {
      headers.set(name, text);
    }
  });

  return headers;
}

export function isDiscoveryRoutePath(pathname: string): boolean {
  return (
    DISCOVERY_ROUTES.has(pathname) || pathname.startsWith(WELL_KNOWN_PREFIX)
  );
}

export function rewritten(
  request: Request,
  middlewareHeaders: Headers,
): Request {
  // Constraint: Next serves a rewrite from its destination path while the visitor keeps the original URL.
  const destination =
    middlewareHeaders.get('x-middleware-rewrite') ?? request.url;

  return new Request(new URL(destination, request.url), request);
}

function isForwarded(name: string): boolean {
  return !name.startsWith(INTERNAL_PREFIX) && !SKIPPED_HEADERS.has(name);
}
