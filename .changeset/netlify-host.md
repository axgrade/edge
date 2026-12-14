---
'@axgrade/edge-netlify': minor
---

First release of the Netlify Edge Functions host for `@axgrade/edge-core`, configured with `AXGRADE_EDGE_KEY`:

- `createNetlifyEdgeFunction(Netlify.env)` is the edge function; the origin is reached with `context.next()`.
- `edgeFunctionConfig(prefixes)` routes `GET` and `HEAD` on the approved prefixes, their `.md` twins, the discovery files and the install probe, with Netlify's cache off and `onError: 'bypass'`.
