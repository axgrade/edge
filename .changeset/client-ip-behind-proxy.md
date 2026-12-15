---
'@axgrade/edge-node': patch
'@axgrade/edge-next': patch
---

Pass the right client IP for published IP ranges. Node's Express, Koa and Fastify adapters pass the framework's own client IP (`req.ip`, `ctx.ip`, `request.ip`), so behind a proxy with the framework's trust-proxy setting on, ranges match the visitor instead of the proxy; without it the value is the socket address. Next passes `x-real-ip` when running on Vercel (`VERCEL=1`), which sets it; self-hosted Next still passes none.
