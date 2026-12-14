// Constraint: ADR-287 §5 — X-AxGrade-Edge names the runtime, the release and the exact bundle.
// scripts/bundle.mjs stamps the package version and the bundle's build id over these placeholders;
// a Worker bundled from source by its owner reports them unchanged.
export const EDGE_BUILD = {
  runtime: 'cloudflare',
  version: '0.0.0-source',
  build: '0000000000000000000000000000000000000000000000000000000000000000',
};

// Constraint: the Cache API keys entries by URL; the core's key is opaque, so it becomes the path.
export const CACHE_KEY_ORIGIN = 'https://representations.axgrade.invalid/';

export const HEADER = { cacheControl: 'cache-control' } as const;

// Constraint: ADR-133 — representations live in the Worker's own cache, never in the zone cache that serves HTML.
export const REPRESENTATION_CACHE_NAME = 'axgrade-representations';
