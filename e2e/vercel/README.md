# Vercel runtime conformance

Runs the edge conformance suite over HTTP against `@axgrade/edge-vercel` on the Edge Runtime, the runtime of Vercel Routing Middleware. Test fixture only: private, never published, never deployed, no Vercel account.

```sh
sh e2e/vercel/run.sh   # from the repository root, after pnpm install
```

The script builds the core, the conformance kit and the package, starts `serve.mjs`, waits for it, runs `node packages/conformance/dist/cli.js` and stops the runtime on exit. CI runs it in the `runtime conformance` job.

`serve.mjs`, with [`edge-runtime`](https://www.npmjs.com/package/edge-runtime) (the runtime of `vercel dev`) and [rolldown](https://www.npmjs.com/package/rolldown) pinned in `package.json`:

- bundles `middleware.mjs`, the README's `middleware.ts` without a matcher (so it runs on every path), into one script with the package's published entry (`dist`), as Vercel's build does, and evaluates it in the Edge Runtime with the suite's key and gateway (`http://127.0.0.1:4802`) as `process.env`;
- serves it on `http://127.0.0.1:8787` as Vercel does: `x-real-ip` set to the client's address, the default export called with the request and a `waitUntil` context, and on `next()` (`x-middleware-next`) the suite's fixture origin (`http://127.0.0.1:4801`) served with the middleware's headers, as `packages/vercel/test/support/vercel-platform.ts` models it; redirects are relayed, not followed;
- `POST http://127.0.0.1:8788/_axgrade/test/reset`, on its own port so the middleware never sees it. The Edge Runtime cannot drop its context or pending timers, so reset replaces the process that runs it: no manifest, telemetry buffer or cached representation survives. There is no refresh route: the middleware fetches the manifest on demand.

Why not `vercel dev`: it needs a login and a linked project. Why here and not in `packages/`: it is a workspace member only to pin the Edge Runtime and rolldown in the lockfile; the package policy applies to published packages. Neither needs an install script.
