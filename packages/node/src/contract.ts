import {
  MCP_PATH as CORE_MCP_PATH,
  ROOT_DISCOVERY_FILE_PATHS,
  WELL_KNOWN_DISCOVERY_PREFIX,
} from '@axgrade/edge-core';

// Constraint: values fixed by ADR-287 and the Node host contract (AXG-592).
export const EDGE_BUILD = {
  runtime: 'node',
  // Constraint: the package build stamps these placeholders before publishing.
  version: '0.0.0',
  build: '0000000000000000000000000000000000000000000000000000000000000000',
};

// Constraint: AXG-587 — the edge key is the one variable a site sets; the gateway URL defaults in the core.
export const ENV = {
  key: 'AXGRADE_EDGE_KEY',
  gatewayUrl: 'AXGRADE_EDGE_GATEWAY_URL',
} as const;

export const HEADER = {
  contentLength: 'content-length',
  contentType: 'content-type',
  contentTypeOptions: 'x-content-type-options',
  host: 'host',
  link: 'link',
  transferEncoding: 'transfer-encoding',
  vary: 'vary',
} as const;

// Constraint: a page without an announced markdown twin renders no <head> links.
export const NO_HEAD = '';

// Constraint: the core negotiates the HTML it links against markdown, so a shared cache keys it by Accept.
export const VARY_ACCEPT = 'Accept';

// Constraint: /mcp is relayed to the manifest's MCP server only when the app has no /mcp of its own. The host asks
// the app itself with the visitor's method, no body and this header, which sends the request straight to the app.
export const MCP_PATH = CORE_MCP_PATH;
export const ORIGIN_CHECK_HEADER = 'x-axgrade-origin-check';
export const ORIGIN_CHECK_VALUE = '1';
export const ORIGIN_CHECK_PROTOCOL = { plain: 'http:', tls: 'https:' } as const;
export const REQUEST_DUPLEX = 'half';
export const TIMEOUT_EVENT = 'timeout';
export const ERROR_EVENT = 'error';
export const CLOSE_EVENT = 'close';

export const HTML_MEDIA_TYPE = 'text/html';
export const URL_SCHEME_SEPARATOR = '://';
export const HOSTNAME_SCHEME = 'http';
// Constraint: RFC 9112 §3.2.1 — origin-form request-target: one leading slash, never two or a backslash.
export const ORIGIN_FORM_TARGET = /^\/(?![/\\])/;

// Constraint: the paths the core may serve as discovery files (manifest.files); only these hold the origin's answer.
export const DISCOVERY_PATH = {
  exact: ROOT_DISCOVERY_FILE_PATHS,
  prefix: WELL_KNOWN_DISCOVERY_PREFIX,
} as const;

export const FASTIFY = {
  requestHook: 'onRequest',
  // Constraint: fastify-plugin's marker, so the hook covers the whole app instead of an encapsulated context.
  skipOverride: Symbol.for('skip-override'),
  displayName: Symbol.for('fastify.display-name'),
  name: '@axgrade/edge-node',
} as const;
