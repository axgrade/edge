# Behaviour contract (ADR-287, ADR-133)

Every code-running adapter behaves the same; the conformance suite is the gate for every release. Full description for humans: `docs/architecture.md`.

## Request handling

1. Only `GET` and `HEAD` are ever answered by the adapter. Everything else passes through untouched.
2. A request gets markdown when its path is approved by the manifest (`approvedPrefixes`, `pathHashes` = SHA-256 of the normalised path) **and** either `Accept` ranks `text/markdown` above `text/html`, or the path is the `.md` twin of an approved path.
3. Markdown responses carry `Content-Type: text/markdown; charset=utf-8`, `Cache-Control: private, max-age=300`, `Vary: Accept`, a canonical `Link` to the HTML URL and `X-AxGrade-Generation`.
4. HTML of an approved path gets one header added: `Link: <path.md>; rel="alternate"; type="text/markdown"`. The body is not touched (WebMCP injection is Cloudflare-only, ADR-134).
5. Everything else is byte-for-byte pass-through.
6. `/_axgrade/probe/<nonce>` is forwarded to the gateway with the installation credential (installation verification, AXG-588).

## Manifest

- Fetched from the gateway with the installation credential, cached for `ttlSeconds`, served stale up to `staleWindowSeconds` while refreshing.
- Pass everything through when the manifest is missing, invalid, older than `ttlSeconds + staleWindowSeconds`, or has an unknown major `contractVersion` (`packages/core/src/contract-version.ts`).
- The schema is the backend's, pinned in `contracts/edge-manifest.pin.json`; never edit it by hand.

## Gateway calls

- Every call carries `X-AxGrade-Edge: <runtime>/<semver>+<sha256>` and the installation credential; nothing from the visitor's request (cookies, `Authorization`, IP, User-Agent) is forwarded.
- Short timeouts; any error, timeout or non-200 answer → pass-through. A `401` means the credential was revoked: pass everything through until the next manifest refresh succeeds.

## Cache

- Through a port; the default is an in-memory LRU. Keys follow `tenant|host|path|generation|format`, so a new generation or another tenant never hits an old entry.

## Classification and telemetry

- Classify agents by Web Bot Auth signature (Ed25519, WebCrypto) and published IP ranges from the operator directory named in the manifest; else the declared User-Agent level. `agent_browser` is never opted in.
- Aggregate `agent.visit` per minute by path hash, class, level, format and outcome in a bounded buffer; flush after the response (`waitUntil`, timer or shutdown hook); drop on failure. No raw IP or User-Agent ever leaves the adapter.
