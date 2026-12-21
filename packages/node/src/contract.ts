import {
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
  contentType: 'content-type',
  contentTypeOptions: 'x-content-type-options',
  host: 'host',
  link: 'link',
} as const;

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
