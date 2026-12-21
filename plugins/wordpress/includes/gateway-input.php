<?php
/**
 * The boundary for everything the gateway sends: JSON bodies, URLs and headers.
 *
 * Untrusted values are narrowed here once; every other file reads typed fields.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Decoded JSON, or null when the text is not JSON.
 *
 * @param string $text JSON text.
 */
function parse_json( string $text ): mixed {
	try {
		return json_decode( $text, true, 64, JSON_THROW_ON_ERROR );
	} catch ( \JsonException $error ) {
		return null;
	}
}

/**
 * Fields of a JSON object; anything else has no fields.
 *
 * @param mixed $candidate Decoded JSON value.
 * @return array<string,mixed>
 */
function fields_of( mixed $candidate ): array {
	// Constraint: the one place an untrusted value is narrowed to an object; everything else reads its fields.
	$is_object = is_array( $candidate ) && ( array() === $candidate || ! array_is_list( $candidate ) );

	return $is_object ? $candidate : array();
}

/**
 * A string field, or null.
 *
 * @param mixed $field Field value.
 */
function text_of( mixed $field ): ?string {
	return is_string( $field ) ? $field : null;
}

/**
 * A boolean field, or null.
 *
 * @param mixed $field Field value.
 */
function flag_of( mixed $field ): ?bool {
	return is_bool( $field ) ? $field : null;
}

/**
 * A non-negative number of seconds, or null.
 *
 * @param mixed $field Field value.
 */
function seconds_of( mixed $field ): int|float|null {
	return ( is_int( $field ) || is_float( $field ) ) && $field >= 0 ? $field : null;
}

/**
 * A list of strings, or null when it is not a list or holds anything else.
 *
 * @param mixed $field Field value.
 * @return string[]|null
 */
function texts_of( mixed $field ): ?array {
	$is_texts = is_array( $field ) && array_is_list( $field )
		&& count( array_filter( $field, 'is_string' ) ) === count( $field );

	return $is_texts ? $field : null;
}

/**
 * A list read entry by entry; a malformed entry is dropped, only a missing list is null.
 *
 * @template Entry
 * @param mixed                    $field    Field value.
 * @param callable(mixed):(?Entry) $entry_of Reader of one entry.
 * @return Entry[]|null
 */
function entries_of( mixed $field, callable $entry_of ): ?array {
	if ( ! is_array( $field ) || ! array_is_list( $field ) ) {
		return null;
	}

	return array_values( array_filter( array_map( $entry_of, $field ), static fn ( $entry ): bool => null !== $entry ) );
}

/**
 * The fields when every reader succeeded, else null.
 *
 * @param array<string,mixed> $fields Fields read; null marks a failed reader.
 * @return array<string,mixed>|null
 */
function complete_of( array $fields ): ?array {
	// Constraint: a record read from the gateway is usable only when every field passed its reader.
	return in_array( null, $fields, true ) ? null : $fields;
}

/**
 * Whether the URL belongs to the isolated HTTP conformance gateway.
 *
 * @param string $url Target URL.
 */
function is_fixture_gateway( string $url ): bool {
	return defined( 'AXGRADE_EDGE_TEST_RESET' ) && true === AXGRADE_EDGE_TEST_RESET
		&& ( Contract::FIXTURE_GATEWAY_URL === $url || str_starts_with( $url, Contract::FIXTURE_GATEWAY_URL . '/' ) );
}

/**
 * Whether the URL is plain HTTP on this machine, allowed only on a local or development site.
 *
 * @param string $url Gateway base or request URL.
 */
function is_loopback_gateway( string $url ): bool {
	$parts = wp_parse_url( $url );

	return is_array( $parts ) && 'http' === ( $parts['scheme'] ?? '' )
		&& in_array( strtolower( $parts['host'] ?? '' ), array( '127.0.0.1', 'localhost', '[::1]' ), true )
		&& in_array( wp_get_environment_type(), array( 'local', 'development' ), true );
}

/**
 * Trusted base URL for requests carrying a key: HTTPS on an AxGrade host, or loopback HTTP on a local site.
 *
 * @param string $url Stored or submitted base URL.
 */
