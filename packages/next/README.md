# @axgrade/edge-next

Next.js host of `@axgrade/edge-core`. Runtime id `nextjs`. A middleware wrapper serves the AxGrade markdown representation of approved pages to agents that ask for it and adds a `Link` alternate header to their HTML; the same middleware serves the AxGrade discovery files (`/llms.txt`, `/agents.md`, `/.well-known/*`, including the UCP profile) when your site has none, with no route to add. Every other request goes to your middleware and your routes.

- Entry criterion: Next.js `^13.5.9 || ^14.2.25 || >=15.2.3` (releases with the CVE-2025-29927 middleware bypass fix), App or Pages Router, on Vercel or `next start`, Edge or Node middleware runtime (ADR-287, runtime #3).
- Out of scope: `output: 'export'` sites (use the Vercel or Netlify host) and body rewrites.
- Tracked in AXG-593.

## Install

```sh
npm install @axgrade/edge-next
```

`next` is a peer dependency; the package adds no other runtime dependency.

## Set up

Set one environment variable: `AXGRADE_EDGE_KEY`, the edge key from the AxGrade dashboard (on Vercel you can also [install without a key](#without-a-key)). `AXGRADE_EDGE_GATEWAY_URL` is optional and only for AxGrade staff; without it the core uses `https://edge.axgrade.info`.

### Middleware

`withAxgrade(middleware?)` returns a Next.js middleware. Pass your existing middleware; without one, requests continue to your routes with `NextResponse.next()`. Your middleware always runs first, on every request the matcher lets through, and its gating (auth, paywall, geo, bot blocking) applies to the markdown too: when it answers with a redirect, a 401 or any response of its own, that answer goes out unchanged and AxGrade is not asked.

```ts
// middleware.ts
import { withAxgrade } from '@axgrade/edge-next';
import { type NextRequest, NextResponse } from 'next/server';

function middleware(request: NextRequest) {
  // your existing middleware, unchanged
  return NextResponse.next();
}

export default withAxgrade(middleware);

export const config = {
  matcher: [
    '/((?!_next/|api/|.*\\.(?!md$)[^/]+$).*)',
    '/llms.txt',
    '/openapi.json',
    '/robots.txt',
    '/sitemap.xml',
    '/mcp',
    '/.well-known/:path*',
  ],
};
```

What it does per request:

| Request                                                                                                  | Answer                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`/`HEAD` of an approved page asking for markdown                                                     | the markdown, from the middleware: `private, max-age=300`, `Vary: Accept` (`Accept, User-Agent` while the manifest opts a class in), `text/plain` when `Accept` does not name `text/markdown`; Next's caches never store it    |
| `GET`/`HEAD` of an approved page asking for HTML                                                         | your middleware's answer plus one `Link: <page.md>; rel="alternate"` header when the manifest lists the page by hash; Next renders the page as usual, with its own `Vary` (see [Caching](#5-caching))                          |
| `GET /` asking for markdown, when the manifest lists `/index.md`                                         | that file as `text/markdown`, `private, max-age=300`, `Vary: Accept`                                                                                                                                                           |
| `GET /` asking for HTML                                                                                  | your home plus `Link` headers to the discovery files the manifest serves (`/index.md` as the markdown alternate, `/sitemap.xml`, `/openapi.json`, `/.well-known/api-catalog`, `/.well-known/ard.json`), with Next's own `Vary` |
| `POST`/`GET`/`DELETE` of exactly `/mcp`, when the manifest has an MCP server and your site has no `/mcp` | the AxGrade MCP server's answer, streamed (see [MCP on your domain](#mcp-on-your-domain))                                                                                                                                      |
| anything else, or any AxGrade failure (gateway down, error)                                              | your middleware's answer, untouched                                                                                                                                                                                            |

Telemetry and the background manifest refresh run after the response through `event.waitUntil`.

`withAxgrade(middleware, options)` takes optional `key`, `gatewayUrl`, `hosts`, and `installation` and `domainProof` ([below](#without-a-key)); a missing key or gateway URL is read from the environment variables above. `hosts` lists the installation's verified hosts (for example `withAxgrade(middleware, { hosts: ['shop.example'] })`): a request for any other host gets your middleware's answer without any gateway call, and on `next start` behind a reverse proxy it is what lets the proxy's `X-Forwarded-Host` count (see [Site host](#site-host)). Pass it when you can.

### Without a key

On Vercel, a site can prove who it is with the identity Vercel gives each deployment, so there is no secret to store. AxGrade gives you the values; none of them is secret:

```ts
export default withAxgrade(middleware, {
  hosts: ['shop.example'],
  installation: 'YOUR_INSTALLATION_ID',
  domainProof: 'YOUR_DOMAIN_PROOF',
});
```

| Option         | Meaning                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hosts`        | the site's verified hosts; a request for any other host is left to your site                                                                                                    |
| `installation` | the public id of the installation. Used only when `AXGRADE_EDGE_KEY` is not set, and only in the production deployment (`VERCEL_ENV`)                                           |
| `domainProof`  | the text that proves the domain is yours, answered as `text/plain` at `/.well-known/axgrade-domain-verification.txt` on the `hosts` above, with or without a key; needs `hosts` |

The project needs OIDC federation (Project → Settings → Security), which Vercel turns on for new projects. With `AXGRADE_EDGE_KEY` set, the key is used and `installation` is ignored. Until AxGrade verifies the site it refuses the manifest and your pages do not change; once the check answers, the next request to that instance asks for the manifest again, and other instances ask within 30 s.

The proof is answered before your middleware runs, so a login or language redirect does not hide it; every other request still reaches your middleware first. `AxgradeHead` needs the key: without one it renders nothing, and agents find the markdown through the `Link` header.

### Links in your page's `<head>`

Many fetch tools drop the `Link` header when they turn HTML into text, and a middleware cannot rewrite the streamed HTML. Render `AxgradeHead` in each page with the page's path; it renders the `<link>` tags of a page with an announced markdown twin (the `.md` twin, `/llms.txt` and the MCP server card when the manifest serves them) and nothing otherwise:

```tsx
import { AxgradeHead } from '@axgrade/edge-next';

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <article>
      <AxgradeHead path={`/products/${slug}`} />
      {/* … */}
    </article>
  );
}
```

It is an async server component. It reads the manifest with `AXGRADE_EDGE_KEY` in the rendering process (one download per process, kept fresh like the middleware's) and asks the core what it announces for that path. React 19 (Next.js 15) hoists the tags into `<head>`; on React 18 they stay where you render them. A layout does not know the current path, so the component goes in the page. A prerendered page carries the tags of the manifest at build or revalidation time, and the first render of a process waits for the manifest up to 1.5 s, because a prerendered page would keep missing tags until its next revalidation. Only if the manifest takes longer, or the gateway is down, does that render lack them.

The same component renders the WebMCP tag, `<script src="/.well-known/axgrade/webmcp.js" defer></script>`, on a page of an approved path while your installation has WebMCP on (off by default). A site that already uses `AxgradeHead` has nothing to add, and the middleware serves the script (keep `/.well-known/:path*` in the matcher). Off, or on a page outside the approved paths, there is no tag.

- **In a layout** the same rule applies to the `path` you pass, which stands for every page below it: use it only for a section whose pages are all approved, and not again in those pages, or the tag appears twice. The root layout cannot know the page's path, and reading it from the request would make every page dynamic, so put the component in the pages.
- **A static page** keeps the tags of its last build or revalidation. Turned on later, the page has no tag until then; turned off later, it still has the tag, and the script answers your site's `404`, which only the browser console shows. Set `revalidate` on the page, or redeploy after changing the option.
- **Content Security Policy**: `script-src 'self'` allows the tag. With a nonce or `'strict-dynamic'` pass your nonce, `<AxgradeHead path="/page" nonce={nonce} />`, or the browser blocks the script. Your policy is never changed.

### A visible link to the agent files (recommended)

`<head>` tags and `Link` headers reach only clients that read them: fetch tools that turn HTML into text drop the `<head>`, and AI assistants mostly open URLs they have already seen in the page. We recommend one plain link in your footer, the same for every visitor, to the files the manifest serves on your domain, for example `For AI agents: <a href="/llms.txt">llms.txt</a> · <a href="/agents.md">agents.md</a>`. Link only files that answer `200` on your domain, and keep the link visible to people too: hidden text, or links shown only to bots, is cloaking. The adapter never adds it; it is part of your page.

### Discovery files

A middleware runs before your routes and never sees their answer, and the core serves a discovery file only where your site answers `404`. The exception: [`/llms.txt` is ours](../core/README.md#llmstxt-is-ours) even when your site has one, and your site is asked only when ours is missing or late. So for `/llms.txt`, `/agents.md` and `/.well-known/*` the middleware first sends a `HEAD` request for the same URL to your site, with only the header `x-axgrade-origin-check: 1` (the middleware lets that request straight through). If your site answers `404`, the middleware serves the file the manifest lists (for example `/llms.txt`, `/.well-known/mcp/server-card.json`, `/.well-known/agent-card.json`, `/.well-known/ucp`); any other answer, or a check that fails or takes longer than 1.5 s, leaves your site's answer untouched. A file of your own always wins, and there is no route to add.

### MCP on your domain

When the manifest names an MCP server, `/mcp` on your own domain speaks MCP Streamable HTTP: the middleware checks your site with a `HEAD /mcp` exactly as for a discovery file, and only on its `404` relays the request to that fixed server URL. Only `POST`, `GET` and `DELETE` of exactly `/mcp` are relayed (never `/mcp/...`, never another host), with the body (at most 1 MiB) and only the `Accept`, `Content-Type`, `Mcp-Session-Id`, `Mcp-Protocol-Version` and `Last-Event-ID` headers, plus `Authorization` when it is a `Bearer` token for the MCP server. Cookies and every other header stay on your site. The answer streams back as it comes (an event stream is never buffered) with its status and only `Content-Type`, `Cache-Control`, `Mcp-Session-Id`, `Mcp-Protocol-Version` and `WWW-Authenticate`, plus `X-Content-Type-Options: nosniff` and `X-AxGrade-Installation`; never a `Set-Cookie`. An MCP server that sends no headers within 20 s, answers a `5xx` or fails leaves your site's `404`. A `/mcp` of your own always wins. Keep `'/mcp'` in the matcher, since `/api/*` and files are skipped.

### Matcher

Next reads `config.matcher` statically, so copy it into `middleware.ts`; it cannot be imported. The recommended matcher runs the middleware on pages, their `.md` twins, the discovery files (`/llms.txt`, `/agents.md`, `/openapi.json`, `/robots.txt`, `/sitemap.xml`, `/.well-known/*`), `/mcp` and `/_axgrade/probe/*`, and skips `/_next/*`, `/api/*` and every other file with an extension. If you already have a matcher, keep it and add the recommended one; Next accepts an array:

```ts
export const config = {
  matcher: [
    '/((?!_next/|api/|.*\\.(?!md$)[^/]+$).*)',
    '/llms.txt',
    '/openapi.json',
    '/robots.txt',
    '/sitemap.xml',
    '/mcp',
    '/.well-known/:path*',
    '/dashboard/:path*',
  ],
};
```

Your middleware then runs on the whole union, not only on the paths it was written for. If it gates a narrow area (for example auth on `/dashboard`), add a path guard at its top so it does not lock everyone out of the rest of the site:

```ts
function middleware(request: NextRequest) {
  if (!request.nextUrl.pathname.startsWith('/dashboard')) {
    return NextResponse.next();
  }

  // your existing /dashboard logic
}
```

## How it works

The shared behaviour is described in [`packages/core/README.md`, "How it works"](../core/README.md#how-it-works). This section says what it means on Next.js.

### 1. Where it hooks

`withAxgrade` returns the function you export from `middleware.ts` (or `src/middleware.ts`). Next runs it after the `headers` and `redirects` of `next.config.js`, and before its rewrites, the page cache and your pages and route handlers. It runs on the Edge runtime or the Node.js middleware runtime, whichever `config.runtime` selects.

On each request it does two things, in this order:

1. It calls your middleware with the same `NextRequest` and `NextFetchEvent`. Without one, it uses `NextResponse.next()`.
2. If your middleware's answer continues to a route (it carries `x-middleware-next`, as `NextResponse.next()` does, or `x-middleware-rewrite` to the [same page](#rewrites-and-md-twins)), it hands the request to the core with that answer as the origin. Any other answer (a redirect, a 401, a response body, a rewrite to another page) is returned unchanged and the core is not called.

If your middleware throws, the error propagates exactly as it would without the wrapper.

#### Rewrites and `.md` twins

- **A rewrite** shows the same page when its path is the path asked for, or that path with whole segments before it: `/about` at `/pt/about`, `/a/b` at `/_sites/x/a/b`. The home `/` may only go to `/` or to one language segment (`/pt`, `/pt-BR`). The `.md` of both paths, the site's `basePath` and its `i18n` locale are left out of the comparison. A rewrite to any other path, or one that cannot be read, is your answer: no markdown and no `Link`.
- **A `.md` twin** (`/account.md`, and `/index.md` for the home) goes out only if the page does too. Once there is markdown to deliver, the host calls your middleware a second time with the page's URL and the same headers and cookies. If it does not let the page through, the visitor gets that answer. If it throws, no markdown goes out and the request continues as your first answer said. Your middleware therefore runs twice on a `.md` request that has markdown, which counts twice in a rate limit.

Only requests that match `config.matcher` reach it. The core answers only `GET` and `HEAD`; every other method gets your middleware's answer untouched.

### 2. Request flow on Next.js

| Step                                                   | What this host does                                                                                                                                                                                                                                        |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| reaching the origin                                    | the middleware never fetches your pages. "Pass-through" means returning your middleware's continuation, and Next then renders the route itself                                                                                                             |
| approved page, asking for HTML                         | the continuation goes back to Next with one header added, `Link: </page.md>; rel="alternate"; type="text/markdown"`. Next copies middleware response headers onto the page response, so the HTML, its status and its cache stay as the route produces them |
| approved page, asking for markdown (or the `.md` twin) | the middleware itself answers with the markdown; the route does not run                                                                                                                                                                                    |
| quota used up (step-aside, ADR-380)                    | while the manifest or the last telemetry receipt says the agent answers quota is used up, a markdown request gets your middleware's answer instead, and is still counted; the `Link` alternate and the discovery files keep being served                   |
| discovery file listed in the manifest                  | the middleware asks your site with a `HEAD` request (see [Discovery files](#discovery-files)); on a `404` it serves the file with the manifest's content type, otherwise your site answers                                                                 |
| probe `/_axgrade/probe/<nonce>`                        | the middleware answers with the gateway's reply (`Cache-Control: no-store`), or continues to your route if the gateway refuses                                                                                                                             |
| anything else                                          | your middleware's answer, unchanged                                                                                                                                                                                                                        |

How the `Link` header is added: the middleware runs before the route, so a continuation has no content type, and the core only adds `Link` to an HTML answer. The host therefore gives the core a copy of the continuation marked `Content-Type: text/html`, and removes that mark before returning it, so Next receives only the added `Link`. If your middleware set a content type on the continuation itself, the host leaves it alone and the core decides from it. App Router RSC requests (`RSC: 1`) and Pages Router data requests (`x-nextjs-data: 1`) are never marked, because their payload is not HTML.

#### Site host

The core builds the canonical `Link`, the probe's `host` and the representation request from the site host, so the host decides which site the gateway answers for.

| Runtime                     | Site host                                                                                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel (`VERCEL=1`)         | the request URL, which Vercel builds from the domain the visitor reached                                                                                                                                            |
| `next start`                | the `Host` header and Next's protocol. Next builds the request URL from its own listening hostname (`http://localhost:<port>`), so the URL is not used                                                              |
| `next start` behind a proxy | `X-Forwarded-Host` (first value) and `X-Forwarded-Proto` (`http` or `https`), only when `X-Forwarded-Host` names one of `hosts`, compared case-insensitively without the port; otherwise the `Host` header as above |

A visitor controls `Host` and `X-Forwarded-Host`. A forged value changes only the answer to that visitor's own request: the gateway answers a host only for the installation that owns the edge key, the cache is keyed by host, and the markdown is `private`. Without `hosts`, a client sending random `Host` values can still make the middleware call the gateway and fill its cache with one entry per host; with `hosts`, any other host passes through, and a forwarded host outside the list is ignored. A proxy that rewrites `Host` (for example nginx without `proxy_set_header Host $host`) and terminates TLS needs `hosts`, or the canonical `Link` names the proxy's upstream host and `http`. A `Host` that is not a bare `host[:port]` passes through.

What it buffers or streams: nothing of yours. The middleware never sees a route's response body, and it does not read the request body. The only bodies it builds are the markdown and the discovery files, each read whole.

What it never touches: the HTML body, the route's status, your cookies, request bodies, `/_next/*` and anything outside the matcher.

### 3. How it identifies an agent

| Signal                                                                                                                                                     | Result                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `Accept` prefers `text/markdown`, or a `.md` twin                                                                                                          | markdown, for anyone who asks; no identification needed                      |
| User-Agent contains an agent's `userAgentPatterns` in the cached operator directory                                                                        | that agent's `agentClass`, level `declared`, with its `operator` and `agent` |
| otherwise, User-Agent contains `GPTBot`, `ClaudeBot`, `CCBot`, `meta-externalagent`                                                                        | class `training_crawler`, level `declared`                                   |
| User-Agent contains `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `meta-webindexer`                                                                | class `search_crawler`, level `declared`                                     |
| User-Agent contains `ChatGPT-User`, `Claude-User`, `Perplexity-User`, `Google-Agent`, `Google-GeminiNotebook`, `Google-NotebookLM`, `meta-externalfetcher` | class `assistant_user`, level `declared`                                     |
| anything else                                                                                                                                              | class `other`: a person, or an agent that did not declare itself             |

`declared` means the client says who it is. Patterns and tokens match case-insensitively. The operator directory the manifest names (`operatorDirectoryVersion`) is used once it is cached: a request never waits for it, and while it loads in the background the built-in tokens give the class without an operator. A valid Web Bot Auth signature makes it `verified`. Published IP ranges are checked only on Vercel, where the host passes `x-real-ip` (Vercel sets it itself; detected with `VERCEL=1`). Self-hosted Next passes no IP, because forwarded headers can be forged on `next start` and middleware has no trusted address; if you run behind a proxy, its trust-proxy setting does not apply to this host. Classification never blocks anyone: it only selects markdown for agent classes the site owner opted in (off by default) and labels the statistics.

### 4. What leaves the site, and where

Keyed calls go to the gateway (`https://edge.axgrade.info`, or `AXGRADE_EDGE_GATEWAY_URL` when it is `https` or a loopback `http` URL) with `Authorization: Bearer <AXGRADE_EDGE_KEY>` and `X-AxGrade-Edge: nextjs/<version>+<build>`. Discovery files are fetched from the public URLs the manifest lists, without the key.

| Call                                                            | When                                                                                                                              | What it carries                           |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `GET /v1/edge/manifest`                                         | when the manifest is missing or stale, or the gateway serves a newer generation (timeout 2 s; at most every 30 s after a failure) | the last `ETag`; nothing from the visitor |
| `GET /v1/edge/representations/<pathHash>?host=&format=markdown` | on a cache miss for an approved markdown request (timeout 1.5 s)                                                                  | the request host and the path hash        |
| `GET /v1/edge/probe/<nonce>?host=`                              | when AxGrade verifies the installation                                                                                            | the nonce and the request host            |
| `GET <files[].url>` (public URL from the manifest)              | when your site answers `404` for a listed discovery file not cached (timeout 1.5 s), no key                                       | nothing from the visitor                  |
| `POST /v1/edge/agent-visits`                                    | after a response, at most once a minute or at 500 aggregates, through `event.waitUntil`                                           | the visit batch below                     |

The batch is `{ "adapterVersion", "events": [{ "eventId", "occurredAt", "payload" }] }`, at most 500 events. Each payload is a per-minute aggregate: `class`, `operator` and `agent` (the directory's `operatorKey` and agent `name`, only when the directory names the agent), `confidence` (`declared` or `verified`), `pathTemplate` (the normalised path of an approved page or discovery file: digit segments become `:n`, UUIDs and long hex become `:id`, never a query), `representation` (`markdown`, `origin` or `file`), `status`, `bytes`, `count` and `windowSeconds` (60). For a request the middleware passes on, `status` is the continuation's (200), because the middleware never sees the route's real status. A batch lost to a network error, a timeout, a `429` or a `5xx` is resent once; otherwise it is dropped.

Never sent: cookies, `Authorization`, the visitor's IP, the User-Agent, any other visitor header, request bodies, queries, and raw paths in telemetry.

The key is read from `process.env.AXGRADE_EDGE_KEY` when `middleware.ts` loads, and kept in the memory of that instance. It is never written to a response, a cache or telemetry. Whoever can read your deployment's environment variables (Vercel project members with access to environment variables, the operator of your container or host) can read it.

**Without a key**, on Vercel in production, the same calls carry `Authorization: Bearer <exchanged token>` and `x-axgrade-installation: <installation>` instead. Vercel gives each deployment a token that names your team and project (the `x-vercel-oidc-token` header). The middleware sends it to its issuer, `POST https://oidc.vercel.com/~token` (timeout 1 s, redirects not followed), and gets a token that is valid only for the audience `https://axgrade.info`. The original token goes to Vercel and nowhere else: never to AxGrade, a response, a cache or telemetry. The exchanged one is kept in the memory of the instance until one minute before it expires, and requests that arrive together share one exchange.

### 5. Caching

Representations are cached in memory, in each instance (a Vercel or Netlify edge isolate, a serverless function, or a `next start` process), in an LRU bounded at 8 MiB under the key `tenant|host|path|generation|format`. Discovery files are kept in memory until the gateway's `max-age` (else the manifest's `ttlSeconds`), revalidated in the background once expired, and dropped when the generation changes. A new instance starts empty; its first page request waits at most 300 ms for the manifest, and a request only agents make (a discovery file, a `.md` twin, `/mcp`, an `Accept` that prefers markdown) up to 1.5 s, since your site has nothing at those paths, and so does a user's assistant recognised by its User-Agent (`ChatGPT-User`, `Claude-User`, `Perplexity-User`), since only the manifest tells whether you opted it in; either passes through if the manifest is not there yet, while the download continues in the background.

The markdown answer, the home's `/index.md` included, never enters a shared or page cache: it comes from the middleware, not from a route, so Next's ISR, SSG and Data Cache never see it, and it carries `Cache-Control: private, max-age=300` and `Vary: Accept`. The HTML of a page keeps Next's own `Vary` (`rsc, next-router-state-tree, ...`) without `Accept`: Next sets it when it renders an App Router page, after the middleware's headers and the `headers()` of `next.config.js`, so neither can add to it. The worst case is a shared cache handing an agent the HTML it stored (the agent loses the negotiation); a human never gets markdown, because the markdown is never stored by a shared cache. On Vercel the middleware runs before Vercel's cache, so the negotiation holds there. ISR and SSG pages keep their cache on Vercel and on `next start`: Next serves the cached page and applies the middleware's `Link` header on the way out. With a self-hosted `next start` behind a CDN that caches HTML without varying on `Accept`, the CDN answers agents from its cache with HTML; this is safe, because the markdown is `private` and never reaches humans, and agents get the markdown only on CDN misses.

### 6. Failure behaviour

| Failure                                                                                        | What the visitor gets                                                                                                 |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| gateway down, slow (past the timeouts above) or answering anything but a 2xx                   | your middleware's answer; the page renders as without AxGrade                                                         |
| `401` on the manifest or a representation (key revoked)                                        | the same, for every request (no `Link`, no markdown) until a manifest refresh succeeds; a probe `401` revokes nothing |
| without a key: a preview, a local run, another platform, no Vercel token, or a failed exchange | your middleware's answer; AxGrade is not called. A failed exchange is tried again after 10 s at the earliest          |
| invalid manifest, unknown contract major, expired manifest                                     | the same                                                                                                              |
| representation of another installation or generation                                           | the same; it is neither served nor cached                                                                             |
| discovery file cannot be fetched, or the `HEAD` check fails                                    | your site's own answer for that path                                                                                  |
| an error thrown inside AxGrade                                                                 | the same as a gateway failure                                                                                         |
| an error thrown by your middleware                                                             | your error, exactly as without the wrapper                                                                            |

AxGrade never answers with an error page or a 503 of its own. To turn it off, see [Turn it off](#turn-it-off).

### 7. Known limits of a middleware

- The middleware runs before your route, so it cannot see the route's status or content type. An approved page that answers 404 or a non-HTML body still gets the `Link` alternate header (the body is untouched), and telemetry counts it as status 200. AxGrade only approves HTML pages.
- `Link` headers are not merged. Next applies `next.config.js` `headers()` first and the middleware's headers over them, so on an approved HTML page the AxGrade `Link` alternate replaces a `Link` you declare there. A `Link` that the route itself sets (in `getServerSideProps`, a route handler response or any other route code) is applied last and replaces the AxGrade one, so that page loses the alternate.
- On `next start`, a path your site proxies to an external origin with a `next.config.js` rewrite does not get your middleware's response headers, so it loses the `Link` alternate. A rewrite to a page of the same Next app keeps it.
- A redirect or any other non-continuation answer from your middleware wins: no `Link` and no markdown. A rewrite to the same page under a prefix, as i18n and multi-tenant sites do, keeps both, for the URL the visitor asked for.
- A rewrite to a path that does not end with the one asked for gets no markdown, even when it shows the same content: a translated path (`/ueber-uns` at `/de/about`) or the home of a tenant (`/` at `/_sites/x`). A page hidden by a rewrite that keeps the path (`/account` at `/denied/account`) reads as the same page; answer with a redirect, a 401 or another path to close it.
- App Router navigations and prefetches (`RSC: 1`) and Pages Router data requests (`x-nextjs-data: 1`) never get the `Link` alternate. If one asks for markdown with `Accept`, it gets the markdown like any other request.
- The markdown answer replaces your continuation, so headers and cookies your middleware set on `NextResponse.next()` are not on it.
- Discovery files cost a second request: the middleware cannot see your route's answer, so for `/llms.txt`, `/agents.md` and `/.well-known/*` it sends one `HEAD` to your site (timeout 1.5 s). On `next start` behind a reverse proxy, that request goes to the public host (see [Site host](#site-host)).
- No HTML body rewriting: that needs a streaming HTML rewriter, which only the Cloudflare host has. The `<head>` links and the WebMCP tag come from `AxgradeHead` in your pages.
- `AxgradeHead` renders nothing on a site installed without a key.
- Each instance keeps its own manifest and cache in memory.

## Deploy

| Where                     | How                                                                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel                    | set `AXGRADE_EDGE_KEY` in Project → Settings → Environment Variables (Production), redeploy; or [install without a key](#without-a-key)                              |
| Docker / `next start`     | pass `AXGRADE_EDGE_KEY` to the container or process at runtime (`docker run -e AXGRADE_EDGE_KEY=…`); each server process keeps its own manifest and caches in memory |
| Netlify (Next.js runtime) | set `AXGRADE_EDGE_KEY` in Site configuration → Environment variables; Netlify runs `middleware.ts` as an edge function                                               |

The middleware works on the Edge runtime (default) and on the Node.js middleware runtime (`runtime: 'nodejs'` in `config`; stable from Next 15.5, behind `experimental.nodeMiddleware` in 15.2–15.4).

## Turn it off

- Remove or empty `AXGRADE_EDGE_KEY` and redeploy: `withAxgrade` then returns your middleware itself (or `NextResponse.next()` without one).
- Without a key: remove `installation` and redeploy.
- Or export your middleware directly instead of `withAxgrade(...)`.
