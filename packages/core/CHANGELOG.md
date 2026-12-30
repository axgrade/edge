# @axgrade/edge-core

## 0.3.0

### Minor Changes

- identify an installation without an edge key
  
  A host can now pass an identity instead of a key: the public id of the installation and a
  function that gives a short-lived token. The token is kept in memory until shortly before it
  expires, and requests that arrive together share one exchange. With no token AxGrade is not
  called and the site answers as usual. The core also exports domainProofResponse, which answers
  the domain verification file. With a key nothing changes, and you do not need to act.

## 0.2.0

### Minor Changes

- serve MCP, home markdown and discovery links on the site's own domain
  
  When the manifest names an MCP server, every adapter now answers exactly /mcp
  on the site's domain with MCP Streamable HTTP, relayed to that fixed server.
  The site is asked first: a site with its own /mcp keeps it. Only the body (at
  most 1 MiB), the MCP headers and a Bearer Authorization are relayed; cookies,
  the site's own credentials and every other header stay on the site, and no
  Set-Cookie comes back. Answers stream unbuffered and carry
  X-AxGrade-Installation. The WordPress plugin relays POST and DELETE and
  answers GET /mcp with 405 and Allow, as the transport allows for a server
  without an event stream. Netlify's function config now also takes POST and
  DELETE, which the core passes straight to the site on any other path.
  
  After the response, every adapter reports to the gateway who answers /mcp
  (PUT /v1/edge/mcp-origin with the edge key and only { host, status }:
  served or origin_owned) when it changes and at most every 6 hours, retrying
  after Retry-After or a minute; WordPress sends it from WP-Cron. A HEAD /mcp
  reports without being relayed. Nothing is reported without an MCP server in
  the manifest, and no visitor ever waits for the report.
  
  The home page now answers an Accept that prefers markdown with the manifest's
  /index.md file and Vary: Accept, and its HTML gets Vary: Accept and one RFC
  8288 Link per discovery file the manifest serves (/index.md, /sitemap.xml,
  /openapi.json, /.well-known/api-catalog, /.well-known/ard.json). Every HTML
  page the adapter negotiates now carries Vary: Accept.
  
  The Next.js recommended matcher adds '/mcp'.
- recognise the Google and Meta agents that act for a person
  
  Google-Agent, Gemini Notebook and meta-externalfetcher got HTML while
  unsigned, because only the built-in tokens classify an agent before the
  operator directory is cached.
- announce the agent version in the page's <head>
  
  Many fetch tools drop HTTP headers when they turn HTML into text, so the Link
  alternate alone left agents unaware of the markdown version. A page with an
  announced markdown twin (listed in pathHashes, or the home with the manifest's
  /index.md) now also yields <link> tags for its <head>: the .md twin, /llms.txt
  as rel="describedby" (llms.txt v2) and the MCP server card as rel="mcp", each
  only when the manifest serves that file.
  
  The core hands them to the host through the new optional EdgeContext port
  injectHead, and only for a 2xx text/html answer without Cache-Control:
  no-transform; headHtmlOf writes them with escaped attributes. A host without
  the port keeps announcing by Link header only; nothing changes for it.
- vary on User-Agent and answer text/plain to opted-in assistants
  
  When the manifest opts a classified agent class in (for example
  assistant_user), the User-Agent decides between markdown and HTML on an
  approved path. Both answers of that path now carry
  `Vary: Accept, User-Agent`, so a cache in front of the site keys them
  correctly. Without an opt-in, or with only agent_browser listed, nothing
  changes: `Vary: Accept` as before. Pages outside the approved paths get no
  new Vary.
  
  The markdown keeps `Content-Type: text/markdown; charset=utf-8` when Accept
  names text/markdown and on `.md` URLs. Otherwise (an opted-in assistant that
  asked for HTML) the same markdown body is sent as `text/plain; charset=utf-8`,
  since some assistant fetchers accept only text/plain and text/html.
  
  Node: the HTML of an approved page now gets the Vary the core chose, also on
  pages approved only by a prefix.
- serve the gateway's /sitemap.xml as hardened XML
  
  When the manifest lists /sitemap.xml as application/xml, every adapter (core
  hosts and WordPress) now serves it in place of the site's 404. XML is accepted
  only at /sitemap.xml, and the body must be a sitemaps.org urlset or
  sitemapindex with no processing instruction other than the XML declaration
  and no DOCTYPE or ENTITY; any other body keeps the site's own answer. Every
  discovery file is now sent with Content-Security-Policy:
  default-src 'none'; sandbox, next to X-Content-Type-Options: nosniff.
