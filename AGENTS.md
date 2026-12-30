# AxGrade edge — agent guide

Public repository of the edge adapters that serve the AxGrade agent-ready version of a site (negotiated markdown, discovery files) on the customer's own domain. TypeScript ESM packages on pnpm workspaces, Vitest, ESLint flat config, Changesets; a PHP WordPress plugin joins later. Customers audit and run this code inside their own sites, so correctness and the fallback to the origin matter more than features. The behaviour contract is `docs/architecture.md`; the decisions behind it are AxGrade ADR-287 and ADR-133 (backend repository, private).

## Map

| Path | Owns |
| --- | --- |
| `packages/core` | `@axgrade/edge-core`: every decision (manifest, negotiation, fallback, cache port, classification, telemetry) on the Fetch API only; zero dependencies |
| `packages/<host>` | thin hosts that translate a runtime to and from the core: `cloudflare`, `node`, `next`, `vercel`, `netlify`; `conformance` is the shared test kit (private). Each README states its scope, entry criterion and issue; create the package with `pnpm new:package` |
| `packages/setup` | `@axgrade/setup`, not a host: `planSetup` plans an installation in a customer's repository (files in, changes or a refusal out; no process, network or disk); `src/lockfile/` runs a pinned package manager in a temporary directory; `src/command/` is the `npx` command |
| `plugins/wordpress` | PHP plugin with its own toolchain (Composer, PHPCS, PHPUnit in `vendor/`); passes the same conformance suite over HTTP |
| `contracts/` | the backend's published manifest JSON Schema, pinned by SHA-256; changed only by `pnpm contract:pull` (human) |
| `tools/eslint` | lint policy (`edge-policy.mjs`), custom rules (`edge-guardrails.mjs`, `convention-guardrails.mjs` ported from the backend) and their fixtures |
| `tools/agent` | `verify` gate, integrity, package policy, package generator (`new-package.mjs`), contract pin, reference check, agent hooks |
| `.github` | CI, release, CodeQL, dependency review, Scorecard, CODEOWNERS, templates; settings that live outside files are in `docs/maintainers/repository-settings.md` |
| `docs/` | public architecture, decision records and maintainer settings of this repository |

Hosts depend on the core only through `@axgrade/edge-core`; the core imports nothing from a host or a runtime; nothing imports the AxGrade backend (ESLint enforces all three).

## Before coding: load only what the task needs

| Task touches | Read |
| --- | --- |
| any code | `.agents/references/code-style.md` |
| tests, conformance | `.agents/references/testing.md` |
| request handling, manifest, cache, fallback, telemetry, probe | `.agents/references/contract.md` and `docs/architecture.md` |
| a new host or a change to a host | skill `adapter-change` |
| versioning, publishing, changesets | `.agents/references/release.md` |
| keeping any change minimal | skill `ponytail` |

Find the closest existing implementation first (`rg -l`), read it and copy its shape. Read every file you modify.

## Rules that are not machine-checked

- **Never break the customer's site.** Any failure (gateway down, slow, invalid manifest, unknown contract major, revoked credential, thrown error) passes the request through to the origin unchanged. Never answer 503 or an AxGrade error page on a customer URL.
- **Pass-through is byte for byte**: method, URL, body, headers, cookies, status and streaming stay as the origin sent them for every request outside the approved, negotiated `GET`/`HEAD`.
- **Visitor data stays in the adapter**: no cookie, `Authorization` or other visitor header goes to the gateway; telemetry carries aggregates only, never a raw IP or User-Agent (lint `no-visitor-identity-in-telemetry` covers `telemetry/` folders).
- **Runtime-neutral contract**: nothing Cloudflare- or Node-specific in the core or the manifest; a runtime need goes into a port the host implements.
- Code, comments and docs are in English.
- Smallest complete change (skill `ponytail`): no speculative options, wrappers or dependencies; a dependency in a published package needs a decision record in `docs/decisions/`.
- A new convention is enforced, not only written: add a rule or restriction to `tools/eslint/` with fixtures in `tools/eslint/check-guardrail-fixtures.mjs`.
- Never weaken a check to pass: no `eslint-disable`, `@ts-ignore`/`@ts-expect-error`, `as any`/`as unknown as`, `.skip`/`.only`, coverage ignores, deleted or loosened tests, or edits to lint, test, tsconfig, CI or `contracts/` — unless a human asks (`AGENT_ALLOW_PROTECTED=1`). `pnpm verify` flags these.
- Commits never carry attribution trailers (`Co-Authored-By` or similar).

## Commands

| Purpose | Command |
| --- | --- |
| Gate for your diff: integrity, references, format, lint, policies, typecheck, build (related unit tests only in CI or with `--tests`) | `pnpm verify` |
| Unit tests (fast, no network) | `pnpm test` · one package: `pnpm exec vitest run --project core` |
| Whole-repo lint / typecheck / build | `pnpm lint` · `pnpm typecheck` · `pnpm build` |
| Lint guardrail fixtures | `pnpm guardrails:test` |
| Package and contract policies | `pnpm check:packages` · `pnpm check:contract` |
| Release note for a package change | none: CI writes it from `feat`/`fix` commits (`.agents/references/release.md`) |
| Pull and pin the backend's manifest schema (human) | `pnpm contract:pull <path-or-url>` |

## Working style

- Simple task: just do it. A change to request handling, caching, classification or the contract: state a short plan with the impact (hosts affected, conformance cases, release note) first.
- Long or interruptible task: keep a short progress note in `.agent-state/<branch>.md` (goal, decisions, done, next; gitignored, no secrets; current state only, under 3500 chars). On resume read it first.
- Batch independent tool calls in one message and chain shell reads (`cat a b; rg -l x`): each turn rereads the whole context.
- Keep context small, since every tool call rereads it: read file ranges rather than whole large files, `rg -l` before `rg -n`, pipe long command output through `| tail -20`, and never paste logs or diffs into replies.
- Never ask permission for work already requested: decide, act, and log uncertain decisions in the progress note or the Linear issue (team AXG).
- Ask before destructive or external actions: `git push`, `reset --hard`, `clean`, publishing, deleting data. Don't commit unless asked. Never publish from a workstation: releases go through CI with provenance.
- Done = behaviour implemented, tests and conformance cases written (CI runs them), a `feat`/`fix` commit message written for customers for every published package touched, `pnpm verify` green, and a review pass (reread each new file next to the sibling you mirrored). Reply briefly: what changed, how it was verified, what was not.
