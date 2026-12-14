## What changes

<!-- One or two sentences. Link the issue. -->

## Runtimes affected

- [ ] core
- [ ] host(s): <!-- node, next, vercel, netlify, cloudflare-worker, wordpress -->

## Checklist

- [ ] Tests prove the change (a failing test first for a bug fix)
- [ ] Every failure path still passes the request through to the origin
- [ ] No visitor data reaches the gateway or telemetry
- [ ] `pnpm changeset` added for each published package changed
- [ ] `pnpm verify` passes
