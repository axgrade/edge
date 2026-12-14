# 0002 — Repository structure and minimum protections

Status: accepted (2026-12-14)

## Context

The repository will hold one runtime-neutral core, five JS hosts, a private conformance suite and a PHP WordPress plugin (ADR-287). Customers run this code inside their sites, so a compromised dependency, workflow or release reaches them directly.

## Decision

- **Layout**: `packages/<name>` for every JS package (`@axgrade/edge-<name>`), `plugins/wordpress` for the PHP plugin outside the pnpm workspace. A planned package is a directory with only a `README.md` (scope, entry criterion, issue) until `pnpm new:package` creates it with the shape `pnpm check:packages` enforces.
- **Workspace typecheck without a build**: each package exports an `@axgrade/source` condition pointing at `src/index.ts`, which `tsconfig.base.json` resolves; `tsconfig.build.json` clears it so builds resolve the built core. Tests run after the build (`verify`, CI).
- **No accidental publish**: every package starts `private: true`; a maintainer removes it in the release PR once npm trusted publishing is configured. No npm token exists.
- **Supply chain**: pnpm installs only versions public for 3 days (`minimumReleaseAge`), runs no dependency install scripts (`strictDepBuilds`, empty `onlyBuiltDependencies`); Dependabot waits the same 3 days; every action is pinned to a commit SHA; workflows start from `permissions: {}`.
- **Review gates on every PR**: CI, CodeQL (`security-extended`, JS/TS and Actions), dependency review (moderate vulnerabilities and copyleft licenses fail), OpenSSF Scorecard on `main`. CODEOWNERS routes every path to `edge-maintainers`.
- **Changes to protections need a human**: `tools/agent/integrity.mjs` protects lint, tsconfig, test config, workflows, CODEOWNERS, Dependabot, `pnpm-workspace.yaml`, `.npmrc` and `contracts/`.
- **Settings outside files** (branch ruleset, 2FA, secret scanning, trusted publishing) are listed in `docs/maintainers/repository-settings.md`.

## Consequences

- A new host is one command plus its code; the policy check fails on any drift from the shared shape.
- A dependency released less than 3 days ago cannot be installed, which delays urgent upgrades; a maintainer adds it to `minimumReleaseAgeExclude` for that change only.
