# Node runtime conformance

Runs the edge conformance suite over HTTP against the Node host (`@axgrade/edge-node`, through its published entry point) on real Node, with each of its frameworks: Express, Koa and Fastify. Test fixture only: private, never published, never deployed.

```sh
sh e2e/node/run.sh   # from the repository root, after pnpm install
```

The script builds the core, the conformance kit and the host, then for each framework in turn starts `serve.mjs <framework>`, waits for it, runs `node packages/conformance/dist/cli.js` and stops the server. A failing run fails the script. CI runs it in the `runtime conformance` job.

`serve.mjs` mounts the middleware as the README of `packages/node` shows, with the suite's key and gateway (`http://127.0.0.1:4802`):

- the site on `http://127.0.0.1:8787`; its own handler relays the suite's fixture origin (`http://127.0.0.1:4801`) unchanged, redirects included;
- the framework's trust-proxy setting on (Express `trust proxy`, Koa `app.proxy`, Fastify `trustProxy`), so the client IP is the one the suite sends;
- `POST http://127.0.0.1:8788/_axgrade/test/reset`, on its own port so the middleware never sees it. Reset closes the server and starts a new one with a new middleware: no manifest, telemetry buffer or cached representation survives. There is no refresh route: the host fetches the manifest on demand.

Express, Fastify and Koa are pinned here (same versions as the host's dev dependencies) because the workspace member needs them to resolve; no install script runs.