function gateway_url_of( string $url ): ?string {
	$base = rtrim( $url, '/' );

	if ( '' === $base ) {
		return Contract::DEFAULT_GATEWAY_URL;
	}

	if ( is_fixture_gateway( $base ) ) {
		return $base;
	}

	$parts = preg_match( '/[\x00-\x20\x7f\\\\]/', $base ) ? false : wp_parse_url( $base );

	// Constraint: the key goes to an origin only, never to a path, a query or credentials of another host.
	if ( ! is_array( $parts ) || array() !== array_diff( array_keys( $parts ), array( 'scheme', 'host', 'port' ) ) ) {
		return null;
	}

	$host     = strtolower( $parts['host'] ?? '' );
	$is_https = 'https' === ( $parts['scheme'] ?? '' ) && ! isset( $parts['port'] )
		&& 1 === preg_match( '/\A(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+axgrade\.info\z/', $host );

	if ( $is_https ) {
		return 'https://' . $host;
	}

	return is_loopback_gateway( $base ) ? $base : null;
}

/**
 * A well-formed HTTPS discovery URL or a URL on the isolated fixture.
 *
 * @param mixed $candidate URL from the manifest.
 */
function discovery_url_of( mixed $candidate ): ?string {
	$url = text_of( $candidate ) ?? '';

	// Constraint: exclude parser ambiguity, userinfo, fragments and nonstandard ports before resolving the host.
	if ( '' === $url || preg_match( '/[\x00-\x20\x7f\\\\]/', $url ) ) {
		return null;
	}

	$parts = wp_parse_url( $url );
	$host  = $parts['host'] ?? '';

	if ( isset( $parts['user'] ) || isset( $parts['pass'] ) || isset( $parts['fragment'] ) || '' === $host ) {
		return null;
	}

	if ( is_fixture_gateway( $url ) ) {
		return $url;
	}

	$is_ipv4 = false !== filter_var( $host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 );
	$is_dns  = 1 === preg_match( '/\A(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?\z/i', $host );

	return 'https' === ( $parts['scheme'] ?? '' ) && 443 === ( $parts['port'] ?? 443 ) && ( $is_ipv4 || $is_dns ) ? $url : null;
}

/**
 * Whether an IPv4 address belongs to the globally reachable space.
 *
 * @param string $ip DNS result or address literal.
 */
function is_public_ipv4( string $ip ): bool {
	if ( false === filter_var( $ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE ) ) {
		return false;
	}

	// Constraint: PHP 8.1 lacks FILTER_FLAG_GLOBAL_RANGE. Also exclude special-purpose and multicast blocks.
	list( $first, $second, $third ) = array_map( 'intval', explode( '.', $ip ) );

	return $first < 224
		&& ( 100 !== $first || $second < 64 || $second > 127 )
		&& ( 192 !== $first || ! in_array( $second . '.' . $third, array( '0.0', '0.2', '88.99' ), true ) )
		&& ( 198 !== $first || ( ! in_array( $second, array( 18, 19 ), true ) && '51.100' !== $second . '.' . $third ) )
		&& ( 203 !== $first || '0.113' !== $second . '.' . $third )
		&& 0 !== $first;
}

/**
 * An inert discovery media type, or XML at the sitemap path, always served with a UTF-8 charset.
 *
 * @param mixed  $candidate Content-Type from the manifest.
 * @param string $path      Path of the entry on the customer host.
 */
function discovery_type_of( mixed $candidate, string $path ): ?string {
	$type = text_of( $candidate ) ?? '';

	// Constraint: the backend serves /.well-known/api-catalog with this exact RFC 9727 media type.
	if ( Contract::MEDIA_API_CATALOG === $type ) {
		return $type;
	}

	// Constraint: \z and the closed character set reject CR, LF and any other header text.
	$pattern = Contract::SITEMAP_PATH === $path ? Contract::SITEMAP_TYPE : '#\A(?<media>text/(?:plain|markdown)|application/json)(?:; ?charset=utf-8)?\z#i';

	if ( 1 !== preg_match( $pattern, $type, $match ) ) {
		return null;
	}

	return strtolower( $match['media'] ) . '; charset=utf-8';
}

/**
 * The discovery file body, or null when a sitemap fails Contract::SITEMAP_* (a failed download).
 *
 * @param string $path Path of the entry on the customer host.
 * @param string $body Body the public URL answered.
 */
function discovery_body_of( string $path, string $body ): ?string {
	if ( Contract::SITEMAP_PATH !== $path ) {
		return $body;
	}

	$rest = (string) preg_replace( Contract::SITEMAP_DECLARATION, '', $body );

	return 1 === preg_match( Contract::SITEMAP_ROOT, $rest ) && 0 === preg_match( Contract::SITEMAP_MARKUP, $rest ) ? $body : null;
}

