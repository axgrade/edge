# @axgrade/edge-core

Every decision of an AxGrade edge adapter, written against the Fetch API only (`Request`, `Response`, `fetch`, WebCrypto) with no dependencies. Hosts translate their runtime to a `Request`, call `handle`, and translate the `Response` back. The behaviour is described in `docs/architecture.md`.

## Use

```ts
import { createEdgeHandler } from '@axgrade/edge-core';

const edge = createEdgeHandler({
  gatewayUrl: 'https://gateway.axgrade.example',
  credential: process.env.AXGRADE_CREDENTIAL,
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

1. **Method.** A method other than `GET` or `HEAD` goes to `next(request)` untouched. The core reads no body.
2. **Probe.** `/_axgrade/probe/<nonce>` (nonce `[A-Za-z0-9_-]`, 1 to 128 characters) is forwarded to the gateway with the installation credential and the request host. The gateway's answer is returned with `Cache-Control: no-store`. When the gateway refuses, the request passes through.
3. **Manifest.** The manifest says which paths are approved: prefixes, plus SHA-256 hashes of exact paths. It is kept in memory for `ttlSeconds`. During `staleWindowSeconds` after that, it is still used while one background refresh runs. No usable manifest means pass-through.
4. **Approval.** The request path, or the HTML path behind a `.md` twin, is hashed with SHA-256 and checked against the manifest. A path outside the manifest passes through without any gateway call.
5. **Format.** The core answers with markdown when one of these holds:
   - the request is the `.md` twin (`/page.md`, or `/index.md` for `/`);
   - `Accept` ranks `text/markdown` above `text/html`;
   - the caller is a classified agent whose class the site owner opted in (off by default).

   Otherwise the HTML page comes from the origin unchanged, with one header added: `Link: </page.md>; rel="alternate"; type="text/markdown"`. The header is added only to 2xx `text/html` answers.

6. **Representation.** The markdown is fetched from the gateway (1.5 s timeout), then cached under `tenant|host|path|generation|format`. The answer is used only when its `X-AxGrade-Installation` and `X-AxGrade-Generation` match the manifest. The response carries:
   - `Content-Type: text/markdown; charset=utf-8`;
   - `Cache-Control: private, max-age=300`;
   - `Vary: Accept`;
   - a canonical `Link` to the HTML page;
   - `X-AxGrade-Generation`.

   Any error, timeout or non-200 answer means pass-through.

7. **Telemetry.** The visit is counted after the response (see below).

### How an agent is identified

| Signal                                                                   | Result                                                            |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `Accept` prefers `text/markdown`, or a `.md` twin                        | markdown, for anyone who asks; no identification needed           |
| User-Agent contains `GPTBot`, `ClaudeBot`, `CCBot`                       | class `training_crawler`, level `declared`                        |
| User-Agent contains `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot` | class `search_crawler`, level `declared`                          |
| User-Agent contains `ChatGPT-User`, `Claude-User`, `Perplexity-User`     | class `assistant_fetcher`, level `declared`                       |
| anything else                                                            | `unclassified`: a person, or an agent that did not declare itself |

`declared` means the client says who it is; the core does not verify it. Spoofing a User-Agent gets you at most the public markdown of an approved page, which anyone can get with `Accept: text/markdown`. Verified classification (Web Bot Auth signatures and published IP ranges, ADR-263) is not implemented yet. Classification never blocks anyone. It only selects markdown for opted-in classes and labels the statistics.

### What leaves the site, and where

All calls go to `gatewayUrl` only (HTTPS in production), with `Authorization: Bearer <installation credential>` and `X-AxGrade-Edge: <runtime>/<version>+<build>`.

| Call                                                      | When                                                                                    | What it carries                                                                                                                                                             |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/edge/manifest`                                   | when the manifest is missing or stale (timeout 2 s; at most every 30 s after a failure) | nothing from the visitor                                                                                                                                                    |
| `GET /v1/edge/representation?host=&path=&format=markdown` | on a cache miss for an approved markdown request (timeout 1.5 s)                        | the site host and the HTML path                                                                                                                                             |
| `GET /v1/edge/probe/<nonce>?host=`                        | when AxGrade verifies the installation                                                  | the nonce and the host                                                                                                                                                      |
| `POST /v1/edge/telemetry`                                 | after a response, at most once a minute or at 500 aggregates                            | `{ "events": [...] }`, where each event is `agent.visit` with `minute`, `pathHash`, `agentClass`, `level`, `format`, `outcome` (`served`, `cached`, `fallback`) and `count` |

Nothing from the visitor's request is forwarded: no cookie, no `Authorization`, no IP and no User-Agent. Telemetry holds per-minute counts by path hash, never raw paths, IPs or User-Agents. The buffer holds at most 1000 aggregates. A failed send is dropped and never retried.

### Failure policy

Gateway down, slow, invalid manifest, unknown contract major, wrong tenant or generation, any thrown error: the request goes to `next(request)` unchanged. A `401` from the gateway marks the credential as revoked, and everything passes through until a manifest refresh succeeds. The core never answers with an error of its own.

## Options and ports

| Option                     | Meaning                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| `gatewayUrl`, `credential` | the AxGrade gateway and the installation credential (sent as `Authorization: Bearer`)           |
| `edge`                     | `runtime`, `version`, `build` for `X-AxGrade-Edge: <runtime>/<version>+<build>`                 |
| `cache`                    | optional `RepresentationCache` port; default `MemoryRepresentationCache` (LRU bounded at 8 MiB) |
| `clock`, `fetch`           | optional ports for tests or runtimes without a global `fetch`                                   |

## Gateway calls

| Call                                                      | Used for                                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/edge/manifest`                                   | the manifest (timeout 2 s, retried at most every 30 s after a failure)                                                                            |
| `GET /v1/edge/representation?host=&path=&format=markdown` | the markdown of an approved path (timeout 1.5 s); the answer must carry `X-AxGrade-Installation` and `X-AxGrade-Generation` matching the manifest |
| `GET /v1/edge/probe/<nonce>?host=`                        | installation verification for `/_axgrade/probe/<nonce>`                                                                                           |
| `POST /v1/edge/telemetry`                                 | `{ "events": [agent.visit aggregates] }`, at most once a minute                                                                                   |

## Conformance seam

```ts
const createAdapter = ({ originUrl, gatewayUrl, credential }) => {
  const edge = createEdgeHandler({ gatewayUrl, credential, ...IDENTITY });
  const toOrigin = (request) => {
    const url = new URL(request.url);

    return fetch(
      new Request(new URL(url.pathname + url.search, originUrl), request),
    );
  };

  return { fetch: (request) => edge.handle(request, { next: toOrigin }) };
};
```
