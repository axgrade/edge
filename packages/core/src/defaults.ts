export const DEFAULTS = {
  // Constraint: ADR-287 §5 — short timeouts; a slow gateway falls back to the origin.
  gatewayTimeoutMs: 2000,
  representationTimeoutMs: 1500,
  // Constraint: a down gateway is asked for the manifest at most this often, so it adds no latency.
  manifestRetryMs: 30_000,
  cacheBytes: 8 * 1024 * 1024,
  // Constraint: AXG-590 — bounded telemetry, sent in batches, dropped under pressure.
  maxVisitAggregates: 1000,
  flushIntervalMs: 60_000,
  flushThreshold: 500,
};