/**
 * An ETag that can safely be reused as a request header.
 *
 * @param mixed $candidate Gateway validator.
 */
function etag_of( mixed $candidate ): ?string {
	$etag = text_of( $candidate ) ?? '';

	return strlen( $etag ) <= 1024 && 1 === preg_match( '/\A(?:W\/)?"[\x21\x23-\x7e\x80-\xff]*"\z/', $etag ) ? $etag : null;
}

/**
 * When a failed telemetry batch may be resent (RFC 9110 §10.2.3: delay seconds or an HTTP date).
 *
 * @param Gateway_Reply|null $reply Failed reply, null on a network error.
 * @param float              $now   Current time in seconds.
 */
function retry_at_of( ?Gateway_Reply $reply, float $now ): float {
	$retry_after = null === $reply ? '' : $reply->header( Contract::HEADER_RETRY_AFTER );

	if ( '' === $retry_after ) {
		return $now;
	}

	if ( ctype_digit( $retry_after ) ) {
		return $now + min( (float) $retry_after, PHP_INT_MAX - $now );
	}

	$date = strtotime( $retry_after );

	return false === $date ? $now : max( $now, (float) $date );
}

/**
 * Whether a failed batch may be resent once: a network error, a timeout, a 429 or a 5xx.
 *
 * @param Gateway_Reply|null $reply Failed reply, null on a network error.
 */
function is_retryable( ?Gateway_Reply $reply ): bool {
	return null === $reply
		|| Contract::TOO_MANY_REQUESTS === $reply->status
		|| $reply->status >= Contract::FIRST_SERVER_ERROR;
}

/**
 * The agents of an operator directory, flattened for User-Agent matching; null when the body is not that version.
 *
 * @param string $body    Directory JSON.
 * @param string $version Version the manifest names.
 * @return list<array{operator:string,agent:string,class:string,patterns:string[]}>|null
 */
function directory_agents_of( string $body, string $version ): ?array {
	$fields    = fields_of( parse_json( $body ) );
	$disabled  = texts_of( $fields['disabledOperators'] ?? null );
	$operators = entries_of( $fields['operators'] ?? null, 'AxGrade\Edge\directory_operator_of' );

	// Constraint: a directory of another version, or one without its lists, is not used at all.
	if ( (string) seconds_of( $fields['version'] ?? null ) !== $version || null === $disabled || null === $operators ) {
		return null;
	}

	$agents = array();

	foreach ( $operators as $operator ) {
		if ( ! in_array( $operator['operator'], $disabled, true ) ) {
			array_push( $agents, ...$operator['agents'] );
		}
	}

	return $agents;
}

/**
 * One directory operator with its agents tagged by its key; null when it is malformed.
 *
 * @param mixed $entry Decoded operator.
 * @return array{operator:string,agents:list<array{operator:string,agent:string,class:string,patterns:string[]}>}|null
 */
function directory_operator_of( mixed $entry ): ?array {
	$fields   = fields_of( $entry );
	$operator = directory_token_of( $fields['operatorKey'] ?? null );
	$agents   = entries_of(
		$fields['agents'] ?? null,
		static function ( mixed $agent ) use ( $operator ): ?array {
			$agent_fields = fields_of( $agent );

			$patterns = texts_of( $agent_fields['userAgentPatterns'] ?? null );

			// Constraint: User-Agent patterns match case-insensitively, like the declared tokens; an empty one never matches.
			return complete_of(
				array(
					'operator' => $operator,
					'agent'    => directory_token_of( $agent_fields['name'] ?? null ),
					'class'    => Agent_Class::tryFrom( text_of( $agent_fields['agentClass'] ?? null ) ?? '' )?->value,
					'patterns' => null === $patterns ? null : array_values( array_filter( array_map( 'strtolower', $patterns ), 'strlen' ) ),
				)
			);
		}
	);

	return null === $operator || null === $agents ? null : array(
		'operator' => $operator,
		'agents'   => $agents,
	);
}

/**
 * An operator key or agent name the collector accepts.
 *
 * @param mixed $field Field value.
 */
function directory_token_of( mixed $field ): ?string {
	$token = text_of( $field );

	return null !== $token && 1 === preg_match( Contract::DIRECTORY_TOKEN, $token ) ? $token : null;
}
