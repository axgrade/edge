# Example: Next.js store

A store on Next.js (by default the fictional Northwind Outfitters; brand it with the variables below) with `@axgrade/edge-next` set up as the package README says. It exists to rehearse activation end to end on a real HTTPS host: scan, domain proof, a JSON source, the edge key and agent visits. Private, never published.

- Pages: `/`, `/products`, `/products/<slug>`, `/about`, `/contact`, `/privacy` and `/developers`, rendered from `public/products.json`, which is also the JSON source to register (`https://<host>/products.json`). These pages are prerendered, so their content is in the HTML without JavaScript. The home lists every product with its price and link, and carries Organization and WebSite JSON-LD; `/about` holds the contact and returns policy. `/products/<slug>` carries Product JSON-LD built from the values it shows (`app/product-structured-data.ts`). `/privacy` describes only what this code and the edge do, so update it when either changes. Each page has a canonical URL, a meta description and Open Graph tags.
- Shop pages, each built with a different rendering mode on the same catalog (`app/products.ts` and `app/merchandising.ts`, also served as JSON under `/api/`), to see what a crawler that does not run JavaScript can extract. The navigation and the home link to all of them, and `app/sitemap.ts` lists them. `test/rendering.test.mjs` pins the table below: `pnpm test` in this folder builds the store, serves it and checks every route's initial HTML (local only, not in CI).

| Route                                                             | Rendering mode                                                                                                                                        | Where the data lives                                      | What a non-JS crawler extracts                                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `/`, `/products`, `/about`, `/contact`, `/privacy`, `/developers` | Prerendered at build                                                                                                                                  | HTML (plus JSON-LD on `/`)                                | everything: names, prices, stock, policy                                                                        |
| `/products/<slug>`                                                | Prerendered at build                                                                                                                                  | HTML plus Product, Offer and BreadcrumbList JSON-LD       | everything: current and regular price, stock, sizes, rating, reviews, collections, related products and returns |
| `/collections`, `/collections/<slug>`                             | Server-rendered on every request (`force-dynamic`, `Cache-Control: no-store`)                                                                         | HTML, no JSON-LD                                          | the collection and its products with prices                                                                     |
| `/deals`                                                          | Client-side: the page is a shell, the list loads from `/api/deals` after hydration                                                                    | JSON route `/api/deals`                                   | only the heading and "Loading deals…"; no product or sale price                                                 |
| `/gift-guide`                                                     | Data in the React Server Components payload, drawn only after hydration                                                                               | flight payload (`self.__next_f.push` scripts in the HTML) | no visible pick; the names and notes exist only inside the script payload                                       |
| `/catalog` (`?page=N`)                                            | Server renders 6 products per page; "Load more" appends the next page from `/api/products?page=N`, with a plain `<a href="/catalog?page=2">` fallback | HTML for the page asked, JSON route for the rest          | the first 6 products, and the other 4 by following the link to `?page=2`                                        |

- `/developers` documents the read-only JSON API: `/api/products?page=N`, `/api/products/<slug>/details` and `/api/deals`. Every `/api` failure answers `{ "error": "<message>" }`: 400 for an invalid `page`, 404 for a page past the last one, an unknown slug or an unknown route.
- `/pricing.md` is the price list as a markdown table, built from the same catalog. No page links to it, so a source that crawls the pages does not read each price twice.
- `/privacy` (agent visits and MCP) and `/developers` (`/mcp`, `/openapi.json`, `/llms.txt`) describe the agent features only while `AXGRADE_EDGE_KEY` is set at build time, so redeploy after setting or removing it.
- `/sitemap.xml` is the store's own (`app/sitemap.ts`), so the origin's file wins over the AxGrade one the middleware would otherwise serve there.
- Any unknown URL answers `404`, in markdown when `Accept` ranks `text/markdown` above `text/html` and as a short page otherwise (`app/[...missing]/route.ts`).
- The footer of every page links `/llms.txt` and `/agents.md` ("For AI agents"), visible to everyone, while `AXGRADE_EDGE_KEY` is set; without the key the middleware serves no agent file, so the links are left out. Text-only fetchers drop `<head>`, and assistants mostly open URLs they have seen in the page.
- Every page renders `AxgradeHead` with its path, so a listed page names its `.md` twin, `/llms.txt` and the MCP server card in `<head>`, and an approved page loads the WebMCP script while the manifest turns it on. The prerendered pages take a change of that option within about an hour (`revalidate` in `app/layout.tsx`); the `force-dynamic` ones once the manifest is refreshed.
- `middleware.ts` is the package README's, and the only AxGrade middleware file: the middleware serves `/llms.txt`, `/agents.md`, `/.well-known/*` and `/mcp` itself where the site has none.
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
