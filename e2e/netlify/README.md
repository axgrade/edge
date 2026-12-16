# Netlify runtime conformance

Runs the edge conformance suite over HTTP against the Netlify edge function on Deno, the runtime of Netlify Edge Functions. The function file is `netlify/edge-functions/axgrade.mjs`, the one the package README tells customers to add, importing the built `@axgrade/edge-netlify`. Test fixture only: private, never published, never deployed, no Netlify account.

```sh
sh e2e/netlify/run.sh   # from the repository root, after pnpm install
```

The script builds the core, the conformance kit and the host, starts `serve.mjs`, waits for it, runs `node packages/conformance/dist/cli.js` and stops Deno on exit. CI runs it in the `runtime conformance` job.

`serve.mjs` starts Deno on `site.mjs` with the suite's key and gateway (`http://127.0.0.1:4802`) as the site's environment variables, and serves `POST http://127.0.0.1:8889/_axgrade/test/reset` on its own port so the function never sees it. An edge function cannot drop its own isolate, so reset replaces the Deno process: no manifest or telemetry buffer survives. There is no refresh route: the function fetches the manifest on demand.

`site.mjs` is the smallest shim of what Netlify adds around the function, on `http://127.0.0.1:8888`:

- the `Netlify.env` global, read from the process environment (`--allow-env` lists only the two variables);
- the function config's routing: methods outside `config.method` go to the site without the function (the path `['/']` covers every path), and `onError: 'bypass'` serves the site when the function throws;
- the context: `next()` goes to the suite's fixture origin (`http://127.0.0.1:4801`) with the visitor's headers and relays redirects, `ip` is the peer address Deno reports, `waitUntil` lets the work finish in the running process.

Why Deno and not `netlify dev`: netlify-cli is a large dependency tree with install scripts, and its local edge runtime exposes neither a stand-in for the origin nor a restart between cases. Deno comes from the [`deno`](https://www.npmjs.com/package/deno) npm package, pinned in `package.json`: the binary is the platform package of its `optionalDependencies`, found through the package's own `install_api.cjs`, so the CI job needs no setup step; its install script stays off (`ignoredBuiltDependencies` in `pnpm-workspace.yaml`).
