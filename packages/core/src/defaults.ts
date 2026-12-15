export const DEFAULTS = {
  // Constraint: ADR-287 §5 — short timeouts; a slow gateway falls back to the origin.
  gatewayTimeoutMs: 2000,
  representationTimeoutMs: 1500,
  discoveryTimeoutMs: 1500,
  // Constraint: a public discovery file larger than this is discarded, never served truncated.
  discoveryMaxBytes: 1024 * 1024,
  // Constraint: a down gateway is asked for the manifest at most this often, so it adds no latency.
  manifestRetryMs: 30_000,
  // Constraint: a cold start delays a request by this much at most; the refresh continues in the background.
  manifestWaitMs: 300,
  // Constraint: a published operator directory version never changes; the backend lets caches keep it a day (ADR-384 §6).
  directoryTtlMs: 24 * 60 * 60 * 1000,
  // Constraint: tolerated clock difference between the bot and the adapter on created/expires.
  signatureSkewSeconds: 60,
  cacheBytes: 8 * 1024 * 1024,
  // Constraint: AXG-590 — bounded telemetry, sent in batches, dropped under pressure.
  maxVisitAggregates: 1000,
  flushIntervalMs: 60_000,
  flushThreshold: 500,
  retryAfterMaxMs: 60 * 60 * 1000,
};
