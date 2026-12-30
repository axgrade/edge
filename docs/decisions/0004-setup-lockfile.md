# 0004: how `@axgrade/setup` makes a lockfile

Status: accepted; released to npm from version 0.1.0 (2026-12-29)

## Context

A pull request that changes `package.json` and not the lockfile fails in every platform that installs with a frozen lockfile. The new lockfile has to come from the package manager itself, and in AxGrade's backend that means running it on files a stranger wrote.

## Decision

- **A separate entry**, `@axgrade/setup/lockfile`: `planSetup` stays pure, and a test walks its imports to keep it so.
- **Our releases of the managers, by exact version**, downloaded without install scripts. The version a repository names only chooses the order in which ours are tried, so a repository cannot choose the code that runs, `yarnPath` included.
- **Settings are copied by a short list, not filtered by a block list.** A setting outside the list is dropped; if it changes the lockfile, the comparison refuses. Hooks, plugins, private registries and sources outside the registry are refused before anything runs.
- **Only the forms a manager writes are read.** The parsers of npm, pnpm and Yarn accept quoted keys, escapes, blocks, anchors and more, and an address in any of them is downloaded. A line in another form refuses the lockfile or the setting, instead of being understood. This is the first barrier; the second is required of whoever runs it: an outbound network limited to the two public registries.
- **The comparison is ours, without a YAML dependency.** Each manager writes one entry per line and nests by indentation, so one small reader serves the four formats. What it cannot read differs, and a difference is refused.
- **The new lockfile is held to the same sources as the old one.** An entry of ours that points outside the public registries is refused, so an address the manager should not have used never reaches the site.
- **The comparison is public and pure**, as `checkLockfile`. Whoever runs the manager in an isolated process repeats the check outside it, on the same files and plan. `updateLockfile` calls the same function, so the two cannot disagree.
- **A proxy is an explicit input, never inherited.** A worker whose only way out is a proxy limited to the two registries passes its URL to `updateLockfile`. One found in the environment or in the repository would let someone else choose where the traffic goes, so it is ignored. An invalid URL is an error of the caller, not a refusal of the repository. The URL may hold a credential: it goes to the managers in their environment, not in arguments, and no error, refusal or lockfile carries it.
- **The waiting period of a site is respected.** pnpm would accept a recent release and write an exception in the site's settings; the strict mode refuses instead, with a code that says to retry.

## Consequences

- No new dependency.
- The pinned releases need an update when a manager changes its lockfile format; until then the new format is refused as unsupported.
- Yarn 3.8.7 and 4.0.2 send a proxy credential without decoding it, so one with percent-encoded characters fails there as `manager_failed`.
- Sites with git, patched or local dependencies install by hand or with the command, which uses their own manager.
