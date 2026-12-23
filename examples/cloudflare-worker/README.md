# Example: Cloudflare Worker

A small static store (the fictional Northwind Outfitters) on Cloudflare with [`@axgrade/edge-cloudflare`](../../packages/cloudflare) on a route in front of it. It shows the whole integration on one screen and runs on your machine without a Cloudflare account. Private, never published.

| File            | What it is                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------- |
| `src/worker.js` | the integration: one line that re-exports the package's Worker                               |
| `wrangler.toml` | the AxGrade Worker and the route that puts it in front of the site                           |
| `site/`         | the site: static pages served by a second Worker on a Custom Domain, unaware of AxGrade      |
| `test/`         | runs both Workers with a stand-in gateway: markdown for an approved page, the rest unchanged |

## Your site is already behind Cloudflare

You need only `src/worker.js` and `wrangler.toml`. It works with any origin behind a proxied DNS record (orange cloud); `site/` is there to give the example something to stand in front of.

1. Install the package and Wrangler in a folder of their own: `npm install @axgrade/edge-cloudflare wrangler`.
2. Copy `src/worker.js` and `wrangler.toml`, put your host and zone in `routes`, and remove the `[dev]` block. Keep the route on the whole host (`www.example.com/*`): `/llms.txt`, `/.well-known/*` and the installation probe are served only on paths it covers.
3. Store the edge key from the AxGrade dashboard as a secret, then deploy:

   ```sh
   npx wrangler secret put AXGRADE_EDGE_KEY
   npx wrangler deploy
   ```

Do not give the AxGrade Worker a Custom Domain: there it would be the origin itself, with no site behind it. If your site is a Worker, it must be on a Custom Domain, as in `site/wrangler.toml`: Cloudflare runs one Worker per route, so a site on a route of the same host would not run behind this one.

## Run it locally

From the repository root, once: `pnpm install` and `pnpm --filter '@axgrade/example-cloudflare-worker^...' build`. Then, in this folder, in two terminals (the scripts fetch a pinned Wrangler with `pnpm dlx`; it is not a dependency because its packages have install scripts, which this workspace does not run; `strict-dep-builds=false` skips them instead of failing):

```sh
pnpm dev:site   # the site alone, http://127.0.0.1:8788
pnpm dev        # the AxGrade Worker in front of it, http://127.0.0.1:8787
```

Without a key the Worker passes every request through, so both addresses answer the same. An edge key works only for the host it was issued for, so real markdown shows up after a deploy; `pnpm test` shows it locally with a stand-in gateway (local only, not in CI).

## Deploy the example

1. Replace `shop.example.com` and `example.com` in both `wrangler.toml` files with a host and zone of yours. The host must have no DNS record yet: the Custom Domain creates it.
2. `pnpm deploy:site`, then `pnpm run wrangler secret put AXGRADE_EDGE_KEY` and `pnpm run deploy`.
3. Check it:

   ```sh
   curl -sI https://shop.example.com/about                                                    # the site, unchanged
   curl -s -H 'Accept: text/markdown' https://shop.example.com/products/summit-down-jacket   # markdown, once approved
   ```

| Setting                    | Kind               | Value                                                                              |
| -------------------------- | ------------------ | ---------------------------------------------------------------------------------- |
| `AXGRADE_EDGE_KEY`         | secret             | the edge key of this host; without it every request goes to the site               |
| `AXGRADE_EDGE_GATEWAY_URL` | `[vars]`, optional | only for another AxGrade environment (staging: `https://api.staging.axgrade.info`) |

To turn it off, remove `routes` from `wrangler.toml` and deploy, or delete the route in the Cloudflare dashboard. How the Worker behaves, what it sends and its limits are in the [package README](../../packages/cloudflare/README.md).
