<?php
/**
 * The few visitor request fields the adapter reads.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Built once at the boundary; cookies, Authorization and the IP are never read, so they cannot reach the gateway.
 */
final class Edge_Request {

	/**
	 * Request fields.
	 *
	 * @param string $method     HTTP method.
	 * @param string $host       Host header.
	 * @param string $path       URL path, still percent-encoded.
	 * @param string $accept     Accept header.
	 * @param string $user_agent User-Agent, used only to classify the agent.
	 * @param string $if_none_match If-None-Match, compared only with the representation ETag.
	 */
	public function __construct(
		public readonly string $method,
		public readonly string $host,
		public readonly string $path,
		public readonly string $accept,
		public readonly string $user_agent,
		public readonly string $if_none_match = '',
	) {}

	/**
	 * Reads the request from the server globals.
	 *
	 * @param array<string,mixed> $server $_SERVER.
	 */
	public static function from_server( array $server ): self {
		// Constraint: WordPress adds magic quotes to $_SERVER, so a quoted ETag arrives as \"tag\".
		$field = static fn ( string $name ): string => isset( $server[ $name ] ) && is_string( $server[ $name ] )
			? wp_unslash( $server[ $name ] )
			: '';

		$path = wp_parse_url( $field( 'REQUEST_URI' ), PHP_URL_PATH );

		return new self(
			strtoupper( $field( 'REQUEST_METHOD' ) ),
			$field( 'HTTP_HOST' ),
			is_string( $path ) ? $path : Contract::ROOT_PATH,
			$field( 'HTTP_ACCEPT' ),
			$field( 'HTTP_USER_AGENT' ),
			$field( 'HTTP_IF_NONE_MATCH' ),
		);
	}

	/**
	 * Whether AxGrade's own scan sent the request, which reads the site's own /llms.txt.
	 */
	public function is_axgrade_scan(): bool {
		return 1 === preg_match( Contract::AXGRADE_SCANNER, $this->user_agent );
	}
}
