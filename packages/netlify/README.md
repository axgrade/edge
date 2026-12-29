# @axgrade/edge-netlify

Netlify Edge Functions host of `@axgrade/edge-core` for static sites and SPAs (Astro, Vite/React, Hugo, Gatsby). Runtime id `netlify`.

- Entry criterion: a static site or SPA deployed on Netlify (ADR-287, runtime #6). Tracked in AXG-596.
- A package of its own, not a second entrypoint of one shared package: each platform's SDK is a peer only of the sites that run on it.

## Install

```sh
npm i @axgrade/edge-netlify
npm i -D @netlify/edge-functions # types only
```

Add `netlify/edge-functions/axgrade.ts`:

```ts
import {
  createNetlifyEdgeFunction,
  edgeFunctionConfig,
} from '@axgrade/edge-netlify';

export default createNetlifyEdgeFunction(Netlify.env);

// The approved prefixes from the dashboard; ['/'] runs on every path.
export const config = edgeFunctionConfig(['/docs']);
```

## Variables

Set one variable in the site's environment variables, marked as a secret:

| Variable           | Value                                       |
| ------------------ | ------------------------------------------- |
| `AXGRADE_EDGE_KEY` | the edge key shown in the AxGrade dashboard |

`AXGRADE_EDGE_GATEWAY_URL` is optional and only for testing against another gateway; without it the core uses `https://edge.axgrade.info`. The function reads no other variable. Without `AXGRADE_EDGE_KEY` (unset or empty) every request goes to your site and nothing is sent anywhere.

## How it works

This section describes what this package does on Netlify. The shared behaviour of every host is in [`packages/core/README.md`, "How it works"](../core/README.md#how-it-works).

### 1. Where it hooks

- **Entry point:** the default export of `netlify/edge-functions/axgrade.ts`, a Netlify Edge Function (Deno). Netlify calls it with the visitor's `Request` and a `Context`. The package uses `context.next()` and `context.waitUntil()` from it.
- **Order:** edge functions run before Netlify serves your static files and before redirect rules. For a path, Netlify runs functions declared in `netlify.toml` before inline ones like this one, framework-generated functions before yours, and your inline functions in alphabetical order of file name. To control the order, declare the function in `netlify.toml` instead. A function with your access rules runs before this one ([Access rules](#access-rules)).
- **Which requests reach it:** `edgeFunctionConfig(prefixes)` returns this inline config:

| Field     | Value                                                                                                                                          | Why                                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `path`    | for each prefix `/p`: `/p`, `/p/*`, `/p.md`; `/*` for the prefix `/`; then `/llms.txt`, `/agents.md`, `/.well-known/*` and `/_axgrade/probe/*` | the approved pages, their `.md` twins, the discovery files and the install probe                                                                                    |
| `method`  | `GET`, `HEAD`, `POST`, `DELETE`                                                                                                                | Netlify sets one method list for every path: `POST` and `DELETE` are there for `/mcp`; on any other path the core hands them to `context.next()` at once, untouched |
| `cache`   | `off`                                                                                                                                          | Netlify never stores the function's answer in its cache                                                                                                             |
| `onError` | `bypass`                                                                                                                                       | if the function fails, Netlify skips it and continues the request to your site                                                                                      |

A prefix may hold only letters, digits, `-`, `.`, `_`, `~`, `%` and `/`. Anything else, including URLPattern syntax (`*`, `:`, `(`, `)`, `{`, `}`, `?`, `+`), makes `edgeFunctionConfig` throw a `TypeError`. Netlify reads `config` by importing the file during the build, so the build fails with that message instead of matching the wrong paths.

#### Access rules

Every approved page also answers at its address with `.md`: `/account` at `/account.md`, and the home at `/index.md`. Let your access rule cover the prefix, or both addresses. For an edge function of yours that checks the login, list them in `netlify.toml`, where it runs before this one:

```toml
[[edge_functions]]
function = "require-login"
path = "/account"

[[edge_functions]]
function = "require-login"
path = "/account.md"

[[edge_functions]]
function = "require-login"
path = "/account/*"
```

Approve only public pages in AxGrade.

### 2. Request flow on Netlify

The function reaches your site with `context.next({ sendConditionalRequest: true })`. Netlify fetches the page and returns it to the function. Netlify would otherwise strip the visitor's conditional headers. With this option, `If-None-Match` and `If-Modified-Since` reach your site, so a `304` still comes back.

| Request                                                                             | What the function returns                                                                                                                         |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/_axgrade/probe/<nonce>`                                                           | the gateway's answer with `Cache-Control: no-store`; your site's answer if the gateway refuses                                                    |
| path outside the manifest, or no usable manifest                                    | your site's answer, unchanged                                                                                                                     |
| approved path, markdown requested                                                   | its own response: the markdown from the gateway, buffered as a string, with the headers listed in the core README; your site is not called        |
| approved path, HTML requested                                                       | your site's answer with one header appended, `Link: </path.md>; rel="alternate"; type="text/markdown"`, only when it is `2xx` and `text/html`     |
| approved path, markdown requested, quota used up (step-aside)                       | your site's answer, unchanged; the visit is still counted                                                                                         |
| a discovery file the manifest lists (`/llms.txt`, `/agents.md`, `/.well-known/...`) | your site's answer, unless it is a `404`; then the file from the manifest's public URL with its content type, or the `404` if that download fails |

**How the Link header is added:** the core copies your site's response into a new `Response` with the same status and headers and the same body stream, and appends the header. A `Link` your site already sends is kept; the alternate is appended after it. `304`, `404`, redirects and non-HTML answers are returned as they came.

**Buffered or streamed:** your site's body is always streamed through, never read. Only the markdown from the gateway is read into memory.

**Never touched:** the request (method, URL, headers, cookies, body), the response status, body and every existing header.

### 3. How it identifies an agent

Nothing specific to Netlify: the core reads the request's `Accept` header, the path and the declared User-Agent token. For published IP ranges the host passes `context.ip`, Netlify's own reading of the visitor's address. See the table in [`packages/core/README.md`, "How an agent is identified"](../core/README.md#how-an-agent-is-identified). The function does not use Netlify's `netlify-agent-category` header.

### 4. What leaves the site, and where

The calls, their timeouts and the telemetry batch are the core's; they are listed in [`packages/core/README.md`, "What leaves the site, and where"](../core/README.md#what-leaves-the-site-and-where). On Netlify:

- Keyed calls (manifest, representations, probe, agent visits) go from the edge function to `https://edge.axgrade.info`, or to `AXGRADE_EDGE_GATEWAY_URL` when it is set and is `https` (or loopback `http`). They carry `Authorization: Bearer <AXGRADE_EDGE_KEY>` and `X-AxGrade-Edge: netlify/<version>+<build>`.
- Discovery files are downloaded, without the key, from the public URLs the manifest lists, and only when your site answers `404` for that path.
- The agent-visit batch is handed to `context.waitUntil`, so it is sent after the response. The cold-start manifest download is handed to it too.

**Never sent:** cookies, `Authorization`, the visitor's IP, the User-Agent, any other visitor header, and query strings.

**The key** lives in a Netlify environment variable of your site. People who can manage the site's environment variables can change it (a secret value is not shown again in the UI). Any function code of the site can read it with `Netlify.env`. It is sent only to the gateway.

### 5. Caching

- **Representations:** in the memory of the edge function's isolate (`MemoryRepresentationCache`, an LRU bounded at 8 MiB). The key is `tenant|host|path|generation|format`. The cache is not shared between isolates or locations and is lost when an isolate stops. A new generation or another tenant never hits an old entry.
- **Manifest:** in the same isolate's memory, for `ttlSeconds`, then stale for up to `staleWindowSeconds` while one refresh runs.
- **Discovery files:** in the same isolate's memory, until the manifest's generation changes.
- **Netlify's cache:** `cache: 'off'` keeps every answer of this function out of Netlify's edge cache, so the function runs on every matching request (ADR-133). The markdown answer also carries `Cache-Control: private, max-age=300` and `Vary: Accept` (`Accept, User-Agent` while the manifest opts a class in), so no shared cache stores it and HTML visitors never get it. The package changes no cache header of your pages.

### 6. Failure behaviour

| Situation                                                                        | What happens                                                                                                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| gateway down, or answers non-200 or garbage                                      | your site's answer; the manifest is asked for again at most every 30 s                                                          |
| gateway slow                                                                     | the request waits up to 2 s (manifest) or 1.5 s (markdown), then gets your site's answer                                        |
| `AXGRADE_EDGE_KEY` unset or empty                                                | every request goes to `context.next()`; no gateway call                                                                         |
| `401` (key revoked or wrong)                                                     | everything passes through until a manifest refresh succeeds                                                                     |
| invalid manifest or unknown contract major                                       | your site's answer                                                                                                              |
| an error thrown before your site was called                                      | `context.next()` is called once, and your site's answer is returned                                                             |
| an error thrown after your site was called (including a failed `context.next()`) | the error is rethrown, never retried; `onError: 'bypass'` makes Netlify skip the function and continue the request to your site |

**Turn off:** remove `AXGRADE_EDGE_KEY` and redeploy (every request then goes straight to your site, with no gateway call), or delete `netlify/edge-functions/axgrade.ts` and redeploy.

### 7. Known limits on Netlify

- **Paths are static.** Approved prefixes added in the dashboard are not covered until you add them to `edgeFunctionConfig` and redeploy. Pages approved by exact path (hash) are covered only if a listed prefix includes them; `['/']` covers everything.
- **[`/llms.txt` is ours](../core/README.md#llmstxt-is-ours)**, even when your site has one: your site is asked only when ours is missing or late.
- **Discovery files at other paths.** The config routes `/llms.txt`, `/agents.md` and `/.well-known/*`. A file the manifest lists at any other path is served only if a listed prefix covers it.
- **Unverified on the platform.** The tests call the function with a stand-in `Context`; checking it with `netlify dev` and a real deployment is tracked in AXG-599.
- **The WebMCP tag is yours to add**: while your installation has WebMCP on (off by default), your domain serves `/.well-known/axgrade/webmcp.js`, but your HTML is never rewritten. On Next.js `AxgradeHead` from `@axgrade/edge-next` adds the tag. On another framework, write `<script src="/.well-known/axgrade/webmcp.js" defer></script>` in the template of your approved pages, and remove it before turning WebMCP off, or the browser console shows a `404`. `script-src 'self'` allows it; with a nonce or `'strict-dynamic'`, add your nonce to the tag. Details: [WebMCP script](../../docs/architecture.md#webmcp-script).
- **No `<head>` links**: the edge function never rewrites your HTML, so it announces the markdown twin by `Link` header only. On Next.js add `AxgradeHead` from `@axgrade/edge-next` to your pages; on another framework print the `<link>` tags in your template (see `docs/architecture.md`).
- **A visible link to the agent files (recommended)**: `<head>` tags and `Link` headers reach only clients that read them: fetch tools that turn HTML into text drop the `<head>`, and AI assistants mostly open URLs they have already seen in the page. We recommend one plain link in your footer, the same for every visitor, to the files the manifest serves on your domain, for example `For AI agents: <a href="/llms.txt">llms.txt</a> · <a href="/agents.md">agents.md</a>`. Link only files that answer `200` on your domain, and keep the link visible to people too: hidden text, or links shown only to bots, is cloaking. The adapter never adds it; it is part of your page.

## Deploy

No one-click template: a deploy needs your edge key, which the template cannot carry.
