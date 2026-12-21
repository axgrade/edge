<?php
/**
 * Calls to the AxGrade gateway and to the public file URLs of the manifest.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Sends the edge key and the build header, nothing from the visitor, and remembers a revocation.
 */
final class Gateway_Client {

	const REVOKED_OPTION  = 'axgrade_edge_revoked';
	const MANIFEST_BYTES  = 1024 * 1024;
	const MARKDOWN_BYTES  = 5 * 1024 * 1024;
	const FILE_BYTES      = 1024 * 1024;
	const RECEIPT_BYTES   = 64 * 1024;
	const DIRECTORY_BYTES = 1024 * 1024;

	/**
	 * Dependencies.
	 *
	 * @param Config $config Installation config.
	 */
	public function __construct( private readonly Config $config ) {}

	/**
	 * One call; null on a network error or a timeout, else the reply whatever its status.
	 *
	 * @param string               $route   Gateway path, or the absolute URL of a public file.
	 * @param float                $timeout Seconds.
	 * @param Gateway_Access       $access  Whether the key is sent and whether a 401 revokes it.
	 * @param array<string,string> $query   Query parameters.
	 * @param string|null          $body    JSON body; makes the call a POST.
	 * @param string|null          $etag    Last ETag, sent as If-None-Match.
	 * @param string|null          $method  Method other than the GET or POST the body implies (PUT for a report).
	 */
	public function call( string $route, float $timeout, Gateway_Access $access, array $query = array(), ?string $body = null, ?string $etag = null, ?string $method = null ): ?Gateway_Reply {
		$is_public = Gateway_Access::Public === $access;
		$deadline  = hrtime( true ) + $timeout * 1_000_000_000;

		if ( ! $this->config->is_current() ) {
			return null;
		}

		$limit = match ( true ) {
			Gateway_Access::Public === $access => self::FILE_BYTES,
			Contract::GATEWAY_MANIFEST === $route => self::MANIFEST_BYTES,
			str_starts_with( $route, Contract::GATEWAY_REPRESENTATIONS ) => self::MARKDOWN_BYTES,
			str_starts_with( $route, Contract::GATEWAY_DIRECTORY ) => self::DIRECTORY_BYTES,
			default => self::RECEIPT_BYTES,
		};

		if ( $is_public ) {
			$url = discovery_url_of( $route );

			if ( null === $url ) {
				return null;
			}
		} elseif ( null === $this->config->gateway_url ) {
			return null;
		} else {
			$url = $this->config->gateway_url . $route;
		}

		if ( array() !== $query ) {
			$url .= '?' . http_build_query( $query, '', '&', PHP_QUERY_RFC3986 );
		}

		$args = $this->arguments_for( $timeout, $access, $body, etag_of( $etag ) );

		if ( null !== $method ) {
			$args['method'] = $method;
		}

		$reply = is_fixture_gateway( $url )
			? $this->fixture_reply( $url, $args, $limit )
			: $this->direct_reply( $url, $args, $limit, $deadline, $is_public );

		if ( null === $reply || ! $this->config->is_current() ) {
			return null;
		}

		// Constraint: ADR-287 §5 — a 401 on the manifest or a representation means the key was revoked.
		if ( Contract::UNAUTHORIZED === $reply->status && Gateway_Access::Revocable === $access ) {
			try {
				update_option( $this->config->state( self::REVOKED_OPTION ), 1, false );
			} finally {
				$retired = $this->config->discard_if_retired( $this->restore( ... ) );
			}

			if ( $retired ) {
				return null;
			}
		}

		return $reply;
	}

	/**
	 * The isolated fixture uses the WordPress HTTP API so its filter can reach the Docker host.
	 *
	 * @param string              $url   Fixture URL.
	 * @param array<string,mixed> $args  HTTP arguments.
	 * @param int                 $limit Maximum body bytes.
	 */
	private function fixture_reply( string $url, array $args, int $limit ): ?Gateway_Reply {
		$args['limit_response_size'] = $limit + 1;
		$args['decompress']          = false;
		$response                    = wp_remote_request( $url, $args );

		if ( is_wp_error( $response ) ) {
			return null;
		}

		return $this->bounded_reply(
			(int) wp_remote_retrieve_response_code( $response ),
			wp_remote_retrieve_body( $response ),
			self::headers_of( $response ),
			$limit
		);
	}

