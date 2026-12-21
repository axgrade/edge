# Behaviour contract (ADR-287, ADR-133)

Every code-running adapter behaves the same; the conformance suite is the gate for every release. Full description for humans: `docs/architecture.md`.

## Request handling

1. Only `GET` and `HEAD` are ever answered by the adapter, and exactly `/mcp` (item 8). Everything else passes through untouched.
2. A request gets markdown when its path is approved by the manifest (`approvedPrefixes`, `pathHashes` = SHA-256 of the normalised path) **and** either `Accept` ranks `text/markdown` above `text/html`, or the path is the `.md` twin of an approved path.
3. Markdown responses carry `Content-Type: text/markdown; charset=utf-8`, `Cache-Control: private, max-age=300`, `Vary: Accept`, `ETag: "<generation>"` (a matching `If-None-Match` on GET/HEAD gets `304`, no body), a canonical `Link` to the HTML URL and `X-AxGrade-Generation`.
4. HTML of an approved path gets `Vary: Accept`, and `Link: <path.md>; rel="alternate"; type="text/markdown"` only when the path is listed in `pathHashes`: a prefix approves the negotiation, the announcement needs the hash (announcing a twin the backend lacks sends scanners to a 404). The body is not touched (WebMCP injection is Cloudflare-only, ADR-134).
5. Everything else is byte-for-byte pass-through.
6. `/_axgrade/probe/<nonce>` is forwarded to `GET /v1/edge/probe/<nonce>?host=` with the edge key (installation verification, AXG-588).
7. Each entry of `manifest.files` (`{ path, url, contentType }`) is served at its `path`. The origin is asked first and wins; ours replaces only its 404. The body comes from the entry's absolute public `url` (built by the backend), fetched without the key, served with the entry's `contentType`, cached per generation; any failure answers the origin's response. The edge holds no backend route shape or second host for these files.
8. `/mcp` (exactly) with `POST`/`GET`/`DELETE` and a manifest `mcpUrl`: the origin is asked first and wins; on its 404 the request is relayed to that fixed URL with the body (≤ 1 MiB), only the MCP request headers and a Bearer `Authorization`, never a cookie; the answer streams back with only the MCP response headers, `nosniff` and `X-AxGrade-Installation`, never a `Set-Cookie`; any failure or upstream 5xx keeps the origin's 404. WordPress answers GET with 405 (no event stream).
9. The home `/`: an `Accept` that prefers markdown gets the manifest's `/index.md` file with `Vary: Accept`, without asking the origin; its HTML gets `Vary: Accept` and an RFC 8288 `Link` per listed discovery file (`/index.md` alternate, `sitemap`, `service-desc`, `api-catalog`, `ard`). Every HTML answer the adapter negotiates carries `Vary: Accept`.
10. Step-aside (ADR-380): while the manifest's `stepAside` or the last telemetry receipt says `quotaExhausted`, no markdown is served; agent requests pass through and are counted with representation `origin`. The Link alternate and discovery files keep being served. It lasts until `renewsAt` passes or a later signal lifts it; a null `renewsAt` waits for that signal.

## Manifest

- `GET /v1/edge/manifest` with the edge key, cached for `ttlSeconds`, served stale up to `staleWindowSeconds` while refreshing. `If-None-Match` carries the last `ETag`; a 304 keeps the manifest and resets its age.
- Fields beyond ADR-287: `mcpUrl`, `files: [{ path, url, contentType }]`, `stepAside: { quotaExhausted, renewsAt }`.
- With no manifest yet (a cold start), a page waits at most `manifestWaitMs` (300 ms) for it; a request only agents make (a discovery file, a `.md` twin, `/mcp`, an `Accept` that prefers markdown) has nothing at the origin and waits up to `discoveryTimeoutMs` (1.5 s). A person never waits longer.
- Pass everything through when the manifest is missing, invalid, older than `ttlSeconds + staleWindowSeconds`, or has an unknown major `contractVersion` (`packages/core/src/contract-version.ts`).
- The schema is the backend's, pinned in `contracts/edge-manifest.pin.json`; never edit it by hand.

## Gateway calls

