# Code style (applies to every change)

Customers audit this code before running it inside their sites, so it is written to be read top to bottom by someone who has never seen it. Same shape as the AxGrade backend: **components are classes whose one public method reads as the workflow**; pure helpers are small functions in their own files.

Canonical shape (copy it):

```ts
export class ManifestStore {
  private current: StoredManifest | undefined;
  private refreshing: Promise<void> | undefined;

  constructor(private readonly deps: ManifestStoreDeps) {}

  async read(context: EdgeContext): Promise<ManifestLookup> {
    if (this.isRevoked()) {
      return PASS_THROUGH_REVOKED;
    }

    const freshness = this.freshness();

    if (freshness === ManifestFreshness.Stale) {
      this.refreshInBackground(context);
    }

    if (freshness === ManifestFreshness.Expired) {
      await this.refreshNow();
    }

    return this.lookup();
  }

  private freshness(): Freshness { /* … */ }
}
```

## Package layout

A reader finds anything by its kind. A package's `src/` is flat with these files, and nothing else at the root:

| File | Holds |
| --- | --- |
| `index.ts` | the public API only: exports, no code |
| `options.ts` | the public options type a host passes, and `resolveConfig(options)` that applies defaults and normalises once (gateway URL, identity header) into the internal `EdgeConfig` |
| `defaults.ts` | every tunable value in one place (timeouts, retry delay, cache bytes, telemetry buffer size, flush interval), each with a `// Constraint:` when a spec fixes it |
| `contract.ts` | protocol values fixed by ADR-287/ADR-133: header names, media types, gateway paths, cache-control, contract version; nothing tunable |
| `enums/<name>.enum.ts` | one string `enum` per file for every closed set of values (`DecisionKind`, `PassThroughReason`, `ManifestFreshness`, `VisitOutcome`, `RepresentationFormat`, `AgentLevel`); members PascalCase, values the wire string |
| `ports.ts` | the interfaces a runtime implements (cache, clock, fetch, `waitUntil`) |
| `<component>.ts` | one class each (`edge-handler.ts`, `gateway-client.ts`, `manifest-store.ts`, `representation-loader.ts`, `visit-telemetry.ts`, `memory-cache.ts`) |
| `create-edge-handler.ts` | wiring only: `resolveConfig` + `new` of each component |
| `http/` | pure helpers over Fetch API values (`accept.ts`, `request-path.ts`, `responses.ts`) |

Add a folder only when a group passes ~5 files. A component never reads a module constant that is tunable: it receives it from `EdgeConfig`.

Check column: **lint** = ESLint · **review** = not machine-checked, you own it.

