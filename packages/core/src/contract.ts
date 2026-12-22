import { AgentClass } from './enums/agent-class.enum.js';

// Constraint: protocol values fixed by ADR-287 and ADR-133, shared with the gateway.
export interface EdgeManifest {
  contractVersion: string;
  installationId: string;
  generationId: string;
  approvedPrefixes: readonly string[];
  pathHashes: readonly string[];
  ttlSeconds: number;
  staleWindowSeconds: number;
  classifiedAgentOptIn: readonly string[];
  operatorDirectoryVersion: string;
  mcpUrl?: string | undefined;
  files: readonly DiscoveryFileEntry[];
  stepAside: StepAsideSignal;
}

// Constraint: the backend builds each url from its own public base; the edge serves `path` on the customer host.
export interface DiscoveryFileEntry {
  path: string;
  url: string;
  contentType: string;
}

// Constraint: ADR-380 — the quota signal, in the manifest and in every telemetry receipt.
export interface StepAsideSignal {
  quotaExhausted: boolean;
  renewsAt: string | null;
}

export const HEADER = {
  accept: 'accept',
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
  retryAfter: 'retry-after',
  signature: 'signature',
  signatureAgent: 'signature-agent',
  signatureInput: 'signature-input',
  userAgent: 'user-agent',
  vary: 'vary',
} as const;

export const MEDIA_TYPE = {
  markdown: 'text/markdown',
  html: 'text/html',
  json: 'application/json',
} as const;

export const MARKDOWN_CONTENT_TYPE = 'text/markdown; charset=utf-8';
// Constraint: the same markdown for a client that did not name text/markdown; some assistant fetchers take only text/plain or html.
export const PLAIN_TEXT_CONTENT_TYPE = 'text/plain; charset=utf-8';
export const NOSNIFF = 'nosniff';
// Constraint: a discovery file is data, never a page.
export const DISCOVERY_CSP = "default-src 'none'; sandbox";

// Constraint: RFC 9110 §13.1.2 — If-None-Match is a comma list of entity tags, `W/` marks a weak one, `*` matches any.
export const ETAG = { separator: ',', weak: /^W\//, any: '*' } as const;
export const NO_TEXT = '';

// Constraint: a discovery file is served only as an inert type, the same set as the WordPress plugin's discovery_type_of.
export const DISCOVERY_CONTENT_TYPE = {
  apiCatalog:
    'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
  inert: /^(text\/(?:plain|markdown)|application\/json)(?:; ?charset=utf-8)?$/i,
  // Constraint: XML can run XSLT or XHTML, so only the sitemap path takes it, and only once its body passes isSitemapXml.
  sitemap: /^(application\/xml)(?:; ?charset=utf-8)?$/i,
  charset: '; charset=utf-8',
} as const;

export const MARKDOWN_CACHE_CONTROL = 'private, max-age=300';
export const PROBE_CACHE_CONTROL = 'no-store';
export const AUTH_SCHEME = 'Bearer';
// Constraint: occurredAt is the ISO datetime of the minute the visits were counted in.
export const ISO_MINUTE_START = ':00.000Z';
export const VISIT_WINDOW_SECONDS = 60;
export const AGENT_CONFIDENCE = 'declared';

// Constraint: agent.visit pathTemplate — digits become :n, a UUID or 16+ hex characters :id, at most 512 characters.
export const PATH_TEMPLATE = {
  number: ':n',
  identifier: ':id',
  maxLength: 512,
} as const;

export const DEFAULT_GATEWAY_URL = 'https://edge.axgrade.info';

// Constraint: one route per resource; the edge key identifies the installation.
export const GATEWAY_PATH = {
  manifest: '/v1/edge/manifest',
  representations: '/v1/edge/representations/',
  probe: '/v1/edge/probe/',
  agentVisits: '/v1/edge/agent-visits',
  operatorDirectory: '/v1/edge/operator-directory/',
} as const;

// Constraint: the collector accepts at most 500 events per batch (edge-agent-visit-batch.schema.ts).
export const MAX_BATCH_EVENTS = 500;

export const PROBE_PATH = /^\/_axgrade\/probe\/(?<nonce>[\w-]{1,128})$/;

export const MARKDOWN_TWIN = { suffix: '.md', root: '/index.md' } as const;

export const ROOT_PATH = '/';
export const PATH_SEPARATOR = '/';
export const CACHE_KEY_SEPARATOR = '|';
export const PATH_HASH_ALGORITHM = 'SHA-256';
export const VARY_VALUE = 'Accept';

// Constraint: a redirect is never followed; a 3xx is not an answer.
export const GATEWAY_REDIRECT = 'manual';

export const HTTP_METHOD = { get: 'GET', head: 'HEAD', post: 'POST' } as const;

// Constraint: ADR-133 — only GET and HEAD are ever answered by the adapter.
export const ANSWERED_METHODS: ReadonlySet<string> = new Set([
  HTTP_METHOD.get,
  HTTP_METHOD.head,
]);

// Constraint: RFC 9110 §12.5.1 — Accept syntax.
export const ACCEPT_SYNTAX = {
  rangeSeparator: ',',
  parameterSeparator: ';',
  qualityPrefix: 'q=',
  typeSeparator: '/',
  anySubtype: '/*',
  anyType: '*/*',
} as const;

export const SECURE_URL = {
  https: 'https:',
  http: 'http:',
  loopbackHosts: new Set<string>(['localhost', '[::1]']),
  loopbackIpv4: /^127(?:\.\d{1,3}){3}$/,
  // Constraint: a public file never comes from an unspecified (0/8, ::), private (10/8, 172.16/12, 192.168/16, fc00::/7),
  // shared (100.64/10) or link-local (169.254/16, fe80::/10) literal host.
  internalIpv4:
    /^(?:(?:0|10)(?:\.\d{1,3}){3}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2})$/,
  internalIpv6: /^\[(?:f[cd][\da-f]{2}:|fe[89ab][\da-f]:|::\]$)/i,
  // Constraint: an IPv4-mapped IPv6 host (::ffff:a.b.c.d, which URL serialises as ::ffff:hhhh:hhhh) is judged by its IPv4.
  mappedIpv4: /^\[::ffff:(?<dotted>\d{1,3}(?:\.\d{1,3}){3})\]$/i,
  mappedIpv4Hex: /^\[::ffff:(?<high>[\da-f]{1,4}):(?<low>[\da-f]{1,4})\]$/i,
  ipv4Separator: '.',
} as const;

