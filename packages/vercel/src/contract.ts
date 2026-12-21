import {
  ROOT_DISCOVERY_FILE_PATHS,
  WELL_KNOWN_DISCOVERY_PREFIX,
} from '@axgrade/edge-core';

// Constraint: ADR-287 §5 — runtime id of this host in X-AxGrade-Edge.
export const EDGE_BUILD = {
  runtime: 'vercel',
  // Constraint: the package build stamps these placeholders before publishing.
  version: '0.0.0',
  build: '0000000000000000000000000000000000000000000000000000000000000000',
};

// Constraint: Vercel continues to the origin when the middleware answers with this header (next()).
export const MIDDLEWARE_NEXT_HEADER = 'x-middleware-next';
export const CONTENT_TYPE_HEADER = 'content-type';
// Constraint: Vercel sets it to the visitor's address and overwrites any value sent; `ipAddress` of @vercel/functions reads the same header.
export const CLIENT_IP_HEADER = 'x-real-ip';

// Constraint: the core adds the Link alternate only to an HTML answer; see continuation-marker.ts.
export const CONTINUATION_CONTENT_TYPE = 'text/html';

// Constraint: the only variables this host reads; without the gateway URL the core uses its default.
export const KEY_VARIABLE = 'AXGRADE_EDGE_KEY';
export const GATEWAY_URL_VARIABLE = 'AXGRADE_EDGE_GATEWAY_URL';

// Constraint: the core serves a discovery file only on the origin's 404 (contract §7); next() never shows it,
// so for these paths the host asks the origin itself with a HEAD request that carries ORIGIN_CHECK_HEADER.
export const DISCOVERY_FILE_PATHS: ReadonlySet<string> = new Set(
  ROOT_DISCOVERY_FILE_PATHS,
);
export const WELL_KNOWN_PREFIX = WELL_KNOWN_DISCOVERY_PREFIX;
export const ORIGIN_CHECK_HEADER = 'x-axgrade-origin-check';
export const ORIGIN_CHECK_VALUE = '1';
export const ORIGIN_CHECK_METHOD = 'HEAD';
// Constraint: a redirect is the origin's own answer, never followed.
export const ORIGIN_CHECK_REDIRECT: NonNullable<RequestInit['redirect']> =
  'manual';
// Constraint: the core's discovery file timeout.
export const ORIGIN_CHECK_TIMEOUT_MS = 1500;
