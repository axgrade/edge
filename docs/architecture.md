# Architecture

This document describes what every AxGrade edge adapter does. It is the public form of AxGrade's internal decisions ADR-287 (edge adapters per runtime) and ADR-133 (representation mode). The conformance suite turns each rule below into a test that every adapter must pass before release.

## One core, thin hosts

All decisions live in `@axgrade/edge-core`, written against the standard Fetch API (`Request`, `Response`, `fetch`, WebCrypto). It has no dependencies and no knowledge of any runtime. Each host translates its runtime's request into a `Request`, asks the core what to do, and translates the `Response` back. Anything a runtime does differently — caching, running work after the response, reading a secret, the clock — is a port: an interface the core defines and the host implements.

The core never imports a runtime API, and nothing in this repository imports AxGrade's backend. The only shared contract is the manifest JSON Schema in `contracts/`.

## The manifest

Each installation has one edge key (`axge_<32 hex>_<base64url>`, opaque to the adapter), scoped to one site host and its approved path prefixes. With it the adapter downloads the manifest from `GET /v1/edge/manifest`:

| Field                              | Meaning                                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `contractVersion`                  | `edge-manifest/1`; an unknown major version makes the adapter pass everything through                               |
| `installationId`, `generationId`   | which installation and which content generation the manifest describes                                              |
| `approvedPrefixes`, `pathHashes`   | approved paths; hashes are SHA-256 of the normalised path; only a listed hash is announced with a `Link` alternate  |
| `ttlSeconds`, `staleWindowSeconds` | how long the manifest is fresh, and how long a stale copy may be used while refreshing                              |
| `classifiedAgentOptIn`             | which classified agent kinds receive markdown without asking for it (off by default)                                |
| `operatorDirectoryVersion`         | which version of the verified agent operator directory to use                                                       |
| `mcpUrl`                           | the hosted MCP URL of the business                                                                                  |
| `files`                            | discovery files to serve on the site: `{ path, url, contentType }`                                                  |
| `webMcp`                           | optional `{ scriptPath }`: the page loads the WebMCP script; absent means off (see [WebMCP script](#webmcp-script)) |
| `stepAside`                        | `{ quotaExhausted, renewsAt }`: whether the agent answers quota is used up (ADR-380)                                |

A manifest that is missing, invalid or older than `ttlSeconds + staleWindowSeconds` means pass-through for every request. On a cold start a page waits at most 300 ms for the first download; a request only agents make (a discovery file, a `.md` twin, `/mcp`, an `Accept` that prefers markdown) waits up to 1.5 s, since the origin has nothing at those paths. So does a user's assistant recognised by its User-Agent (`ChatGPT-User`, `Claude-User`, `Perplexity-User`), because only the manifest tells whether its class is opted in; without the opt-in, or when the manifest does not come in time, it gets the origin's HTML. Browsers and search or training crawlers keep the 300 ms. The adapter sends `If-None-Match` with the last `ETag`; a `304` keeps the manifest and resets its age.

## Request handling

```
request ─▶ exactly /mcp, POST/GET/DELETE, manifest mcpUrl? ─yes─▶ origin, or the MCP server when the origin answers 404
              │no
              ▼
           GET/HEAD? ─no──────────────────────────────────────────▶ origin
              │yes
              ▼
         discovery file of the manifest? ─yes─▶ origin, or ours when the origin answers 404 (/llms.txt: ours, or the origin when ours is missing or late)
              │no
              ▼
         home asking for markdown, manifest lists /index.md? ─yes─▶ the /index.md file, Vary: Accept
              │no
              ▼
         approved path? ─no──────────────────────────────────────▶ origin (the home: + Link headers to its discovery files)
              │yes
              ▼
         asks for markdown (Accept, .md twin or opted-in agent)? ─no─▶ origin + Vary (+ Link alternate when pathHashes lists the path)
              │yes
              ▼
         quota used up (step-aside)? ─yes────────────────────────▶ origin
              │no
              ▼
         representation from cache or gateway ─any failure──────▶ origin
              │ok
              ▼
         markdown response
```

Markdown responses carry `Content-Type: text/markdown; charset=utf-8` when the `Accept` names `text/markdown` or the URL is a `.md` twin, and otherwise the same body as `text/plain; charset=utf-8` (an opted-in assistant that asked for HTML; some assistant fetchers accept only `text/plain` and `text/html`). They carry `Cache-Control: private, max-age=300`, the `Vary` below, a strong `ETag` per content generation (`"<generation>"`), a canonical `Link` to the HTML page and `X-AxGrade-Generation`. A `GET` or `HEAD` whose `If-None-Match` matches the ETag (weak comparison, a list or `*`) gets `304` with no body and the same headers; origin responses are never answered with 304.

**Vary of an approved path.** Its markdown and its HTML carry `Vary: Accept`; while the manifest's `classifiedAgentOptIn` lists a class other than `agent_browser`, the answer also depends on the User-Agent, so both carry `Vary: Accept, User-Agent`. The trade-off: a shared cache that honours `Vary` keys the HTML of an approved page by the full User-Agent string, so people's HTML is cached once per browser version instead of once. That cost is limited to approved paths and to manifests that opt a class in; any other page, and every page without opt-in, keeps `Vary: Accept` (and an unapproved page gets no `Vary` at all). Leaving `User-Agent` out would be safe for people, since the markdown is `private` and never stored by a shared cache, but a cache could then hand an opted-in assistant the HTML it stored for a person. Middleware hosts run before the platform's cache (Vercel, Netlify), so this matters only for caches in front of the adapter, and Next.js App Router pages keep Next's own `Vary` (see the Next.js README).

The home `/` is negotiated even when it is not an approved page: an `Accept` that ranks `text/markdown` above `text/html` gets the manifest's `/index.md` file with `Cache-Control: private, max-age=300` and `Vary: Accept`, and the HTML home gets `Vary: Accept` and one RFC 8288 `Link` per discovery file the manifest lists (`/index.md` as `rel="alternate"; type="text/markdown"`, `/sitemap.xml` as `sitemap`, `/openapi.json` as `service-desc`, `/.well-known/api-catalog` as `api-catalog`, `/.well-known/ard.json` as `ard`).

### Links in the page's `<head>`

Many fetch tools drop HTTP headers when they turn HTML into text, so a page with an announced markdown twin (listed in `pathHashes`, or the home when the manifest lists `/index.md`) also names the agent version inside its `<head>`:

```html
<link rel="alternate" type="text/markdown" href="/page.md" />
<link rel="describedby" type="text/plain; charset=utf-8" href="/llms.txt" />
<link
  rel="mcp"
  type="application/json; charset=utf-8"
  href="/.well-known/mcp/server-card.json"
/>
```

The second and third appear only when the manifest serves that file, with its `contentType`. `describedby` is the relation the llms.txt v2 proposal (llmstxt.org) gives a page's llms.txt; `mcp` is the relation proposed for the MCP server card and is not IANA-registered yet. A page approved only by its prefix, or not approved, gets no tag, for the same reason it gets no `Link` alternate. Nothing is hidden in the body: the tags are ordinary `<head>` metadata, the same for every visitor.

| Host                         | How the tags reach the `<head>`                                                                                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare                   | `HTMLRewriter` appends them before `</head>` of a 2xx `text/html` answer, skips a `Cache-Control: no-transform` answer and any `href` the `<head>` already links, and writes them once |
| WordPress                    | printed on `wp_head` (once), unless the response carries `Cache-Control: no-transform`                                                                                                 |
| Node (Express, Fastify, Koa) | `axgradeHead(req)` returns them for the page's template; the host does not rewrite the app's html                                                                                      |
| Next.js                      | `<AxgradeHead path="/page" />` in the page; React 19 hoists the tags into `<head>`                                                                                                     |
| Vercel, Netlify              | the middleware and edge function never rewrite the html; the `Link` header only, or the framework helper above                                                                         |

## MCP on the site's origin

When the manifest has an `mcpUrl`, `/mcp` on the customer origin speaks MCP Streamable HTTP. The path must be exactly `/mcp` and the upstream is that fixed URL, so there is no open proxy and no path or host injection. The origin is asked first, as for a discovery file: a site with its own `/mcp` keeps it, and the discovery files keep pointing at the AxGrade MCP host. A static host refuses every `POST` with `405`, even where it has nothing, so on that answer the adapter asks the origin again with `HEAD /mcp`: a `404` means the site has no `/mcp`, and anything else, a failed check included, keeps the origin's `405`. A `405` to any other method is kept and not reported, since an MCP server may refuse `GET` and `DELETE`. On Node and Netlify the second question repeats the visitor's method, so a `405` there still keeps the origin's answer. Only where the site has no `/mcp` the adapter relays `POST`, `GET` and `DELETE` with the body (at most 1 MiB) and only the MCP request headers (`Accept`, `Content-Type`, `Mcp-Session-Id`, `Mcp-Protocol-Version`, `Last-Event-ID`) and `User-Agent`, which lets the backend name the agent, plus a `Bearer` `Authorization`; cookies and the site's own credentials never leave. The answer streams back with its status and only the MCP response headers (`Allow`, `Content-Type`, `Cache-Control`, `Mcp-Session-Id`, `Mcp-Protocol-Version`, `WWW-Authenticate`), `X-Content-Type-Options: nosniff` and `X-AxGrade-Installation`, the signal the backend uses before it advertises `https://<site>/mcp`. Any failure before the headers, or a `5xx` from the MCP server (down, or unreachable behind its CDN), keeps the origin's `404`. After the response the adapter reports `PUT /v1/edge/mcp-origin` `{ host, status: served | origin_owned }` with the edge key, on a change and at least every 6 hours while `/mcp` gets requests (a `HEAD /mcp` reports without relaying, so the backend can trigger a report); the backend advertises `https://<site>/mcp` only while the last `served` report is under 24 hours old. WordPress sends it from WP-Cron. The WordPress plugin holds a PHP worker per request, so it relays `POST` and `DELETE` only and answers `GET` with `405` and `Allow: POST, DELETE`, which the transport allows for a server without an event stream.

## Discovery files

The adapter serves each entry of `files` at its `path` on the site (for example `/llms.txt`, `/agents.md`, `/.well-known/mcp/server-card.json` or `/.well-known/ucp`). It asks the origin first: the origin's own file wins, and the adapter's file replaces only a `404`. `/llms.txt` is the one exception: the adapter's file is served even when the site has its own, without asking the origin. A cold instance waits at most 300 ms for it; when it is late or fails, the path follows the rule of the other files, so the site's own file is the fallback, and the download continues in the background (WordPress waits for the download, at most 1.5 s, and after a failure tries again only after 30 s). AxGrade's own scan, recognised by the User-Agent product `AxGradeBot/` or `axgrade/`, still gets the origin first, so it reads the site's own file. A physical file that the web server sends before WordPress runs stays the site's. The file comes from the entry's `url`, an absolute public URL the backend builds from its own public base, fetched without the edge key, with a short timeout, and served with the entry's `contentType`; it is cached until the gateway's `max-age` (else the manifest's `ttlSeconds`) and per generation; an expired file is served while one download revalidates it in the background, and kept if that download fails. The download starts while the origin answers, unless the origin is known to own the path, so a cold start waits for the slower of the two. Only inert types are served: `text/plain`, `text/markdown` or `application/json` as `<type>; charset=utf-8`, and the RFC 9727 api-catalog type. JavaScript is accepted only at the [WebMCP script](#webmcp-script)'s path. `application/xml` is accepted only at `/sitemap.xml`, and the body must be a sitemaps.org `urlset` or `sitemapindex` with no processing instruction other than the XML declaration and no `DOCTYPE` or `ENTITY`; otherwise the download counts as failed. Every file is sent with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. The adapter knows no backend route or host for these files. Any failure answers the origin's response.

The adapter tells the backend which of these files it serves, so the discovery files can link `https://<site>/<file>` instead of the AxGrade hosted URL. Each answer records what actually happened to its path: `origin_owned` when the origin answered anything but `404` (the customer's file wins), `served` when the adapter's file was sent. `/llms.txt` is never `origin_owned`: the site's own file is only a fallback there, and records nothing. A failed download, or the home markdown that never asks the origin, records nothing. After the response the adapter sends `PUT /v1/edge/discovery-origin` `{ host, files: [{ path, status }] }` with the edge key: the full snapshot of the recorded paths the current manifest still lists (at most 32, each once), which replaces the previous report. A path the adapter has not seen is left out, and the backend treats it as `origin_owned`. The report goes out once a status is known, whenever a status flips or the manifest's `files` change, and at least every 6 hours while the site gets requests (WordPress also on each manifest refresh); it shares the `/mcp` report's schedule, retries (`Retry-After` or one minute after a network error, `429` or `5xx`) and revocation on `401`, and a visitor never waits for it. The backend trusts a report for 24 hours. On runtimes with several isolates each one reports what it has seen, and the latest report wins; a missing path falls back to the hosted URL, the safe side. WordPress keeps the statuses in an option and sends the report from WP-Cron, and its manifest refresh resends it when the manifest drops a path.

## WebMCP script

WebMCP lets an agent that drives a browser call the site's tools from the page. AxGrade's backend writes the script from the site's active tool release; the adapter only delivers it and names it in the page. It is off by default, per installation. On, the manifest carries both of these; with either one missing or different, WebMCP is off and the rest of the manifest is used as usual:

- `webMcp: { "scriptPath": "/.well-known/axgrade/webmcp.js" }`, exactly that path: another path or origin is refused;
- an entry of `files` at that path with its `url` and `contentType: "text/javascript; charset=utf-8"`. JavaScript is refused at any other path.

An adapter released before WebMCP ignores `webMcp` and drops that one entry, so nothing changes on its site.

**The script** is served as the discovery files are: the origin is asked first and wins, ours replaces only its `404`, and any failure answers the origin's response. It also carries a strong `ETag` of its bytes and `Cache-Control: public, max-age=300`; a matching `If-None-Match` gets `304`. The adapter downloads it once per validity, not per page view, and never counts it as an agent visit, since every browser loads it. Off, the path goes to the origin.

**The tag** is `<script src="/.well-known/axgrade/webmcp.js" defer></script>`, always external and same-origin, never inline. It goes only into the 2xx HTML of a `GET` or `HEAD` to a path the manifest approves (by prefix or by hash). Login, account, checkout and any other page stay byte for byte. It is left out once the adapter knows the origin answers the script's path itself, as an app that answers every unknown path with its HTML does; until the first request for the script tells it so, the browser logs a script error on such a site. Make that path answer `404`.

| Host            | How the tag reaches the page                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| Cloudflare      | `HTMLRewriter` writes it once before `</head>`, unless the `<head>` already has it or the answer is `no-transform`   |
| Next.js         | `<AxgradeHead path="/page" />`, the component that renders the `<head>` links                                        |
| Node            | `axgradeHead(req)` in the page's template                                                                            |
| Vercel, Netlify | the script is served, the tag is yours to add: write it in the template of the approved pages while the option is on |
| WordPress       | not supported: the plugin ignores the script                                                                         |

**Content Security Policy.** The adapter never changes the site's policy. `script-src 'self'` allows the tag. A policy with a nonce and no `'self'`, or with `'strict-dynamic'` (which makes browsers ignore `'self'`), blocks it, and the browser logs the violation: the page works, WebMCP does not. There, write the tag yourself with the page's nonce, `<script src="/.well-known/axgrade/webmcp.js" defer nonce="…"></script>`, in the `<head>`: Cloudflare sees it and adds no other. In Next.js pass `nonce` to `AxgradeHead`.

**Turning it off.** A running adapter stops within the manifest's `ttlSeconds` (plus one request in the stale window). A page stored earlier, by a browser, a CDN or a static build, keeps the tag until it is renewed; its script then answers the origin's `404`, which the browser console shows and the visitor does not see.

## Step-aside when the quota is used up

Agent answers count on the site's monthly quota (ADR-380). The manifest's `stepAside` and every telemetry receipt carry `{ quotaExhausted, renewsAt }`. While the quota is exhausted the adapter serves no markdown: agent requests go to the origin and are still counted. The Link alternate header and the discovery files are not agent answers and keep being served. The state lasts until `renewsAt` passes, or until a later receipt or manifest lifts it; a null `renewsAt` lasts until such a signal.

## Calls to the gateway

| Call                                                            | Used for                                                       |
| --------------------------------------------------------------- | -------------------------------------------------------------- |
| `GET /v1/edge/manifest`                                         | the manifest, revalidated with `If-None-Match`                 |
| `GET /v1/edge/representations/<pathHash>?host=&format=markdown` | the markdown of an approved path                               |
| `GET /v1/edge/probe/<nonce>?host=`                              | installation verification                                      |
| `POST /v1/edge/agent-visits`                                    | the telemetry batch; its receipt carries the step-aside signal |

Every call carries `Authorization: Bearer <edge key>` and `X-AxGrade-Edge: <runtime>/<semver>+<sha256>`, so AxGrade knows the exact build running and can turn representation off for versions below a supported minimum. Nothing from the visitor's request is forwarded. Timeouts are short; any error, timeout or non-2xx answer means pass-through. A `401` on the manifest or a representation means the key was revoked; a `401` on the probe does not, because any visitor can call the probe path.

On Vercel a site can be installed without a key (`@axgrade/edge-next` and `@axgrade/edge-vercel`). The code then carries the public id of the installation, and the calls carry a short-lived token in place of the key, with `x-axgrade-installation: <id>`. The host gets that token by exchanging the deployment's own identity token at Vercel, its issuer, for one whose only audience is `https://axgrade.info`; the original token never reaches AxGrade. Previews, local runs, other platforms and failed exchanges make no call and the site stays as it is. A configured key always wins.

In the JavaScript host packages, the build id is the SHA-256 of the JSON array of
`[path, source]` pairs for the shipped JavaScript modules, ordered by path relative
to `dist`. Compute it with the package version in place and the build id set to
64 zeros. The standalone Cloudflare release hashes the Worker bundle directly
using the same zeroed build id.

## Caching

Representations are cached through the cache port (an in-memory LRU by default, the Cache API on Cloudflare) under the key `tenant|host|path|generation|format`, so a new content generation or another tenant can never be served from an old entry.

The gateway always answers with its active generation, so a representation of another generation of the same installation means the cached manifest is out of date. It is neither served nor cached: the adapter refreshes the manifest at once and decides the same request again from the new one, so agents keep getting markdown right after a sync, and a path the new manifest no longer approves goes to the origin. A request refreshes and retries at most once, and concurrent requests share the refresh. If the refresh fails, takes longer than 1.5 s (2 s in WordPress, plus up to 2 s for a refresh another request already started) or still names another generation, the request passes through, and the next refresh for this reason waits 30 s. Only a request that would have got markdown waits for this; a page view in HTML never does. A representation of another installation is refused with no refresh.

## Agent classification

Where code runs, the adapter verifies [Web Bot Auth](https://datatracker.ietf.org/wg/webbotauth/about/) signatures (RFC 9421 HTTP Message Signatures with Ed25519, as in `draft-ietf-webbotauth-httpsig-protocol-01`) against the keys of the operator directory named in the manifest. A valid signature proves the operator; the agent is the one the User-Agent names or, when the operator has a single agent, that one. The signature must carry `tag="web-bot-auth"`, be within its `created`/`expires` window, and cover `@authority` and the `Signature-Agent` header. Without a valid signature, a declared agent whose address falls in an IPv4 or IPv6 range its operator publishes is verified too, on hosts that can see a trustworthy address (Cloudflare, Node, Vercel, Netlify; not Next.js middleware); the address is only compared there and never leaves the adapter. Otherwise it falls back to the declared User-Agent: an agent whose `userAgentPatterns` (case-insensitive) the cached directory lists gets that agent's class, operator and agent; before the directory is cached, and on any directory failure, built-in tokens give the class alone. A request never waits for the directory only to name a declared agent; WordPress downloads it from WP-Cron with the manifest. `agent_browser` is never opted in. Classification only matters for the opt-in above and for statistics; it never blocks anyone.

## Installation verification

AxGrade requests `https://<your-host>/_axgrade/probe/<nonce>` on your production hostname. The adapter forwards it to the gateway with its edge key; representation is turned on only after the gateway receives that nonce, from that key, for that host, within 10 seconds.

An installation without a key is verified the same way, with its token in place of the key. Until then the gateway refuses the manifest, so the adapter forwards the probe even after that refusal and asks for the manifest again once a probe was answered. The site can also prove its domain with a text set in its code, answered at `/.well-known/axgrade-domain-verification.txt` on its configured hosts only.

WordPress decides which pages are public by itself ([automatic mode](../plugins/wordpress/README.md#automatic-mode)), unless the site registers its own [origin integration](../plugins/wordpress/README.md#1-connect-the-origin-response). A successful probe verifies the hostname and credential for that request. With an integration, representation readiness also requires the site's final response hook and anonymous access decision. The origin must confirm that its twin URL is free or that a listed discovery path ends in a final 404, as applicable. The site's emission code calls the integration before writing any body, so it can keep streaming the original response whenever AxGrade does not replace it.

WordPress fetches discovery URLs over HTTPS on port 443 through public IPv4 peers resolved by its manifest cron worker. The backend's configured public issuer must provide compatible URLs in the manifest. When a file is unreachable through that transport, the origin's 404 is returned.

## Telemetry

Adapters count `agent.visit` per minute by path template, agent class, representation (`markdown`, `origin` or `file`) and response status, in a bounded buffer, and post the aggregates after the response has been delivered: `{ adapterVersion, events: [{ eventId, occurredAt, payload }] }`, at most 500 events per batch. The payload is the collector's: `class`, `confidence` (`verified` only after a signature check, otherwise `declared`), `operator` and `agent` (directory tokens, when verified or when the directory names a declared agent), `pathTemplate`, `representation`, `status`, `bytes`, `count` and `windowSeconds` (60).

The path template is the normalised path of an approved public page or discovery file: a segment of digits becomes `:n`, a UUID or 16 or more hex characters becomes `:id`, with no query, no fragment and no trailing slash, a `.md` twin reported as its HTML path, at most 512 characters. Visitors who ask for markdown without declaring an agent are counted as class `other` with confidence `declared`, because the request itself declares agent intent.

Agent answers are billed at ingest, so a batch that fails with a network error, a timeout, a `429` or a `5xx` is resent once, with the same `eventId`s, next to the next flush; the backend dedupes an event it already received. `Retry-After` delays that flush. Another `4xx`, or a second failure, drops the events. No raw IP address, query or User-Agent leaves the adapter.

## Runtime-specific limits

- Only the Cloudflare Worker rewrites HTML itself (WebMCP and the `<head>` links), because it is the only runtime with a streaming HTML rewriter that sees the final response and its Content Security Policy.
- Reverse proxies (nginx, Apache, Caddy) hold no manifest: they forward only markdown-negotiating `GET`/`HEAD` requests to the gateway with short timeouts and fall back to the origin on any non-200 answer. They add no `Link` header and send no telemetry of their own.
- Closed platforms run no code: a head tag points agents to the representation hosted by AxGrade.
