---
name: adapter-change
description: Use when adding a new runtime host (Node, Next.js, Vercel, Netlify, Cloudflare Worker, WordPress) or changing how an existing host translates requests to and from the core, including its tests, conformance run, package manifest and release note.
---

# Adapter change

A host is a thin translation: runtime request → Fetch `Request` → `@axgrade/edge-core` → Fetch `Response` → runtime response. All decisions stay in the core.

## Steps

1. Read `.agents/references/contract.md`, `docs/architecture.md` and the host closest to yours (same kind of runtime: middleware, edge function, worker). Name it in the Linear issue and your report.
2. Create the package with `pnpm new:package <runtime> "<description>"` (`--node` for a Node-only host); it keeps the planned `README.md` and writes the shape `pnpm check:packages` enforces. The framework goes in `peerDependencies`, the core in `dependencies` as `workspace:^`; then `pnpm install`.
3. Implement only the translation and the runtime ports the core asks for (cache, after-response scheduling, secret, clock). If you need a decision the core does not make, add it to the core with its tests first.
4. The entry point has exactly one `try/catch`, and its `catch` passes the original request to the origin.
5. Never buffer a pass-through body; stream it.
6. Tests: unit tests for the translation (headers, status, streaming, `HEAD`) and the host's `describeConformance` file; CI runs them.
7. Commit as `feat(<runtime>): ...` or `fix(<runtime>): ...` with a message for customers (CI writes the changeset from it); update the runtime table in `README.md`.
8. `pnpm verify`.

## Out of scope for non-Cloudflare hosts

Body rewriting of HTML: the WebMCP tag and the `<head>` links reach the page through the site's own template there. The reverse proxy config is rendered by the backend, not shipped here.
