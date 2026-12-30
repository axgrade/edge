# @axgrade/edge-vercel

## 0.2.0

### Minor Changes

- install without a key
  
  createVercelMiddleware accepts a second argument with hosts, installation and domainProof. With
  installation, the public id AxGrade gives you, it uses the identity Vercel gives your production
  deployment, so there is no secret to store. Previews and local runs call nothing and stay as they
  are. With domainProof it answers the domain verification file on your hosts. If you already set
  AXGRADE_EDGE_KEY nothing changes, and you do not need to act.

### Patch Changes

- Updated dependencies
  - @axgrade/edge-core@0.3.0

## 0.1.2

### Patch Changes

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
