# @axgrade/edge-next

## 0.1.1

### Patch Changes

- check the origin on every root discovery file the gateway lists
  
  The Next, Vercel, Node and Netlify hosts each kept their own list of
  discovery paths (/llms.txt, /agents.md), so /openapi.json and the new
  root files reached the site's own 404 and were never served. The list
  now lives in the core, equal to the backend's discovery file formats.
- Updated dependencies
  - @axgrade/edge-core@0.1.1

## 0.1.0

### Minor Changes

- 6107f0d: Serve the discovery files from the middleware, with no route to add. For `/llms.txt`, `/agents.md` and `/.well-known/*` the middleware asks the site itself with a `HEAD` request (`x-axgrade-origin-check: 1`, timeout 1.5 s), as the Vercel host does, and serves the manifest's file only when the site answers `404`. `axgradeDiscoveryRoute` is removed (the package was never published), and the recommended matcher now also lists `/llms.txt` and `/.well-known/:path*`.
- 322eb3f: First release of the Next.js host for `@axgrade/edge-core`, configured with `AXGRADE_EDGE_KEY`:
  
  - `withAxgrade(middleware?)` wraps the customer's middleware and runs it first.
  - `axgradeDiscoveryRoute()` adds App Router handlers for the discovery and UCP files. A file the customer has of their own always wins.

### Patch Changes

- c4514c2: Pass the right client IP for published IP ranges. Node's Express, Koa and Fastify adapters pass the framework's own client IP (`req.ip`, `ctx.ip`, `request.ip`), so behind a proxy with the framework's trust-proxy setting on, ranges match the visitor instead of the proxy; without it the value is the socket address. Next passes `x-real-ip` when running on Vercel (`VERCEL=1`), which sets it; self-hosted Next still passes none.
- cfca190: Stamp JavaScript host artifacts at build time so their gateway requests report the
  package version and a reproducible build hash. The core also accepts an explicitly
  undefined `gatewayUrl`, which selects the default gateway.
- 88c99a3: On `next start` the middleware now takes the site host from the `Host` header instead of Next's own listening hostname (`localhost`), so the canonical `Link`, the probe and representations name the real site. A new `hosts` option lists the installation's verified hosts: other hosts pass through, and `X-Forwarded-Host` / `X-Forwarded-Proto` from a reverse proxy count only when they name one of them. `withAxgrade` and `axgradeDiscoveryRoute` now read `AXGRADE_EDGE_KEY` and `AXGRADE_EDGE_GATEWAY_URL` for any option not passed. On Vercel nothing changes.
- fd69db2: Harden discovery files and fallbacks.
  
  - **Discovery files:** only inert content types are served (plain text, markdown and JSON in UTF-8, and the RFC 9727 api-catalog type), always with `X-Content-Type-Options: nosniff`. A public file is fetched without following redirects, from no unspecified, private, shared (100.64/10), loopback or link-local host (IPv4-mapped IPv6 judged by its IPv4), and is dropped above 1 MiB. A download that outlives its generation is no longer cached into the next one.
  - **Cache failures:** a failing cache read or write no longer costs the markdown answer; the write runs after the response when the runtime allows it.
  - **Telemetry:** `Retry-After` waits at most one hour, and a 429 keeps the remaining batches of that flush for the retry.
  - **Node:** an origin 404 on a discovery path is held up to 1 MiB, and an origin `nosniff` is kept on the replacement.
  - **Next.js:** any core failure returns your middleware's continuation instead of a 500.
  - **Cloudflare:** without `AXGRADE_EDGE_KEY` the Worker answers from the origin and builds nothing.
- 4866dda: Verify agents by the IP ranges their operators publish. `EdgeContext` takes an optional `clientIp`; after a valid Web Bot Auth signature, a declared agent whose address falls in an IPv4 or IPv6 range of the operator directory is counted as `verified` with that operator. The address is only compared inside the adapter and never reaches telemetry, cache keys or the gateway. Hosts pass it from a trusted source: Cloudflare `CF-Connecting-IP`, Node the socket's `remoteAddress`, Vercel `x-real-ip`, Netlify `context.ip`; Next.js middleware has no trusted address and passes none.
- Updated dependencies
- Updated dependencies [ef7bb59]
- Updated dependencies [cfca190]
- Updated dependencies [4296e02]
- Updated dependencies [fd69db2]
- Updated dependencies [70f5933]
- Updated dependencies [d087040]
- Updated dependencies [4866dda]
  - @axgrade/edge-core@0.1.0
