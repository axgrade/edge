---
'@axgrade/edge-core': patch
'@axgrade/edge-node': patch
'@axgrade/edge-next': patch
'@axgrade/edge-cloudflare': patch
---

Harden discovery files and fallbacks.

- **Discovery files:** only inert content types are served (plain text, markdown and JSON in UTF-8, and the RFC 9727 api-catalog type), always with `X-Content-Type-Options: nosniff`. A public file is fetched without following redirects, from no unspecified, private, shared (100.64/10), loopback or link-local host (IPv4-mapped IPv6 judged by its IPv4), and is dropped above 1 MiB. A download that outlives its generation is no longer cached into the next one.
- **Cache failures:** a failing cache read or write no longer costs the markdown answer; the write runs after the response when the runtime allows it.
- **Telemetry:** `Retry-After` waits at most one hour, and a 429 keeps the remaining batches of that flush for the retry.
- **Node:** an origin 404 on a discovery path is held up to 1 MiB, and an origin `nosniff` is kept on the replacement.
- **Next.js:** any core failure returns your middleware's continuation instead of a 500.
- **Cloudflare:** without `AXGRADE_EDGE_KEY` the Worker answers from the origin and builds nothing.