// Constraint: User-Agent tokens published by each operator, matched case-insensitively.
export const DECLARED_AGENT_TOKENS: Readonly<Record<string, AgentClass>> = {
  gptbot: AgentClass.TrainingCrawler,
  claudebot: AgentClass.TrainingCrawler,
  ccbot: AgentClass.TrainingCrawler,
  'oai-searchbot': AgentClass.SearchCrawler,
  'claude-searchbot': AgentClass.SearchCrawler,
  perplexitybot: AgentClass.SearchCrawler,
  'chatgpt-user': AgentClass.AssistantUser,
  'claude-user': AgentClass.AssistantUser,
  'perplexity-user': AgentClass.AssistantUser,
};

// Constraint: the backend's operator directory (get-edge-operator-directory, ADR-263); a version is a decimal integer.
export const OPERATOR_DIRECTORY = {
  version: /^[1-9]\d{0,9}$/,
  cacheKey: 'operator-directory',
  // Constraint: agent.visit operator and agent are directory tokens, never a raw User-Agent.
  token: /^[A-Za-z\d][\w.-]{0,79}$/,
  // Constraint: RFC 8037 — an Ed25519 public key is 32 bytes, 43 unpadded base64url characters.
  publicKey: /^[\w-]{43}$/,
} as const;

// Constraint: draft-ietf-webbotauth-httpsig-protocol-01 over RFC 9421 — a Web Bot Auth signature carries
// tag="web-bot-auth", created, expires and keyid, and covers @authority and the Signature-Agent header.
export const WEB_BOT_AUTH = {
  tag: 'web-bot-auth',
  authority: '"@authority"',
  signatureAgent: '"signature-agent"',
  signatureParams: '"@signature-params"',
  lineSeparator: '\n',
  valueSeparator: ': ',
  algorithm: 'Ed25519',
  keyFormat: 'jwk',
  keyType: 'OKP',
  usage: 'verify',
  parameter: {
    keyId: 'keyid',
    tag: 'tag',
    created: 'created',
    expires: 'expires',
  },
} as const;
