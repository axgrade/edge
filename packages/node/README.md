# @axgrade/edge-node

Node middleware host of `@axgrade/edge-core` for Express, Fastify and Koa. Runtime id `node` in `X-AxGrade-Edge`. Every decision is made by the core. This package only translates the framework's request to the Fetch API and translates the core's decision back. The shared behaviour is described in [`packages/core/README.md`](../core/README.md#how-it-works); this README covers what is specific to Node.

## Install

```sh
npm install @axgrade/edge-node
```

Register it after your access-control and rate-limit middleware and before your routes:

```ts
import { axgrade, axgradeFastify, axgradeKoa } from '@axgrade/edge-node';

expressApp.use(axgrade()); // Express
await fastifyApp.register(axgradeFastify()); // Fastify
koaApp.use(axgradeKoa()); // Koa
```

**Approved paths are served as markdown to anyone who asks.** Any client that sends `Accept: text/markdown` or requests the `.md` twin of an approved path gets the markdown, with no login and no identification. The core answers it before your routes run, so your route-level auth never sees that request. Either approve only public paths, or register axgrade after the middleware that enforces access and rate limits:

- Express and Koa: `app.use(...)` order decides. Put your auth and rate-limit middleware before `axgrade()` / `axgradeKoa()`.
- Fastify: the plugin uses an `onRequest` hook, which runs before `preParsing`, `preValidation` and `preHandler`. Auth done in `preHandler` (or in a route) runs after the markdown has already been sent. Enforce access in an `onRequest` hook registered before `axgradeFastify()`, or approve only public paths.

Every approved page also answers at its address with `.md`: `/account` at `/account.md`, and the home at `/index.md`. Let your access rule cover the prefix, or both addresses. In Express, `app.use('/account', requireLogin)` matches `/account` and the paths below it, not `/account.md`, so name both:

```ts
expressApp.use(['/account', '/account.md'], requireLogin);
expressApp.use(axgrade());
```

Approve only public pages in AxGrade.

## Configuration

Set one variable, the edge key shown once when the installation is registered:

```sh
AXGRADE_EDGE_KEY=axge_...
```

| Variable                   | Option       | Meaning                                                                                                      |
| -------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------ |
| `AXGRADE_EDGE_KEY`         | `key`        | the edge key; required                                                                                       |
| `AXGRADE_EDGE_GATEWAY_URL` | `gatewayUrl` | optional; the core's default `https://edge.axgrade.info` applies when unset                                  |
| none                       | `hosts`      | optional; the installation's verified hosts, the only hosts the middleware serves (see Request flow, step 2) |

Pass `hosts` when you can, for example `axgrade({ hosts: ['shop.example'] })`. With it, a request whose host is not in the list passes through without any gateway call. Without it, every `Host` reaches the core and the gateway decides, so a client sending random `Host` values can make the middleware call the gateway and fill its cache with one entry per host.

An option passed to `axgrade({ ... })`, `axgradeFastify({ ... })` or `axgradeKoa({ ... })` overrides its variable. The variables are read once, when the function is called. Without an edge key the middleware is off: it passes every request on and never calls the gateway. Creating it never throws.

### Links in your page's `<head>`

Many fetch tools drop the `Link` header when they turn HTML into text. Print the agent version in your template's `<head>` with `axgradeHead(req)`, which returns the `<link>` tags of the current request (the `.md` twin, `/llms.txt` and the MCP server card when the manifest serves them) for a page with an announced markdown twin, and an empty string otherwise:

```js
import { axgradeHead } from '@axgrade/edge-node';

// Express: axgradeHead(req) · Fastify: axgradeHead(request.raw) · Koa: axgradeHead(ctx.req)
app.get('/docs/:page', (req, res) => {
  res.send(`<html><head>${axgradeHead(req)}<title>Docs</title></head>…`);
});
```

The attributes are escaped. The middleware never rewrites your app's HTML itself.

While your installation has WebMCP on (off by default), the same string also carries `<script src="/.well-known/axgrade/webmcp.js" defer></script>` on a page of an approved path, and the host serves that script. Escape nothing and add nothing. `script-src 'self'` allows it; with a nonce or `'strict-dynamic'` in your Content Security Policy, add your nonce to the tag: `axgradeHead(req).replace('<script ', `<script nonce="${nonce}" `)`. Details: [WebMCP script](../../docs/architecture.md#webmcp-script).

### A visible link to the agent files (recommended)

`<head>` tags and `Link` headers reach only clients that read them: fetch tools that turn HTML into text drop the `<head>`, and AI assistants mostly open URLs they have already seen in the page. We recommend one plain link in your footer, the same for every visitor, to the files the manifest serves on your domain, for example `For AI agents: <a href="/llms.txt">llms.txt</a> · <a href="/agents.md">agents.md</a>`. Link only files that answer `200` on your domain, and keep the link visible to people too: hidden text, or links shown only to bots, is cloaking. The adapter never adds it; it is part of your page.

## How it works

### 1. Where it hooks

| Framework | Entry point                                                        | Order and reach                                                                                                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Express   | `axgrade()` returns a request handler for `app.use`                | It runs where you register it. Requests answered by middleware registered before it (for example `express.static`) never reach it. Registered with `app.use(axgrade())`, it sees every path and method that reaches that point.                                     |
| Fastify   | `axgradeFastify()` returns a plugin that adds one `onRequest` hook | The plugin carries Fastify's `skip-override` marker, so the hook applies to the whole app, not only to the plugin's encapsulated context. `onRequest` runs for every request, including unmatched routes, before content-type parsing, so the body is still unread. |
| Koa       | `axgradeKoa()` returns a middleware for `app.use`                  | It runs where you register it. Register it after your access-control and rate-limit middleware (see Install).                                                                                                                                                       |

There is no path matcher: every request that reaches the hook goes to the core, which decides. Methods other than `GET` and `HEAD` go straight back to your app, with no gateway call, except `POST`, `GET` and `DELETE` of exactly `/mcp` when the manifest has an MCP server. For those the hook first asks your app on its own socket address, with the same method, no body and the header `x-axgrade-origin-check: 1` (the hook lets that request straight through); only on its `404` does it read the body (an announced `Content-Length` of at most 1 MiB; anything else stays with your app) and relay the request to the MCP server, streaming the answer back. Your own `/mcp` always wins. A server on TLS checks itself over `https` with certificate verification, so on a certificate for a hostname the check fails and your app keeps `/mcp`. Discovery files (`/llms.txt`, `/agents.md`, `/.well-known/*`) need no route of their own: the hook sees them like any other path, including when your app has no route for them and answers 404.

### 2. Request flow on Node

1. **Request.** The host builds a Fetch `Request` from the native request:
   - the method as given;
   - the URL from the framework's protocol, the host (see below) and the path with query (`req.originalUrl` in Express, `request.url` in Fastify, `ctx.originalUrl` in Koa);
   - every request header;
   - **no body**. The native request stream is never read.

   Only an origin-form request-target (one leading `/`) is used. An absolute-form target (`GET http://other.example/...`), or one starting with `//` or `/\`, goes to your app unchanged, so the request-target can never choose the host. The built URL's host is then checked against the chosen host. A `Host` that does not parse to exactly itself (for example one with userinfo, or an explicit default port like `:80`) passes through. If the request cannot be turned into a Fetch `Request` (for example a malformed `Host`), it goes to your app unchanged.

2. **Host and protocol.** The protocol is the framework's own (`req.protocol`, `request.protocol`, `ctx.protocol`). It honours `X-Forwarded-Proto` only when you enabled the framework's proxy setting: Express `app.set('trust proxy', ...)`, Fastify `trustProxy`, Koa `app.proxy`. The host is the `Host` header. The framework's hostname replaces it only when two things hold: it differs from `Host` (because the framework took it from `X-Forwarded-Host` under its proxy setting), and it is one of `hosts`, compared case-insensitively without the port. A forwarded host outside that list is ignored. When `hosts` is set, the resulting host must also be in it, compared the same way; otherwise the request passes through.
3. **Decision.** The core runs its per-request steps (probe, manifest, discovery files, approval, format, step-aside, representation; see the core README). When the core passes the request on, the host marks it and returns control to your app:
   - Express calls `next()`;
   - Fastify returns from the hook;
   - Koa awaits `next()`.

   Your app then answers from the untouched native request. Uploads and request streams reach your handlers as they arrived.

4. **Link alternate.** On an approved path that is not asking for markdown, the host wraps `res.writeHead` for that one response. Node calls `writeHead` before any header is sent, either explicitly or on the first write. At that moment the wrapper:
   - applies headers passed to `writeHead` as an object;
   - appends `Link: </path.md>; rel="alternate"; type="text/markdown"` if the status is 2xx and `Content-Type` starts with `text/html`;
   - restores the original `writeHead` and calls it.

   An origin `Link` header stays first, and the alternate comes after it. If `writeHead` gets a raw header array, the array is relayed unchanged and no Link is added. The response body, its streaming and its compression are not touched.

5. **Core answer.** For markdown and for the installation probe (`/_axgrade/probe/<nonce>`), the core returns a complete response. The host reads that body into memory (the markdown text, or the gateway's probe answer), then writes status, headers and body with `res.writeHead` and `res.end`. Fastify's reply is hijacked first, so Fastify sends nothing of its own. Koa sees the response already ended and writes nothing after it. A `HEAD` answer has the markdown headers and no body.

6. **Discovery files.** [`/llms.txt` is ours](../core/README.md#llmstxt-is-ours) even when your app has one, and your app is asked only when ours is missing or late. The core serves any other file listed in the manifest only when your app answers that path with `404`, so on `/llms.txt`, `/agents.md` and `/.well-known/*` the host runs your app first and holds its answer:
   - Express calls `next()`; Fastify returns from the hook so the route runs; Koa awaits `next()`.
   - The host wraps `res.writeHead`, `write`, `end` and `flushHeaders`. The first of these calls gives the core your app's status; nothing is sent yet. On Koa, a `ctx.body` answer is written after the middleware chain returns, so its status is `ctx.status` once `next()` resolves.
   - When the core keeps your answer (anything but a `404`, a path the manifest does not list, or a failed file download), the held calls are replayed in order, unchanged.
   - When your app answered `404` and the core has the file, the held calls are dropped, the headers your app set are removed, and the core's file is written with its `Content-Type`. Later writes from your app for that response are discarded.
   - At most 64 KiB of your body is held. Past that, the hold stops and everything is replayed as sent: a body that large is your own file, and it wins.

   Every other path keeps the flow above: your app's answer streams straight to the client.

What the host never touches: the request body, the body of any response from your app outside a discovery `404` it replaces, cookies, and any request outside an approved, negotiated `GET`/`HEAD` apart from the one `Link` header above.

### 3. How it identifies an agent

As the core decides; see [How an agent is identified](../core/README.md#how-an-agent-is-identified). The host passes every request header to the core, and the framework's own client IP for published IP ranges: `req.ip` (Express), `ctx.ip` (Koa), `request.ip` (Fastify). Behind a reverse proxy or load balancer, turn on the framework's trust-proxy setting (Express `app.set('trust proxy', ...)`, Koa `app.proxy`, Fastify `trustProxy`), or the IP is the proxy's and no range matches; without it the value is the socket address. The host never reads `X-Forwarded-For` itself. Classification never blocks anyone.

### 4. What leaves the site and where

The calls are the core's, listed in [What leaves the site, and where](../core/README.md#what-leaves-the-site-and-where): the manifest, representations by path hash, the probe, the discovery files from their public URLs, and the visit batch to `POST /v1/edge/agent-visits`. On Node they go through the process's global `fetch`. Keyed calls go to `AXGRADE_EDGE_GATEWAY_URL` or the default `https://edge.axgrade.info`, with `Authorization: Bearer <AXGRADE_EDGE_KEY>` and `X-AxGrade-Edge: node/<version>+<build>`.

Never sent: cookies, `Authorization`, the visitor's IP, the User-Agent or any other visitor header. A visit batch carries per-minute aggregates only (class, confidence, normalised path template, representation, status, bytes, count). The buffer holds at most 1000 aggregates, in the process's memory. Node gives the host no hook after the response, so the send runs in the background of the process. Aggregates still buffered when the process exits are lost.

**Step-aside.** When the manifest or a visit-batch receipt says the agent answers quota is used up, the core sends markdown requests to your app until `renewsAt`. The host does nothing extra: those requests reach your routes like any other page, and the Link alternate and the discovery files keep working.

The edge key lives where you put it: in the process environment (`AXGRADE_EDGE_KEY`) or in the options, and then in the process's memory. Anyone who can read that process's environment or memory can read it. It is sent only to the gateway URL, never to a discovery file URL.

### 5. Caching

Representations are cached in the process's memory by the core's `MemoryRepresentationCache`. It is an LRU bounded at 8 MiB of markdown per `axgrade()` call. Each process (each cluster worker, each container) has its own cache, and a restart empties it. The key is `tenant|host|path|generation|format`, so a new content generation or another installation never hits an old entry. The manifest and the discovery files (per generation, until their `max-age`) are also kept in memory, per process.

The markdown answer carries `Cache-Control: private, max-age=300` and `Vary: Accept`, so a shared cache in front of Node (nginx `proxy_cache`, a CDN) does not store it and serve it to browsers. HTML responses keep your own cache headers; the HTML of an approved page gets `Vary: Accept` appended (`Accept, User-Agent` while the manifest opts a class in).

### 6. Failure behaviour

| Situation                                                            | What visitors get                                                                                                                                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| No edge key                                                          | your app, unchanged; the gateway is never called                                                                                                                                           |
| Gateway down, slower than its timeout, or answering anything but 200 | your app, unchanged                                                                                                                                                                        |
| First `GET`/`HEAD` after start                                       | waits for the manifest (at most 300 ms for a page, 1.5 s for a discovery file, `.md` twin, markdown request or a user's assistant such as `ChatGPT-User`); on failure, your app, unchanged |
| `401` from the gateway (key revoked)                                 | your app, unchanged, until a manifest refresh succeeds                                                                                                                                     |
| Invalid manifest, unknown contract major, wrong tenant or generation | your app, unchanged                                                                                                                                                                        |
| Discovery file missing, slow or failing at its public URL            | your app's own `404`                                                                                                                                                                       |
| An error thrown while building the request or inside the core        | your app, unchanged; a held discovery answer is replayed                                                                                                                                   |

The middleware never answers with an error page of its own.

To turn it off, remove the `use`/`register` line and redeploy, unset `AXGRADE_EDGE_KEY` and restart, or revoke the key in AxGrade.

### 7. Known limits on Node

- The Link alternate is added only when `Content-Type` is set by the time headers are written, and not when `writeHead` receives a raw header array.
- Discovery files are served only when the request reaches the hook. A file served earlier in the chain (`express.static` registered before `axgrade()`, a reverse proxy or CDN answering `/.well-known/*` itself) is your file, and the core never sees that path.
- On a discovery path, your app's answer is buffered in memory (at most 64 KiB, then streamed) while the core decides; that can take up to the 1.5 s file download when your app answered `404`.
- Telemetry records the real status only on discovery paths. On other pages the host learns the status only after the core has finished, so an HTML visit counted with the Link alternate or step-aside is recorded with status `200` whatever your app answered.
- No HTML rewriting: that is Cloudflare-only. The `<head>` links and the WebMCP tag come from your template through `axgradeHead(req)`.
- Plain Connect without Express is not supported: the host needs Express's `req.protocol`, `req.hostname` and `req.originalUrl`.
- Fastify with `http2: true` is not supported. HTTP/2 pseudo-headers (`:authority`, ...) cannot go into a Fetch `Headers`, so every request falls back to your app.
- A forwarded host from the allowlist is used without its port.
- A `Host` with an explicit default port (`shop.example:80` over HTTP) passes through untouched.
- Approved paths are public as markdown; the middleware does no access control of its own.
- The cache, manifest and telemetry buffer are per process and in memory.

## Compatibility

| Runtime | Versions |
| ------- | -------- |
| Node    | >= 20    |
| Express | 4.17+, 5 |
| Fastify | 4, 5     |
| Koa     | 2.13+    |

The frameworks are optional peer dependencies. The only runtime dependency is `@axgrade/edge-core`. The type declarations use your framework's own types: `@types/express` or `@types/koa` in TypeScript projects on Express or Koa, while Fastify ships its own. The test suite, including the shared conformance suite against a real server of each framework, runs on Express 5, Fastify 5 and Koa 2. Express 4 and Fastify 4 are not run yet.
