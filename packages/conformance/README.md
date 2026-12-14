# @axgrade/edge-conformance (private)

The behaviour suite every adapter must pass before release (AXG-589): a fixture origin and a fake gateway that can be down, slow, return garbage, revoke the credential or answer for another tenant or generation. Never published: it stays `private`.

## JS hosts

Call it from the host's own test file; each test gets a fresh adapter:

```ts
import { describeConformance } from '@axgrade/edge-conformance';
import { createHostAdapter } from './support/host-adapter.js';

describeConformance((environment) => createHostAdapter(environment));
```

`AdapterFactory = (environment: AdapterEnvironment) => EdgeAdapter`, where the environment carries `originUrl`, `gatewayUrl` and `credential`, and an `EdgeAdapter` has `fetch(request: Request): Promise<Response>`. Requests arrive for `http://shop.example.test`; the adapter forwards pass-through requests to `originUrl`.

## Non-JS adapters (WordPress plugin)

```sh
pnpm --filter @axgrade/edge-conformance build
node packages/conformance/dist/cli.js <adapter-url> <reset-url>
```

Configure the adapter first: origin `http://127.0.0.1:4801`, gateway `http://127.0.0.1:4802`, credential `conformance-credential-a`. The same `describe`/`it` blocks run through Vitest over HTTP. Before each test the suite sends `POST <reset-url>` and expects a 2xx once the adapter has dropped all its state: cached manifest, revocation, manifest retry delay, cached representations and telemetry buffer. Expose that endpoint only in the test deployment. The two-installation cache test (P14) runs only for JS adapters.

Reverse proxies are not run here: their configuration is rendered by the backend (ADR-287 §5) and holds no manifest, so the manifest-dependent cases do not apply to them.

## Telemetry

The suite sends visits to 500 distinct approved paths and expects at least one telemetry batch, without visitor identity in its URL, headers or body. An adapter must flush its visit aggregates by then.

## Gateway API the fake serves

`GET /v1/edge/manifest`, `GET /v1/edge/representation?host=&path=&format=markdown` (answers carry `x-axgrade-installation` and `x-axgrade-generation`), `GET /v1/edge/probe/<nonce>?host=`, `POST /v1/edge/telemetry`; credential as `Authorization: Bearer <credential>`. `src/contract.ts` is the suite's own copy of these values, kept apart from the core on purpose: it is the oracle.
