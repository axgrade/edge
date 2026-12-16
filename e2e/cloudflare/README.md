# Cloudflare runtime conformance

Runs the edge conformance suite over HTTP against the Worker release bundle (`packages/cloudflare/dist/bundle/axgrade-worker.js`, the file customers deploy) on workerd, the Workers runtime. Test fixture only: private, never published, never deployed, no Cloudflare account.

```sh
sh e2e/cloudflare/run.sh   # from the repository root, after pnpm install
```

The script builds the core, the conformance kit and the bundle, starts `serve.mjs`, waits for it, runs `node packages/conformance/dist/cli.js` and stops workerd on exit. CI runs it in the `runtime conformance` job.

`serve.mjs` starts workerd through [Miniflare](https://www.npmjs.com/package/miniflare), the engine of `wrangler dev`, pinned in `package.json`, with:

- the bundle as the Worker, on `http://127.0.0.1:8787`, with the suite's key and gateway (`http://127.0.0.1:4802`) as bindings;
- the zone's origin: the Worker's `fetch(request)` to its own host goes to the suite's fixture origin (`http://127.0.0.1:4801`) and relays redirects, as a subrequest to the origin does on Cloudflare;
- `POST http://127.0.0.1:8788/_axgrade/test/reset`, on its own port so the Worker never sees it. A Worker cannot drop its own isolate, so reset replaces workerd: no manifest, telemetry buffer or cached representation survives. There is no refresh route: the Worker fetches the manifest on demand.

Why Miniflare and not `wrangler dev`: `wrangler dev` exposes neither the outbound hook that stands in for the origin nor a restart between cases. Why here and not in `packages/`: it is a workspace member only to pin Miniflare in the lockfile; the package policy applies to published packages. workerd and sharp come as platform binaries through `optionalDependencies`; their install scripts stay off (`ignoredBuiltDependencies` in `pnpm-workspace.yaml`).

A new host copies this folder: `e2e/<host>/run.sh` plus one entry in the job's `matrix.host`.
