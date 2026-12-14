---
'@axgrade/edge-node': minor
---

First release of the Node.js host (Express, Fastify, Koa) for `@axgrade/edge-core`, configured with `AXGRADE_EDGE_KEY`. On discovery paths only, it holds the origin's answer (up to 64 KiB) so the core can serve the discovery and UCP files when the origin answers 404.
