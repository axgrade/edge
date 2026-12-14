# Code style (applies to every change)

Canonical shape: `packages/core/src/contract-version.ts` (a small module with one exported decision and its named constants). Check column: **lint** = ESLint · **review** = not machine-checked, you own it.

| Rule | Check |
| --- | --- |
| **Modules, not classes**: one responsibility per file (`negotiate-format.ts`, `manifest-cache.ts`); export functions and types; a class only for a stateful port implementation (an LRU, a buffer), and its file holds no module functions | lint `edge/no-functions-in-class-files` + review |
| **Ports for the runtime**: anything a runtime provides differently (cache, clock, scheduling after the response, secret) is an interface in the core that the host implements; the core never feature-detects a runtime | lint (core restrictions) + review |
| **Exported functions read as the workflow**; each step is a small named function with one responsibility, in call order; a private method neither just forwards to a dependency nor hands its whole input to the next step | lint `max-statements` 10, `complexity` 10, `sonarjs/cognitive-complexity` 15, `edge/no-pass-through-private-methods`, `edge/no-private-step-chains` + review |
| **More than 2 parameters → one named input object** (`interface CacheKeyInput`) | lint `max-params` 2 |
| **No inline object types**: name every input and return shape, tests included | lint `edge/named-object-contracts` |
| **Validate unknown input once, at the boundary** (manifest, gateway responses, request headers) and pass typed values inward; never re-validate between internal calls | review |
| **Failure is a value, not an exception, inside the core**: a step that can fail returns a discriminated union (`{ kind: 'passthrough', reason }`) and the caller decides; only the host entry point has a `try/catch`, and it always ends in pass-through | review |
| **Guard clauses first**, happy path unindented, no `else` after `return` | lint `no-else-return`, `max-depth` 3 |
| **Guards read a name**: assign a `??` default to a named const before the guard; a predicate is named for the condition the guard checks (`isPassThrough`, not `!isServed`) | lint `edge/no-fallback-in-guard`, `edge/no-negated-own-predicate` |
| **Bindings name the concept** (`manifest`, `decision`), never `data`, `result`, `value`, `item`, `tmp` | lint `edge/domain-binding-names` |
| **Blank line between phases**: after the destructuring that opens a function, before `return`, between steps | lint `edge/blank-line-after-input-destructuring` + review |
| **No duplicated logic**: a repeated `.filter/.map` chain or identical branches become one function | lint `edge/no-duplicated-collection-pipelines`, `sonarjs/no-all-duplicated-branches` |
| **Async work is set-based**: no `await` inside a loop; use `Promise.all` or one batched call | lint `no-await-in-loop` |
| **Regular expressions are literals**, never built from input | lint `security/detect-non-literal-regexp` |
| **Named constants** for header names, media types, limits and protocol values; a value fixed by the contract or a spec gets a `// Constraint:` comment naming the source | review |
| **Comments only for a non-obvious why**, one line, prefixed `// Constraint:`, `// Workaround:` or `// Order:`, inside the body next to the statement it explains; no comment or JSDoc describing what a function does (its name and types are its documentation; consumers read the README); no commented-out code | lint `edge/no-function-doc-comments` + review |
| **Exhaustive switches** over unions | lint `switch-exhaustiveness-check` |
| **Imports**: type-only imports inline (`import { type X }`), grouped builtin → external → relative and alphabetized, each module once, no cycles | lint `consistent-type-imports`, `import-x/order`, `import-x/no-duplicates`, `import-x/no-cycle` |
| **No trusting-the-type slop**: no `?.`/`??` on values the type says are present, no `=== true` comparisons, no nested ternaries, no negated conditions with an `else` | lint (`no-unnecessary-condition`, `no-nested-ternary`, `no-negated-condition`, `no-unneeded-ternary`) |
| **Streams stay streams**: never buffer a pass-through body; read a body only for a representation the core produces | review |
| **No console**: diagnostics go through the telemetry port or the host's logger | lint `no-console` |
| **Files ≤ 400 lines**; split by responsibility | lint `max-lines` |
