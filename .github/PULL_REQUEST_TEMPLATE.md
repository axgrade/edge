## What changes

<!-- One or two sentences. Link the issue. -->

## Runtimes affected

- [ ] core
- [ ] host(s): <!-- node, next, vercel, netlify, cloudflare-worker, wordpress -->

## Checklist

- [ ] Tests prove the change (a failing test first for a bug fix)
- [ ] Every failure path still passes the request through to the origin
- [ ] No visitor data reaches the gateway or telemetry
- [ ] Commits that change a published package are `feat`/`fix` (`!` when breaking) and tell customers what changes; CI writes the changeset
- [ ] `pnpm verify` passes