- One edge key (`axge_<32 hex>_<base64url>`, opaque) as `Authorization: Bearer <key>`, and `X-AxGrade-Edge: <runtime>/<semver>+<sha256>`, on every call but the public discovery routes; the default gateway is `https://edge.axgrade.info`. Nothing from the visitor's request (cookies, `Authorization`, IP, User-Agent) is forwarded.
- Routes: `GET /v1/edge/manifest`, `GET /v1/edge/representations/<pathHash>?host=&format=markdown`, `GET /v1/edge/probe/<nonce>?host=`, `GET /v1/edge/operator-directory/<version>`, `POST /v1/edge/agent-visits`, `PUT /v1/edge/mcp-origin` (`{ host, status: served | origin_owned }`, 204; sent after the response on a change of who answers `/mcp` and at least every 6 h; network error, 429 or 5xx retried after `Retry-After` or 60 s; 401 revokes).
- Short timeouts; any error, timeout or non-2xx answer → pass-through. A `401` on the manifest or a representation means the key was revoked: pass everything through until the next manifest refresh succeeds. A `401` on the probe never revokes.

## Cache

- Through a port; the default is an in-memory LRU. Keys follow `tenant|host|path|generation|format`, so a new generation or another tenant never hits an old entry.

## Classification and telemetry

- Each request to an approved path is classified `{ agentClass, level, operator, agent }` (`packages/core/src/agent-classifier.ts`): `verified` when a Web Bot Auth signature (RFC 9421, Ed25519 via WebCrypto, `draft-ietf-webbotauth-httpsig-protocol-01`: `tag="web-bot-auth"`, `created`/`expires` within 60 s of skew, covering `@authority` and `Signature-Agent`) checks out against a key of the operator directory named by `operatorDirectoryVersion`; else `verified` when the host's `EdgeContext.clientIp` (Cloudflare `CF-Connecting-IP`, Node socket peer, Vercel `x-real-ip`, Netlify `context.ip`, Next none) falls in an IPv4 or IPv6 CIDR an operator publishes (`agents[].ipRanges`), with the agent taken from the User-Agent. The IP is parsed once in the classifier and never reaches telemetry, logs, cache keys or the gateway; a malformed IP or CIDR matches nothing. Otherwise `declared` by the cached directory's `agents[].userAgentPatterns` (case-insensitive, with that agent's class, `operatorKey` and `name`), else by the built-in User-Agent tokens (class only), or `none` (a person). Disabled operators never verify.
- The directory is fetched only for a decimal version, only when a request carries `Signature-Input` or is a declared agent with a client IP (a person never waits for it); any other classified request starts a background load and uses the directory once cached (WordPress downloads it from WP-Cron with the manifest); it is cached through the cache port under `operator-directory|<version>` and kept 24 h in memory. A fetch error, unknown version or bad payload keeps the declared classification (retry after `manifestRetryMs`); classification never blocks, never fails a request and never changes routes. `agent_browser` is never opted in.
- Aggregate `agent.visit` per minute by path template, class, representation and status in a bounded buffer (1000); flush after the response (`waitUntil`, timer or shutdown hook) to `POST /v1/edge/agent-visits` as `{ adapterVersion, events: [{ eventId, occurredAt, payload }] }`, at most 500 events per batch; 202 returns `{ accepted, quotaExhausted, renewsAt }`.
- Payload: `class` (`training_crawler`, `search_crawler`, `assistant_user`, `agent_browser`, `other`), `confidence` (`verified` or `declared`), `operator` and `agent` (directory tokens, when verified or named by the cached directory), `pathTemplate`, `representation` (`markdown`, `origin`, `file`), `status`, `bytes`, `count`, `windowSeconds: 60`. `eventId` is the SHA-256 of a per-flush random id and the aggregate key (64 characters, unique across isolates and flushes); `occurredAt` is the minute start.
- Path template: the normalised path of an approved public page or discovery file; per segment, all digits → `:n`, a UUID or 16+ hex characters → `:id`; no query, fragment or trailing slash; a `.md` twin as its HTML path; at most 512 characters, matching `/^\/[^\s?#]{0,511}$/`.
- A batch lost to a network error, timeout, 429 or 5xx is resent once with the same eventIds in the next flush (after `Retry-After`); another 4xx or a second failure drops it; retried events count against the buffer cap, oldest dropped first. No raw IP, query or User-Agent ever leaves the adapter.
