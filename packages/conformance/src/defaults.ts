import { createHash } from 'node:crypto';
import { DISCOVERY_FILE, UCP_PATH } from './contract.js';
import { type StepAsideSignal } from './gateway-types.js';

export const LOOPBACK = '127.0.0.1';
export const LISTENING_EVENT = 'listening';
// Constraint: what a wire reader expected, named in the message of a malformed shape.
export const WIRE_EXPECTATION = {
  text: 'a string',
  integer: 'an integer',
  flag: 'a boolean',
  list: 'a list',
  object: 'an object',
  knownKeys: 'only its known keys',
} as const;
export const WIRE_ROOT = {
  batch: 'batch',
  receipt: 'receipt',
  manifest: 'manifest',
} as const;
export const EMPTY_TEXT = '';
// Constraint: an adapter must relay redirects, never follow them.
export const VISITOR_REDIRECT = 'manual' satisfies RequestInit['redirect'];
export const SITE_URL = 'http://shop.example.test';
// Constraint: fixed ports so a non-JS adapter can be configured before an HTTP run starts.
export const HTTP_RUN = {
  originPort: 4801,
  gatewayPort: 4802,
  fixtureBindVariable: 'EDGE_CONFORMANCE_FIXTURE_BIND',
  adapterUrlVariable: 'EDGE_CONFORMANCE_ADAPTER_URL',
  resetUrlVariable: 'EDGE_CONFORMANCE_RESET_URL',
  refreshUrlVariable: 'EDGE_CONFORMANCE_REFRESH_URL',
  profileVariable: 'EDGE_CONFORMANCE_PROFILE',
  options: { profile: { type: 'string' } },
  suiteFile: 'src/over-http.conformance.ts',
  usage:
    'Usage: run-edge-conformance [--profile <name>] <adapter-url> <reset-url> [refresh-url]\n',
  packageRootFromCli: '..',
} as const;

// Constraint: longer than any adapter's own gateway timeout, so slow-gateway cases end in pass-through.
export const SLOW_TEST_TIMEOUT_MS = 10_000;
export const MANIFEST_TTL_SECONDS = 1;
// Order: the manifest has no stale window, so it ages out just after its ttl.
export const MANIFEST_EXPIRY_WAIT_MS = 1100;
// Constraint: the core's batch threshold; the suite requires every adapter to flush its visit aggregates by then.
export const TELEMETRY_FLUSH_VISITS = 500;

// Constraint: the edge key format, axge_<32 hex>_<base64url>; adapters treat it as opaque.
export const KEY = `axge_${'a'.repeat(32)}_Y29uZm9ybWFuY2UtYQ`;
export const OTHER_KEY = `axge_${'b'.repeat(32)}_Y29uZm9ybWFuY2UtYg`;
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
  telemetrySplit: '/docs/telemetry-split',
  stepAside: '/docs/step-aside',
  afterProbe: '/docs/after-probe',
  revalidated: '/docs/revalidated',
} as const;
export const BUSINESS_SLUG = 'conformance-shop';
export const MCP_URL = 'https://mcp.axgrade.test/mcp/conformance-shop';
export const OPERATOR_DIRECTORY_VERSION = 'conformance-1';
export const QUOTA = {
  available: { quotaExhausted: false, renewsAt: null },
  exhausted: { quotaExhausted: true, renewsAt: null },
} as const satisfies Record<string, StepAsideSignal>;
export const UCP_PROFILE = '{"ucp":{"version":"2026-01-11"}}';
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
  // Constraint: the origin serves this discovery file itself, so it must win.
  ownDiscoveryFile: DISCOVERY_FILE.llmsTxt.path,
} as const;
// Constraint: the origin answers 404 on these, so the adapter serves the backend's file.
export const MISSING_DISCOVERY_PATHS = [
  DISCOVERY_FILE.mcpServerCard.path,
  DISCOVERY_FILE.agentCard.path,
  UCP_PATH,
];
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
  'visitor-secret-directory',
  'visitor-secret-keyid',
  'visitor-secret-cookie',
  'visitor-secret-token',
  'visitor-secret-agent',
  '203.0.113.77',
];

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export const manifestFailurePage = (fault: string): string =>
  `${APPROVED_PREFIX}/manifest-${fault}`;

export const representationFailurePage = (fault: string): string =>
  `${APPROVED_PREFIX}/representation-${fault}`;
