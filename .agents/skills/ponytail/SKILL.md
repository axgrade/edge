---
name: ponytail
description: Use on every implementation, fix, refactor or review in this repo to keep the change as small as the problem — no speculative abstractions, pass-through helpers, unneeded options, dependencies or defensive code between trusted internals. Also when the user says "simplest", "yagni", "too complex" or "overengineered".
---

# Ponytail (adapted for the edge repository)

Adapted from Ponytail (MIT, github.com/DietrichGebert/ponytail). Be lazy about the solution, never about the change: finish everything the task needs (exports, hosts affected, tests, conformance cases, a `feat`/`fix` commit message, docs), and nothing it doesn't.

## Before writing

List what the change must reach: callers (`rg -n "<symbol>"`), the package entry `src/index.ts`, every host that wraps the changed core behaviour, tests, the `feat`/`fix` commit message. That is scope. Anything else is not.

## Take the first option that fully works

1. Does it need to exist? Drop options, flags and "for later" code nobody asked for; name what you skipped in one line.
2. Already in the core? Reuse it the way the hosts do.
3. Web platform API (Fetch, URL, Headers, WebCrypto, TextEncoder, streams)? Use it. A dependency in a published package needs a decision record; the core has none.
4. Otherwise the minimum code in the existing shape (`.agents/references/code-style.md`).

## Cut

- Functions that only forward a call; wrappers around one call; generic helpers with one user; interfaces with one implementation that no test or host swaps.
- Defensive checks between trusted internal calls; validate at boundaries only (manifest, gateway responses, incoming requests).
- Configuration knobs a customer did not ask for: behaviour comes from the manifest.
- Comments that restate code.

## Never cut (simplicity is not an excuse)

Origin fallback on every failure, byte-for-byte pass-through, no visitor data to the gateway or telemetry, cache keys with tenant and generation, tests for new behaviour, a `feat`/`fix` commit message for a published package.

## Finish

Reply in a few lines: what changed, what you skipped on purpose, what was not verified.
