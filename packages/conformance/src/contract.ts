// Constraint: the suite's own copy of the ADR-287/ADR-133 contract, kept apart from the core: it is the oracle.
export const CONTRACT_VERSION = 'edge-manifest/1';
export const UNKNOWN_MAJOR_CONTRACT_VERSION = 'edge-manifest/2';

export const HEADER = {
  accept: 'accept',
  authorization: 'authorization',
  cacheControl: 'cache-control',
  contentType: 'content-type',
  cookie: 'cookie',
  edge: 'x-axgrade-edge',
  forwardedFor: 'x-forwarded-for',
  generation: 'x-axgrade-generation',
  installation: 'x-axgrade-installation',
  link: 'link',
  location: 'location',
  setCookie: 'set-cookie',
  userAgent: 'user-agent',
  vary: 'vary',
} as const;

// Constraint: the server and the HTTP stack set these; an adapter may change them freely.
export const TRANSPORT_HEADERS = [
  'connection',
  'content-length',
  'date',
  'keep-alive',
  'transfer-encoding',
];

export const MEDIA_TYPE = {
  markdown: 'text/markdown',
  html: 'text/html',
  json: 'application/json',
  text: 'text/plain',
  png: 'image/png',
  octetStream: 'application/octet-stream',
  form: 'application/x-www-form-urlencoded',
} as const;

// Constraint: ADR-133 representation headers.
export const MARKDOWN_CONTENT_TYPE = 'text/markdown; charset=utf-8';
export const MARKDOWN_CACHE_CONTROL = 'private, max-age=300';
export const TWIN_SUFFIX = '.md';

export const GATEWAY_PATH = {
  manifest: '/v1/edge/manifest',
  representation: '/v1/edge/representation',
  probe: '/v1/edge/probe/',
  telemetry: '/v1/edge/telemetry',
} as const;
export const GATEWAY_QUERY = {
  host: 'host',
  path: 'path',
  format: 'format',
} as const;
export const MARKDOWN_FORMAT = 'markdown';
export const PROBE_CACHE_CONTROL = 'no-store';
export const SITE_PROBE_PREFIX = '/_axgrade/probe/';

export const CREDENTIAL_SCHEME = 'Bearer';
// Constraint: ADR-287 — `<runtime>/<semver>+<sha256>` on every gateway call.
export const EDGE_HEADER_VALUE =
  /^[a-z0-9-]+\/\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?\+[0-9a-f]{64}$/;

export function authorizationFor(credential: string): string {
  return `${CREDENTIAL_SCHEME} ${credential}`;
}

export function canonicalLink(url: string): string {
  return `<${url}>; rel="canonical"`;
}

export function alternateLink(path: string): string {
  return `<${path}${TWIN_SUFFIX}>; rel="alternate"; type="${MEDIA_TYPE.markdown}"`;
}

export function markdownTwinOf(path: string): string {
  return `${path}${TWIN_SUFFIX}`;
}
