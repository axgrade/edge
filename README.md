<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/horizontal-escura.svg">
  <img src="docs/assets/brand/horizontal-clara.svg" alt="Axgrade" width="280">
</picture>

<h3>Axgrade Edge</h3>

<p>Serve the agent-ready version of your website — on your own domain, without touching your site.</p>

<p>
  <a href="https://github.com/axgrade/edge/actions/workflows/ci.yml"><img src="https://github.com/axgrade/edge/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/axgrade/edge"><img src="https://api.scorecard.dev/projects/github.com/axgrade/edge/badge" alt="OpenSSF Scorecard"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-3039CF" alt="License: Apache-2.0"></a>
  <a href="https://docs.npmjs.com/generating-provenance-statements"><img src="https://img.shields.io/badge/npm-provenance-3039CF" alt="npm provenance"></a>
  <img src="https://img.shields.io/badge/status-in%20development-A6AFFF" alt="Status: in development">
</p>

<p>
  <a href="#how-it-works">How it works</a> ·
  <a href="#runtimes">Runtimes</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a>
</p>

</div>

---

AI agents and assistants read websites poorly: they get heavy HTML, scripts and layout instead of the content they need. [Axgrade](https://axgrade.info) builds a clean, approved markdown version of each page. The adapters in this repository run in front of your site and serve that version **only** to clients that ask for it, on your own URLs. Everyone else gets your site exactly as it is today.

## Guarantees

|                                     |                                                                                                                                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Your site never breaks**          | If Axgrade is down, slow, returns something invalid or the credential is revoked, every request goes to your origin unchanged. The adapter never answers with an error of its own.       |
| **Pass-through is byte for byte**   | Only `GET` and `HEAD` requests for pages you approved, from clients that ask for markdown, are answered by the adapter. Forms, checkout, APIs, assets and logged-in pages are untouched. |
| **Visitor data stays on your side** | No cookie, `Authorization` or other visitor header is sent to Axgrade. Usage statistics are aggregated per minute inside the adapter; no raw IP address or User-Agent ever leaves it.    |
| **You can audit what you run**      | The code is here, every npm package is published from CI with provenance, and every adapter reports its exact version and build hash.                                                    |

## How it works

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#F4F4F8', 'primaryTextColor': '#15161B', 'primaryBorderColor': '#3039CF', 'lineColor': '#50535E', 'fontFamily': '-apple-system, BlinkMacSystemFont, Helvetica Neue, Arial, sans-serif'}}}%%
flowchart LR
    agent(["AI agent<br/>Accept: text/markdown"]) --> adapter
    browser(["Browsers and everyone else"]) --> adapter
    adapter{{"Axgrade Edge adapter<br/>on your domain"}}
    adapter -- "approved page, markdown requested" --> gateway[("Axgrade gateway")]
    adapter -- "everything else, byte for byte" --> origin["Your origin<br/>unchanged"]
    gateway -. "down, slow or invalid: pass-through" .-> origin

    classDef brand fill:#3039CF,stroke:#252EB7,color:#F4F4F8
    class adapter brand
```

1. The adapter keeps a small **manifest** from the Axgrade gateway: which paths are approved, the current content generation and how long to cache it.
2. A request for an approved path with `Accept: text/markdown` ranked above `text/html`, or for its `/page.md` twin, gets the markdown version, cached privately in the adapter.
3. The HTML of an approved page gains one header, `Link: </page.md>; rel="alternate"; type="text/markdown"`, so agents can discover the markdown version.
4. Everything else goes straight to your origin.

```sh
curl -H 'Accept: text/markdown' https://your-site.example/pricing   # markdown from Axgrade
curl https://your-site.example/pricing                               # your page, unchanged
```

Caching, agent classification, installation verification and telemetry are specified in [docs/architecture.md](docs/architecture.md).

## Runtimes

| Runtime                                              | Package                                                     | Status         |
| ---------------------------------------------------- | ----------------------------------------------------------- | -------------- |
| Shared core (Fetch API, zero dependencies)           | `@axgrade/edge-core`                                        | in development |
| Cloudflare Workers                                   | `@axgrade/edge-cloudflare`                                  | in development |
| Node.js (Express, Fastify, Koa)                      | `@axgrade/edge-node`                                        | in development |
| Next.js middleware (App and Pages Router)            | `@axgrade/edge-next`                                        | in development |
| Vercel Routing Middleware                            | `@axgrade/edge-vercel`                                      | in development |
| Netlify Edge Functions                               | `@axgrade/edge-netlify`                                     | in development |
| WordPress plugin                                     | wordpress.org                                               | in development |
| nginx, Apache, Caddy                                 | configuration generated in the Axgrade dashboard            | planned        |
| Wix, Shopify, Squarespace and other closed platforms | no code: head tag and hosted files, guided in the dashboard | planned        |

Installation instructions arrive with each adapter's first release. You will need an Axgrade account and an installation credential created in the dashboard.

## Repository layout

| Path                | Contents                                                                              |
| ------------------- | ------------------------------------------------------------------------------------- |
| `packages/core`     | runtime-neutral core: every decision, on the Fetch API only                           |
| `packages/*`        | one thin host per runtime and the conformance suite every adapter must pass (planned) |
| `packages/setup`    | installs a host in a site's repository: plan, lockfile and command; not a host        |
| `examples/*`        | runnable sites with an adapter installed: a Next.js store and a Cloudflare Worker     |
| `plugins/wordpress` | WordPress plugin in PHP, GPL-2.0-or-later                                             |
| `contracts/`        | the manifest JSON Schema published by Axgrade, pinned by SHA-256                      |
| `docs/`             | architecture, decision records, maintainer settings and brand assets                  |
| `tools/`            | lint policy, package generator and the `verify` gate                                  |

## Development

Requirements: Node.js 26 (see `.nvmrc`) and pnpm 10.

```sh
pnpm install
pnpm verify      # gate for your change: format, lint, policies, typecheck, build, related tests
pnpm test        # all unit tests
pnpm build
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Coding agents follow [AGENTS.md](AGENTS.md).

## Security

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), never in a public issue.

## License

[Apache-2.0](LICENSE). The WordPress plugin will be released under GPL-2.0-or-later, as wordpress.org requires. "Axgrade" and its logo are trademarks; the license grants no right to use them.

<div align="center">
<br>
<img src="docs/assets/brand/simbolo-compacto.svg" alt="" width="24">
</div>
