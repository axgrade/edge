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

	const HEADER_AUTHORIZATION   = 'Authorization';
	const HEADER_CACHE_CONTROL   = 'Cache-Control';
	const HEADER_CONTENT_TYPE    = 'Content-Type';
	const HEADER_EDGE            = 'X-AxGrade-Edge';
	const HEADER_ETAG            = 'etag';
	const HEADER_IF_NONE_MATCH   = 'If-None-Match';
	const HEADER_GENERATION      = 'X-AxGrade-Generation';
	const HEADER_INSTALLATION    = 'x-axgrade-installation';
	const HEADER_LINK            = 'Link';
	const HEADER_RETRY_AFTER     = 'retry-after';
	const HEADER_VARY            = 'Vary';
	const MEDIA_MARKDOWN         = 'text/markdown';
	const MEDIA_HTML             = 'text/html';
	const MEDIA_JSON             = 'application/json';
	const MEDIA_API_CATALOG      = 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';
	const MEDIA_TEXT             = 'text/plain; charset=utf-8';
	const AUTH_SCHEME            = 'Bearer';
	const PROBE_CACHE_CONTROL    = 'no-store';
	const DEFAULT_GATEWAY_URL    = 'https://edge.axgrade.info';
	const VISIT_WINDOW_SECONDS   = 60;
	const AGENT_CONFIDENCE       = 'declared';
	const ISO_MINUTE_START       = ':00.000Z';
	const MAX_BATCH_EVENTS       = 500;
	const PATH_TEMPLATE_NUMBER   = ':n';
	const PATH_TEMPLATE_ID       = ':id';
	const PATH_TEMPLATE_MAX      = 512;
	const NOT_MODIFIED           = 304;
	const OK                     = 200;
	const ANY_ETAG               = '*';
	const ETAG_LIST_SEPARATOR    = ',';
	const WEAK_ETAG_PREFIX       = 'W/';
	const UNAUTHORIZED           = 401;
	const TOO_MANY_REQUESTS      = 429;
	const FIRST_SERVER_ERROR     = 500;
	const PATH_HASH_ALGO         = 'sha256';
	const CACHE_KEY_SEPARATOR    = '|';
	const MARKDOWN_SUFFIX        = '.md';
	const ROOT_TWIN              = '/index.md';
	const ROOT_PATH              = '/';
	const SUPPORTED_MAJOR        = '1';
	const VARY_VALUE             = 'Accept';
	const EDGE_KEY_PREFIX        = 'axge_';
	const FIXTURE_GATEWAY_URL    = 'http://127.0.0.1:4802';
	const HEADER_NOSNIFF         = 'X-Content-Type-Options';
	const ANSWERED_METHODS       = array( 'GET', 'HEAD' );
	const MARKDOWN_CACHE_CONTROL = 'private, max-age=300';
	const MARKDOWN_CONTENT_TYPE  = 'text/markdown; charset=utf-8';

	// Constraint: one route per resource; the edge key identifies the installation.
	const GATEWAY_MANIFEST        = '/v1/edge/manifest';
	const GATEWAY_REPRESENTATIONS = '/v1/edge/representations/';
	const GATEWAY_PROBE           = '/v1/edge/probe/';
	const GATEWAY_AGENT_VISITS    = '/v1/edge/agent-visits';

	// Constraint: AXG-588 and contract.md — the install probe path.
	const PROBE_PATH = '#^/_axgrade/probe/(?<nonce>[\w-]{1,128})$#';

	// Constraint: ADR-287 §2 — an unknown major contract version means pass everything through.
	const CONTRACT_VERSION = '#^edge-manifest/(?<major>\d+)$#';

	// Constraint: agent.visit pathTemplate — digits become :n, a UUID or 16+ hex characters :id.
	const PATH_DIGITS     = '#^\d+$#';
	const PATH_IDENTIFIER = '#^(?:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|[\da-f]{16,})$#i';

	// Constraint: User-Agent tokens published by each operator, matched case-insensitively.
	const DECLARED_AGENT_TOKENS = array(
		'gptbot'           => Agent_Class::TrainingCrawler,
		'claudebot'        => Agent_Class::TrainingCrawler,
		'ccbot'            => Agent_Class::TrainingCrawler,
		'oai-searchbot'    => Agent_Class::SearchCrawler,
		'claude-searchbot' => Agent_Class::SearchCrawler,
		'perplexitybot'    => Agent_Class::SearchCrawler,
		'chatgpt-user'     => Agent_Class::AssistantUser,
		'claude-user'      => Agent_Class::AssistantUser,
		'perplexity-user'  => Agent_Class::AssistantUser,
	);
}
