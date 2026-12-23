<?php
/**
 * Protocol values fixed by ADR-287 and ADR-133, shared with the gateway.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Header names, media types, gateway paths and other wire values; nothing tunable.
 */
final class Contract {

	const RUNTIME = 'wordpress';

	const HEADER_AUTHORIZATION = 'Authorization';
	const HEADER_CACHE_CONTROL = 'Cache-Control';
	const HEADER_CONTENT_TYPE  = 'Content-Type';
	const HEADER_EDGE          = 'X-AxGrade-Edge';
	const HEADER_ETAG          = 'etag';
	const HEADER_IF_NONE_MATCH = 'If-None-Match';
	const HEADER_GENERATION    = 'X-AxGrade-Generation';
	const HEADER_INSTALLATION  = 'x-axgrade-installation';
	const HEADER_LINK          = 'Link';
	const HEADER_RETRY_AFTER   = 'retry-after';
	const HEADER_VARY          = 'Vary';
	const MEDIA_MARKDOWN       = 'text/markdown';
	const MEDIA_HTML           = 'text/html';
	const MEDIA_JSON           = 'application/json';
	const MEDIA_API_CATALOG    = 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';
	const MEDIA_TEXT           = 'text/plain; charset=utf-8';
	const AUTH_SCHEME          = 'Bearer';
	const PROBE_CACHE_CONTROL  = 'no-store';
	const DEFAULT_GATEWAY_URL  = 'https://edge.axgrade.info';
	const VISIT_WINDOW_SECONDS = 60;
	const AGENT_CONFIDENCE     = 'declared';
	const ISO_MINUTE_START     = ':00.000Z';
	const MAX_BATCH_EVENTS     = 500;
	const PATH_TEMPLATE_NUMBER = ':n';
	const PATH_TEMPLATE_ID     = ':id';
	const PATH_TEMPLATE_MAX    = 512;
	const NOT_MODIFIED         = 304;
	const OK                   = 200;
	const ANY_ETAG             = '*';
	const ETAG_LIST_SEPARATOR  = ',';
	const WEAK_ETAG_PREFIX     = 'W/';
	const UNAUTHORIZED         = 401;
	const TOO_MANY_REQUESTS    = 429;
	const FIRST_SERVER_ERROR   = 500;
	const PATH_HASH_ALGO       = 'sha256';
	const CACHE_KEY_SEPARATOR  = '|';
	const MARKDOWN_SUFFIX      = '.md';
	const ROOT_TWIN            = '/index.md';
	const LLMS_TXT_PATH        = '/llms.txt';
	const ROOT_PATH            = '/';
	const SUPPORTED_MAJOR      = '1';
	const VARY_VALUE           = 'Accept';
	// Constraint: with classified agents opted in, an approved path also answers by User-Agent.
	const VARY_AGENT_VALUE       = 'Accept, User-Agent';
	const EDGE_KEY_PREFIX        = 'axge_';
	const FIXTURE_GATEWAY_URL    = 'http://127.0.0.1:4802';
	const HEADER_NOSNIFF         = 'X-Content-Type-Options';
	const HEADER_CSP             = 'Content-Security-Policy';
	const ANSWERED_METHODS       = array( 'GET', 'HEAD' );
	const HEADER_ALLOW           = 'Allow';
	const MARKDOWN_CACHE_CONTROL = 'private, max-age=300';
	const MARKDOWN_CONTENT_TYPE  = 'text/markdown; charset=utf-8';
	// Constraint: the same markdown for a client that did not name text/markdown; some assistant fetchers take only text/plain or html.
	const PLAIN_TEXT_CONTENT_TYPE = 'text/plain; charset=utf-8';

	// Constraint: a discovery file is data, never a page.
	const DISCOVERY_CSP = "default-src 'none'; sandbox";

	// Constraint: XML can run XSLT or XHTML, so it is listed only at the sitemap path and served only when the body is
	// an optional XML declaration, then a sitemaps.org 0.9 urlset or sitemapindex root, and no other `<?` or `<!`.
	const SITEMAP_PATH        = '/sitemap.xml';
	const SITEMAP_TYPE        = '#\A(?<media>application/xml)(?:; ?charset=utf-8)?\z#i';
	const SITEMAP_DECLARATION = '#\A<\?xml\s[^<>?]*\?>#';
	const SITEMAP_ROOT        = '#\A\s*<(?:urlset|sitemapindex)(?:\s[^<>]*)?\sxmlns=["\']http://www\.sitemaps\.org/schemas/sitemap/0\.9["\']#';
	const SITEMAP_MARKUP      = '#<[?!]#';

