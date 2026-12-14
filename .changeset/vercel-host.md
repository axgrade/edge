---
'@axgrade/edge-vercel': minor
---

First release of the Vercel Routing Middleware host for `@axgrade/edge-core`, configured with `AXGRADE_EDGE_KEY`:

- `createVercelMiddleware(process.env)` is the default export of `middleware.ts`; the origin is reached with `next()`.
- The Link alternate is added to approved HTML pages that do not send their own `Link`.
- Discovery and UCP files are served when the site answers `404`, checked with a `HEAD` request to the deployment.
