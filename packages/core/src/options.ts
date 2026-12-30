import { DEFAULT_GATEWAY_URL } from './contract.js';
import { DEFAULTS } from './defaults.js';
import type {
  Clock,
  InstallationIdentity,
  RepresentationCache,
} from './ports.js';
import { trustedUrlOf } from './web/gateway-input.js';
import { withoutTrailingSlashes } from './web/request-path.js';

export interface EdgeHandlerOptions {
  key?: string | undefined;
  // Constraint: used only without a key.
  identity?: InstallationIdentity | undefined;
  gatewayUrl?: string | undefined;
  runtime: string;
  version: string;
  build: string;
  cache?: RepresentationCache;
  clock?: Clock;
  fetch?: typeof fetch;
  // Constraint: only a host whose answer is kept, such as a prerendered page, raises it; a visitor waits this long at a cold start.
  manifestWaitMs?: number;
}

export interface EdgeConfig extends Readonly<typeof DEFAULTS> {
  gatewayUrl: string;
  key: string | undefined;
  edgeHeader: string;
  clock: Clock;
  fetch: typeof fetch;
}

export function resolveConfig(options: EdgeHandlerOptions): EdgeConfig {
  const { key, gatewayUrl, runtime, version, build } = options;

  return {
    ...DEFAULTS,
    // Constraint: a gatewayUrl that is neither https nor loopback is ignored, so the key never travels in clear.
    gatewayUrl: withoutTrailingSlashes(
      trustedUrlOf(gatewayUrl) ?? DEFAULT_GATEWAY_URL,
    ),
    key,
    // Constraint: ADR-287 §5 — X-AxGrade-Edge: <runtime>/<semver>+<sha256>.
    edgeHeader: `${runtime}/${version}+${build}`,
    clock: options.clock ?? Date,
    fetch: options.fetch ?? ((input, init) => fetch(input, init)),
    manifestWaitMs: options.manifestWaitMs ?? DEFAULTS.manifestWaitMs,
  };
}
