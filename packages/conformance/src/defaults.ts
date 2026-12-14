import { createHash } from 'node:crypto';
import { CONTRACT_VERSION } from './contract.js';

export interface EdgeManifest {
  contractVersion: string;
  installationId: string;
  generationId: string;
  approvedPrefixes: string[];
  pathHashes: string[];
  ttlSeconds: number;
  staleWindowSeconds: number;
  classifiedAgentOptIn: string[];
  operatorDirectoryVersion: string;
}

export interface RepresentationIdentity {
  path: string;
  installationId: string;
  generationId: string;
}

export const LOOPBACK = '127.0.0.1';
export const EMPTY_TEXT = '';
// Constraint: an adapter must relay redirects, never follow them.
export const VISITOR_REDIRECT = 'manual' satisfies RequestInit['redirect'];
export const SITE_URL = 'http://shop.example.test';
// Constraint: fixed ports so a non-JS adapter can be configured before an HTTP run starts.
export const HTTP_RUN = {
  originPort: 4801,
  gatewayPort: 4802,
  adapterUrlVariable: 'EDGE_CONFORMANCE_ADAPTER_URL',
  resetUrlVariable: 'EDGE_CONFORMANCE_RESET_URL',
  suiteFile: 'src/over-http.conformance.ts',
  usage: 'Usage: run-edge-conformance <adapter-url> <reset-url>\n',
  packageRootFromCli: '..',
} as const;

// Constraint: longer than any adapter's own gateway timeout, so slow-gateway cases end in pass-through.
export const SLOW_TEST_TIMEOUT_MS = 10_000;
export const MANIFEST_TTL_SECONDS = 1;
// Order: the manifest has no stale window, so it ages out just after its ttl.
export const MANIFEST_EXPIRY_WAIT_MS = 1100;
// Constraint: the core's batch threshold; the suite requires every adapter to flush its visit aggregates by then.
export const TELEMETRY_FLUSH_VISITS = 500;

export const CREDENTIAL = 'conformance-credential-a';
export const OTHER_CREDENTIAL = 'conformance-credential-b';
export const INSTALLATION = {
  own: 'installation-a',
  other: 'installation-b',
  foreign: 'installation-foreign',
} as const;
export const GENERATION = {
  current: 'generation-1',
  next: 'generation-2',
  foreign: 'generation-foreign',
} as const;

export const APPROVED_PREFIX = '/docs';
export const HASH_APPROVED_PATH = '/pricing';
export const GUIDE_PATH = '/docs/guide';
export const WARM_UP_PATH = '/docs/warm-up';
// Order: each test reads its own approved page, so an adapter reached over HTTP never answers from an earlier test's cache.
export const PAGE = {
  head: '/docs/head',
  twin: '/docs/twin',
  html: '/docs/html',
  calls: '/docs/calls',
  unknownMajor: '/docs/manifest-unknown-major',
  expired: '/docs/expired',
  afterRevocation: '/docs/after-revocation',
  leak: '/docs/leak',
  newGeneration: '/docs/generation-check',
  separateInstallations: '/docs/shared-cache-check',
  telemetry: '/docs/telemetry',
} as const;
// Constraint: P04 — each one only resembles an approved path.
export const NEAR_MISS_PATHS = [
  '/docs-private/keys',
  '/docsearch',
  '/pricing/extra',
  '/pricing-old',
  '/DOCS/guide',
];
export const ORIGIN_PATH = {
  outside: '/blog/post?utm_source=x&b=2',
  redirect: '/moved',
  notFound: '/missing',
  serverError: '/broken',
  asset: '/assets/logo.png',
  redirectTarget: '/',
  linked: '/docs/linked',
} as const;
export const ORIGIN_COOKIES = [
  'origin_session=origin-value; Path=/; HttpOnly; SameSite=Lax',
  'origin_theme=dark; Path=/; Max-Age=3600',
];
export const ORIGIN_LINK = '</assets/site.css>; rel="preload"; as="style"';
export const ORIGIN_PAGE = {
  contentType: 'text/html; charset=utf-8',
  cacheControl: 'no-cache',
} as const;
export const ORIGIN_ASSET_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80,
]);
export const VISITOR_FORM_BODY = Buffer.from('613d3100ffc328', 'hex');
export const VISITOR_FORM_QUERY = '?draft=1';
export const PROBE_NONCE = 'conformance-nonce-7f3a';

export const GATEWAY_BODY = {
  probe: 'probe received',
  revoked: 'credential revoked',
  failure: 'gateway failure',
  unavailable: 'manifest unavailable',
  unknownRoute: 'unknown route',
  garbage: '{"contractVersion": \u0000ÿ',
  accepted: EMPTY_TEXT,
} as const;

export const ACCEPT = {
  markdown: 'text/markdown, text/html;q=0.5',
  html: 'text/html, text/markdown;q=0.5',
} as const;
export const VISITOR_HEADERS: Record<string, string> = {
  cookie: 'session=visitor-secret-cookie',
  authorization: 'Bearer visitor-secret-token',
  'user-agent': 'ConformanceVisitor/1.0 (visitor-secret-agent)',
  'x-forwarded-for': '203.0.113.77',
};
export const VISITOR_SECRETS = [
  'visitor-secret-cookie',
  'visitor-secret-token',
  'visitor-secret-agent',
  '203.0.113.77',
];

export function manifestFor(installationId: string): EdgeManifest {
  return {
    contractVersion: CONTRACT_VERSION,
    installationId,
    generationId: GENERATION.current,
    approvedPrefixes: [APPROVED_PREFIX],
    pathHashes: [sha256Hex(HASH_APPROVED_PATH)],
    ttlSeconds: MANIFEST_TTL_SECONDS,
    staleWindowSeconds: 0,
    classifiedAgentOptIn: [],
    operatorDirectoryVersion: 'conformance-1',
  };
}

export function representationBody({
  path,
  installationId,
  generationId,
}: RepresentationIdentity): string {
  return `# ${path}\n\nRepresentation for ${installationId}, ${generationId}.\n`;
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function manifestFailurePage(fault: string): string {
  return `${APPROVED_PREFIX}/manifest-${fault}`;
}

export function representationFailurePage(fault: string): string {
  return `${APPROVED_PREFIX}/representation-${fault}`;
}
