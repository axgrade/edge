# Example: Next.js store

A store on Next.js (by default the fictional Northwind Outfitters; brand it with the variables below) with `@axgrade/edge-next` set up as the package README says. It exists to rehearse activation end to end on a real HTTPS host: scan, domain proof, a JSON source, the edge key and agent visits. Private, never published.

- Pages: `/`, `/products`, `/products/<slug>` and `/about`, rendered from `public/products.json`, which is also the JSON source to register (`https://<host>/products.json`). Every page is server-rendered, so its content is in the HTML without JavaScript. The home lists every product with its price and link, and carries Organization and WebSite JSON-LD; `/about` holds the contact and returns policy. Each page has a canonical URL, a meta description and Open Graph tags.
- Any unknown URL answers `404`, in markdown when `Accept` ranks `text/markdown` above `text/html` and as a short page otherwise (`app/[...missing]/route.ts`).
- `middleware.ts` is the package README's, and the only AxGrade file: the middleware serves `/llms.txt`, `/agents.md`, `/.well-known/*` and `/mcp` itself where the site has none.
- `/.well-known/axgrade-domain-verification.txt` answers the value of `AXGRADE_DOMAIN_VERIFICATION` (404 while unset): the `https_file` proof of a domain claim, so a `*.vercel.app` host can be verified without DNS.

## Deploy on Vercel

The workspace packages are built in the same deploy, so nothing has to be published first.

1. Import this repository as a Vercel project with Root Directory `examples/next-store` (keep "Include files outside the root directory" on). `vercel.json` installs from the repository root and builds `@axgrade/edge-core` and `@axgrade/edge-next` before `next build`.
2. Environment variables:
   - `AXGRADE_EDGE_GATEWAY_URL`: the gateway of the AxGrade environment (staging: `https://api.staging.axgrade.info`).
   - `AXGRADE_DOMAIN_VERIFICATION`: the `recordValue` of an `https_file` domain claim for the deployment host; redeploy after setting it.
   - `AXGRADE_EDGE_KEY`: the edge key, once activation issues one. Without it the middleware passes every request through.
   - Store identity, all optional; each defaults to the Northwind Outfitters text:
     - `STORE_NAME`: the brand name. When set, the footer drops the "fictional store" line.
     - `STORE_DESCRIPTION`: one or two sentences about the store, used in the home, the meta description, Open Graph and JSON-LD.
     - `NEXT_PUBLIC_SITE_URL`: the public origin, for example `https://shop.example` (canonical URLs, Open Graph, JSON-LD).
     - `STORE_EMAIL`: the support address (contact point and pages).
     - `STORE_LOGO_URL`: the logo image (default `/logo.svg`).
     - `STORE_SAME_AS`: comma-separated `https://` profile URLs for JSON-LD `sameAs` (left out when empty).
     - `STORE_STREET`, `STORE_CITY`, `STORE_REGION`, `STORE_POSTAL_CODE`, `STORE_COUNTRY`: the postal address.

Locally: `pnpm --filter @axgrade/example-next-store^... build`, then `pnpm exec next dev` in this folder.
