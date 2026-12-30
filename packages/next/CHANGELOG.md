# @axgrade/edge-next

## 0.3.0

### Minor Changes

- install on Vercel without a key
  
  withAxgrade accepts installation, the public id AxGrade gives you, and uses the identity Vercel
  gives your production deployment, so there is no secret to store. Previews, local runs and other
  platforms call nothing and stay as they are. It also accepts domainProof, which answers the
  domain verification file on your hosts before your middleware runs. AxgradeHead still needs the
  key. If you already set AXGRADE_EDGE_KEY nothing changes, and you do not need to act.

### Patch Changes

- Updated dependencies
  - @axgrade/edge-core@0.3.0

## 0.2.1

### Patch Changes

- accept the middleware of next-auth and Auth.js in withAxgrade
  
  withAxgrade(withAuth(...)) and withAxgrade(auth(...)) failed the type
  check of next build, because these libraries type the parameters of their
  middleware in their own way. They now need no type assertion. Nothing
  changes when the site runs, and there is nothing to do on a site that
  already builds.
- respect the site's middleware on rewrites and .md twins
  
  The answer of your middleware now also decides when it rewrites to
  another page, and a .md address follows the answer your middleware gives
  for the page itself. A rewrite to the same page under a prefix, such as
  a language, works as before. There is nothing to change in your site.

## 0.2.0

### Minor Changes

- serve MCP, home markdown and discovery links on the site's own domain
  
  When the manifest names an MCP server, every adapter now answers exactly /mcp
  on the site's domain with MCP Streamable HTTP, relayed to that fixed server.
  The site is asked first: a site with its own /mcp keeps it. Only the body (at
  most 1 MiB), the MCP headers and a Bearer Authorization are relayed; cookies,
  the site's own credentials and every other header stay on the site, and no
  Set-Cookie comes back. Answers stream unbuffered and carry
  X-AxGrade-Installation. The WordPress plugin relays POST and DELETE and
  answers GET /mcp with 405 and Allow, as the transport allows for a server
  without an event stream. Netlify's function config now also takes POST and
  DELETE, which the core passes straight to the site on any other path.
  
  After the response, every adapter reports to the gateway who answers /mcp
  (PUT /v1/edge/mcp-origin with the edge key and only { host, status }:
  served or origin_owned) when it changes and at most every 6 hours, retrying
  after Retry-After or a minute; WordPress sends it from WP-Cron. A HEAD /mcp
  reports without being relayed. Nothing is reported without an MCP server in
  the manifest, and no visitor ever waits for the report.
  
  The home page now answers an Accept that prefers markdown with the manifest's
  /index.md file and Vary: Accept, and its HTML gets Vary: Accept and one RFC
  8288 Link per discovery file the manifest serves (/index.md, /sitemap.xml,
  /openapi.json, /.well-known/api-catalog, /.well-known/ard.json). Every HTML
  page the adapter negotiates now carries Vary: Accept.
  
  The Next.js recommended matcher adds '/mcp'.
- serve the WebMCP script and load it on approved pages
  
  When WebMCP is turned on for your installation, your domain serves
  /.well-known/axgrade/webmcp.js, and your approved pages load it with one
  deferred, same-origin script tag, so agents that drive a browser can call your
  site's tools. It is off by default, and while it is off nothing changes.
  
  Cloudflare adds the tag itself. In Next.js, AxgradeHead renders it, with an
  optional nonce for a strict Content Security Policy. In Node, axgradeHead(req)
  returns it. On Vercel and Netlify without Next.js, add the tag to your template.
  Pages outside your approved paths are never changed.
- add AxgradeHead for the agent version links in <head>
  
  <AxgradeHead path="/page" /> is an async server component that renders the
  <link> tags (the .md twin, /llms.txt and the MCP server card) of a page with an
  announced markdown twin, and nothing otherwise. It reads the manifest with
  AXGRADE_EDGE_KEY in the rendering process; React 19 hoists the tags into
  <head>. react is now a peer dependency (already required by Next.js).

### Patch Changes

- wait for the manifest on the first render so prerendered pages keep their tags
- always end a gateway call at its timeout
  
  On Node.js up to at least 26.13, a call to a gateway that accepted the
  connection and then went silent could wait far past its timeout: the timeout
  was set on the Request, which holds it weakly, so a garbage collection during
  the call lost it and the visitor kept waiting. This affected every gateway
  call (manifest, markdown, discovery files, telemetry) and, on Next.js and
  Vercel, the check of the site's own discovery files. The timeout now goes to
  fetch itself, which keeps it, so the site's own answer is served on time also
  when the gateway stalls in the middle of a body.
  
  Update if you run the adapter on Node.js, Next.js or Vercel.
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
