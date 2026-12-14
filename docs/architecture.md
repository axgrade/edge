# Architecture

This document describes what every AxGrade edge adapter does. It is the public form of AxGrade's internal decisions ADR-287 (edge adapters per runtime) and ADR-133 (representation mode). The conformance suite turns each rule below into a test that every adapter must pass before release.

## One core, thin hosts

All decisions live in `@axgrade/edge-core`, written against the standard Fetch API (`Request`, `Response`, `fetch`, WebCrypto). It has no dependencies and no knowledge of any runtime. Each host translates its runtime's request into a `Request`, asks the core what to do, and translates the `Response` back. Anything a runtime does differently — caching, running work after the response, reading a secret, the clock — is a port: an interface the core defines and the host implements.

The core never imports a runtime API, and nothing in this repository imports AxGrade's backend. The only shared contract is the manifest JSON Schema in `contracts/`.

## The manifest

Each installation has one credential, scoped to one site host and its approved path prefixes. With it the adapter downloads the manifest:

| Field                              | Meaning                                                                                |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| `contractVersion`                  | `edge-manifest/1`; an unknown major version makes the adapter pass everything through  |
| `installationId`, `generationId`   | which installation and which content generation the manifest describes                 |
| `approvedPrefixes`, `pathHashes`   | approved paths; hashes are SHA-256 of the normalised path                              |
| `ttlSeconds`, `staleWindowSeconds` | how long the manifest is fresh, and how long a stale copy may be used while refreshing |
| `classifiedAgentOptIn`             | which classified agent kinds receive markdown without asking for it (off by default)   |
| `operatorDirectoryVersion`         | which version of the verified agent operator directory to use                          |

A manifest that is missing, invalid or older than `ttlSeconds + staleWindowSeconds` means pass-through for every request.

## Request handling

```
request ─▶ GET/HEAD? ─no──────────────────────────────────────────▶ origin
              │yes
              ▼
         approved path? ─no──────────────────────────────────────▶ origin
              │yes
              ▼
         asks for markdown (Accept or .md twin)? ─no─▶ origin + Link alternate header
              │yes
              ▼
         representation from cache or gateway ─any failure──────▶ origin
              │ok
              ▼
         markdown response
```

Markdown responses carry `Content-Type: text/markdown; charset=utf-8`, `Cache-Control: private, max-age=300`, `Vary: Accept`, a canonical `Link` to the HTML page and `X-AxGrade-Generation`.

## Calls to the gateway

Every call carries the installation credential and `X-AxGrade-Edge: <runtime>/<semver>+<sha256>`, so AxGrade knows the exact build running and can turn representation off for versions below a supported minimum. Nothing from the visitor's request is forwarded. Timeouts are short; any error, timeout or non-200 answer means pass-through. A `401` means the credential was revoked.

## Caching

Representations are cached through the cache port (an in-memory LRU by default, the Cache API on Cloudflare) under the key `tenant|host|path|generation|format`, so a new content generation or another tenant can never be served from an old entry.

## Agent classification

Where code runs, the adapter verifies [Web Bot Auth](https://datatracker.ietf.org/wg/webbotauth/about/) signatures (Ed25519) and published IP ranges against the operator directory named in the manifest; otherwise it falls back to the declared User-Agent. Classification only matters for the opt-in above and for statistics; it never blocks anyone.

## Installation verification

AxGrade requests `https://<your-host>/_axgrade/probe/<nonce>` on your production hostname. The adapter forwards it to the gateway with its credential; representation is turned on only after the gateway receives that nonce, from that credential, for that host, within 10 seconds.

## Telemetry

Adapters count `agent.visit` per minute by path hash, agent class and level, format and outcome, in a bounded buffer, and send the aggregates after the response has been delivered. A failed send is dropped. No raw IP address and no raw User-Agent leave the adapter.

## Runtime-specific limits

- Only the Cloudflare Worker can inject WebMCP into HTML, because it is the only runtime with a streaming HTML rewriter that sees the final response and its Content Security Policy.
- Reverse proxies (nginx, Apache, Caddy) hold no manifest: they forward only markdown-negotiating `GET`/`HEAD` requests to the gateway with short timeouts and fall back to the origin on any non-200 answer. They add no `Link` header and send no telemetry of their own.
- Closed platforms run no code: a head tag points agents to the representation hosted by AxGrade.
