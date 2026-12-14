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
}

export const HEADER = {
  accept: 'accept',
  authorization: 'authorization',
  cacheControl: 'cache-control',
  contentType: 'content-type',
  edge: 'x-axgrade-edge',
  generation: 'x-axgrade-generation',
  installation: 'x-axgrade-installation',
  link: 'link',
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
export const VISIT_EVENT = 'agent.visit';

export const GATEWAY_PATH = {
  manifest: '/v1/edge/manifest',
  representation: '/v1/edge/representation',
  probe: '/v1/edge/probe/',
  telemetry: '/v1/edge/telemetry',
} as const;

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

export const MANIFEST_FIELDS = {
  text: [
    'contractVersion',
    'installationId',
    'generationId',
    'operatorDirectoryVersion',
  ],
  lists: ['approvedPrefixes', 'pathHashes', 'classifiedAgentOptIn'],
  seconds: ['ttlSeconds', 'staleWindowSeconds'],
  contractVersion: 'contractVersion',
} as const;

// Constraint: User-Agent tokens published by each operator, matched case-insensitively.
export const DECLARED_AGENT_TOKENS: Readonly<Record<string, AgentClass>> = {
  gptbot: AgentClass.TrainingCrawler,
  claudebot: AgentClass.TrainingCrawler,
  ccbot: AgentClass.TrainingCrawler,
  'oai-searchbot': AgentClass.SearchCrawler,
  'claude-searchbot': AgentClass.SearchCrawler,
  perplexitybot: AgentClass.SearchCrawler,
  'chatgpt-user': AgentClass.AssistantFetcher,
  'claude-user': AgentClass.AssistantFetcher,
  'perplexity-user': AgentClass.AssistantFetcher,
};
