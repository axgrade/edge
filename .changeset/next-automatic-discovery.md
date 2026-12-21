---
'@axgrade/edge-next': minor
---

Serve the discovery files from the middleware, with no route to add. For `/llms.txt`, `/agents.md` and `/.well-known/*` the middleware asks the site itself with a `HEAD` request (`x-axgrade-origin-check: 1`, timeout 1.5 s), as the Vercel host does, and serves the manifest's file only when the site answers `404`. `axgradeDiscoveryRoute` is removed (the package was never published), and the recommended matcher now also lists `/llms.txt` and `/.well-known/:path*`.
