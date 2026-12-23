# @axgrade/edge-conformance (private)

The behaviour suite every adapter must pass before release (AXG-589): a fixture origin and a fake gateway that can be down, slow, return garbage, revoke the credential or answer for another tenant or generation. Never published: it stays `private`.

## JS hosts

Call it from the host's own test file; each test gets a fresh adapter:

```ts
import { describeConformance } from '@axgrade/edge-conformance';
import { createHostAdapter } from './support/host-adapter.js';

describeConformance((environment) => createHostAdapter(environment));
```

`AdapterFactory = (environment: AdapterEnvironment) => EdgeAdapter`, where the environment carries `originUrl`, `gatewayUrl` and `key`, and an `EdgeAdapter` has `fetch(request: Request): Promise<Response>`. Requests arrive for `http://shop.example.test`; the adapter forwards pass-through requests to `originUrl`.

### Middleware profile

A host that runs as a middleware before the route (Next.js, Vercel Routing Middleware) passes `{ profile: ConformanceProfile.Middleware }`:

```ts
import {
  ConformanceProfile,
  describeConformance,
} from '@axgrade/edge-conformance';

describeConformance(createHostAdapter, {
  profile: ConformanceProfile.Middleware,
});
```

It changes two cases to the documented middleware behaviour; every other case is the same as the default profile:

| Case                                                         | Default                                                  | Middleware                                                                                                                    |
| ------------------------------------------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| HTML of an approved path whose origin sends its own `Link`   | the Link alternate is appended after the origin's `Link` | the Link alternate replaces the origin's configured `Link` (Next.js applies `next.config.js` headers before the middleware's) |
| a listed discovery file whose backend copy cannot be fetched | the origin's own `404`, byte for byte                    | a `404` without the file: the host's discovery route answers it, because the middleware cannot see the origin's 404           |

`ConformanceProfile.MiddlewareOriginLink` is the same as `Middleware` except for the `Link` case: the origin's own `Link` is kept and the Link alternate is absent, because the platform applies the origin's headers over the middleware's. A page without its own `Link` still gets the alternate. Vercel Routing Middleware uses it, as modelled from the `vercel dev` source; a check on a real deployment (AXG-599) decides which of the two middleware profiles Vercel belongs to.

## Non-JS adapters (WordPress plugin)

```sh
pnpm --filter @axgrade/edge-conformance build
node packages/conformance/dist/cli.js [--profile <name>] <adapter-url> <reset-url> [refresh-url]
```

`--profile` picks the `ConformanceProfile` (default `default`): a middleware host passes `middleware`, or `middleware-origin-link` where its platform keeps the origin's own `Link`. A host that rewrites the origin's HTML as it streams passes `html-rewriter`: a listed page must then carry the `<head>` links (the `.md` twin, `/llms.txt`, the MCP server card) exactly once, and a prefix-only or `no-transform` page none; under every other profile the HTML of a listed page stays byte for byte. The WebMCP cases turn the option on and expect the script from every profile but `no-event-stream` (the PHP plugin, which must ignore it), and its tag, once and only on approved pages, under `html-rewriter`. `e2e/cloudflare/run.sh` runs the Worker on workerd with `html-rewriter`.

Configure the adapter first: origin `http://127.0.0.1:4801`, gateway `http://127.0.0.1:4802`, key `axge_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa_Y29uZm9ybWFuY2UtYQ`. The origin answers 404 on `/.well-known/mcp/server-card.json`, `/.well-known/agent-card.json` and `/.well-known/ucp`, and serves `/agents.md`, which must win, and `/llms.txt`, which the adapter's file must replace. The same `describe`/`it` blocks run through Vitest over HTTP. Before each test the suite sends `POST <reset-url>` and expects a 2xx once the adapter has dropped all its state: cached manifest and its ETag, revocation, step-aside, manifest retry delay, cached representations and discovery files, and telemetry buffer. Expose that endpoint only in the test deployment. The two-installation cache test (P14) runs only for JS adapters.

For a host that refreshes its manifest after the response, give the suite a test-only refresh URL. It sends `POST <refresh-url>` after arranging the gateway response in cases that need the current manifest. The endpoint returns 2xx when the refresh attempt finishes. Cold gateway failure cases start with only the reset.

Reverse proxies are not run here: their configuration is rendered by the backend (ADR-287 §5) and holds no manifest, so the manifest-dependent cases do not apply to them.

## Telemetry

The suite sends visits to 500 distinct approved paths and expects at least one telemetry batch by then, without visitor identity in its URL, headers or body, in the collector's shape (`adapterVersion`, events with a unique `eventId` of at most 83 characters, a minute `occurredAt` and the `agent.visit` payload). It also holds the telemetry route while 600 more distinct paths are visited, then expects the buffered aggregates in batches of at most 500 events: an adapter keeps counting while a flush is in flight and splits larger flushes. A receipt with `quotaExhausted: true` must stop markdown.

## Gateway API the fake serves

Keyed (`Authorization: Bearer <key>`): `GET /v1/edge/manifest` (with `ETag`; `If-None-Match` answers 304), `GET /v1/edge/representations/<pathHash>?host=&format=markdown` (answers carry `x-axgrade-installation` and `x-axgrade-generation`), `GET /v1/edge/probe/<nonce>?host=`, `POST /v1/edge/agent-visits` (202 with `{ accepted, quotaExhausted, renewsAt }`). Public, no key: the discovery files the manifest lists in `files` with absolute URLs on the fake gateway (`/v1/agent-surface/<slug>/<file>`, `/v1/ucp/<slug>/.well-known/ucp`); an adapter must take them from the manifest, never build them. `src/contract.ts` is the suite's own copy of these values, kept apart from the core on purpose: it is the oracle.
