# @axgrade/edge-netlify

## 0.2.1

### Patch Changes

- Updated dependencies
  - @axgrade/edge-core@0.3.0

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

### Patch Changes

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

- 3dfd82f: First release of the Netlify Edge Functions host for `@axgrade/edge-core`, configured with `AXGRADE_EDGE_KEY`:
  
  - `createNetlifyEdgeFunction(Netlify.env)` is the edge function; the origin is reached with `context.next()`.
  - `edgeFunctionConfig(prefixes)` routes `GET` and `HEAD` on the approved prefixes, their `.md` twins, the discovery files and the install probe, with Netlify's cache off and `onError: 'bypass'`.

### Patch Changes

- cfca190: Stamp JavaScript host artifacts at build time so their gateway requests report the
  package version and a reproducible build hash. The core also accepts an explicitly
  undefined `gatewayUrl`, which selects the default gateway.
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
