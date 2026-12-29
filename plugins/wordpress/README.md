# AxGrade Edge for WordPress

WordPress plugin that serves the AxGrade agent-ready version of a site on its own domain: negotiated markdown for approved pages, and the discovery files the manifest lists (for example `/llms.txt` or `/.well-known/ucp`). It is a PHP port of [`@axgrade/edge-core`](../../packages/core/README.md). Runtime id `wordpress`. Tracked in AXG-594.

- Requires WordPress 6.2 or newer, PHP 8.1 or newer, Sodium for credential storage, and cURL for HTTPS requests.
- License: GPL-2.0-or-later (wordpress.org requirement); the rest of the repository is Apache-2.0.
- Own toolchain (Composer, PHPCS with WordPress Coding Standards, PHPUnit), outside the pnpm workspace.
- Released to wordpress.org and as a GitHub release zip with its SHA-256; uses an HTTP conformance fixture.

## Install

1. Install and activate the plugin from the WordPress admin.
2. Open **Settings > AxGrade Edge**, paste the edge key (`axge_…`) from the AxGrade admin and save.
3. Leave the gateway URL empty for `https://edge.axgrade.info`. Any other gateway URL must be HTTPS on a host ending in `.axgrade.info`, with no port, path or query. Plain HTTP on `localhost`, `127.0.0.1` or `[::1]` is accepted only when `wp_get_environment_type()` is `local` or `development`. Changing the gateway URL requires pasting the key again in the same save; the key and URL are stored together in one option.
4. Nothing else is needed: with the key saved, [automatic mode](#automatic-mode) serves public pages, discovery files and `/mcp` without code in the theme. **Settings > AxGrade Edge** shows the mode in use and lets you change it. Check probe reachability in AxGrade, then verify a public URL on the production hostname with both GET and HEAD.

Without the PHP Sodium extension the plugin registers no hooks or settings and shows an admin notice. Until a key is saved, the plugin makes no external request (wordpress.org rule: no external call without the owner's consent). Saving the key is that consent.

## How it works

The shared behaviour is described in [packages/core/README.md, "How it works"](../../packages/core/README.md#how-it-works). This section says what this plugin does on WordPress and where it differs from the core.

### Automatic mode

It runs while no code of the site registers `axgrade_edge_public_path` or `axgrade_edge_origin_404`. As soon as one of them is registered, the site's [own integration](#1-connect-the-origin-response) decides everything and automatic mode does nothing. The plugin decides at WordPress's last steps, after every redirect: the `template_include` filter for GET, and for POST and DELETE of `/mcp`; the `exit_on_http_head` filter for HEAD, which WordPress ends before the template. When it answers, the request ends there; otherwise the theme renders as usual.

**A page is public** only when all of this is true; any doubt leaves the answer to WordPress:

- the prepared response is a `200` with `text/html`, and its `Cache-Control` has neither `private` nor `no-store`;
- the visitor has no logged-in cookie, is not logged in by another plugin, and the request is not a preview;
- the main query resolved to a single post, page or product that is published, of a public type and without a password, or to the latest-posts home. For a `.md` twin, WordPress must have ended in a 404 and the post at the canonical URL must pass the same checks, with that URL as its permalink;
- it is not the WooCommerce cart, checkout or account (by `is_cart()`, `is_checkout()`, `is_account_page()`, `wc_get_page_id()`, or the shortcode or block the page renders), and the store is not in "coming soon" mode;
- `axgrade_edge_is_public` does not veto it. This filter keeps the last word and does not turn automatic mode off.

**Discovery files and `/mcp`** need the final 404 of WordPress: status 404 and a main query that is a 404. `/llms.txt` keeps its exception, and is answered at the start of `template_redirect` so that a plugin printing its own there does not win.

**Membership plugins.** Some plugins hide content inside a normal `200` page, and WordPress has no common signal for that. While one of these is active, pages start off, files and `/mcp` stay on, and the settings page explains it and lets the owner turn pages on: MemberPress, Paid Memberships Pro, WooCommerce Memberships, Restrict Content, Ultimate Member, Simple Membership, WP-Members, s2Member and LearnDash (`Automatic_Mode::RESTRICTED_ACCESS_PLUGINS`). A plugin that redirects, denies, or sends `private` or `no-store` needs no entry, because those answers are never replaced. If another plugin or your own code restricts content inside a `200` page, veto it with `axgrade_edge_is_public` or choose files only.

**What it does not serve:**

- Lists: categories, tags, the shop page, a separate blog page, search, author and date archives. WordPress cannot tell which list a `.md` twin names, so neither the page nor the twin is served or announced.
- Pages of a site whose plugins mark every response `private` or `no-store`, for example by starting a PHP session.
- Paths answered before `template_redirect`, such as by a page cache or an early redirect.

It cannot see a redirect or denial that the theme decides inside the template, or that a plugin applies only to the canonical URL when the `.md` twin is requested. The markdown never holds more than AxGrade read without logging in, but it can outlive a page restricted later in that way, until the next read. Use the veto or the integration below for such pages.

### 1. Connect the origin response

This is optional: use it to keep full control instead of automatic mode.

The reserved probe runs at `parse_request`. Its success proves the public hostname and edge key can reach the gateway. The probe does not test the site's routing, public access or discovery delivery.

Install the integration in the theme, MU-plugin or controller that owns the site's final response. Register the attestation filters on both front-end and admin requests so Settings can show which callbacks are installed. Each callback must return a boolean based on the site's authoritative access and routing logic. The default is `false`.

| Filter                     | Arguments after the default         | When to return `true`                                                                                                                                                                                                    |
| -------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `axgrade_edge_public_path` | Canonical HTML path, requested path | An anonymous visitor is allowed the canonical HTML and the final access decision permits this request. For a `.md` request, the selected response is a 404 and the site's own router confirms the twin URL is unclaimed. |
| `axgrade_edge_origin_404`  | Requested discovery path or `/mcp`  | The site has decided on its final 404, with no route or handler that owns the URL.                                                                                                                                       |

Before asking `axgrade_edge_public_path`, the plugin applies WordPress's own checks to the main query and refuses Markdown and the alternate link for a preview, for a request carrying the logged-in cookie, for a query 404 on a canonical page, and for a post that is not `publish` or has a password. For a `.md` twin, which WordPress answers with a 404, it checks the post at the canonical URL (`url_to_postid`). When WordPress lives in a subdirectory, a twin whose canonical URL resolves to no post is refused. The site then has a last veto:

```php
// Return false to keep the origin response for this request. $is_public is true when this filter runs.
add_filter( 'axgrade_edge_is_public', function ( bool $is_public, WP_Query $query ): bool {
    return $is_public && ! my_site_restricts( $query );
}, 10, 2 );
```

Use the same anonymous access rules as the origin, including any authentication, membership, password, preview, redirect or other access logic that applies. Use the request's actual routing and authorization context, including query-dependent behavior. A logged-in view, an HTML login page with status 200, a matched post, or a provisional query 404 is insufficient to attest the corresponding route.

In the code that emits the response, finish routing, access checks and late redirects or denials. Prepare the final PHP status and headers, then call the following once for GET and HEAD (and for POST, GET and DELETE of `/mcp`, to let the plugin relay MCP) before writing or buffering any response body or flushing headers. A normal HTML response must have status 200 and a `text/html` Content-Type. A missing twin or discovery path must have status 404.

```php
if ( apply_filters( 'axgrade_edge_before_origin_response', false ) ) {
    return; // AxGrade emitted the replacement. Finish this response.
}

// Continue the site's existing response, streaming its body only for GET.
```

Call the filter at a point where the site controls all subsequent output. For a replacement, suppress the site's original body and entity headers, including output from shutdown callbacks. For the original response, preserve the prepared status and any appended Link through header and output callbacks. The plugin adds no output buffer and does not take over the site's header callback.

For a theme that makes final decisions in its template or controller, call there. WordPress normally exits HEAD before it includes the template. If the integration relies on that template for HEAD, use `exit_on_http_head` to keep only the routes it owns on that code path and have the emitter send headers without a HEAD body. A controller that handles GET and HEAD before WordPress's template loader can call the filter for both there. A site can use a late `template_redirect` callback only for responses that callback owns through emission. Hook priority alone cannot make provisional status or access information final. If the site cannot attest final decisions or control subsequent output for a route, leave it on the existing origin path.

### 2. Request flow on WordPress

The hook builds a request record from `$_SERVER` with five fields only: method, `Host`, URL path (still percent-encoded, without the query string), `Accept` and `User-Agent`. Then:

1. **Method.** Not `GET`/`HEAD`, and not exactly `/mcp`: nothing happens, WordPress answers normally.
   **MCP.** When the manifest has an `mcpUrl`, `POST` and `DELETE` of exactly `/mcp` are relayed to it once the site answers 404 and automatic mode or `axgrade_edge_origin_404` confirms it, with the body (at most 1 MiB) and only `Accept`, `Content-Type`, `Mcp-Session-Id`, `Mcp-Protocol-Version` and a `Bearer` `Authorization`; never a cookie. The answer keeps its status and only `Content-Type`, `Cache-Control`, `Mcp-Session-Id`, `Mcp-Protocol-Version` and `WWW-Authenticate`, plus `X-Content-Type-Options: nosniff` and `X-AxGrade-Installation`. It goes through the same pinned, proxy-free transport as a discovery file (20 s timeout) and is buffered, because PHP holds a worker per open request: `GET /mcp` gets `405` with `Allow: POST, DELETE`, which MCP Streamable HTTP allows for a server without an event stream. A site with its own `/mcp` keeps it. Each such request records who answers `/mcp` (`served` or `origin_owned`); a WP-Cron job reports it with the edge key (`PUT /v1/edge/mcp-origin`) when it changes and at least every 6 hours while `/mcp` gets requests, retrying a network error, `429` or `5xx` after `Retry-After` or one minute.
2. **Probe.** `/_axgrade/probe/<nonce>` (nonce `[A-Za-z0-9_-]`, 1 to 128 characters) is forwarded to `GET /v1/edge/probe/<nonce>?host=` with the edge key. On a 2xx or 304 the plugin answers `200` with the gateway's body, `Content-Type: text/plain; charset=utf-8` and `Cache-Control: no-store`, then ends the request. If the key is revoked, the gateway is unreachable or it answers anything else, WordPress answers normally (usually a 404). A `401` on the probe never revokes the key, because any visitor can call this path.
3. **Manifest.** When the response is decided (automatic mode or the origin response filter), read from a transient scoped to the installation configuration. A stale, missing, or revoked manifest queues a separate WP-Cron refresh.
4. **Discovery file.** When the manifest lists the requested path, the plugin requires an HTTP 404 and the confirmation of automatic mode or the origin integration before fetching the file. The exception is `/llms.txt`: it is always the AxGrade file, so ours also replaces a `200` of WordPress, for example from an SEO plugin. WordPress's own answer stays when ours cannot be fetched (the plugin then waits 30 s before it tries again) and for AxGrade's own scan (User-Agent product `AxGradeBot/` or `axgrade/`). **A physical `llms.txt` file in the web root stays yours**: the web server sends it before WordPress runs, so the plugin never sees the request. Delete or rename that file to serve ours. It serves only `text/plain`, `text/markdown` or `application/json` (the manifest may omit the UTF-8 charset), always as `<type>; charset=utf-8`, plus the RFC 9727 api-catalog type, and `application/xml` only at `/sitemap.xml`. It rejects any other type or a value with CR or LF. A sitemap body must be a sitemaps.org `urlset` or `sitemapindex` with no processing instruction other than the XML declaration and no `DOCTYPE` or `ENTITY`, or it counts as a failed fetch. Every file gets `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. A failed fetch keeps the origin response. Each such request records the path's status for the backend (`origin_owned` when the site answers it, never for `/llms.txt`; `served` when the plugin's file is sent; a failed download records nothing); a WP-Cron job reports the snapshot of the manifest's recorded paths with the edge key (`PUT /v1/edge/discovery-origin`) when it changes, after a manifest refresh that drops a path, and at least every 6 hours, with the same lock and retries as the `/mcp` report.
5. **Negotiation.** The path (trailing slashes removed; `/page.md` → `/page`, `/index.md` → `/`) is approved when its SHA-256 is in `pathHashes` or it equals or sits below an `approvedPrefixes` entry by whole segments (`/docs` approves `/docs/a`, never `/docs-private`). Matching is case-sensitive. Not approved: WordPress answers normally, with no gateway call. Markdown is chosen for a `.md` twin, an `Accept` that ranks `text/markdown` strictly above `text/html`, or a declared agent class listed in `classifiedAgentOptIn` (never `agent_browser`). A declared agent is named by the operator directory the manifest names (`operatorDirectoryVersion`): WP-Cron downloads it with the manifest, keyed, once per version, and a request only reads the stored copy. A User-Agent containing an agent's `userAgentPatterns` (case-insensitive) gets that agent's class and sends its `operator` and `agent` in telemetry; without a stored directory, built-in tokens give the class alone. The plugin does not verify agents, so `confidence` is always `declared`.
6. **Step-aside.** While the quota signal says `quotaExhausted` and `renewsAt` has not passed (a null `renewsAt` waits for a later signal), a markdown request is not answered: WordPress serves the HTML page and the visit is counted with representation `origin`. The `Link` alternate and the discovery files keep being served.
7. **Markdown.** The representation comes from the transient cache or from `GET /v1/edge/representations/<pathHash>?host=&format=markdown` (1.5 s timeout). It is used only on a `200` whose `X-AxGrade-Installation` and `X-AxGrade-Generation` match the manifest. When only the generation differs, the stored manifest is out of date: the plugin downloads it in this request (2 s timeout; a request that finds another one downloading waits up to 2 s for it) and decides once more from the new one, at most once per request and every 30 s; the operator directory and discovery hosts are left to a WP-Cron run queued at once. The plugin sends status `200` with `Content-Type: text/markdown; charset=utf-8` (`text/plain; charset=utf-8` when `Accept` does not name `text/markdown` and the URL is not a `.md` twin), `Cache-Control: private, max-age=300`, `Vary: Accept` (`Accept, User-Agent` while `classifiedAgentOptIn` lists a class), `Link: <http(s)://<host><path>>; rel="canonical"` and `X-AxGrade-Generation`, writes the body (none for `HEAD`) and tells the integration to finish the replacement. On any failure WordPress answers normally and the visit is counted with representation `origin`.
8. **HTML of an approved page.** When automatic mode or the origin has attested the path and the current response is unsent 200 HTML, the plugin appends `Vary: Accept` (`Accept, User-Agent` while `classifiedAgentOptIn` lists a class), and the Markdown alternate to the existing `Link` headers when the manifest lists the path by hash (a path approved only by a prefix is negotiated but not announced).
   **Home.** On `/`, attested public like a page, an `Accept` that prefers markdown gets the manifest's `/index.md` file with `Cache-Control: private, max-age=300` (replacing WordPress's own) and `Vary: Accept`, and the HTML home gets `Vary: Accept` and one `Link` per discovery file the manifest lists (`/index.md` alternate, `/sitemap.xml`, `/openapi.json`, `/.well-known/api-catalog`, `/.well-known/ard.json`). The origin retains its header callback.
9. **Telemetry.** Visits are recorded in memory and persisted with the status available at WordPress `shutdown`. A separate WP-Cron request sends each due batch.

The plugin reads no request bodies, cookies or `Authorization` headers. On successful replacement it removes entity metadata from the previous response, including length, encoding and validators. Each origin `Set-Cookie` header is retained. Pass-through leaves the origin response intact.

### 3. Background work

WP-Cron runs the manifest fetch and telemetry delivery in separate requests. Normal site traffic can start the cron worker over WordPress's loopback. If automatic cron is disabled or the loopback is unavailable, the host must run due WP-Cron events. The plugin does not flush or finish the visitor response on shutdown. Telemetry admission still performs database work there to persist the visit before the worker sends it. Batches are due after 60 seconds or 500 aggregates, subject to `Retry-After` and cron dispatch.

The manifest worker also resolves discovery hostnames in advance. It caches a pinned IPv4 address only if every returned IPv4 address is public. It skips a URL that `wp_http_validate_url` (the `reject_unsafe_urls` check of `wp_safe_remote_get`) refuses. For an uncached file, the visitor request uses the previously validated address or a validated IPv4 literal. Without a public pin, the origin's 404 stays. The 1.5 s discovery transfer budget includes preparing the pinned HTTPS request, and TLS still validates the URL's hostname. The resolver runs in the cron worker and uses the host's DNS timeout. For WordPress discovery, the backend's OAuth issuer must serve its generated `/v1/agent-surface/…` and `/v1/ucp/…` URLs over HTTPS on port 443, with a publicly reachable IPv4 literal or a hostname whose A records are all public. The host must allow direct TLS connections to those addresses. The backend constructs these URLs from its configured issuer, which validates HTTPS in production and allows custom ports. Confirm this deployment condition against the actual manifest's `files[].url` and DNS from the WordPress host. IPv6-only hosts, other ports, missing pins and redirects leave the origin's 404 in place.

### 4. Cache and storage

Manifest, representation and discovery transients belong to the installation revision. Representation keys also include the installation ID, host, normalized path, content generation and format. Discovery keys include the content generation and public URL. Bodies are capped during download (manifest 1 MiB, representation 5 MiB, discovery file 1 MiB) and a truncated body is discarded. A write that lands after the key or gateway changed is removed again. Cached representations and files expire after five minutes. Telemetry rows share the blog’s visit table, with each row scoped to the active revision.

### 5. Page cache compatibility

Page cache plugins never store an answer of the plugin. Before sending markdown, a discovery file or a probe answer, the plugin defines `DONOTCACHEPAGE` and fires `litespeed_control_set_nocache`. WP Rocket, W3 Total Cache, LiteSpeed Cache and WP Super Cache all honour `DONOTCACHEPAGE`. Markdown also carries `Cache-Control: private` and the probe `no-store`, which shared HTTP caches honour.

None of these four plugins documents an API to exclude requests by `Accept` header. If one has cached the HTML page of an approved URL, it may serve that HTML to a client asking for markdown before WordPress runs. The client gets the normal page, nothing breaks, and a public `.md` twin can still negotiate when it reaches WordPress. To negotiate by `Accept` on cached URLs, add the exclusion in the cache's server rules, for example `RewriteCond %{HTTP_ACCEPT} !text/markdown` in the WP Rocket or WP Super Cache `.htaccess` block, or an `Accept` cache vary in LiteSpeed.

When `WP_CACHE` is on with a `wp-content/advanced-cache.php` drop-in, and none of the four plugins is active (detected by `WP_ROCKET_VERSION`, `W3TC`, `LSCWP_V` or `WPCACHEHOME`), the plugin cannot know whether the drop-in honours the exclusion. It then turns negotiation off: no markdown, no `Link` alternate. Discovery remains available. The probe remains available and the settings report the page-cache restriction.

### 6. Failure behaviour

| Situation                                              | Result                                                                                                      |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| No key saved, or key unreadable                        | the plugin does nothing; WordPress answers every request                                                    |
| Gateway down or slow (over 2 s / 1.5 s)                | WordPress answers normally; manifest attempts wait 30 s                                                     |
| Gateway answers neither 2xx nor 304, or garbage        | WordPress answers normally                                                                                  |
| Invalid manifest or unknown major `contractVersion`    | manifest dropped; WordPress answers everything                                                              |
| Representation from another installation               | not served, not cached; WordPress answers                                                                   |
| Representation from another generation                 | not served, not cached; the manifest is refreshed and the request decided once more, else WordPress answers |
| Discovery file URL unreachable or not `200`            | WordPress's own answer stays                                                                                |
| `401` on the manifest or a representation              | the installation is marked revoked and requests pass through until a WP-Cron refresh succeeds               |
| Quota exhausted (step-aside)                           | markdown requests get the HTML page until `renewsAt`; `Link` and files keep being served                    |
| PHP exception or error during negotiation or discovery | WordPress answers normally                                                                                  |
| PHP exception or error while storing the visit         | the visitor keeps the finished response                                                                     |

Deactivation stops the hooks and unschedules background jobs. Network deactivation does this for each blog on that network. Uninstall removes installation settings, state, cron events and visit tables across the multisite install. Representation and discovery entries held in an external object cache expire after five minutes.

### 7. Known limits on WordPress

- No WebMCP: the plugin ignores the option in the manifest and serves no script. The only addition to a page is its `<head>` links: on a page with an announced markdown twin, the plugin prints `<link>` tags for the twin, `/llms.txt` (`describedby`) and the MCP server card (`mcp`) on `wp_head`, once, when the manifest serves them, unless the response carries `Cache-Control: no-transform`. With an origin integration, they are printed only when it runs before the theme's `wp_head`.
- **A visible link to the agent files (recommended)**: `<head>` tags and `Link` headers reach only clients that read them: fetch tools that turn HTML into text drop the `<head>`, and AI assistants mostly open URLs they have already seen in the page. We recommend one plain link in your footer, the same for every visitor, to the files the manifest serves on your domain, for example `For AI agents: <a href="/llms.txt">llms.txt</a> · <a href="/agents.md">agents.md</a>`. Link only files that answer `200` on your domain, and keep the link visible to people too: hidden text, or links shown only to bots, is cloaking. The plugin never adds it; add it to your theme's footer (a menu or footer widget works).
- Code that answers before `parse_request` (page cache drop-ins, early redirects) is not seen by the plugin.
- The first request after the manifest is missing or past its stale window passes through, even when it asks for markdown or comes from a user's assistant (the other adapters wait up to 1.5 s for it). The manifest is stored in the site's database and WP-Cron keeps it fresh, so this happens after activation or a long quiet period, not on every new PHP process.
- Files that exist on disk are served by the web server, so they always win over a manifest file at the same path.
- Discovery files and `.md` twins need requests for paths that are not files to reach WordPress's `index.php`: pretty permalinks on Apache, or the usual `try_files` rule on nginx and Caddy.

## Development

The toolchain lives in this directory, outside the pnpm workspace. Composer is not required globally: download `composer.phar` into the gitignored `vendor/` and run it with PHP.

```sh
cd plugins/wordpress
php vendor/bin/composer.phar install
vendor/bin/phpcs     # WordPress Coding Standards (phpcs.xml.dist)
vendor/bin/phpunit   # unit tests with an in-memory WordPress stand-in (tests/support)
```

### Conformance over HTTP

```sh
sh plugins/wordpress/tests/conformance/run.sh   # from the repository root; needs Docker
```

The script starts MariaDB, WordPress (`wordpress:fpm`) with this plugin and Caddy on `127.0.0.1:8080`. It installs WordPress with wp-cli, activates the plugin, sets the gateway URL to the suite's `http://127.0.0.1:4802` and saves the suite's edge key. It then runs the HTTP conformance CLI with the reset and refresh endpoints and removes the containers and the volume. Fixture-only pieces, never shipped:

- `fixture-origin.php`, a must-use plugin that hooks `parse_request` after this plugin. It takes final status and headers from the suite origin, calls the production response and attestation filters, and relays the body in chunks when those filters leave it to the origin. The suite origin defines which twin URLs are missing. The fixture maps the suite's loopback gateway URL (`127.0.0.1:4802`) to the Docker host.
- The test reset endpoint `POST /_axgrade/test/reset`. It drops the manifest, revocation, step-aside, retry delays, cached representations and files, and the telemetry buffer, then fetches the manifest so the first conformance request sees it. It exists only when `wp-config.php` defines `AXGRADE_EDGE_TEST_RESET` as `true`, as the fixture does.
- The fixture handles `POST /_axgrade/test/refresh-manifest` by invoking the plugin’s manifest cron hook and returning once the attempt finishes. The suite calls it only for scenarios that require a prepared manifest.
- The fixture routes WordPress's cron loopback through the Docker Caddy service so due telemetry runs in a separate HTTP request.
- Caddy is configured to add no `Server`, `Via` or CGI `Status` header and to pass `X-Forwarded-For` through, because the suite compares headers with the origin's.
