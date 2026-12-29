# 0003: `@axgrade/setup`, its name and its dependencies

Status: accepted for development; the package stays private until a maintainer releases it (2026-12-29)

## Context

`@axgrade/setup` reads and edits source files of a customer's repository to prepare an installation. It runs in the customer's terminal and in AxGrade's backend, never inside a site. The package policy (0001, 0002) names every package `@axgrade/edge-*` and allows no dependency outside this repository, both chosen for code that runs inside a site.

## Decision

- **Name**: `@axgrade/setup`, because it is the command a customer types, not an edge host.
- **`@babel/parser` and `@babel/types`, major 7**: a real parser gives exact positions, so every byte outside the edit stays the customer's; regular expressions cannot tell a wrapped export from a plain one. Both are plain JavaScript with no install script. Major 8 needs Node 22.18; this repository supports Node 20. `typescript` was rejected for its size and `oxc-parser` for its native binary.
- **`semver`**: decides whether a version range stays inside the supported one; writing that by hand is how an unsupported Next.js gets through.
- `pnpm check:packages` lists this one name and these three dependencies as exceptions of `packages/setup`. Every other package keeps the policy unchanged.

## Consequences

- No site gains a dependency: the plan adds only `@axgrade/edge-next`, or `@axgrade/edge-vercel` with its peer `@vercel/functions`.
- Another dependency of this package needs its own record.
