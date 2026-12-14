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
