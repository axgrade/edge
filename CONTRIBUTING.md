# Contributing

Thanks for helping. This code runs in front of other people's websites, so the bar is: never break the site, never leak visitor data.

## Workflow

1. Open an issue first for anything beyond a small fix, describing the runtime and the behaviour.
2. Branch from `main`. Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat(core): ...`, `fix(node): ...`); a commit hook checks the message.
3. Write the test first for a bug fix; every behaviour change comes with tests (`.agents/references/testing.md`).
4. When a published package changes, use `feat` or `fix` (`!` when breaking) and describe what users see in the commit message; CI turns it into the release note.
5. Run `pnpm verify` and open a pull request.

## Conventions

- Behaviour contract: `docs/architecture.md`.
- Code style: `.agents/references/code-style.md`. Lint enforces most of it; `pnpm guardrails:test` proves each repository rule.
- The core uses the Fetch API only and has no dependencies. A runtime need becomes a port implemented by a host.
- Do not weaken checks (`eslint-disable`, `@ts-ignore`, skipped tests, config edits); the integrity check rejects them. Changes to lint, TypeScript, test or CI configuration and to `contracts/` are reviewed by maintainers.

## Releases

Maintainers merge the "version packages" pull request opened by Changesets; CI publishes to npm with provenance. See `.agents/references/release.md`.
