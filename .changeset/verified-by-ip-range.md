---
'@axgrade/edge-core': minor
'@axgrade/edge-cloudflare': patch
'@axgrade/edge-node': patch
'@axgrade/edge-next': patch
'@axgrade/edge-vercel': patch
'@axgrade/edge-netlify': patch
---

Verify agents by the IP ranges their operators publish. `EdgeContext` takes an optional `clientIp`; after a valid Web Bot Auth signature, a declared agent whose address falls in an IPv4 or IPv6 range of the operator directory is counted as `verified` with that operator. The address is only compared inside the adapter and never reaches telemetry, cache keys or the gateway. Hosts pass it from a trusted source: Cloudflare `CF-Connecting-IP`, Node the socket's `remoteAddress`, Vercel `x-real-ip`, Netlify `context.ip`; Next.js middleware has no trusted address and passes none.
