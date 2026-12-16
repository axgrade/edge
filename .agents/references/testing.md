# Testing

Two layers, both in Vitest:

| Layer | Where | What it proves |
| --- | --- | --- |
| Unit | `packages/<name>/test/**/*.test.ts` | one module's decisions with plain `Request`/`Response` objects; no network, no timers left running |
| Conformance | `packages/conformance` | the whole adapter against a fixture origin and a fake gateway that can be down, slow or return garbage; every host runs the same suite in CI, the PHP plugin runs it over HTTP |

Runtime conformance runs the same suite over HTTP against a host on its real runtime: `e2e/<host>/run.sh` builds the host, starts it on loopback with the suite's key, origin and gateway, and runs `node packages/conformance/dist/cli.js <url> <reset-url> [<refresh-url>]` (the CLI prints the ports and key). Test control routes (reset, refresh) live only in the `e2e/<host>` fixture, never in a published package. CI runs every folder in the `runtime conformance` job, one `matrix.host` entry each; `e2e/cloudflare` (the Worker bundle on workerd) is the pattern, `plugins/wordpress/tests/conformance` the PHP equivalent.

Rules:

- Every behaviour change has a test written to fail without it; CI runs it. Agents write tests but do not run suites locally.
- Test the contract, not the implementation: build a `Request`, run the public entry, assert the `Response` (status, headers, body bytes). Pass-through tests compare bytes and headers with what the origin sent.
- Every failure mode of the gateway (down, timeout, 401, 5xx, invalid JSON, unknown contract major, stale manifest) has a case that ends in pass-through.
- Security cases live in a `describe('security')` block: no visitor cookie or `Authorization` reaches the gateway, no cross-tenant or cross-generation cache hit, exact prefix matching, no raw IP or User-Agent in telemetry.
- Time and randomness come through ports, so tests inject a fixed clock instead of using fake timers globally.
- Name shapes used in tests (no inline object types); build fixtures with small named factories in `test/support/` (`manifestWith(changes)`, `agentRequest(path)`, `createHandler(overrides)`); arrange code written twice moves there, and a value repeated across tests (a path, a UA, a host) is a named fixture constant.
- Type an expected object literal with the production contract it checks: `toEqual({ ... } satisfies EdgeDecision)` (lint `edge/typed-test-expectations`); every test asserts (`vitest/expect-expect`).
- Tests read like the contract: plain `describe`/`it` blocks, one `describe` per contract section, each `it` named for the observable behaviour and following arrange → act → assert separated by blank lines. No scenario tables of `{ name, run }` objects, no hand-rolled runner, no `?? fallback` in a test to satisfy the types.
- The conformance kit exposes `describeConformance(createAdapter)` that declares those `describe`/`it` blocks; its fixture origin and fake gateway are classes with explicit methods (`gateway.goDown()`, `gateway.serveManifest(manifest)`, `gateway.receivedRequests()`), not a mode string.
- Never `.skip`, `.only` or delete a test to get green; fix the code or ask.
- Humans run `pnpm test` or `pnpm exec vitest run --project <name>`; `pnpm verify` runs related tests only in CI or with `--tests`. Agents do not run tests unless the user asks for a named suite.
