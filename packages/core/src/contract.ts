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
  edge: 'x-axgrade-edge',
  etag: 'etag',
  ifNoneMatch: 'if-none-match',
  generation: 'x-axgrade-generation',
  installation: 'x-axgrade-installation',
  link: 'link',
  retryAfter: 'retry-after',
  userAgent: 'user-agent',
  vary: 'vary',
} as const;

export const MEDIA_TYPE = {
  markdown: 'text/markdown',
  html: 'text/html',
  json: 'application/json',
} as const;

export const MARKDOWN_CONTENT_TYPE = 'text/markdown; charset=utf-8';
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
