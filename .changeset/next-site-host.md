---
'@axgrade/edge-next': patch
---

On `next start` the middleware now takes the site host from the `Host` header instead of Next's own listening hostname (`localhost`), so the canonical `Link`, the probe and representations name the real site. A new `hosts` option lists the installation's verified hosts: other hosts pass through, and `X-Forwarded-Host` / `X-Forwarded-Proto` from a reverse proxy count only when they name one of them. `withAxgrade` and `axgradeDiscoveryRoute` now read `AXGRADE_EDGE_KEY` and `AXGRADE_EDGE_GATEWAY_URL` for any option not passed. On Vercel nothing changes.
