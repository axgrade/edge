# Versioning and release

- Every published package is versioned with semver through Changesets. A change to `packages/<name>/src` or its `package.json` ships with `pnpm changeset` describing the change for customers (what they see, whether they must act).
- Major bump: a removed or renamed export, a raised minimum runtime, or a behaviour change a customer must act on. A new manifest contract major is a major release of every host.
- Releases only run in CI (`.github/workflows/release.yml`): the Changesets action opens a "version packages" PR; merging it publishes to npm with provenance. Never run `npm publish` or `changeset publish` locally.
- Each published artifact reports itself to the gateway as `X-AxGrade-Edge: <runtime>/<semver>+<sha256>`; the gateway turns representation off below the minimum supported version per runtime, so a release that fixes a safety bug must say so in its changeset so the backend can raise the minimum.
- Every package starts `"private": true`, so Changesets never publishes it by accident; a maintainer removes `private` in the PR that releases its first version, after npm trusted publishing is configured for it (`docs/maintainers/repository-settings.md`). `conformance` stays private.
- Package policy (`pnpm check:packages`): `@axgrade/edge-*` name, Apache-2.0, ESM only, `files: ["dist"]`, `sideEffects: false`, `publishConfig` with provenance, frameworks as peer dependencies, no runtime dependencies in the core.
- The WordPress plugin (planned) is released to wordpress.org and as a GitHub release zip under GPL-2.0-or-later; the Cloudflare Worker bundle as a GitHub release.