| Rule | Check |
| --- | --- |
| **Single responsibility**: a class does one thing a reader can name in one short sentence without "and" (`ManifestStore` keeps the manifest fresh; `ProbeResponder` answers the install probe). `EdgeHandler` only routes a request to the component that decides and turns the decision into a response; probe forwarding, markdown serving, visit recording and response building each live in their own class or helper. A private method that does not use `this` belongs to another class or is a pure helper; a class over 150 lines does more than one thing | lint `@typescript-eslint/class-methods-use-this`, `max-lines` 150, `max-statements` 10 + review |
| **A component is a class** with one responsibility per file (`ManifestStore`, `GatewayClient`, `RepresentationLoader`, `VisitTelemetry`, `EdgeHandler`): its dependencies (ports, other components, options) come in through the constructor as one named `<Class>Deps` object; it exposes 1–3 public methods; its file holds no module functions | lint `edge/no-functions-in-class-files`, `max-classes-per-file` 1 + review |
| **State lives inside its owner**: mutable state is a `private` field changed only through `this` by the class that owns it; never a shared mutable object passed between functions or modules (`source.retryAt = …`, `gateway.revoked = false`). Another component learns about it through a method (`isRevoked()`, `markRevoked()`) | lint `no-param-reassign` (props), `@typescript-eslint/prefer-readonly` + review |
| **Pure helpers are functions**: stateless, synchronous, no IO (`parseAccept`, `hashPath`, `cacheKeyOf`), a few per file, named for what they compute; a helper that needs a port or state is a class method instead | review |
| **Composition in one place**: `createEdgeHandler(options)` builds the object graph (`new GatewayClient(...)`, `new ManifestStore(...)`, …) and nothing else; components never build their own collaborators, so tests pass fakes through the constructor | review |
| **Ports for the runtime**: anything a runtime provides differently (cache, clock, scheduling after the response, secret) is an interface in the core that the host implements; the core never feature-detects a runtime | lint (core restrictions) + review |
| **The public method reads as the workflow**; each step is a small private method with one responsibility, in call order, returning to the public method, which calls the next step; a private method neither just forwards to a dependency nor hands its whole input to the next step (no `decide → decideApproved → serveMarkdown` chains); each step receives only the fields it uses | lint `max-statements` 10, `complexity` 10, `sonarjs/cognitive-complexity` 15, `edge/no-pass-through-private-methods`, `edge/no-private-step-chains` + review |
| **More than 2 parameters → one named input object** (`interface CacheKeyInput`) | lint `max-params` 2 |
| **No inline object types**: name every input and return shape, tests included | lint `edge/named-object-contracts` |
| **Validate unknown input once, at the boundary** (manifest, gateway responses, request headers) and pass typed values inward; never re-validate between internal calls | review |
| **Failure is a value, not an exception, inside the core**: a step that can fail returns a discriminated union (`{ kind: DecisionKind.PassThrough, reason: PassThroughReason.NoManifest }`), and the caller decides; one `try/catch` in `EdgeHandler.handle` turns an unexpected error into pass-through; no `String(error)` or error text in decisions | review |
| **Guard clauses first**, happy path unindented, no `else` after `return` | lint `no-else-return`, `max-depth` 3 |
| **Guards read a name**: assign a `??` default to a named const before the guard; a predicate is named for the condition the guard checks (`isPassThrough`, not `!isServed`) | lint `edge/no-fallback-in-guard`, `edge/no-negated-own-predicate` |
| **Bindings name the concept** (`manifest`, `decision`), never `data`, `result`, `value`, `item`, `tmp` | lint `edge/domain-binding-names` |
| **Blank line between phases**: after the destructuring that opens a function, after declarations, around every multi-line declaration (two `const`s in a row stay together only when both fit on one line), before `return`/`if`/`for`/`try`/`throw`, after every block and around multi-line expressions, between class members; tests separate arrange, act and assert | lint `padding-line-between-statements`, `lines-between-class-members`, `edge/blank-line-after-input-destructuring` (all autofix: `pnpm exec eslint --fix`) |
| **No duplicated logic**: the second time a computation appears (`new URL(request.url).host`, a response built with the same headers, a JSON read-and-validate, a timeout wrapper), it becomes one pure helper in `web/` (request/response) or one method on the class that owns the data; a literal used 3+ times becomes a named constant or enum member; identical branches and identical functions are merged. Search with `rg` before writing a helper: reuse beats a near-copy | lint `sonarjs/no-identical-functions`, `sonarjs/no-duplicate-string` (3), `sonarjs/no-duplicated-branches`, `sonarjs/no-identical-expressions`, `edge/no-duplicated-collection-pipelines` + review |
| **Async work is set-based**: no `await` inside a loop; use `Promise.all` or one batched call | lint `no-await-in-loop` |
| **Regular expressions are literals**, never built from input | lint `security/detect-non-literal-regexp` |
| **Named constants** for header names, media types, limits and protocol values; a value fixed by the contract or a spec gets a `// Constraint:` comment naming the source | review |
| **No hardcoded protocol strings**: header names, media types, gateway paths, auth scheme, cache-control values and decision reasons are named once in `contract.ts` and imported | lint `no-restricted-syntax` (header keys, media types, paths, `Bearer `) |
| **Value sets are enums, not literal unions**: a closed set of strings (decision kind, pass-through reason, freshness, visit outcome, format, agent level) is a string `enum` in `enums/<name>.enum.ts`; discriminants, comparisons, `case`s, returns and arguments use its members. Outside `contract.ts`, `defaults.ts` and `*.enum.ts` source holds no string literal except `typeof` checks and object keys | lint `no-restricted-syntax` (literal unions, `===`/`case`/return/argument/property literals) |
| **Comments only for a non-obvious why**, one line, prefixed `// Constraint:`, `// Workaround:` or `// Order:`, inside the body next to the statement it explains; no comment or JSDoc describing what a function does (its name and types are its documentation; consumers read the README); no commented-out code | lint `edge/no-function-doc-comments` + review |
| **Exhaustive switches** over unions | lint `switch-exhaustiveness-check` |
| **Imports**: type-only imports inline (`import { type X }`), grouped builtin → external → relative and alphabetized, each module once, no cycles | lint `consistent-type-imports`, `import-x/order`, `import-x/no-duplicates`, `import-x/no-cycle` |
| **No trusting-the-type slop**: no `?.`/`??` on values the type says are present, no `=== true` comparisons, no nested ternaries, no negated conditions with an `else` | lint (`no-unnecessary-condition`, `no-nested-ternary`, `no-negated-condition`, `no-unneeded-ternary`) |
| **Streams stay streams**: never buffer a pass-through body; read a body only for a representation the core produces | review |
| **No console**: diagnostics go through the telemetry port or the host's logger | lint `no-console` |
| **Files ≤ 150 lines** (blank lines and comments excluded); split by responsibility | lint `max-lines` |

## Terse, no AI slop

Every line is something an auditor must read. Write the shortest code that states the rule.

| Don't | Do |
| --- | --- |
| a constant for a self-explaining value (`HTTP_OK = 200`, `WILDCARD = '*'`, `JSON_CONTENT_TYPE` used once) | `response.ok`, the literal; constants are for contract values (`contract.ts`) and tunables (`defaults.ts`) |
| an interface or alias used once, or one restating a built-in (`FetchPort = (r: Request) => Promise<Response>`, `{ kind: 'failed' }` alone) | `typeof fetch`, the inline union member of the type that uses it, a plain `undefined` |
| `.catch(() => undefined)` sprinkled over calls | one `try/catch` where the failure turns into pass-through (the gateway call, `EdgeHandler.handle`) |
| hand-rolled parsing the platform does (`URL`, `URLSearchParams`, `Headers`, `AbortSignal.timeout`, `crypto.subtle.digest`) | the platform API |
| a general solution for a narrow need (a full RFC 9110 media-range ranker to answer "does Accept prefer markdown over html?") | the narrow, correct check, with a test per case the contract names |
| options nobody passes yet (`clock`, `fetch`, flags "for flexibility") | ports a host or a test actually needs; nothing speculative |
| wrapper objects that only rename (`edge: { runtime, version, build }` passed everywhere) | compute the derived value once in `resolveConfig` (`edgeHeader: string`) |
| re-checking what a type or an earlier guard already guarantees | trust the type; validate once at the boundary |
| `void promise.then(...)` fire-and-forget, `x as T` casts, defaults for values the platform always sets (`method = 'GET'` on a Node server request) | `await` it (an async handler), or hand it to `waitUntil`; narrow with a type guard or a parser (`parseManifest`); read the value as given (lint `no-void`, `no-floating-promises` (`ignoreVoid: false`), `consistent-type-assertions` `never`) |
| one file per tiny type (`edge-decision.ts` with one union) | the type lives next to the only class that returns it |