- name declared agents from the operator directory in visits
  
  An agent that declares itself in its User-Agent is now matched,
  case-insensitively, against the userAgentPatterns of the operator directory
  the manifest names. Its visits carry the directory agent's class plus
  `operator` (operatorKey) and `agent` (name), with confidence `declared`, or
  `verified` after a signature or IP range check. Until the directory is
  cached, the built-in tokens still give the class, and a request never waits
  for the directory just to name an agent: the core loads it in the
  background, and WordPress downloads it from WP-Cron with the manifest.
  
  WordPress: the visit buffer gains `operator` and `agent` columns (schema 3,
  upgraded in place), agent_browser is a known class and is never opted in.
  
  The core imports types with `import type`, so its bundle no longer ships
  empty imports and stays within budget.
- serve the WebMCP script and load it on approved pages
  
  When WebMCP is turned on for your installation, your domain serves
  /.well-known/axgrade/webmcp.js, and your approved pages load it with one
  deferred, same-origin script tag, so agents that drive a browser can call your
  site's tools. It is off by default, and while it is off nothing changes.
  
  Cloudflare adds the tag itself. In Next.js, AxgradeHead renders it, with an
  optional nonce for a strict Content Security Policy. In Node, axgradeHead(req)
  returns it. On Vercel and Netlify without Next.js, add the tag to your template.
  Pages outside your approved paths are never changed.
- serve the AxGrade /llms.txt in place of the site's own file
  
  If your site already has an /llms.txt, visitors and agents now get the
  AxGrade one on Cloudflare, Node, Next.js, Vercel, Netlify and WordPress.
  Your file is not changed or deleted, and it is still served when ours is
  missing, fails or takes more than 300 ms on a cold start. You do not have
  to do anything. Every other discovery file of yours still wins.
  
  A cache in front of the adapter may keep your old file until it expires.
  AxGrade's own scan still reads your file. On WordPress, a physical
  llms.txt in the web root stays yours, because the web server sends it
  before WordPress runs.
- name the only agent of an operator from its valid signature
  
  A visit signed with the key of an operator that has a single agent is now
  counted as that agent, even when it uses an ordinary browser User-Agent. An
  operator with several agents still needs the User-Agent to tell which one.
- report which discovery files the edge serves
  
  After the response, the edge now tells AxGrade which discovery files it
  serves on the site (PUT /v1/edge/discovery-origin with the edge key and
  only { host, files: [{ path, status }] }), so the discovery files can
  link https://<site>/<file> instead of the AxGrade hosted URL. A path is
  served when the edge's file replaced the origin's 404 and origin_owned
  when the origin answered anything else; a path the edge has not seen,
  or whose download failed, is left out. The whole snapshot is sent once
  a status is known, when a status flips or the manifest's files change,
  and at least every 6 hours while the site gets requests, with the same
  retries and revocation as the /mcp report. A visitor never waits for
  it, and a failed report never changes the answer. A /mcp state learned
  while a report is in flight is now sent right after it.
- relay User-Agent and Allow on the site's /mcp
  
  The backend could not name an agent that called a tool without an MCP
  handshake, because the relay dropped its User-Agent. Allow now reaches
  the client with a 405 from the MCP server.

### Patch Changes

- wait for the manifest on the first render so prerendered pages keep their tags
- always end a gateway call at its timeout
  
  On Node.js up to at least 26.13, a call to a gateway that accepted the
  connection and then went silent could wait far past its timeout: the timeout
  was set on the Request, which holds it weakly, so a garbage collection during
  the call lost it and the visitor kept waiting. This affected every gateway
  call (manifest, markdown, discovery files, telemetry) and, on Next.js and
  Vercel, the check of the site's own discovery files. The timeout now goes to
  fetch itself, which keeps it, so the site's own answer is served on time also
  when the gateway stalls in the middle of a body.
  
  Update if you run the adapter on Node.js, Next.js or Vercel.
- keep the query of a discovery file's URL when fetching it
- announce the markdown alternate only for pages the manifest lists
  
  A page approved only by a prefix still negotiates (markdown when asked,
  Vary: Accept on its HTML), but its Link alternate is added only when the
  manifest lists the page in pathHashes. Announcing a twin the backend has
  no representation for sent scanners to a 404. The home keeps its links
  to the discovery files, including /index.md. The WordPress plugin
  follows the same rule.
