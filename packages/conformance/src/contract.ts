// Constraint: the suite's own copy of the ADR-287/ADR-133 contract, kept apart from the core: it is the oracle.
export const CONTRACT_VERSION = 'edge-manifest/1';
export const UNKNOWN_MAJOR_CONTRACT_VERSION = 'edge-manifest/2';

export const HEADER = {
  accept: 'accept',
  acceptEncoding: 'accept-encoding',
  authorization: 'authorization',
  cacheControl: 'cache-control',
  contentType: 'content-type',
  contentSecurityPolicy: 'content-security-policy',
  contentTypeOptions: 'x-content-type-options',
  edge: 'x-axgrade-edge',
  etag: 'etag',
  ifNoneMatch: 'if-none-match',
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
  representations: '/v1/edge/representations/',
  probe: '/v1/edge/probe/',
  telemetry: '/v1/edge/agent-visits',
  operatorDirectory: '/v1/edge/operator-directory/',
  agentSurface: '/v1/agent-surface/',
  ucp: '/v1/ucp/',
} as const;
export const GATEWAY_QUERY = {
  host: 'host',
  format: 'format',
} as const;

const JSON_UTF8 = 'application/json; charset=utf-8';

// Constraint: the backend's DISCOVERY_FILE_FORMATS: file name, public path and content type.
export const DISCOVERY_FILE = {
  llmsTxt: {
    fileName: 'llms.txt',
    path: '/llms.txt',
    contentType: 'text/plain; charset=utf-8',
  },
  mcpServerCard: {
    fileName: 'mcp-server-card.json',
    path: '/.well-known/mcp/server-card.json',
    contentType: JSON_UTF8,
  },
  agentCard: {
    fileName: 'agent-card.json',
    path: '/.well-known/agent-card.json',
    contentType: JSON_UTF8,
  },
} as const;
export const UCP_PATH = '/.well-known/ucp';
// Constraint: XML is served only at /sitemap.xml once its body passes the sitemap checks; any other XML path is dropped.
export const SITEMAP_PATH = '/sitemap.xml';
export const OFF_SITEMAP_XML_PATH = '/.well-known/sitemap.xml';
export const XML_UTF8 = 'application/xml; charset=utf-8';
// Constraint: every discovery file is served as data, never as a page.
export const NOSNIFF = 'nosniff';
export const DISCOVERY_CSP = "default-src 'none'; sandbox";
// Constraint: the manifest lists the UCP profile as application/json; adapters serve inert types with a UTF-8 charset.
export const SERVED_UCP_CONTENT_TYPE = JSON_UTF8;

// Constraint: edge-agent-visit-batch.schema.ts and agentVisitPayloadV1Schema of the backend collector.
export const TELEMETRY_LIMITS = {
  maxBatchEvents: 500,
  maxEventIdLength: 83,
} as const;
export const PATH_TEMPLATE_SYNTAX = /^\/[^\s?#]{0,511}$/;
export const VISIT_REPRESENTATIONS = ['markdown', 'origin', 'file'];
export const VISIT_WINDOW_SECONDS = 60;
// Constraint: occurredAt is the ISO datetime of the minute the visits were counted in.
export const ISO_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00(?:\.000)?Z$/;
export const MARKDOWN_FORMAT = 'markdown';
export const PROBE_CACHE_CONTROL = 'no-store';
export const SITE_PROBE_PREFIX = '/_axgrade/probe/';

// Constraint: ADR-287 — `<runtime>/<semver>+<sha256>` on every gateway call.
export const EDGE_HEADER_VALUE =
  /^[a-z0-9-]+\/\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?\+[0-9a-f]{64}$/;

export function authorizationFor(key: string): string {
  // Constraint: RFC 6750 — the edge key is a Bearer credential.
  return `Bearer ${key}`;
}

export function isPublicRoute({ pathname }: URL): boolean {
  return (
    pathname.startsWith(GATEWAY_PATH.agentSurface) ||
    pathname.startsWith(GATEWAY_PATH.ucp)
  );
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

// Constraint: the wire field names of the manifest, the receipt and the telemetry batch the suite reads.
export const WIRE_FIELD = {
  class: 'class',
  operator: 'operator',
  agent: 'agent',
  confidence: 'confidence',
  pathTemplate: 'pathTemplate',
  representation: 'representation',
  status: 'status',
  bytes: 'bytes',
  count: 'count',
  windowSeconds: 'windowSeconds',
  eventId: 'eventId',
  occurredAt: 'occurredAt',
  payload: 'payload',
  adapterVersion: 'adapterVersion',
  events: 'events',
  quotaExhausted: 'quotaExhausted',
  renewsAt: 'renewsAt',
  path: 'path',
  url: 'url',
  contentType: 'contentType',
  contractVersion: 'contractVersion',
  installationId: 'installationId',
  generationId: 'generationId',
  approvedPrefixes: 'approvedPrefixes',
  pathHashes: 'pathHashes',
  ttlSeconds: 'ttlSeconds',
  staleWindowSeconds: 'staleWindowSeconds',
  classifiedAgentOptIn: 'classifiedAgentOptIn',
  operatorDirectoryVersion: 'operatorDirectoryVersion',
  mcpUrl: 'mcpUrl',
  files: 'files',
  stepAside: 'stepAside',
} as const;

// Constraint: draft-ietf-webbotauth-httpsig-protocol-01 headers; expired, so no adapter can verify them.
export const WEB_BOT_AUTH_HEADERS: Record<string, string> = {
  'signature-agent': '"https://visitor-secret-directory.example"',
  'signature-input':
    'sig1=("@authority" "signature-agent");created=1;expires=2;keyid="visitor-secret-keyid";tag="web-bot-auth"',
  signature: 'sig1=:dmlzaXRvci1zZWNyZXQtc2lnbmF0dXJl:',
};

// Constraint: Node's fetch asks for gzip and edge platforms then compress; the suite checks bytes, not transport.
export const IDENTITY_ENCODING = 'identity';
