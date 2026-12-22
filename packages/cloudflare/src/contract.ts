// Constraint: ADR-287 §5 — X-AxGrade-Edge names the runtime, the release and the exact bundle.
// The package and Worker builds stamp the version and build id over these placeholders.
export const EDGE_BUILD = {
  runtime: 'cloudflare',
  version: '0.0.0-source',
  build: '0000000000000000000000000000000000000000000000000000000000000000',
};

// Constraint: the Cache API keys entries by URL; the core's key is opaque, so it becomes the path.
export const CACHE_KEY_ORIGIN = 'https://representations.axgrade.invalid/';

export const HEADER = {
  cacheControl: 'cache-control',
  // Constraint: Cloudflare sets it to the visitor's address and overwrites any value the visitor sends.
  connectingIp: 'cf-connecting-ip',
} as const;

// Constraint: ADR-133 — representations live in the Worker's own cache, never in the zone cache that serves HTML.
export const REPRESENTATION_CACHE_NAME = 'axgrade-representations';

// Constraint: the tags go at the end of the page's own <head>; those it already has are matched by href or src.
export const HEAD_SELECTOR = {
  head: 'head',
  link: 'head link[href]',
  href: 'href',
  script: 'head script[src]',
  src: 'src',
} as const;
