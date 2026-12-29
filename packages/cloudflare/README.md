# @axgrade/edge-cloudflare

Cloudflare Worker host of [`@axgrade/edge-core`](../core). It runs on a proxied Cloudflare zone, in front of your origin, in your own Cloudflare account, and serves the Axgrade agent-ready version (negotiated markdown) of the pages you approved. Runtime id `cloudflare` in `X-AxGrade-Edge`.

What it does, in one line each:

- `GET`/`HEAD` of an approved path that asks for markdown (or its `.md` twin) gets the representation from Axgrade; any other request goes to your origin byte for byte, through `fetch(request)`.
- Discovery files listed in the manifest (for example `/llms.txt`, `/agents.md`, `/.well-known/mcp/server-card.json`, `/.well-known/ucp`) are served when your origin answers `404` for them; your own file wins, except `/llms.txt`: [`/llms.txt` is ours](../core/README.md#llmstxt-is-ours) even when your site has one.
- While your agent-answer quota is used up (step-aside), no markdown is served: agent requests go to your origin and are still counted.
- Any failure (gateway down or slow, invalid manifest, revoked or missing key, thrown error) passes the request to your origin. The Worker never answers with an error of its own; if your origin itself fails, the visitor gets the origin's error, as without the Worker.
- Representations are cached in the Worker's own named Cache API cache (`caches.open('axgrade-representations')`), never in the zone cache that serves your HTML, keyed `tenant|host|path|generation|format`; a representation of another installation or generation is neither served nor stored.
- `/_axgrade/probe/<nonce>` (installation verification) and the per-minute visit aggregates go to Axgrade with the edge key; telemetry is sent after the response with `ctx.waitUntil`. No cookie, `Authorization`, IP or User-Agent of your visitors is sent.

## How it works

This section describes what the code in this package does on Cloudflare. The shared behaviour of every host is described in detail in [`packages/core/README.md`](../core/README.md), section "How it works"; everything needed to audit the Worker is repeated here.

### Where it hooks

- **Entry point.** The Worker module's default export, `fetch(request, env, ctx)` (`src/worker.ts`). Cloudflare calls it for every request whose URL matches a route you give the Worker in `wrangler.toml` (`routes`) or in the dashboard (Workers Routes). `workers_dev = false` keeps it off `*.workers.dev`.
- **Which requests.** Every method and every path matching the route reaches the Worker. It answers only `GET` and `HEAD`, and `POST`/`GET`/`DELETE` of exactly `/mcp` when the manifest has an MCP server (relayed only when your site has no `/mcp`: it answers `404`, or refuses the `POST` with `405` and answers `HEAD /mcp` with `404`; see the [core README](../core/README.md#how-it-works), step 5); every other method goes straight to the origin (see the request flow). Use a route that covers the whole host (`www.example.com/*`): the discovery files (`/llms.txt`, `/agents.md`, `/.well-known/*`) and the probe (`/_axgrade/probe/*`) are served only on paths the route covers. A narrower route, such as `www.example.com/docs/*`, leaves them to your origin.
- **Order.** The Worker runs in front of the zone cache and your origin. Its call to the origin, `fetch(request)`, is a subrequest to the same URL: Cloudflare sends it on through the zone (cache, rules, origin) and does not run this Worker again. Only one Worker runs for a given route, so do not attach a route of another Worker of yours to the same pattern. Access rules belong in front of the Worker, in Cloudflare Access or a WAF custom rule ([Access rules](#access-rules)).
- **One handler per isolate.** On the first request an isolate builds one core handler from the bindings and keeps it, so the manifest, the telemetry buffer and the open cache live as long as the isolate. If that setup fails, the request passes through and the next request tries again.

### Access rules

The Worker answers markdown without asking your origin, so a login that only your origin checks does not apply to it. Every approved page also answers at its address with `.md`: `/account` at `/account.md`, and the home at `/index.md`. Let your access rule cover the prefix, or both addresses. This WAF expression covers `/account`, `/account.md` and `/account/orders`:

```txt
starts_with(http.request.uri.path, "/account")
```

Approve only public pages in AxGrade.

### Request flow on Cloudflare

| Step                     | What the Worker does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Method                   | Not `GET`/`HEAD`: `fetch(request)` with the original `Request` object. The Worker never reads the body; method, URL, headers, cookies and body reach the origin as sent, and the origin's response (status, headers, `Set-Cookie`, streamed body) is returned as is.                                                                                                                                                                                                                                                                                                                                                                                                       |
| Probe                    | `/_axgrade/probe/<nonce>` (nonce `[A-Za-z0-9_-]`, 1 to 128 characters) is forwarded to `GET /v1/edge/probe/<nonce>?host=` and the gateway's answer is returned with `Cache-Control: no-store`. If the gateway refuses, the request goes to the origin.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Manifest                 | Read from the isolate's memory; fetched from the gateway when missing (a cold start waits at most 300 ms for a page and 1.5 s for a request only agents make or a user's assistant such as `ChatGPT-User`, then the download continues through `ctx.waitUntil`), refreshed in the background with `If-None-Match` when stale. Each isolate holds its own copy.                                                                                                                                                                                                                                                                                                             |
| Discovery file           | A path listed in `manifest.files` goes to the origin first with `fetch(request)`. A non-`404` answer is returned as is. On a `404` the Worker fetches the entry's public `url` without the key (1.5 s timeout) and answers it with the entry's `contentType`; the file is kept in isolate memory for the manifest's generation. Any failure returns the origin's `404`.                                                                                                                                                                                                                                                                                                    |
| Approval                 | The path, or the HTML path behind a `.md` twin, is hashed with SHA-256 and checked against `approvedPrefixes` and `pathHashes`. Not approved: `fetch(request)`, no gateway call.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| HTML of an approved path | `fetch(request)`. If the origin answers 2xx `text/html`, the response is copied into a new `Response` around the same body stream and `Link: </page.md>; rel="alternate"; type="text/markdown"` is appended. Body, status and every other header are untouched; nothing is buffered. Other answers are returned as they are.                                                                                                                                                                                                                                                                                                                                               |
| Step-aside               | While the manifest's `stepAside` or the last telemetry receipt says `quotaExhausted`, a markdown request goes to the origin with `fetch(request)` and is counted with representation `origin`, until `renewsAt` passes or a later signal lifts it. HTML Link headers and discovery files are still served.                                                                                                                                                                                                                                                                                                                                                                 |
| Markdown                 | From the named cache, or on a miss from the gateway (`GET /v1/edge/representations/<pathHash>`, 1.5 s timeout). The answer is used only if its `X-AxGrade-Installation` and `X-AxGrade-Generation` match the manifest. The Worker builds the response: `Content-Type: text/markdown; charset=utf-8` (`text/plain; charset=utf-8` when `Accept` does not name `text/markdown` and the URL is not a `.md` twin), `Cache-Control: private, max-age=300`, `Vary: Accept` (`Accept, User-Agent` while the manifest opts a class in), `Link: <html URL>; rel="canonical"`, `X-AxGrade-Generation`. A `HEAD` request gets the same headers and no body. The origin is not called. |
| Telemetry                | The visit is counted in the isolate's memory; a due flush is handed to `ctx.waitUntil`, so it runs after the response.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

On a page with an announced markdown twin (listed in `pathHashes`, or the home with the manifest's `/index.md`), the Worker also streams a 2xx `text/html` answer through `HTMLRewriter` and appends `<link>` tags before `</head>`: `rel="alternate" type="text/markdown"` to the twin, `rel="describedby"` to `/llms.txt` and `rel="mcp"` to `/.well-known/mcp/server-card.json`, the last two only when the manifest serves them. It writes them once, skips any `href` the `<head>` already links, and leaves an answer with `Cache-Control: no-transform` byte for byte. Many fetch tools drop the `Link` header when they turn HTML into text; the tags keep the agent version visible to them.

While your installation has WebMCP on (off by default), the Worker also writes `<script src="/.well-known/axgrade/webmcp.js" defer></script>` before `</head>` of the pages under your approved paths, once, and serves that script. Pages outside them stay byte for byte, and a `<head>` that already has the tag gets no other. The Worker never changes your Content Security Policy: `script-src 'self'` allows the tag; with a nonce or `'strict-dynamic'` write the tag yourself with your nonce. A page your visitors or a cache already hold keeps what it had until it is renewed. Details: [WebMCP script](../../docs/architecture.md#webmcp-script).

Only the markdown text of a representation is ever buffered (to cache and answer it). Apart from those `<head>` tags the Worker never rewrites an HTML body, never changes the status of an origin response, and never touches a request it does not answer.

#### A visible link to the agent files (recommended)

`<head>` tags and `Link` headers reach only clients that read them: fetch tools that turn HTML into text drop the `<head>`, and AI assistants mostly open URLs they have already seen in the page. We recommend one plain link in your footer, the same for every visitor, to the files the manifest serves on your domain, for example `For AI agents: <a href="/llms.txt">llms.txt</a> · <a href="/agents.md">agents.md</a>`. Link only files that answer `200` on your domain, and keep the link visible to people too: hidden text, or links shown only to bots, is cloaking. The adapter never adds it; it is part of your page.

### How it identifies an agent

| Signal                                                                                                                                                     | Result                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `Accept` ranks `text/markdown` above `text/html`, or a `.md` twin                                                                                          | markdown, for anyone who asks; no identification needed                      |
| User-Agent contains an agent's `userAgentPatterns` in the cached operator directory                                                                        | that agent's `agentClass`, level `declared`, with its `operator` and `agent` |
| otherwise, User-Agent contains `GPTBot`, `ClaudeBot`, `CCBot`, `meta-externalagent`                                                                        | class `training_crawler`, level `declared`                                   |
| User-Agent contains `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `meta-webindexer`                                                                | class `search_crawler`, level `declared`                                     |
| User-Agent contains `ChatGPT-User`, `Claude-User`, `Perplexity-User`, `Google-Agent`, `Google-GeminiNotebook`, `Google-NotebookLM`, `meta-externalfetcher` | class `assistant_user`, level `declared`                                     |
| anything else                                                                                                                                              | class `other`: a person, or an agent that did not declare itself             |

Patterns and tokens are matched case-insensitively, first match wins; the operator directory is used once cached, never waited for. `declared` means the client says who it is; the Worker does not verify it. A classified agent gets markdown without asking only if the manifest opts its class in (off by default). An agent is `verified` by a valid Web Bot Auth signature or, for a declared agent, by its `CF-Connecting-IP` (set by Cloudflare, not by the visitor) inside a range its operator publishes; the address never leaves the Worker. Classification never blocks anyone.

### What leaves the site and where

Keyed calls go to the gateway, `https://edge.axgrade.info` unless `AXGRADE_EDGE_GATEWAY_URL` sets another, with `Authorization: Bearer <AXGRADE_EDGE_KEY>` and `X-AxGrade-Edge: cloudflare/<version>+<build id>`. The core ignores a gateway URL that is neither `https:` nor a loopback `http:` URL and uses the default, so the key never travels in cleartext. Discovery files are fetched from the public URLs the manifest lists, without the key.

| Call                                                            | When                                                                                                              | What it carries                           |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `GET /v1/edge/manifest`                                         | manifest missing or stale, or a newer generation at the gateway (2 s timeout; at most every 30 s after a failure) | the last `ETag`; nothing from the visitor |
| `GET /v1/edge/representations/<pathHash>?host=&format=markdown` | cache miss for an approved markdown request (1.5 s timeout)                                                       | the site host and the path hash           |
| `GET /v1/edge/probe/<nonce>?host=`                              | AxGrade verifies the installation (2 s timeout)                                                                   | the nonce and the host                    |
| `GET <files[].url>`                                             | the origin answered `404` for a discovery file (1.5 s timeout), no key                                            | nothing from the visitor                  |
| `POST /v1/edge/agent-visits`                                    | after a response, once 60 s have passed since the last flush or 500 aggregates are buffered (2 s timeout)         | the visit batch below                     |

The batch is `{ "adapterVersion", "events": [{ "eventId", "occurredAt", "payload" }] }`, at most 500 events. Each payload is a per-minute aggregate: `class`, `operator` and `agent` (the directory's `operatorKey` and agent `name`, only when the directory names the agent), `confidence` (`declared` or `verified`), `pathTemplate`, `representation` (`markdown`, `origin` or `file`), `status`, `bytes`, `count` and `windowSeconds` (60). The path template is the normalised path of an approved page or discovery file, with digit segments as `:n` and UUIDs or 16+ hex characters as `:id`, never a query. The `202` receipt `{ accepted, quotaExhausted, renewsAt }` drives the step-aside.

Never sent to AxGrade: the visitor's cookies, `Authorization`, IP address (`CF-Connecting-IP` and the like) or User-Agent, and raw paths or queries in telemetry. The buffer holds at most 1000 aggregates. A batch lost to a network error, timeout, `429` or `5xx` is resent once in the next flush; anything else drops it.

**The edge key** is a Workers secret binding (`wrangler secret put AXGRADE_EDGE_KEY`). Cloudflare stores it encrypted and does not show it again after it is set. Code deployed to this Worker can read it through `env`, so anyone in your Cloudflare account who can edit or deploy this Worker can read it. The Worker uses it only in the `Authorization` header of keyed gateway calls; it never appears in a response, a cache key or a cache entry.

### Caching

- **Where.** A named Cache API cache, `caches.open('axgrade-representations')`, owned by the Worker. The Cache API is local to each Cloudflare data center; entries are not replicated.
- **Key.** The core's `tenant|host|path|generation|format`, URL-encoded as one path segment of `https://representations.axgrade.invalid/`. A new generation or another installation never matches an old entry.
- **What is stored.** Only the markdown text, with `Cache-Control: public, max-age=86400` so the Cache API keeps it for at most a day. A representation whose installation or generation does not match the manifest is neither served nor stored.
- **Limits.** The Worker sets no size bound of its own; Cloudflare's Cache API limits and eviction apply. The manifest, the discovery files of the current generation and the telemetry buffer live in isolate memory, not in the cache.
- **Why the page cache never stores the agent answer.** Representations go only to the named cache, never to `caches.default`, the zone cache that serves your HTML. The markdown response the Worker returns carries `Cache-Control: private, max-age=300` and `Vary: Accept` (`Accept, User-Agent` while the manifest opts a class in), and the zone cache does not store responses generated by a Worker. HTML still comes through the zone cache exactly as without the Worker.

### Failure behaviour

| Situation                                                                                       | What the visitor gets                                                              |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Gateway down, non-2xx answer or invalid JSON                                                    | the origin's response, unchanged                                                   |
| Gateway slow                                                                                    | the origin's response once the timeout fires (2 s manifest, 1.5 s representation)  |
| `401` on the manifest or a representation (key revoked or missing)                              | the origin's response for every request until a manifest refresh succeeds          |
| Quota used up (step-aside)                                                                      | the origin's response for markdown requests; Link headers and discovery files stay |
| Discovery file unavailable                                                                      | the origin's `404`                                                                 |
| Invalid manifest, unknown contract major, manifest older than `ttlSeconds + staleWindowSeconds` | the origin's response                                                              |
| Wrong installation or generation in a representation                                            | the origin's response; nothing cached                                              |
| Cache API unavailable at setup                                                                  | the origin's response; the setup is retried on the next request                    |
| Cache read or write fails, any thrown error                                                     | the origin's response                                                              |
| The origin itself fails                                                                         | the origin's error, as without the Worker; the origin is never asked twice         |

To turn it off, remove the route (see [Turn it off](#turn-it-off)); requests then never reach the Worker.

### Known limits on Cloudflare

- The only changes to an HTML body are the `<head>` links and the WebMCP tag above.
- No verified agent classification (Web Bot Auth, IP ranges, AXG-468); only the declared User-Agent.
- Telemetry has no timer: aggregates are flushed only from a later request once they are due, so counts still buffered when Cloudflare evicts an isolate are lost.
- Each isolate keeps its own manifest and telemetry buffer, so a busy zone makes one manifest request per isolate per TTL, in every data center that serves it.
- The named cache is per data center; the first markdown request for a page in each data center goes to the gateway.
- The Worker runs only on the routes you give it; a host or path outside them is not served, discovery files included. Cloudflare cannot route a path outside the zone's proxied hostnames.

## The bundle

Each GitHub release carries `axgrade-worker.js` and `axgrade-worker.js.sha256`. Check the file before you deploy it:

```sh
shasum -a 256 -c axgrade-worker.js.sha256
```

The bundle is reproducible: `pnpm --filter @axgrade/edge-cloudflare build` on the release commit writes the same bytes to `packages/cloudflare/dist/bundle/`. It is not minified, so you can read it. The build id it reports in `X-AxGrade-Edge: cloudflare/<version>+<build id>` is the SHA-256 of the bundle with that id set to 64 zeros:

```sh
sed 's/"[0-9a-f]\{64\}"/"0000000000000000000000000000000000000000000000000000000000000000"/' axgrade-worker.js | shasum -a 256
```

## Install

You need a zone proxied by Cloudflare (orange cloud), [Wrangler](https://developers.cloudflare.com/workers/wrangler/), and an edge key from the Axgrade dashboard. A key is scoped to one host, so staging and production each have their own. The key is the only value to set.

`wrangler.toml`, next to the downloaded `axgrade-worker.js`:

```toml
name = "axgrade-edge"
main = "axgrade-worker.js"
compatibility_date = "2026-12-01"
workers_dev = false
routes = [{ pattern = "www.example.com/*", zone_name = "example.com" }]

[env.staging]
name = "axgrade-edge-staging"
routes = [{ pattern = "staging.example.com/*", zone_name = "example.com" }]
```

The key is a secret binding, never a `[vars]` entry:

```sh
wrangler secret put AXGRADE_EDGE_KEY --env staging   # paste the staging key
wrangler secret put AXGRADE_EDGE_KEY                  # paste the production key
```

Deploy to staging first and check it:

```sh
wrangler deploy --env staging
curl -sI https://staging.example.com/pricing                               # your site, unchanged
curl -s -H 'Accept: text/markdown' https://staging.example.com/pricing     # markdown, once approved
curl -s https://staging.example.com/llms.txt                               # always the one from AxGrade
curl -s -X POST https://staging.example.com/contact -d 'x=1' -o /dev/null -w '%{http_code}\n'  # your origin's answer
```

Then production:

```sh
wrangler deploy
```

Axgrade turns representation on for the host only after it has verified the installation through `https://<host>/_axgrade/probe/<nonce>`.

## Turn it off

Removing the route stops the Worker from running on your site; every request then goes straight to your origin.

- Delete the route in the Cloudflare dashboard (Workers Routes of the zone), or remove `routes` from `wrangler.toml` and run `wrangler deploy`.
- To remove the Worker entirely: `wrangler delete` (and `wrangler delete --env staging`).
- Revoking the key in the Axgrade dashboard also makes the Worker pass everything through, without touching Cloudflare.

## Bindings

| Binding                    | Kind           | Value                                                                       |
| -------------------------- | -------------- | --------------------------------------------------------------------------- |
| `AXGRADE_EDGE_KEY`         | secret         | edge key for this route host (required)                                     |
| `AXGRADE_EDGE_GATEWAY_URL` | var (optional) | another gateway, for tests only; the default is `https://edge.axgrade.info` |

## Not in this version

- Web Bot Auth signatures and published IP ranges for agent classification (AXG-468); agents are classified by their declared User-Agent, as in the core.
