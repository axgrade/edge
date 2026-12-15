---
'@axgrade/edge-core': patch
'@axgrade/edge-cloudflare': patch
'@axgrade/edge-netlify': patch
'@axgrade/edge-next': patch
'@axgrade/edge-node': patch
'@axgrade/edge-vercel': patch
---

Stamp JavaScript host artifacts at build time so their gateway requests report the
package version and a reproducible build hash. The core also accepts an explicitly
undefined `gatewayUrl`, which selects the default gateway.
