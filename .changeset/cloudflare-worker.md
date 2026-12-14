---
'@axgrade/edge-cloudflare': minor
---

First release of the Cloudflare Worker host for `@axgrade/edge-core`. You set one secret, `AXGRADE_EDGE_KEY`. The Worker uses a named cache, `axgrade-representations`, and through the core it serves discovery and UCP files and steps aside when the quota is exhausted.
