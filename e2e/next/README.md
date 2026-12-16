# Next.js runtime conformance

Runs the edge conformance suite over HTTP against a sample Next.js app that uses `@axgrade/edge-next` as its README says, built with `next build` and served by `next start`. Test fixture only: private, never published, never deployed.

```sh
sh e2e/next/run.sh   # from the repository root, after pnpm install
```

The script builds the core, the conformance kit and the host, runs `next build`, starts `serve.mjs`, waits for it, runs `node packages/conformance/dist/cli.js --profile middleware-origin-link` and stops Next on exit. CI runs it in the `runtime conformance` job.

The sample:

- `middleware.js` is `withAxgrade()` with the recommended matcher; `app/agents.md` and `app/.well-known/[...path]` are discovery route handlers. There is no `app/llms.txt`: the site serves its own `/llms.txt`, and the package README adds a route only where the site has none.
- `pages/[[...path]].js` stands for the site's own pages and files: its `getServerSideProps` writes what the suite's fixture origin (`http://127.0.0.1:4801`) answers, so Next serves it as one of its pages, middleware headers included. It is a Pages Router page because Next adds `Vary: rsc, next-router-state-tree, …` to every App Router answer, and a fallback rewrite because `next start` drops the middleware's headers on a path proxied to an external origin.
- The page sets the origin's own `Link` itself, and a route's header wins over the middleware's, hence the `middleware-origin-link` profile (the host's in-process run models a `next.config.js` `headers()` Link, which the middleware replaces).
- `next.config.mjs` turns compression off (as behind a compressing proxy): Next's gzip adds `Vary: Accept-Encoding` to every answer, with or without the middleware.
- `run.sh` exports the suite's key and gateway (`http://127.0.0.1:4802`) for the build and the server.
- `serve.mjs` runs `next start` on `http://127.0.0.1:8787` and `POST http://127.0.0.1:8788/_axgrade/test/reset` on its own port, so the site never sees it. Next keeps the manifest, telemetry buffer and caches in process memory, so reset restarts `next start` on the same build. There is no refresh route: the middleware fetches the manifest on demand.

Supply chain: `next`, `react` and `react-dom` are pinned in `package.json`. Next's SWC and sharp binaries come as platform `optionalDependencies`; their install scripts stay off (`sharp` is already in `ignoredBuiltDependencies`).