	/**
	 * Fetches a bounded reply directly, pinning discovery peers and the local gateway hostname.
	 *
	 * @param string              $url       Validated URL.
	 * @param array<string,mixed> $args      HTTP arguments.
	 * @param int                 $limit     Maximum body bytes.
	 * @param float               $deadline  Monotonic deadline in nanoseconds.
	 * @param bool                $is_public Whether this is an unkeyed discovery request.
	 */
	private function direct_reply( string $url, array $args, int $limit, float $deadline, bool $is_public ): ?Gateway_Reply {
		if ( ! extension_loaded( 'curl' ) || ( new \WP_Http() )->block_request( $url ) ) {
			return null;
		}

		$is_loopback = ! $is_public && is_loopback_gateway( $url );
		$peer        = null;

		if ( $is_public ) {
			$ip = discovery_peer_of( $this->config, $url );

			if ( null === $ip ) {
				return null;
			}

			$peer = '::' . $ip . ':443';
		} elseif ( $is_loopback && 'localhost' === strtolower( wp_parse_url( $url, PHP_URL_HOST ) ) ) {
			// Keep the URL authority while dialing the numeric loopback on the same port.
			$peer = '::127.0.0.1:';
		}

		if ( null !== $peer && ! defined( 'CURLOPT_CONNECT_TO' ) ) {
			return null;
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.curl_curl_init -- WP HTTP resolves again and Requests can decompress after its byte limit.
		$curl = curl_init( $url );

		if ( false === $curl ) {
			return null;
		}

		$body          = '';
		$headers       = array();
		$header_lines  = array( 'Accept-Encoding: identity' );
		$header_length = 0;

		foreach ( $args['headers'] as $name => $value ) {
			$header_lines[] = $name . ': ' . $value;
		}

		$options = array(
			CURLOPT_PROTOCOLS      => $is_loopback ? CURLPROTO_HTTP : CURLPROTO_HTTPS,
			CURLOPT_PROXY          => '',
			CURLOPT_FOLLOWLOCATION => false,
			CURLOPT_TIMEOUT_MS     => (int) ceil( $args['timeout'] * 1000 ),
			CURLOPT_SSL_VERIFYPEER => true,
			CURLOPT_SSL_VERIFYHOST => 2,
			CURLOPT_HTTPHEADER     => $header_lines,
			CURLOPT_HEADERFUNCTION => static function ( $handle, string $line ) use ( &$headers, &$header_length ): int {
				$header_length += strlen( $line );

				if ( $header_length > self::RECEIPT_BYTES ) {
					return 0;
				}

				if ( str_starts_with( $line, 'HTTP/' ) ) {
					$headers = array();
				}

				if ( str_contains( $line, ':' ) ) {
					[ $name, $value ] = explode( ':', $line, 2 );
					$name            = strtolower( $name );
					$headers[ $name ] = isset( $headers[ $name ] ) ? $headers[ $name ] . ', ' . trim( $value ) : trim( $value );
				}

				return strlen( $line );
			},
			CURLOPT_WRITEFUNCTION  => static function ( $handle, string $chunk ) use ( &$body, $limit ): int {
				if ( strlen( $body ) + strlen( $chunk ) > $limit ) {
					return 0;
				}

				$body .= $chunk;

				return strlen( $chunk );
			},
		);

		if ( $is_public || $is_loopback ) {
			$remaining_ms = (int) floor( ( $deadline - hrtime( true ) ) / 1_000_000 );

			if ( $remaining_ms < 1 ) {
				return null;
			}

			$options[ CURLOPT_TIMEOUT_MS ] = $remaining_ms;
		}

		if ( null !== $peer ) {
			$options[ CURLOPT_CONNECT_TO ] = array( $peer );
		}

		if ( 'POST' === $args['method'] ) {
			$options[ CURLOPT_POST ]       = true;
			$options[ CURLOPT_POSTFIELDS ] = $args['body'];
		} elseif ( 'GET' !== $args['method'] ) {
			$options[ CURLOPT_CUSTOMREQUEST ] = $args['method'];

			if ( null !== $args['body'] ) {
				$options[ CURLOPT_POSTFIELDS ] = $args['body'];
			}
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.curl_curl_setopt_array -- use the pinned connection and stop receiving at the byte limit.
		if ( ! curl_setopt_array( $curl, $options ) ) {
			return null;
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.curl_curl_exec -- bounded transport.
		$complete = false !== curl_exec( $curl );
		// phpcs:ignore WordPress.WP.AlternativeFunctions.curl_curl_getinfo -- status from the same bounded transfer.
		$status = (int) curl_getinfo( $curl, CURLINFO_RESPONSE_CODE );

		// The status and Retry-After still matter when a failure body exceeds its cap.
		if ( Contract::UNAUTHORIZED === $status || Contract::TOO_MANY_REQUESTS === $status || $status >= Contract::FIRST_SERVER_ERROR ) {
			return new Gateway_Reply( $status, '', $headers );
		}

		return $complete ? $this->bounded_reply( $status, $body, $headers, $limit ) : null;
	}

	/**
	 * Discards an overlong, encoded, or incomplete body.
	 *
	 * @param int                  $status  HTTP status.
	 * @param string               $body    Received bytes.
	 * @param array<string,string> $headers Response headers.
	 * @param int                  $limit   Maximum body bytes.
	 */
	private function bounded_reply( int $status, string $body, array $headers, int $limit ): ?Gateway_Reply {
		$size     = strlen( $body );
		$encoding = strtolower( $headers['content-encoding'] ?? 'identity' );
		$length   = $headers['content-length'] ?? (string) $size;

		if ( $size > $limit || 'identity' !== $encoding || ( 200 === $status && ( ! ctype_digit( $length ) || $size !== (int) $length ) ) ) {
			return null;
		}

		return new Gateway_Reply( $status, $body, $headers );
	}

	/**
	 * The MCP server's answer to a relayed /mcp request, or null on any failure.
	 *
	 * @param string               $url     The manifest's MCP URL.
	 * @param string               $method  POST or DELETE.
	 * @param array<string,string> $headers The MCP headers of the visitor's request.
	 * @param string               $body    The visitor's JSON-RPC body.
	 */
	public function relay( string $url, string $method, array $headers, string $body ): ?Gateway_Reply {
		$url = discovery_url_of( $url );

		if ( null === $url || ! $this->config->is_current() ) {
			return null;
		}

		// Constraint: the same pinned, proxy-free and bounded transport as a public discovery file, without the edge key.
		$args = array(
			'method'      => $method,
			'timeout'     => $this->config->mcp_timeout,
			'redirection' => 0,
			'headers'     => $headers,
			'body'        => '' === $body ? null : $body,
		);

		return is_fixture_gateway( $url )
			? $this->fixture_reply( $url, $args, self::FILE_BYTES )
			: $this->direct_reply( $url, $args, self::FILE_BYTES, hrtime( true ) + $this->config->mcp_timeout * 1_000_000_000, true );
	}

	/**
	 * Whether a manifest or representation call answered 401 since the last good manifest.
	 */
	public function is_revoked(): bool {
		return (bool) get_option( $this->config->state( self::REVOKED_OPTION ), false );
	}

	/**
	 * Clears the revocation after a good manifest.
	 */
	public function restore(): void {
		delete_option( $this->config->state( self::REVOKED_OPTION ) );
	}

	/**
	 * Request arguments for wp_remote_request.
	 *
	 * @param float          $timeout Seconds.
	 * @param Gateway_Access $access  Whether the key is sent.
	 * @param string|null    $body    JSON body.
	 * @param string|null    $etag    Last ETag.
	 * @return array<string,mixed>
	 */
	private function arguments_for( float $timeout, Gateway_Access $access, ?string $body, ?string $etag ): array {
		$headers = array( Contract::HEADER_EDGE => $this->config->edge_header );

		if ( Gateway_Access::Public !== $access ) {
			$headers[ Contract::HEADER_AUTHORIZATION ] = Contract::AUTH_SCHEME . ' ' . $this->config->key;
		}

		if ( null !== $etag ) {
			$headers[ Contract::HEADER_IF_NONE_MATCH ] = $etag;
		}

		if ( null !== $body ) {
			$headers[ Contract::HEADER_CONTENT_TYPE ] = Contract::MEDIA_JSON;
		}

		return array(
			'method'      => null === $body ? 'GET' : 'POST',
			'timeout'     => $timeout,
			'redirection' => 0,
			'headers'     => $headers,
			'body'        => $body,
		);
	}

	/**
	 * Response headers by lowercased name; repeated headers are joined.
	 *
	 * @param array<string,mixed> $response wp_remote_request response.
	 * @return array<string,string>
	 */
	private static function headers_of( array $response ): array {
		$headers = wp_remote_retrieve_headers( $response );
		$headers = $headers instanceof \WpOrg\Requests\Utility\CaseInsensitiveDictionary ? $headers->getAll() : $headers;

		return array_map(
			static fn ( $value ): string => is_array( $value ) ? implode( ', ', $value ) : (string) $value,
			array_change_key_case( $headers )
		);
	}
}
