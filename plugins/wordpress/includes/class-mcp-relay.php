<?php
/**
 * Relays /mcp on the customer origin to the manifest's MCP server.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Called only once WordPress has answered 404 for /mcp, so the site's own /mcp always wins.
 */
final class Mcp_Relay {

	/**
	 * Dependencies.
	 *
	 * @param Gateway_Client $gateway Pinned, bounded transport to the MCP server.
	 */
	public function __construct(
		private readonly Gateway_Client $gateway,
	) {}

	/**
	 * The MCP server's answer, or null to keep WordPress's 404 on any failure.
	 *
	 * @param Edge_Request        $request  Visitor request.
	 * @param Manifest            $manifest Manifest with the MCP URL.
	 * @param array<string,mixed> $server   The request's $_SERVER, for the MCP headers.
	 * @param string              $body     The request body.
	 */
	public function answer( Edge_Request $request, Manifest $manifest, array $server, string $body ): ?Edge_Response {
		if ( null === $manifest->mcp_url ) {
			return null;
		}

		// Constraint: MCP Streamable HTTP lets a server without an event stream answer GET with 405.
		if ( Contract::MCP_STREAM_METHOD === $request->method ) {
			return new Edge_Response( array( Contract::HEADER_ALLOW => Contract::MCP_ALLOW ), '', 405 );
		}

		if ( ! in_array( $request->method, Contract::MCP_RELAYED_METHODS, true ) || strlen( $body ) > Contract::MCP_MAX_BODY_BYTES ) {
			return null;
		}

		$reply = $this->gateway->relay( $manifest->mcp_url, $request->method, self::request_headers( $server ), $body );

		// Constraint: a 5xx is an MCP server that is down or unreachable; WordPress's 404 is kept.
		if ( null === $reply || $reply->status >= Contract::FIRST_SERVER_ERROR ) {
			return null;
		}

		$headers = array_filter( array_combine( Contract::MCP_RESPONSE_HEADERS, array_map( $reply->header( ... ), Contract::MCP_RESPONSE_HEADERS ) ) );

		$headers[ Contract::HEADER_NOSNIFF ]      = 'nosniff';
		$headers[ Contract::HEADER_INSTALLATION ] = $manifest->installation_id;

		return new Edge_Response( $headers, $reply->body, $reply->status );
	}

	/**
	 * The MCP headers of the visitor's request; never a cookie, and an Authorization only as a Bearer.
	 *
	 * @param array<string,mixed> $server The request's $_SERVER.
	 */
	private static function request_headers( array $server ): array {
		$headers = array();

		foreach ( Contract::MCP_REQUEST_HEADERS as $key => $name ) {
			$value = $server[ $key ] ?? null;

			if ( is_string( $value ) && ! preg_match( '/[\r\n]/', $value ) ) {
				$headers[ $name ] = $value;
			}
		}

		$authorization = $server['HTTP_AUTHORIZATION'] ?? null;

		if ( is_string( $authorization ) && 1 === preg_match( Contract::MCP_BEARER, $authorization ) && ! preg_match( '/[\r\n]/', $authorization ) ) {
			$headers[ Contract::HEADER_AUTHORIZATION ] = $authorization;
		}

		return $headers;
	}
}
