import {
  ROOT_DISCOVERY_FILE_PATHS,
  WELL_KNOWN_DISCOVERY_PREFIX,
} from '@axgrade/edge-core';

// Constraint: values fixed by ADR-287 and by the Next.js middleware protocol.
export const EDGE_BUILD = {
  runtime: 'nextjs',
  // Constraint: the package build stamps these placeholders before publishing.
  version: '0.0.0',
  build: '0000000000000000000000000000000000000000000000000000000000000000',
};

// Constraint: the one variable a site sets, and the optional gateway override (default from the core).
export const ENV = {
  key: 'AXGRADE_EDGE_KEY',
  gatewayUrl: 'AXGRADE_EDGE_GATEWAY_URL',
} as const;

// Constraint: Vercel sets VERCEL=1 on its platform and sets x-real-ip itself on every request.
export const VERCEL_ENV = { name: 'VERCEL', value: '1' } as const;
// Constraint: Vercel sets it to production, preview or development; a site without a key connects in production only.
export const DEPLOYMENT_ENV = {
  name: 'VERCEL_ENV',
  production: 'production',
} as const;
export const REAL_IP_HEADER = 'x-real-ip';

// Constraint: the core serves a discovery file only on the origin's 404 (contract §7); the middleware runs before
// the route and never sees its answer, so for these paths the host asks the site itself with a HEAD request that
// carries ORIGIN_CHECK_HEADER, as the Vercel host does. No route handler to add.
export const DISCOVERY_FILE_PATHS: ReadonlySet<string> = new Set(
  ROOT_DISCOVERY_FILE_PATHS,
);
export const WELL_KNOWN_PREFIX = WELL_KNOWN_DISCOVERY_PREFIX;
export const ORIGIN_CHECK_HEADER = 'x-axgrade-origin-check';
export const ORIGIN_CHECK_VALUE = '1';
export const ORIGIN_CHECK_METHOD = 'HEAD';
// Constraint: a prerendered page keeps its tags until the next revalidation, so its render waits longer for the first
// manifest than a visitor's request does; later renders of the process never wait.
export const HEAD_MANIFEST_WAIT_MS = 1500;
// Constraint: a redirect is the site's own answer, never followed.
export const ORIGIN_CHECK_REDIRECT: NonNullable<RequestInit['redirect']> =
  'manual';
// Constraint: the core's discovery file timeout.
export const ORIGIN_CHECK_TIMEOUT_MS = 1500;

// Constraint: Next.js marks a middleware answer that continues to a route (next or rewrite) with one of these headers.
export const MIDDLEWARE_NEXT_HEADER = 'x-middleware-next';
export const MIDDLEWARE_REWRITE_HEADER = 'x-middleware-rewrite';
export const CONTINUATION_HEADERS = [
  MIDDLEWARE_NEXT_HEADER,
  MIDDLEWARE_REWRITE_HEADER,
];

// Constraint: the core's `.md` twins: `/guide.md` of `/guide`, and `/index.md` of the home.
export const MARKDOWN_TWIN = { suffix: /(?<=..)\.md$/, root: '/index.md' };
// Constraint: the core sends it on the markdown of a page, never on a discovery file.
export const GENERATION_HEADER = 'x-axgrade-generation';
export const NEXT_URL = 'nextUrl';
export const PATH_SEPARATOR = '/';
export const TRAILING_SLASHES = /(?<!\/)\/+$/;
// Constraint: two letters and an optional region, as in `/pt`, `/pt-BR` or `/es-419`.
export const LANGUAGE_SEGMENT = /^[a-z]{2}(?:[-_](?:[a-z]{2}|\d{3}))?$/i;

// Constraint: App Router navigations and prefetches (RSC: 1) receive text/x-component, and Pages Router
// data requests (x-nextjs-data: 1, normalised to the page path) receive JSON; neither is HTML.
export const RSC_HEADER = 'rsc';
export const NEXT_DATA_HEADER = 'x-nextjs-data';
export const NON_HTML_REQUEST_HEADERS = [RSC_HEADER, NEXT_DATA_HEADER];
export const CONTENT_TYPE_HEADER = 'content-type';

// Constraint: the core adds the Link alternate only to an HTML answer; see route-marker.ts.
export const ROUTE_CONTENT_TYPE = 'text/html';

// Constraint: on `next start` the site host comes from these request headers; Next fills X-Forwarded-Host
// and X-Forwarded-Proto from the Host header and its own protocol when no proxy set them.
export const HOST_HEADER = 'host';
export const FORWARDED_HOST_HEADER = 'x-forwarded-host';
export const FORWARDED_PROTO_HEADER = 'x-forwarded-proto';
export const HEADER_LIST_SEPARATOR = ',';
export const SITE_PROTOCOLS: readonly string[] = ['http:', 'https:'];
export const PROTOCOL_SEPARATOR = ':';
export const AUTHORITY_PREFIX = '//';
// Constraint: Fetch requires half duplex to build a Request from a streamed body; spread, since the DOM lib's
// RequestInit lacks the field.
export const STREAMED_BODY = { duplex: 'half' } as const;

// Constraint: AxgradeHead asks the core as for a person's html page; the core names paths only, so the host is a placeholder.
export const HEAD_SITE = 'http://site.invalid/';
export const HEAD_LINK_ELEMENT = 'link';
export const HEAD_SCRIPT_ELEMENT = 'script';

// Constraint: Vercel gives each deployment a token of its own in this header, set by Vercel on every request.
export const PLATFORM_TOKEN_HEADER = 'x-vercel-oidc-token';
// Constraint: where Vercel's runtime keeps the current request's headers; `getContext` of @vercel/oidc reads the same symbol.
export const REQUEST_CONTEXT = Symbol.for('@vercel/request-context');

// Constraint: Vercel's own exchange, the one call of @vercel/oidc this package needs; the package itself also ships CLI and
// file helpers that do not belong in a middleware.
export const TOKEN_EXCHANGE_URL = 'https://oidc.vercel.com/~token';
export const TOKEN_EXCHANGE_METHOD = 'POST';
export const TOKEN_EXCHANGE_HEADERS = {
  accept: 'application/json',
  'content-type': 'application/json',
};
// Constraint: the deployment's token goes to its issuer and nowhere else, so a redirect is never followed.
export const TOKEN_EXCHANGE_REDIRECT: NonNullable<RequestInit['redirect']> =
  'manual';
export const TOKEN_EXCHANGE_TIMEOUT_MS = 1000;
// Constraint: the only audience AxGrade accepts; a token for it opens nothing else.
export const TOKEN_AUDIENCE = 'https://axgrade.info';
