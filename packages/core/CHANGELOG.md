# @axgrade/edge-core

## 0.1.1

### Patch Changes

- check the origin on every root discovery file the gateway lists
  
  The Next, Vercel, Node and Netlify hosts each kept their own list of
  discovery paths (/llms.txt, /agents.md), so /openapi.json and the new
  root files reached the site's own 404 and were never served. The list
  now lives in the core, equal to the backend's discovery file formats.

## 0.1.0

### Minor Changes

- ef7bb59: Align the core with the AxGrade gateway contract.
  
  - **Authentication:** a single edge key (`key`) replaces the credential, and `gatewayUrl` is optional with the default `https://edge.axgrade.info`.
  - **Routes:** the core calls the `/v1/edge/*` routes. A `304` on the manifest keeps the current one.
  - **Telemetry:** visits are sent in the backend's `agent.visit` shape with normalised path templates, and a failed batch is retried once.
  - **Step-aside:** when the quota is exhausted, markdown requests go to the origin until the quota renews.
  - **Discovery and UCP files:** served from the manifest's `files`, and the origin's own file wins.
  - **Probe:** a probe `401` never revokes.
  - **Cold start:** with no manifest yet, a request waits at most 300 ms for the first one.
  - **Fix:** a re-wrapped origin body is no longer cancelled by garbage collection.
- 4296e02: Markdown responses carry a strong `ETag` per content generation, and a `GET` or `HEAD` whose `If-None-Match` matches it gets `304` with no body. A new generation changes the ETag.
- d087040: Classify agents as verified, declared or human by Web Bot Auth signature.
  
  - **Web Bot Auth:** a request signed with HTTP Message Signatures (RFC 9421, Ed25519, `draft-ietf-webbotauth-httpsig-protocol-01`) by a key in the operator directory named by the manifest is counted with confidence `verified`, its operator and its agent. The signature must be fresh and cover `@authority` and `Signature-Agent`.
  - **Fallback:** a missing, failing or malformed directory keeps the declared classification. Classification never blocks a request, and `agent_browser` is never opted in.
  - **Conformance:** a signed visitor is answered like any other, and its signature headers never reach the gateway.
- 4866dda: Verify agents by the IP ranges their operators publish. `EdgeContext` takes an optional `clientIp`; after a valid Web Bot Auth signature, a declared agent whose address falls in an IPv4 or IPv6 range of the operator directory is counted as `verified` with that operator. The address is only compared inside the adapter and never reaches telemetry, cache keys or the gateway. Hosts pass it from a trusted source: Cloudflare `CF-Connecting-IP`, Node the socket's `remoteAddress`, Vercel `x-real-ip`, Netlify `context.ip`; Next.js middleware has no trusted address and passes none.

### Patch Changes

- strip trailing slashes without a backtracking regex
  
  Safety fix: every request path went through /\/+$/, which backtracks
  quadratically on a path with many inner slashes, so one crafted URL could
  hold the adapter's CPU on each request (CodeQL js/polynomial-redos). The
  core now scans back from the end. The backend can raise the minimum
  supported version to this release.
- cfca190: Stamp JavaScript host artifacts at build time so their gateway requests report the
  package version and a reproducible build hash. The core also accepts an explicitly
  undefined `gatewayUrl`, which selects the default gateway.
- fd69db2: Harden discovery files and fallbacks.
  
  - **Discovery files:** only inert content types are served (plain text, markdown and JSON in UTF-8, and the RFC 9727 api-catalog type), always with `X-Content-Type-Options: nosniff`. A public file is fetched without following redirects, from no unspecified, private, shared (100.64/10), loopback or link-local host (IPv4-mapped IPv6 judged by its IPv4), and is dropped above 1 MiB. A download that outlives its generation is no longer cached into the next one.
  - **Cache failures:** a failing cache read or write no longer costs the markdown answer; the write runs after the response when the runtime allows it.
  - **Telemetry:** `Retry-After` waits at most one hour, and a 429 keeps the remaining batches of that flush for the retry.
  - **Node:** an origin 404 on a discovery path is held up to 1 MiB, and an origin `nosniff` is kept on the replacement.
  - **Next.js:** any core failure returns your middleware's continuation instead of a 500.
  - **Cloudflare:** without `AXGRADE_EDGE_KEY` the Worker answers from the origin and builds nothing.
- 70f5933: Resend telemetry events kept for a retry even when no new visit arrives after the Retry-After window.
