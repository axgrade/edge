# @axgrade/edge-vercel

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

- 3dfd82f: First release of the Vercel Routing Middleware host for `@axgrade/edge-core`, configured with `AXGRADE_EDGE_KEY`:
  
  - `createVercelMiddleware(process.env)` is the default export of `middleware.ts`; the origin is reached with `next()`.
  - The Link alternate is added to approved HTML pages that do not send their own `Link`.
  - Discovery and UCP files are served when the site answers `404`, checked with a `HEAD` request to the deployment.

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