- send agent visits from serverless instances that get no later request
  
  Agent visits were only sent by a later request reaching the same instance at
  least a minute after them. On serverless hosts (Vercel, Netlify, Cloudflare,
  Next.js middleware) with sparse agent traffic, an instance often gets no such
  request before it is recycled, so its visits were lost and never reached
  AxGrade. Now a request that finds visits buffered, with no flush scheduled
  after it, hands the runtime a flush 5 seconds later (waitUntil): at most one
  per 5 seconds and instance, on top of the existing flush once a minute or at
  500 aggregates. Without waitUntil (Node) the flush runs in the process.
  
  Also fixed: on a host without waitUntil, a due flush was never started.
- keep serving markdown when a new generation goes live
  
  After each sync, agents got the site's HTML until the cached manifest expired.
  The adapter now refreshes the manifest as soon as the gateway answers with a
  newer generation, and answers the same request from it. The WordPress plugin
  does the same. If the refresh fails, the request goes to your site as before.
  Upgrading requires no configuration changes.
- serve markdown to a user's assistant on its first request
  
  On an instance that had just started, an assistant that fetches a page for a
  user (ChatGPT-User, Claude-User, Perplexity-User) got the site's HTML, because
  a page waits only 300 ms for the manifest and only the manifest tells whether
  you opted assistants in. On a site with little traffic that was most of their
  visits. Such a request now waits up to 1.5 s for the manifest, like the other
  requests only agents make. If assistants are not opted in, or the gateway does
  not answer in time, they get your site's own page.
  
  Browsers, search crawlers and training crawlers still wait 300 ms at most.
- refresh discovery files after their max-age and load them sooner
  
  A discovery file such as /llms.txt was kept in memory until the manifest's
  content generation changed, with no expiry. When the backend changed the file
  behind the same URL and generation (for example the MCP URL it names), the
  site kept serving the old copy until the instance restarted. A file is now kept
  until the gateway's Cache-Control max-age (else the manifest's ttlSeconds).
  Once expired it is still served while one download revalidates it in the
  background, and it is kept if that download fails (asked again after 30 s).
  
  On a cold start the file now downloads while the site answers, instead of
  after it, so the first /llms.txt waits for the slower of the two rather than
  both (in a simulation with 400 ms each: 1.25 s before, 0.85 s after). The
  site's own file still always wins; when the site is not yet known to own the
  path, that costs one download per validity, and none once it is known.
- keep the home markdown out of shared caches
  
  The /index.md answer for GET / asking for markdown now carries
  Cache-Control: private, max-age=300 like every markdown answer, so no
  shared cache can store it and hand it to a browser.
  
  The Next.js host documents that Next sets the Vary of every App Router
  page itself after the middleware's headers, so the page HTML keeps
  Next's Vary without Accept; the worst case is an agent getting cached
  HTML from a shared cache, never a human getting markdown. The
  conformance home case and the Next server model follow real Next.
- answer MCP on static sites that refuse every POST
  
  A static host (Cloudflare static assets, for example) answers 405 to every POST,
  even where it has no page. The adapter took that as the site's own /mcp, so MCP
  clients got the 405 and your discovery files kept the AxGrade address.
  
  Now, when your site refuses a POST to /mcp with 405, the adapter asks it once
  more with HEAD /mcp and answers MCP only if that finds nothing (404). A server
  or a page of yours at /mcp is still never replaced. Nothing to configure; deploy
  the new version to get it.
- keep relayed MCP response bodies alive
  
  Preserve streamed MCP responses when Node collects the upstream fetch response
  before the host starts reading. Upgrading fixes empty responses for affected
  clients and requires no configuration changes.
- keep the site's 404 when the MCP server answers a 5xx
  
  A Worker, or any host behind a CDN, sees an MCP server that is down as a
  502 to 504 or 52x answer rather than a network error. Every adapter now
  treats a 5xx from the MCP server like a failed relay and keeps the site's
  own 404 for /mcp, as it already does when the server cannot be reached.
  
  The WordPress plugin now sends a pending /mcp report from one WP-Cron run
  only, so two runs that pick the same event no longer report twice.
- serve discovery files and markdown on a cold start
  
  With no manifest yet, a request only agents make (a discovery file, a
  .md twin, /mcp or an Accept that prefers markdown) now waits up to
  1.5 s for it instead of 300 ms, since the site has nothing at those
  paths and passing through answered a 404. Page requests still wait at
  most 300 ms, so a person never waits longer.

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
