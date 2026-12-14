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
export const MARKDOWN_FORMAT = 'markdown';
export const VISIT_EVENT = 'agent.visit';

export const GATEWAY_PATH = {
  manifest: '/v1/edge/manifest',
  representation: '/v1/edge/representation',
  probe: '/v1/edge/probe/',
  telemetry: '/v1/edge/telemetry',
} as const;

export const PROBE_PATH = /^\/_axgrade\/probe\/(?<nonce>[\w-]{1,128})$/;

export const MARKDOWN_TWIN = { suffix: '.md', root: '/index.md' } as const;
