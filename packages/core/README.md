# @axgrade/edge-core

Every decision of an AxGrade edge adapter, written against the Fetch API only (`Request`, `Response`, `fetch`, WebCrypto) with no dependencies. Hosts translate their runtime to a `Request`, call `handle`, and translate the `Response` back. The behaviour is described in `docs/architecture.md`.

## Use

```ts
import { createEdgeHandler } from '@axgrade/edge-core';

const edge = createEdgeHandler({
  key: process.env.AXGRADE_EDGE_KEY, // gatewayUrl is optional: AXGRADE_EDGE_GATEWAY_URL
  runtime: 'node',
  version: '1.0.0',
  build: '<sha256 of the build>',
});

const response = await edge.handle(request, {
  next: (original) => fetch(original), // the origin
  waitUntil: (work) => ctx.waitUntil(work), // optional: background refresh and telemetry
});
```

`handle` never throws for a reason of its own and never answers with an error: on any failure it returns `next(request)` with the original request.

## How it works

Every host follows this flow. Each host README links here and adds only what is specific to its runtime.

### Per request

1. **Method.** A method other than `GET` or `HEAD` goes to `next(request)` untouched, except on exactly `/mcp` (step 5). The core reads no other body.
2. **Probe.** `/_axgrade/probe/<nonce>` (nonce `[A-Za-z0-9_-]`, 1 to 128 characters) is forwarded to the gateway with the edge key and the request host. The gateway's answer is returned with `Cache-Control: no-store`. When the gateway refuses, the request passes through; a `401` here never marks the key revoked, because any visitor can call this path.
3. **Manifest.** The manifest says which paths are approved: prefixes, plus SHA-256 hashes of exact paths. It also names the discovery files to serve and whether the quota is used up. It is kept in memory for `ttlSeconds`. During `staleWindowSeconds` after that, it is still used while one background refresh runs; the refresh sends `If-None-Match` with the last `ETag`, and a `304` keeps the manifest and resets its age. With no manifest yet (a cold start), a page request waits at most 300 ms for the first download, which continues in the background through `waitUntil`; a request only agents make (a discovery file, a `.md` twin, `/mcp` or an `Accept` that prefers markdown) has nothing at the origin, so it waits up to 1.5 s. So does a user's assistant recognised by its User-Agent (`ChatGPT-User`, `Claude-User`, `Perplexity-User`), because only the manifest tells whether its class is opted in; without the opt-in, or when the manifest does not come in time, it gets the origin's HTML. Browsers and search or training crawlers keep the 300 ms. No usable manifest means pass-through. Discovery file URLs and `mcpUrl` must be `https` (plain `http` only on a loopback host); a manifest entry that is not is dropped.
4. **Discovery files.** A path listed in `manifest.files` (for example `/llms.txt`, `/agents.md`, `/.well-known/mcp/server-card.json`, `/.well-known/ucp`) goes to the origin first, except `/llms.txt` ([below](#llmstxt-is-ours)). The origin's answer wins unless it is a `404`; then the core fetches the entry's absolute public `url` without the key (1.5 s timeout) and serves it with the entry's `contentType`, cached until the gateway's `max-age` (else the manifest's `ttlSeconds`) and per generation; an expired file is served while one download revalidates it in the background, and kept if that download fails. The download starts while the origin answers, unless the origin is known to own the path, so a cold start waits for the slower of the two. Any failure returns the origin's `404`. Only inert types are served: `text/plain`, `text/markdown` or `application/json` as `<type>; charset=utf-8`, and the RFC 9727 api-catalog type. JavaScript is accepted only at `/.well-known/axgrade/webmcp.js`, while the manifest's `webMcp` names that path; that file also carries an `ETag` and a 5 minute browser cache, and is never counted as an agent visit. `application/xml` is accepted only at `/sitemap.xml`, and the body must be a sitemaps.org `urlset` or `sitemapindex` with no processing instruction other than the XML declaration and no `DOCTYPE` or `ENTITY`; otherwise the download counts as failed. Every file is sent with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. After the response the core reports which listed paths it serves (`PUT /v1/edge/discovery-origin` with the edge key and only `{ host, files: [{ path, status }] }`: `served` when its file replaced the origin's `404`, `origin_owned` when the origin answered anything else, never for `/llms.txt`; a path it has not seen, or whose download failed, is left out). It sends the whole snapshot once a status is known, when a status or the manifest's files change, and at least every 6 hours while the site gets requests, with the same retries and `401` handling as the `/mcp` report.
5. **MCP on the site's origin.** When the manifest has an `mcpUrl`, `POST`, `GET` and `DELETE` of exactly `/mcp` (never `/mcp/...`) go to the origin first, like a discovery file. Only on the origin's `404`, or a `405` to `POST` where a `HEAD /mcp` then answers `404` (a static host refuses every `POST`), the core relays the request to that fixed URL: the body (at most 1 MiB; a larger one keeps the origin's answer), and only `Accept`, `Content-Type`, `Mcp-Session-Id`, `Mcp-Protocol-Version`, `Last-Event-ID` and `User-Agent` (so the backend can name the agent), plus `Authorization` when it is a `Bearer` token. Cookies, the site's own credentials and every other header stay on the site. The answer streams back unbuffered with its status and only `Allow`, `Content-Type`, `Cache-Control`, `Mcp-Session-Id`, `Mcp-Protocol-Version` and `WWW-Authenticate`, plus `X-Content-Type-Options: nosniff` and `X-AxGrade-Installation` (so the backend can see that the installation answers `/mcp`); never a `Set-Cookie`. An MCP server that sends no headers within 20 s, answers a `5xx` (down, or unreachable behind its CDN) or fails leaves the origin's answer. Without an `mcpUrl`, `/mcp` passes through. After the response, the core reports to the gateway who answers `/mcp` (`PUT /v1/edge/mcp-origin` with the edge key and only `{ host, status }`: `served` when the site has no `/mcp`, `origin_owned` otherwise, nothing on a `405` to a method other than `POST`), whenever that changes and at least every 6 hours while requests keep coming; a `HEAD /mcp` is not relayed but reports too. A network error, `429` or `5xx` waits for `Retry-After` or one minute; a `401` revokes the key like the manifest's. Nothing is reported without an `mcpUrl`.
6. **Approval.** The request path, or the HTML path behind a `.md` twin, is hashed with SHA-256 and checked against the manifest. A path outside the manifest passes through without any gateway call.
7. **Format.** The core answers with markdown when one of these holds:
   - the request is the `.md` twin (`/page.md`, or `/index.md` for `/`);
   - `Accept` ranks `text/markdown` above `text/html`;
   - the caller is a classified agent whose class the site owner opted in (off by default).

   Otherwise the HTML page comes from the origin unchanged, with `Vary: Accept` added (`Vary: Accept, User-Agent` while the manifest opts a class in, since the User-Agent then picks the answer too), and `Link: </page.md>; rel="alternate"; type="text/markdown"` when the manifest lists the path in `pathHashes`. A path approved only by a prefix still gets the markdown when asked, but is not announced, since the backend may have no representation for it. Both headers are added only to 2xx `text/html` answers.

   The home `/` follows the same rule even when it is not an approved page. Asked for markdown (the same q-aware `Accept` rule), it answers the manifest's `/index.md` file with `Cache-Control: private, max-age=300` and `Vary: Accept`, without asking the origin. Its HTML gets `Vary: Accept` and one RFC 8288 `Link` per discovery file the manifest lists: `</index.md>; rel="alternate"; type="text/markdown"`, `</sitemap.xml>; rel="sitemap"`, `</openapi.json>; rel="service-desc"`, `</.well-known/api-catalog>; rel="api-catalog"` and `</.well-known/ard.json>; rel="ard"`. A home whose manifest lists none of them is untouched.

8. **Step-aside.** While the manifest's `stepAside` or the last telemetry receipt says the agent answers quota is used up (ADR-380), a markdown request goes to the origin instead, and is still counted. The Link alternate and the discovery files keep being served. This lasts until `renewsAt` passes, or until a later receipt or manifest says otherwise.
9. **Representation.** The markdown is fetched from the gateway by its path hash (1.5 s timeout), then cached under `tenant|host|path|generation|format`. The answer is used only when its `X-AxGrade-Installation` and `X-AxGrade-Generation` match the manifest. The response carries:
   - `Content-Type: text/markdown; charset=utf-8` when `Accept` names `text/markdown` or on a `.md` twin, otherwise `text/plain; charset=utf-8` (an opted-in assistant that asked for HTML);
   - `Cache-Control: private, max-age=300`;
   - `Vary: Accept`, or `Vary: Accept, User-Agent` while the manifest opts a class in;
   - a canonical `Link` to the HTML page;
   - `X-AxGrade-Generation`.

   Any error, timeout or non-200 answer means pass-through.

10. **Telemetry.** The visit is counted after the response, with the response status (see below).

### `/llms.txt` is ours

`/llms.txt` is always the AxGrade file, even when your site has its own. Yours is not changed or deleted: it is served only when ours is missing, fails or is late. Every other discovery file of yours still wins.

While the manifest lists `/llms.txt`, the core serves its copy without asking the origin, for `GET` and `HEAD`. When it has no copy yet (a new instance or a new content generation), it waits at most 300 ms for the download. After that, or when the download fails, the path follows step 4 like any other file, so your own file answers, and the download continues in the background for the next request. A cache in front of the adapter may keep your old file until it expires there.

AxGrade's own scan (User-Agent product `AxGradeBot/` or `axgrade/`) still goes to the origin first, so it reads your file and not ours. To see your own file, request it the same way: `curl -A 'AxGradeBot/1.0' https://<your site>/llms.txt`.

### How an agent is identified

| Signal                                                                                                                                                     | Result                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `Accept` prefers `text/markdown`, or a `.md` twin                                                                                                          | markdown, for anyone who asks; no identification needed                      |
| User-Agent contains an agent's `userAgentPatterns` in the cached operator directory                                                                        | that agent's `agentClass`, level `declared`, with its `operator` and `agent` |
| otherwise, User-Agent contains `GPTBot`, `ClaudeBot`, `CCBot`, `meta-externalagent`                                                                        | class `training_crawler`, level `declared`                                   |
| User-Agent contains `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `meta-webindexer`                                                                | class `search_crawler`, level `declared`                                     |
| User-Agent contains `ChatGPT-User`, `Claude-User`, `Perplexity-User`, `Google-Agent`, `Google-GeminiNotebook`, `Google-NotebookLM`, `meta-externalfetcher` | class `assistant_user`, level `declared`                                     |
| anything else                                                                                                                                              | class `other`: a person, or an agent that did not declare itself             |

`declared` means the client says who it is; the core does not verify it. Patterns and tokens match case-insensitively. The operator directory the manifest names (`operatorDirectoryVersion`) is used once it is cached: a request never waits for it, and while it loads in the background the built-in tokens give the class without an operator. Spoofing a User-Agent gets you at most the public markdown of an approved page, which anyone can get with `Accept: text/markdown`. An agent is `verified` (ADR-263) by a valid Web Bot Auth signature from a key of the operator directory, or else, when the host passes `EdgeContext.clientIp`, by an address inside an IPv4 or IPv6 range the operator publishes; the address is only compared in the core and never sent anywhere. Classification never blocks anyone. It only selects markdown for opted-in classes and labels the statistics.

### What leaves the site, and where

Keyed calls go to `gatewayUrl` (default `https://edge.axgrade.info`), with `Authorization: Bearer <edge key>` and `X-AxGrade-Edge: <runtime>/<version>+<build>`. Discovery files are fetched from the public URLs the manifest lists, without the key.

| Call                                                            | When                                                                                                                                                                | What it carries                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `GET /v1/edge/manifest`                                         | when the manifest is missing or stale, or the gateway serves a newer generation (timeout 2 s; at most every 30 s after a failure)                                   | the last `ETag`; nothing from the visitor |
| `GET /v1/edge/representations/<pathHash>?host=&format=markdown` | on a cache miss for an approved markdown request (timeout 1.5 s)                                                                                                    | the site host and the path hash           |
| `GET /v1/edge/probe/<nonce>?host=`                              | when AxGrade verifies the installation                                                                                                                              | the nonce and the host                    |
| `GET <files[].url>` (public backend URL from the manifest)      | for `/llms.txt`, or when the origin has no such discovery file (timeout 1.5 s), no key                                                                              | nothing from the visitor                  |
| `POST /v1/edge/agent-visits`                                    | after a response, once a minute or at 500 aggregates, and 5 s after a burst of visits (via `waitUntil`), so an instance that gets no later request still sends them | the visit batch below                     |

The batch is `{ "adapterVersion": "<runtime>/<version>+<build>", "events": [{ "eventId", "occurredAt", "payload" }] }`, at most 500 events per request. Each payload is one per-minute aggregate: `class`, `operator` and `agent` (the directory's `operatorKey` and agent `name`, only when the directory names the agent), `confidence` (`declared` or `verified`), `pathTemplate`, `representation` (`markdown`, `origin` or `file`), `status`, `bytes` (what the core produced; 0 for the origin), `count` and `windowSeconds` (60). The path template is the normalised path of an approved public page or discovery file: digit segments become `:n`, UUIDs and 16+ hex characters become `:id`, at most 512 characters, never a query. The `202` receipt `{ accepted, quotaExhausted, renewsAt }` drives the step-aside.

Nothing from the visitor's request is forwarded: no cookie, no `Authorization`, no IP and no User-Agent. The buffer holds at most 1000 aggregates. A batch lost to a network error, a timeout, a `429` or a `5xx` is resent once, with the same `eventId`s, in the next flush and not before `Retry-After`; another `4xx` or a second failure drops it.

Without a key, a host may pass an `identity`. The core asks it for a token when a call needs one, keeps the token in memory until one minute before it expires, shares one request between concurrent calls and waits 10 s after a failure. With no token it calls nothing and the request goes to the origin. The probe is forwarded even after a `401`, because the gateway refuses the manifest until the installation is verified; once a probe is answered, the next request asks for the manifest again.

`domainProofResponse({ method, url, domainProof, hosts })` answers `GET`/`HEAD` of `/.well-known/axgrade-domain-verification.txt` on one of `hosts` with the text of the proof; hosts call it before the handler, so it needs no key and no manifest.

### Failure policy

Gateway down, slow, invalid manifest, unknown contract major, wrong tenant or generation, any thrown error: the request goes to `next(request)` unchanged. A `401` on the manifest or a representation marks the key as revoked, and everything passes through until a manifest refresh succeeds. The core never answers with an error of its own.

## Options and ports

| Option                        | Meaning                                                                                                                                                                                                                                                     |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                         | the edge key (`AXGRADE_EDGE_KEY`), sent as `Authorization: Bearer`; opaque, never logged                                                                                                                                                                    |
| `identity`                    | optional, used only without a `key`: an `InstallationIdentity`, the public `installation` id and `issueToken()`, which gives a short-lived token and when it expires. Sent as `Authorization: Bearer <token>` with `x-axgrade-installation: <installation>` |
| `gatewayUrl`                  | optional (`AXGRADE_EDGE_GATEWAY_URL`); default `https://edge.axgrade.info`; must be `https` or a loopback `http` URL, otherwise the default is used                                                                                                         |
| `runtime`, `version`, `build` | for `X-AxGrade-Edge: <runtime>/<version>+<build>`                                                                                                                                                                                                           |
| `cache`                       | optional `RepresentationCache` port; default `MemoryRepresentationCache` (LRU bounded at 8 MiB)                                                                                                                                                             |
| `clock`, `fetch`              | optional ports for tests or runtimes without a global `fetch`                                                                                                                                                                                               |

The `EdgeContext` a host passes with each request may carry `injectHead(response, head)`: for a 2xx `text/html` answer without `Cache-Control: no-transform` on a page with an announced markdown twin, the core calls it with the `<link>` tags for the page's `<head>` (the twin, `/llms.txt` as `describedby` and the MCP server card as `mcp` when the manifest serves them), and on any approved page with the WebMCP `<script>` (`{ src }`, told apart by `isHeadScript`) while WebMCP is on. `headHtmlOf(head)` writes them as HTML with escaped attributes. A host without it announces by `Link` header only.

## Gateway calls

See [What leaves the site, and where](#what-leaves-the-site-and-where).

## Conformance seam

```ts
const createAdapter = ({ originUrl, gatewayUrl, key }) => {
  const edge = createEdgeHandler({ gatewayUrl, key, ...IDENTITY });
  const toOrigin = (request) => {
    const url = new URL(request.url);

    return fetch(
      new Request(new URL(url.pathname + url.search, originUrl), request),
    );
  };

  return { fetch: (request) => edge.handle(request, { next: toOrigin }) };
};
```
