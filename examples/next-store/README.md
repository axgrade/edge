# Example: Next.js store

A fictional store (Northwind Outfitters) on Next.js with `@axgrade/edge-next` set up as the package README says. It exists to rehearse activation end to end on a real HTTPS host: scan, domain proof, a JSON source, the edge key and agent visits. Private, never published.

- Pages: `/`, `/products`, `/products/<slug>` and `/about`, rendered from `public/products.json`, which is also the JSON source to register (`https://<host>/products.json`).
- `middleware.ts` is the package README's, and the only AxGrade file: the middleware serves `/llms.txt`, `/agents.md` and `/.well-known/*` itself where the site has none.
- `/.well-known/axgrade-domain-verification.txt` answers the value of `AXGRADE_DOMAIN_VERIFICATION` (404 while unset): the `https_file` proof of a domain claim, so a `*.vercel.app` host can be verified without DNS.

## Deploy on Vercel

The workspace packages are built in the same deploy, so nothing has to be published first.

1. Import this repository as a Vercel project with Root Directory `examples/next-store` (keep "Include files outside the root directory" on). `vercel.json` installs from the repository root and builds `@axgrade/edge-core` and `@axgrade/edge-next` before `next build`.
2. Environment variables:
   - `AXGRADE_EDGE_GATEWAY_URL`: the gateway of the AxGrade environment (staging: `https://api.staging.axgrade.info`).
   - `AXGRADE_DOMAIN_VERIFICATION`: the `recordValue` of an `https_file` domain claim for the deployment host; redeploy after setting it.
   - `AXGRADE_EDGE_KEY`: the edge key, once activation issues one. Without it the middleware passes every request through.

Locally: `pnpm --filter @axgrade/example-next-store^... build`, then `pnpm exec next dev` in this folder.
