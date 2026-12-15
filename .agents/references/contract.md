# Behaviour contract (ADR-287, ADR-133)

Every code-running adapter behaves the same; the conformance suite is the gate for every release. Full description for humans: `docs/architecture.md`.

## Request handling

1. Only `GET` and `HEAD` are ever answered by the adapter. Everything else passes through untouched.
2. A request gets markdown when its path is approved by the manifest (`approvedPrefixes`, `pathHashes` = SHA-256 of the normalised path) **and** either `Accept` ranks `text/markdown` above `text/html`, or the path is the `.md` twin of an approved path.
3. Markdown responses carry `Content-Type: text/markdown; charset=utf-8`, `Cache-Control: private, max-age=300`, `Vary: Accept`, a canonical `Link` to the HTML URL and `X-AxGrade-Generation`.
4. HTML of an approved path gets one header added: `Link: <path.md>; rel="alternate"; type="text/markdown"`. The body is not touched (WebMCP injection is Cloudflare-only, ADR-134).
5. Everything else is byte-for-byte pass-through.
6. `/_axgrade/probe/<nonce>` is forwarded to `GET /v1/edge/probe/<nonce>?host=` with the edge key (installation verification, AXG-588).
7. Each entry of `manifest.files` (`{ path, url, contentType }`) is served at its `path`. The origin is asked first and wins; ours replaces only its 404. The body comes from the entry's absolute public `url` (built by the backend), fetched without the key, served with the entry's `contentType`, cached per generation; any failure answers the origin's response. The edge holds no backend route shape or second host for these files.
8. Step-aside (ADR-380): while the manifest's `stepAside` or the last telemetry receipt says `quotaExhausted`, no markdown is served; agent requests pass through and are counted with representation `origin`. The Link alternate and discovery files keep being served. It lasts until `renewsAt` passes or a later signal lifts it; a null `renewsAt` waits for that signal.

## Manifest

- `GET /v1/edge/manifest` with the edge key, cached for `ttlSeconds`, served stale up to `staleWindowSeconds` while refreshing. `If-None-Match` carries the last `ETag`; a 304 keeps the manifest and resets its age.
- Fields beyond ADR-287: `mcpUrl`, `files: [{ path, url, contentType }]`, `stepAside: { quotaExhausted, renewsAt }`.
- Pass everything through when the manifest is missing, invalid, older than `ttlSeconds + staleWindowSeconds`, or has an unknown major `contractVersion` (`packages/core/src/contract-version.ts`).
- The schema is the backend's, pinned in `contracts/edge-manifest.pin.json`; never edit it by hand.

## Gateway calls

- One edge key (`axge_<32 hex>_<base64url>`, opaque) as `Authorization: Bearer <key>`, and `X-AxGrade-Edge: <runtime>/<semver>+<sha256>`, on every call but the public discovery routes; the default gateway is `https://edge.axgrade.info`. Nothing from the visitor's request (cookies, `Authorization`, IP, User-Agent) is forwarded.
- Routes: `GET /v1/edge/manifest`, `GET /v1/edge/representations/<pathHash>?host=&format=markdown`, `GET /v1/edge/probe/<nonce>?host=`, `POST /v1/edge/agent-visits`.
- Short timeouts; any error, timeout or non-2xx answer → pass-through. A `401` on the manifest or a representation means the key was revoked: pass everything through until the next manifest refresh succeeds. A `401` on the probe never revokes.

## Cache

- Through a port; the default is an in-memory LRU. Keys follow `tenant|host|path|generation|format`, so a new generation or another tenant never hits an old entry.

## Classification and telemetry

- Today agents are classified by the declared User-Agent only (`confidence: declared`). Planned (AXG-468): Web Bot Auth signatures (Ed25519, WebCrypto) and published IP ranges from the operator directory named in the manifest. `agent_browser` is never opted in.
- Aggregate `agent.visit` per minute by path template, class, representation and status in a bounded buffer (1000); flush after the response (`waitUntil`, timer or shutdown hook) to `POST /v1/edge/agent-visits` as `{ adapterVersion, events: [{ eventId, occurredAt, payload }] }`, at most 500 events per batch; 202 returns `{ accepted, quotaExhausted, renewsAt }`.
- Payload: `class` (`training_crawler`, `search_crawler`, `assistant_user`, `other`), `confidence` (`declared`), `pathTemplate`, `representation` (`markdown`, `origin`, `file`), `status`, `bytes`, `count`, `windowSeconds: 60`. `eventId` is the SHA-256 of a per-flush random id and the aggregate key (64 characters, unique across isolates and flushes); `occurredAt` is the minute start.
- Path template: the normalised path of an approved public page or discovery file; per segment, all digits → `:n`, a UUID or 16+ hex characters → `:id`; no query, fragment or trailing slash; a `.md` twin as its HTML path; at most 512 characters, matching `/^\/[^\s?#]{0,511}$/`.
- A batch lost to a network error, timeout, 429 or 5xx is resent once with the same eventIds in the next flush (after `Retry-After`); another 4xx or a second failure drops it; retried events count against the buffer cap, oldest dropped first. No raw IP, query or User-Agent ever leaves the adapter.