	// Constraint: one route per resource; the edge key identifies the installation.
	const GATEWAY_MANIFEST         = '/v1/edge/manifest';
	const GATEWAY_REPRESENTATIONS  = '/v1/edge/representations/';
	const GATEWAY_PROBE            = '/v1/edge/probe/';
	const GATEWAY_AGENT_VISITS     = '/v1/edge/agent-visits';
	const GATEWAY_MCP_ORIGIN       = '/v1/edge/mcp-origin';
	const GATEWAY_DISCOVERY_ORIGIN = '/v1/edge/discovery-origin';
	const GATEWAY_DIRECTORY        = '/v1/edge/operator-directory/';

	// Constraint: the backend's operator directory (get-edge-operator-directory, ADR-263); a version is a decimal integer.
	const DIRECTORY_VERSION = '#\A[1-9]\d{0,9}\z#';
	// Constraint: agent.visit operator and agent are directory tokens, never a raw User-Agent.
	const DIRECTORY_TOKEN = '#\A[A-Za-z\d][\w.-]{0,79}\z#';

	// Constraint: MCP Streamable HTTP on the customer origin, relayed only at exactly /mcp to the manifest's mcpUrl. Only these
	// headers cross: never a cookie, a hop-by-hop header or a Set-Cookie; an Authorization only as a Bearer. PHP holds a
	// worker per open request, so the plugin offers no GET event stream and answers GET with 405, as the spec allows.
	const MCP_PATH             = '/mcp';
	const MCP_RELAYED_METHODS  = array( 'POST', 'DELETE' );
	const MCP_STREAM_METHOD    = 'GET';
	const MCP_ALLOW            = 'POST, DELETE';
	const MCP_MAX_BODY_BYTES   = 1024 * 1024;
	const MCP_BEARER           = '#\ABearer\s#i';
	const MCP_REQUEST_HEADERS  = array(
		'HTTP_ACCEPT'               => 'Accept',
		'CONTENT_TYPE'              => 'Content-Type',
		'HTTP_MCP_PROTOCOL_VERSION' => 'Mcp-Protocol-Version',
		'HTTP_MCP_SESSION_ID'       => 'Mcp-Session-Id',
		'HTTP_USER_AGENT'           => 'User-Agent',
	);
	const MCP_RESPONSE_HEADERS = array( 'allow', 'cache-control', 'content-type', 'mcp-protocol-version', 'mcp-session-id', 'www-authenticate' );

	// Constraint: RFC 8288 — the home links each of these files the manifest serves; /index.md as the markdown alternate.
	// Constraint: a page whose markdown twin is announced names these files in its <head> (llms.txt v2 describedby; proposed MCP `mcp`).
	const HEAD_LINKS = array(
		'/llms.txt'                         => 'describedby',
		'/.well-known/mcp/server-card.json' => 'mcp',
	);

	const HOME_LINKS = array(
		'/sitemap.xml'             => 'sitemap',
		'/openapi.json'            => 'service-desc',
		'/.well-known/api-catalog' => 'api-catalog',
		'/.well-known/ard.json'    => 'ard',
	);

	// Constraint: AXG-588 and contract.md — the install probe path.
	const PROBE_PATH = '#^/_axgrade/probe/(?<nonce>[\w-]{1,128})$#';

	// Constraint: the exact product tokens of AxGrade's own scanners, which read the site's own /llms.txt.
	const AXGRADE_SCANNER = '#(?:^|\s)axgrade(?:bot)?/#i';

	// Constraint: ADR-287 §2 — an unknown major contract version means pass everything through.
	const CONTRACT_VERSION = '#^edge-manifest/(?<major>\d+)$#';

	// Constraint: agent.visit pathTemplate — digits become :n, a UUID or 16+ hex characters :id.
	const PATH_DIGITS     = '#^\d+$#';
	const PATH_IDENTIFIER = '#^(?:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|[\da-f]{16,})$#i';

	// Constraint: User-Agent tokens published by each operator, matched case-insensitively.
	const DECLARED_AGENT_TOKENS = array(
		'gptbot'                => Agent_Class::TrainingCrawler,
		'claudebot'             => Agent_Class::TrainingCrawler,
		'ccbot'                 => Agent_Class::TrainingCrawler,
		'oai-searchbot'         => Agent_Class::SearchCrawler,
		'claude-searchbot'      => Agent_Class::SearchCrawler,
		'perplexitybot'         => Agent_Class::SearchCrawler,
		'chatgpt-user'          => Agent_Class::AssistantUser,
		'claude-user'           => Agent_Class::AssistantUser,
		'perplexity-user'       => Agent_Class::AssistantUser,
		'google-agent'          => Agent_Class::AssistantUser,
		'google-gemininotebook' => Agent_Class::AssistantUser,
		'google-notebooklm'     => Agent_Class::AssistantUser,
		'meta-externalfetcher'  => Agent_Class::AssistantUser,
		'meta-webindexer'       => Agent_Class::SearchCrawler,
		'meta-externalagent'    => Agent_Class::TrainingCrawler,
	);
}
