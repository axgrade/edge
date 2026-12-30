export const DEFAULTS = {
  // Constraint: ADR-287 §5 — short timeouts; a slow gateway falls back to the origin.
  gatewayTimeoutMs: 2000,
  representationTimeoutMs: 1500,
  discoveryTimeoutMs: 1500,
  // Constraint: a public discovery file larger than this is discarded, never served truncated.
  discoveryMaxBytes: 1024 * 1024,
  // Constraint: an MCP server slower than this to send its headers keeps the origin's 404; within Vercel's 25 s to first byte.
  mcpTimeoutMs: 20_000,
  // Constraint: a larger MCP request body is never relayed.
  mcpMaxBodyBytes: 1024 * 1024,
  // Constraint: the backend trusts a served /mcp or discovery report for 24 h and asks for one at least every 12 h.
  reportIntervalMs: 6 * 60 * 60 * 1000,
  // Constraint: a failed origin report waits this long, or the gateway's Retry-After, before the next try.
  reportRetryMs: 60_000,
  // Constraint: a down gateway is asked for the manifest at most this often, so it adds no latency.
  manifestRetryMs: 30_000,
  // Constraint: an installation token is replaced this long before it expires, so none expires on its way to the gateway.
  tokenMarginMs: 60_000,
  // Constraint: a failed exchange is not repeated before this, so a request that needs a token does not wait each time.
  tokenRetryMs: 10_000,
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
  // Constraint: a burst of visits is sent this long after its first one, within every host's waitUntil limit.
  flushDelayMs: 5000,
  flushThreshold: 500,
  retryAfterMaxMs: 60 * 60 * 1000,
};
