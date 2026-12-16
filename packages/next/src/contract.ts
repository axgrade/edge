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
export const REAL_IP_HEADER = 'x-real-ip';

// Constraint: the core serves a manifest discovery file only when the origin answers 404.
export const NO_ROUTE_STATUS = 404;

// Constraint: Next.js marks a middleware answer that continues to a route (next or rewrite) with one of these headers.
export const CONTINUATION_HEADERS = [
  'x-middleware-next',
  'x-middleware-rewrite',
];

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
