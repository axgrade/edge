# @axgrade/edge-vercel

Vercel Routing Middleware host of `@axgrade/edge-core` for static sites and SPAs (Vite/React, Hugo, Gatsby and other projects without their own routing middleware). Runtime id `vercel`. Next.js projects use `@axgrade/edge-next` instead.

- Entry criterion: a static site or SPA deployed on Vercel (ADR-287, runtime #6). Tracked in AXG-596.
- A package of its own, not a second entrypoint of one shared package: each platform's SDK is a peer only of the sites that run on it.

## Install

```sh
npm i @axgrade/edge-vercel @vercel/functions
```

Add `middleware.ts` at the project root, next to `package.json`:

```ts
import { createVercelMiddleware } from '@axgrade/edge-vercel';

// Every approved prefix with its `.md` twin, the discovery files and the install probe.
export const config = {
  matcher: [
    '/docs/:path*',
    '/docs.md',
    '/llms.txt',
    '/agents.md',
    '/.well-known/:path*',
    '/mcp',
    '/_axgrade/probe/:nonce',
  ],
};

export default createVercelMiddleware(process.env);
```

The `matcher` must be a literal; `['/:path*']` runs the middleware on every request, static files included.

## Variables

Set one variable in the project's environment variables, as a sensitive variable, or [install without a key](#without-a-key):

| Variable           | Value                                       |
| ------------------ | ------------------------------------------- |
| `AXGRADE_EDGE_KEY` | the edge key shown in the AxGrade dashboard |

`AXGRADE_EDGE_GATEWAY_URL` is optional and only for testing against another gateway; without it the core uses `https://edge.axgrade.info`. Besides these, the middleware reads only `VERCEL_ENV`, which Vercel sets. Without `AXGRADE_EDGE_KEY` (unset or empty) and without an `installation`, every request gets `next()` and nothing is sent anywhere.

### Without a key

On Vercel, a site can prove who it is with the identity Vercel gives each deployment, so there is no secret to store. AxGrade gives you the values; none of them is secret:

```ts
export default createVercelMiddleware(process.env, {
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

## How it works

This section describes what this package does on Vercel. The shared behaviour of every host is in [`packages/core/README.md`, "How it works"](../core/README.md#how-it-works).

### 1. Where it hooks

- **Entry point:** the default export of `middleware.ts`, Vercel Routing Middleware for projects without a framework middleware. It runs on Vercel's default Node.js runtime. Vercel calls it with the visitor's `Request` and a context whose `waitUntil` the package uses.
- **Order:** Vercel runs Routing Middleware before its cache and before your site's files or functions. A project has one middleware file; this package does not chain to any other middleware. If you already have one, call the function returned by `createVercelMiddleware` from it, after your access rules, and return its response ([Access rules](#access-rules)).
- **Which requests reach it:** only paths that match `config.matcher`. The matcher does not filter by method, so every method on a matched path enters the middleware. Anything other than `GET` or `HEAD` is continued at once with `next()`, without a gateway call and without reading the body, except `POST`, `GET` and `DELETE` of exactly `/mcp`: when the manifest has an MCP server, the middleware checks your site with a `HEAD /mcp` (as for a discovery file) and only on its `404` relays the request, body included, to that server and streams its answer back ([core README](../core/README.md#how-it-works), step 5).
- **Not supported:** Vercel's documentation says frameworks that build their own routing middleware (Next.js, Astro) cannot use this file. Use `@axgrade/edge-next` for Next.js.

#### Access rules

Every approved page also answers at its address with `.md`: `/account` at `/account.md`, and the home at `/index.md`. Let your access rule cover the prefix, or both addresses, and run it before AxGrade:

```ts
import {
  createVercelMiddleware,
  type VercelRequestContext,
} from '@axgrade/edge-vercel';

const axgrade = createVercelMiddleware(process.env);

export default function middleware(
  request: Request,
  context: VercelRequestContext,
) {
  const { pathname } = new URL(request.url);

  // Covers /account, /account.md and /account/orders.
  if (pathname.startsWith('/account') && !isSignedIn(request)) {
    return Response.redirect(new URL('/login', request.url));
  }

  return axgrade(request, context);
}
```

Approve only public pages in AxGrade.

### 2. Request flow on Vercel

The middleware never fetches your page. On Vercel the origin is reached by returning `next()` from `@vercel/functions/middleware`. That is an empty `200` response with the header `x-middleware-next: 1`, a signal that tells Vercel to continue to your site. Vercel then serves the page itself. Your page's body never passes through this code, so it is never buffered or changed.

| Request                                                                             | What the middleware returns                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| any method other than `GET`/`HEAD`                                                  | `next()`                                                                                                                                                                                                                                                  |
| `/_axgrade/probe/<nonce>`                                                           | the gateway's answer with `Cache-Control: no-store` (no `x-middleware-next`); `next()` if the gateway refuses                                                                                                                                             |
| path outside the manifest, or no usable manifest                                    | `next()`                                                                                                                                                                                                                                                  |
| approved path, markdown requested                                                   | its own response: the markdown from the gateway, buffered as a string, with the headers listed in the core README; no `x-middleware-next`, so Vercel does not serve the page                                                                              |
| approved path, HTML requested                                                       | `next()` with one header added: `Link: </path.md>; rel="alternate"; type="text/markdown"`                                                                                                                                                                 |
| approved path, markdown requested, quota used up (step-aside)                       | `next()`, unchanged; the visit is still counted                                                                                                                                                                                                           |
| a discovery file the manifest lists (`/llms.txt`, `/agents.md`, `/.well-known/...`) | the middleware first sends `HEAD` for the same URL to your deployment (see below). Your site answers `404`: the file from the manifest's public URL with its content type. Any other status, a failure or a timeout: `next()`, so Vercel serves your site |

**How the Link header is added.** The core adds the `Link` header only to an answer that is `2xx` and `text/html`. `next()` has no content type. So the package marks the `next()` continuation as `text/html` before the core sees it (`src/continuation-marker.ts`), and it removes the mark before it returns. Only `x-middleware-next` and `Link` reach Vercel. A continuation that already has a content type of its own is left untouched. Vercel copies the middleware's response headers onto the page's response; `x-middleware-*` and `content-type` are not copied.

**Never touched:** the request body, cookies, the page's status, body and own headers. The package sets no request header. Vercel's dev server also copies the middleware's response headers (here, the `Link` header) onto the request it sends on to your site.

### 3. How it identifies an agent

Nothing specific to Vercel: the core reads the request's `Accept` header, the path and the declared User-Agent token. For published IP ranges the host passes `x-real-ip`, which Vercel sets and overwrites (the header `ipAddress` of `@vercel/functions` reads), never `X-Forwarded-For`. See the table in [`packages/core/README.md`, "How an agent is identified"](../core/README.md#how-an-agent-is-identified).

### 4. What leaves the site, and where

The calls, their timeouts and the telemetry batch are the core's; they are listed in [`packages/core/README.md`, "What leaves the site, and where"](../core/README.md#what-leaves-the-site-and-where). On Vercel:

- Keyed calls (manifest, representations, probe, agent visits) go from the middleware to `https://edge.axgrade.info`, or to `AXGRADE_EDGE_GATEWAY_URL` when it is set and is `https` (or loopback `http`). They carry `Authorization: Bearer <AXGRADE_EDGE_KEY>` and `X-AxGrade-Edge: vercel/<version>+<build>`.
- **Without a key**, on Vercel in production, the same calls carry `Authorization: Bearer <exchanged token>` and `x-axgrade-installation: <installation>` instead. Vercel gives each deployment a token that names your team and project (the `x-vercel-oidc-token` header). The middleware sends it to its issuer, `POST https://oidc.vercel.com/~token` (timeout 1 s, redirects not followed), and gets a token that is valid only for the audience `https://axgrade.info`. The original token goes to Vercel and nowhere else: never to AxGrade, a response, a cache or telemetry. The exchanged one is kept in the memory of the instance until one minute before it expires, and requests that arrive together share one exchange.
- For a discovery path, a `HEAD` request for the same URL goes to your own deployment, with only the header `x-axgrade-origin-check: 1` and no visitor header. If your site answers `404`, the file is downloaded, without the key, from the public URL the manifest lists.
- The agent-visit batch is handed to Vercel's `waitUntil`, so it is sent after the response. The cold-start manifest download is handed to it too.

**Never sent:** cookies, `Authorization`, the visitor's IP, the User-Agent, any other visitor header, and query strings.

**The key** lives in a Vercel environment variable of your project. People with access to the project's environment variables can manage it (a sensitive variable cannot be read back in the dashboard). Any code in the deployment can read it from `process.env`. It is sent only to the gateway.

### 5. Caching

- **Representations:** in the memory of the middleware instance (`MemoryRepresentationCache`, an LRU bounded at 8 MiB). The key is `tenant|host|path|generation|format`. The cache is not shared between instances or regions and is lost when an instance stops. A new generation or another tenant never hits an old entry.
- **Manifest:** in the same instance's memory, for `ttlSeconds`, then stale for up to `staleWindowSeconds` while one refresh runs.
- **Vercel's cache:** the middleware runs before it on every matched request. The markdown answer carries `Cache-Control: private, max-age=300` and `Vary: Accept` (`Accept, User-Agent` while the manifest opts a class in), so a shared cache does not store it and HTML visitors never get it. The package changes no cache header of your pages.

### 6. Failure behaviour

| Situation                                                                                      | What happens                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gateway down, or answers non-200 or garbage                                                    | `next()`; the manifest is asked for again at most every 30 s                                                                                                        |
| gateway slow                                                                                   | the request waits up to 2 s (manifest) or 1.5 s (markdown), then `next()`                                                                                           |
| `AXGRADE_EDGE_KEY` unset or empty, no `installation`                                           | every request gets `next()`; no gateway call                                                                                                                        |
| without a key: a preview, a local run, another platform, no Vercel token, or a failed exchange | `next()`; AxGrade is not called. A failed exchange is tried again after 10 s at the earliest                                                                        |
| `401` (key revoked or wrong)                                                                   | everything gets `next()` until a manifest refresh succeeds                                                                                                          |
| invalid manifest or unknown contract major                                                     | `next()`                                                                                                                                                            |
| an error thrown in the middleware                                                              | a fresh `next()` with no added header. Vercel has no setting to skip a failing middleware, and `next()` never calls your site, so returning it again is always safe |
| the middleware instance itself fails (platform timeout, crash)                                 | Vercel answers with its own error; this is outside the package                                                                                                      |

**Turn off:** remove `AXGRADE_EDGE_KEY` (or `installation`) and redeploy (every request then gets `next()`, with no gateway call), or delete `middleware.ts` and redeploy.

### 7. Known limits on Vercel

- **Link on a page that is not HTML.** The middleware cannot see the page before Vercel serves it. So an approved path whose page answers `404` or a non-HTML type still gets the `Link` alternate header; its body is untouched.
- **Link when the page sets its own.** Vercel keeps the page's own headers over the middleware's. If the page sends its own `Link` header, the alternate is lost. A page without its own `Link` still gets the alternate. The conformance suite runs this host under `ConformanceProfile.MiddlewareOriginLink`, which asserts this behaviour as modelled from the `vercel dev` source. Next.js does the opposite (the middleware's `Link` replaces the page's, `ConformanceProfile.Middleware`). A check on a real deployment (AXG-599) decides which of the two Vercel follows.
- **[`/llms.txt` is ours](../core/README.md#llmstxt-is-ours)**, even when your site has one: it is served without asking your deployment, which is asked only when ours is missing or late.
- **Discovery files cost a second request.** `next()` never shows your site's answer, so for `/llms.txt`, `/agents.md` and `/.well-known/*` the middleware asks your deployment itself with a `HEAD` request (timeout 1.5 s, the core's discovery timeout; redirects are not followed). That request carries `x-axgrade-origin-check: 1` and re-enters this middleware, which then continues it at once with `next()`, with no core call and no telemetry. The header is not removed before your site: it is our own probe, never a visitor request. A visitor who sends the header only skips the middleware. If Deployment Protection guards the deployment, the check gets `401`, so your site's answer is kept and no file is served. When the file download fails, Vercel serves your site's own `404`.
- **Matcher is static.** Approved prefixes added in the dashboard are not covered until you add them to `config.matcher` and redeploy.
- **Unverified on the platform.** The conformance suite models Vercel's continuation from the `vercel dev` source; checking it on a real deployment is tracked in AXG-599.
- **The WebMCP tag is yours to add**: while your installation has WebMCP on (off by default), your domain serves `/.well-known/axgrade/webmcp.js`, but your HTML is never rewritten. On Next.js `AxgradeHead` from `@axgrade/edge-next` adds the tag. On another framework, write `<script src="/.well-known/axgrade/webmcp.js" defer></script>` in the template of your approved pages, and remove it before turning WebMCP off, or the browser console shows a `404`. `script-src 'self'` allows it; with a nonce or `'strict-dynamic'`, add your nonce to the tag. Details: [WebMCP script](../../docs/architecture.md#webmcp-script).
- **No `<head>` links**: the middleware never rewrites your HTML, so it announces the markdown twin by `Link` header only. On Next.js add `AxgradeHead` from `@axgrade/edge-next` to your pages; on another framework print the `<link>` tags in your template (see `docs/architecture.md`).
- **A visible link to the agent files (recommended)**: `<head>` tags and `Link` headers reach only clients that read them: fetch tools that turn HTML into text drop the `<head>`, and AI assistants mostly open URLs they have already seen in the page. We recommend one plain link in your footer, the same for every visitor, to the files the manifest serves on your domain, for example `For AI agents: <a href="/llms.txt">llms.txt</a> · <a href="/agents.md">agents.md</a>`. Link only files that answer `200` on your domain, and keep the link visible to people too: hidden text, or links shown only to bots, is cloaking. The adapter never adds it; it is part of your page.

## Deploy

No one-click template: a deploy needs your edge key or your installation's values, which the template cannot carry.
