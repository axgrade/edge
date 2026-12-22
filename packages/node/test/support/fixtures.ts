import { createHash } from 'node:crypto';
import { type EdgeManifest } from '@axgrade/edge-core';
import { HEADER_NAME } from './headers.js';

export const GATEWAY_URL = 'https://gateway.test';
export const LOOPBACK = '127.0.0.1';
export const KEY = 'axge_0123456789abcdef0123456789abcdef_bm9kZS1ob3N0';
export const INTERNAL_HOST = 'app.internal:8080';
export const VERIFIED_HOST = 'shop.example.test';
export const SITE_URL = `http://${VERIFIED_HOST}`;
export const FOREIGN_HOST = 'evil.example';
export const INVALID_HOST = 'shop example';
export const IPV6_HOST = '[::1]';

export const VISITOR_SECRET = {
  cookie: 'session=visitor-secret-cookie',
  authorization: 'Bearer visitor-secret-token',
  userAgent: 'VisitorBrowser/1.0 (visitor-secret-agent)',
  forwardedFor: '203.0.113.77',
} as const;

export const PATH = {
  guide: '/docs/guide',
  data: '/docs/data',
  outside: '/blog/post',
  upload: '/docs/upload',
  missing: '/docs/missing',
  rawHead: '/docs/raw-head',
  linked: '/docs/linked',
  written: '/docs/written',
  flushed: '/docs/flushed',
  reasoned: '/docs/reasoned',
  hinted: '/docs/hinted',
  templated: '/docs/templated',
  templatedUnlisted: '/docs/templated-unlisted',
  templatedOutside: '/checkout/templated',
  probe: '/_axgrade/probe/node-nonce',
  discovery: '/.well-known/node-card.json',
  largeDiscovery: '/.well-known/node-large.json',
  mediumDiscovery: '/.well-known/node-medium.json',
} as const;

export const ACCEPT = {
  markdown: 'text/markdown, text/html;q=0.5',
  html: 'text/html',
} as const;

export const MEDIA = {
  markdown: 'text/markdown; charset=utf-8',
  html: 'text/html; charset=utf-8',
  json: 'application/json',
  discovery: 'application/json; charset=utf-8',
  binary: 'application/octet-stream',
} as const;

export const UPLOAD_BYTES = Buffer.from([0x00, 0xff, 0xfe, 0x80, 0x0d, 0x0a]);
export const ORIGIN_HTML = '<h1>origin</h1>';
export const DISCOVERY_BODY = '{"name":"node"}';
// Constraint: one byte past the 1 MiB hold of a 404, so the origin's 404 is replayed instead of replaced.
export const LARGE_404 = 'x'.repeat(1024 * 1024 + 1);
// Constraint: past the 64 KiB hold of other answers, still inside the 404 hold, so the core's file replaces it.
export const MEDIUM_404 = 'x'.repeat(64 * 1024 + 1);
export const FILE_ROUTE = '/files/';
export const NOSNIFF = 'nosniff';
export const ORIGIN_JSON = '{"origin":true}';
export const ORIGIN_LINK = '</site.css>; rel="preload"; as="style"';
export const STATUS_MESSAGE = 'Fine Indeed';
export const PROBE_ANSWER = 'probe received';
export const EARLY_HINT = '</early.css>; rel=preload; as=style';
export const RAW_HEADER = { name: 'x-origin-raw', line: 'kept' } as const;

export const MANIFEST: EdgeManifest = {
  contractVersion: 'edge-manifest/1',
  installationId: 'installation-node',
  generationId: 'generation-node',
  approvedPrefixes: ['/docs'],
  // Constraint: only a page listed in pathHashes gets the Link alternate; a prefix alone approves the negotiation.
  pathHashes: [
    PATH.guide,
    PATH.linked,
    PATH.written,
    PATH.flushed,
    PATH.reasoned,
    PATH.hinted,
    PATH.templated,
  ].map(pathHashOf),
  ttlSeconds: 300,
  staleWindowSeconds: 60,
  classifiedAgentOptIn: [],
  operatorDirectoryVersion: 'directory-1',
  files: [PATH.discovery, PATH.largeDiscovery, PATH.mediumDiscovery].map(
    (path) => ({
      path,
      url: `${GATEWAY_URL}${FILE_ROUTE}${path.slice(path.lastIndexOf('/') + 1)}`,
      contentType: MEDIA.discovery,
    }),
  ),
  stepAside: { quotaExhausted: false, renewsAt: null },
};

export const WEBMCP_PATH = '/.well-known/axgrade/webmcp.js';

export const WEBMCP_MANIFEST = {
  ...MANIFEST,
  webMcp: { scriptPath: WEBMCP_PATH },
  files: [
    {
      path: WEBMCP_PATH,
      url: `${GATEWAY_URL}${FILE_ROUTE}webmcp.js`,
      contentType: 'text/javascript; charset=utf-8',
    },
  ],
};

export function markdownOf(path: string): string {
  return `# ${path}\n`;
}

export function alternateLinkOf(path: string): string {
  return `<${path}.md>; rel="alternate"; type="text/markdown"`;
}

export function pathHashOf(path: string): string {
  return createHash('sha256').update(path).digest('hex');
}

export function representationOf(pathHash: string): Response {
  const path =
    Object.values(PATH).find((known) => pathHashOf(known) === pathHash) ?? '';

  return new Response(markdownOf(path), {
    headers: {
      [HEADER_NAME.installation]: MANIFEST.installationId,
      [HEADER_NAME.generation]: MANIFEST.generationId,
    },
  });
}

export function templatedPage(head: string): string {
  return `<html><head>${head}</head><body>templated</body></html>`;
}
