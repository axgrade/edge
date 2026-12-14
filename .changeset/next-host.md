---
'@axgrade/edge-next': minor
---

First release of the Next.js host for `@axgrade/edge-core`, configured with `AXGRADE_EDGE_KEY`:

- `withAxgrade(middleware?)` wraps the customer's middleware and runs it first.
- `axgradeDiscoveryRoute()` adds App Router handlers for the discovery and UCP files. A file the customer has of their own always wins.
