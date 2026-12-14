import { DEFAULTS } from './defaults.js';
import { type Clock, type RepresentationCache } from './ports.js';
import { withoutTrailingSlashes } from './web/request-path.js';

export interface EdgeHandlerOptions {
  gatewayUrl: string;
  credential: string;
  runtime: string;
  version: string;
  build: string;
  cache?: RepresentationCache;
  clock?: Clock;
  fetch?: typeof fetch;
}

export interface EdgeConfig extends Readonly<typeof DEFAULTS> {
  gatewayUrl: string;
  credential: string;
  edgeHeader: string;
  clock: Clock;
  fetch: typeof fetch;
}

export function resolveConfig(options: EdgeHandlerOptions): EdgeConfig {
  const { gatewayUrl, credential, runtime, version, build } = options;

  return {
    ...DEFAULTS,
    gatewayUrl: withoutTrailingSlashes(gatewayUrl),
    credential,
    // Constraint: ADR-287 §5 — X-AxGrade-Edge: <runtime>/<semver>+<sha256>.
    edgeHeader: `${runtime}/${version}+${build}`,
    clock: options.clock ?? Date,
    fetch: options.fetch ?? ((input, init) => fetch(input, init)),
  };
}
