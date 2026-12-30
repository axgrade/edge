# @axgrade/edge-cloudflare

## 0.2.1

### Patch Changes

- Updated dependencies
  - @axgrade/edge-core@0.3.0

## 0.2.0

### Minor Changes

- add the agent version links to the page's <head>
  
  On a page with an announced markdown twin, the Worker now streams the origin's
  2xx text/html answer through HTMLRewriter and appends <link> tags before
  </head>: the .md twin, /llms.txt (rel="describedby") and the MCP server card
  (rel="mcp") when the manifest serves them. It writes them once, skips any href
  the <head> already links, and leaves an answer with Cache-Control: no-transform
  byte for byte. Nothing to configure.
- serve the WebMCP script and load it on approved pages
  
  When WebMCP is turned on for your installation, your domain serves
  /.well-known/axgrade/webmcp.js, and your approved pages load it with one
  deferred, same-origin script tag, so agents that drive a browser can call your
  site's tools. It is off by default, and while it is off nothing changes.
  
  Cloudflare adds the tag itself. In Next.js, AxgradeHead renders it, with an
  optional nonce for a strict Content Security Policy. In Node, axgradeHead(req)
  returns it. On Vercel and Netlify without Next.js, add the tag to your template.
  Pages outside your approved paths are never changed.

### Patch Changes

- send agent visits from serverless instances that get no later request
  
  Agent visits were only sent by a later request reaching the same instance at
  least a minute after them. On serverless hosts (Vercel, Netlify, Cloudflare,
  Next.js middleware) with sparse agent traffic, an instance often gets no such
  request before it is recycled, so its visits were lost and never reached
  AxGrade. Now a request that finds visits buffered, with no flush scheduled
  after it, hands the runtime a flush 5 seconds later (waitUntil): at most one
  per 5 seconds and instance, on top of the existing flush once a minute or at
  500 aggregates. Without waitUntil (Node) the flush runs in the process.
  
  Also fixed: on a host without waitUntil, a due flush was never started.
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - @axgrade/edge-core@0.2.0

## 0.1.0

### Minor Changes

- 65b03b3: First release of the Cloudflare Worker host for `@axgrade/edge-core`. You set one secret, `AXGRADE_EDGE_KEY`. The Worker uses a named cache, `axgrade-representations`, and through the core it serves discovery and UCP files and steps aside when the quota is exhausted.

### Patch Changes

- cfca190: Stamp JavaScript host artifacts at build time so their gateway requests report the
  package version and a reproducible build hash. The core also accepts an explicitly
  undefined `gatewayUrl`, which selects the default gateway.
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
