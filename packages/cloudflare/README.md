# @axgrade/edge-cloudflare (planned)

Cloudflare Worker host of `@axgrade/edge-core`. Runtime id `cloudflare` in `X-AxGrade-Edge`.

- Entry criterion: a proxied Cloudflare zone (ADR-287, runtime #1).
- Ships to npm and as a Worker bundle on the GitHub release, with its SHA-256.
- Tracked in AXG-591 (core) and the Cloudflare host issue.

Create it with `pnpm new:package cloudflare "<description>"` (keeps this README).
