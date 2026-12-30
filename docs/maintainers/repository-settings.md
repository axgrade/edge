# Repository settings

Settings that live in GitHub and npm, not in files. A maintainer applies them once and re-checks them when a release workflow changes. Files in this repository cannot enforce them, so this list is the source of truth.

## GitHub organization

- Require two-factor authentication for every member.
- Team `edge-maintainers` owns the repository (`.github/CODEOWNERS`); members are the only people with write access.

## Branch ruleset for `main`

- Require a pull request. While `edge-maintainers` has one member, require 0 approvals and no code owner review, since a pull request's author cannot approve it. When a second maintainer joins, require 1 approving review from a code owner, dismiss stale approvals on new commits and require approval of the most recent push by someone other than its author.
- Require these status checks, up to date with `main`: `CI / verify`, `CI / test (Node 20)`, `CI / test (Node 22)`, `CI / test (Node 24)`, `CI / test (Node 26)`, `CI / dependency audit`, `CI / wordpress plugin`, `CodeQL / analyze (javascript-typescript)`, `CodeQL / analyze (actions)`, `Dependency review`.
- Block force pushes and deletion; no bypass actors. Merge commits stay allowed: release notes come from each commit (`tools/agent/changesets-from-commits.mjs`), and a squash would fold them into one.
- Require conversation resolution before merging.

## Security

- Enable private vulnerability reporting (used by `SECURITY.md` and the issue template).
- Enable Dependabot alerts and security updates, secret scanning and push protection.
- Enable CodeQL default alerts (the workflow uploads results; do not also enable default setup).

## Actions

- Workflow permissions: read repository contents only; do not allow Actions to approve pull requests.
- Allow only actions pinned to a full commit SHA (Settings → Actions → "Require actions to be pinned to a full-length commit SHA").
- Fork pull requests from first-time contributors require approval to run workflows.
- Release app: a private GitHub App owned by `axgrade`, installed only on `axgrade/edge`, with Contents and Pull requests read and write and no private key. Its OIDC trust policy admits only `.github/workflows/release.yml` on `main` of this repository. Its Client ID is the repository variable `RELEASE_APP_CLIENT_ID`. `release.yml` opens and updates the version PR with its token, because GitHub holds runs on a PR written with `GITHUB_TOKEN` until someone approves them.
- Label `protected-config`: only maintainers apply it; it lets CI accept a change to lint, tsconfig, CI or `contracts/` (see `tools/agent/integrity.mjs`). Push runs on `main` accept those changes without the label, since the branch ruleset admits only reviewed pull requests; without that ruleset the check has no gate.

## npm

- Organization `axgrade` with 2FA required for publishing.
- For `@axgrade/setup` and each `@axgrade/edge-*` package, configure [trusted publishing](https://docs.npmjs.com/trusted-publishers) for repository `axgrade/edge`, workflow `release.yml`; no long-lived npm token exists anywhere.
- After the first publish, set "Require two-factor authentication and disallow tokens" on each package.

## wordpress.org

- Plugin committers: maintainers only, with 2FA; releases are uploaded from the tagged GitHub release zip whose SHA-256 is in the release notes.
