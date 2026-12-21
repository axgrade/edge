import { ROOT_DISCOVERY_FILE_PATHS } from '@axgrade/edge-core';

// Constraint: ADR-287 §5 — runtime id of this host in X-AxGrade-Edge.
export const EDGE_BUILD = {
  runtime: 'netlify',
  // Constraint: the package build stamps these placeholders before publishing.
  version: '0.0.0',
  build: '0000000000000000000000000000000000000000000000000000000000000000',
};

// Constraint: AXG-588 — the install probe is answered on every site.
export const PROBE_PATH = '/_axgrade/probe/*';

// Constraint: the core serves these discovery files when the origin answers 404 (contract §7).
export const DISCOVERY_PATHS: readonly `/${string}`[] = [
  ...ROOT_DISCOVERY_FILE_PATHS,
  '/.well-known/*',
];

export const PATH_WILDCARD = '/*';
export const MARKDOWN_TWIN_SUFFIX = '.md';

// Constraint: a prefix becomes a URLPattern, so it may hold only plain path characters, no pattern syntax.
export const PLAIN_PREFIX = /^\/[\w\-.~%/]*$/;

// Constraint: ADR-133 — never store a response in Netlify's shared cache; a failing function is skipped.
// Netlify sets methods for all paths at once: POST and DELETE enter for /mcp (MCP Streamable HTTP), and on
// any other path the core hands them to context.next() at once, untouched.
export const FUNCTION_CONFIG = {
  cache: 'off',
  onError: 'bypass',
  method: ['GET', 'HEAD', 'POST', 'DELETE'],
} as const;

export const NOT_A_PLAIN_PREFIX =
  'is not a plain path prefix (letters, digits, - . _ ~ % /)';

// Constraint: the only variables this host reads; without the gateway URL the core uses its default.
export const KEY_VARIABLE = 'AXGRADE_EDGE_KEY';
export const GATEWAY_URL_VARIABLE = 'AXGRADE_EDGE_GATEWAY_URL';
