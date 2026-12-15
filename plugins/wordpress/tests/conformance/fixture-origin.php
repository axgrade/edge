<?php
/**
 * Conformance fixture only, never shipped: stands in for "the rest of WordPress".
 *
 * Relays the suite origin's response through the same final-response filter as a site integration.
 *
 * @package AxGrade\Edge\Tests
 */

if ( ! defined( 'AXGRADE_EDGE_FIXTURE_ORIGIN' ) ) {
	return;
}

// The public site URL is loopback on the host. Cron runs in its own request through Docker's Caddy service.
add_filter(
	'cron_request',
	static function ( array $request ): array {
		$request['url'] = 'http://caddy/wp-cron.php?doing_wp_cron=' . $request['key'];

		return $request;
	}
);

// The suite advertises a loopback gateway URL. Containers reach its listener through the Docker host.
add_filter(
	'pre_http_request',
	static function ( $answer, array $args, string $url ) {
		$host     = '127.0.0.1:' . wp_parse_url( 'http://' . AXGRADE_EDGE_FIXTURE_GATEWAY, PHP_URL_PORT );
		$loopback = 'http://' . $host;

		if ( ! str_starts_with( $url, $loopback . '/' ) ) {
			return $answer;
		}

		// The fake gateway uses Host to build the public file URLs and their manifest's ETag.
		$args['headers']['Host'] = $host;

		return wp_remote_request( 'http://' . AXGRADE_EDGE_FIXTURE_GATEWAY . substr( $url, strlen( $loopback ) ), $args );
	},
	10,
	3
);

// The suite origin has only public HTML pages, and these twins have no route of their own.
add_filter(
	'axgrade_edge_public_path',
	static fn ( bool $attested, string $canonical, string $requested ): bool =>
		$canonical === $requested || in_array( $requested, array( '/docs/twin.md', '/pricing.md' ), true ),
	10,
	3
);
add_filter( 'axgrade_edge_origin_404', static fn (): bool => 404 === http_response_code() );

add_action(
	'parse_request',
	static function (): void {
		$method = $_SERVER['REQUEST_METHOD'];

		if ( 'POST' === $method && '/_axgrade/test/refresh-manifest' === $_SERVER['REQUEST_URI'] ) {
			do_action( \AxGrade\Edge\Manifest_Store::CRON_HOOK );
			status_header( 204 );
			exit;
		}

		$headers = array();

		foreach ( getallheaders() as $name => $value ) {
			if ( ! in_array( strtolower( $name ), array( 'host', 'content-length', 'connection', 'x-forwarded-host', 'x-forwarded-proto' ), true ) ) {
				$headers[] = $name . ': ' . $value;
			}
		}

		$status   = 0;
		$replaced = false;
		$curl     = curl_init( AXGRADE_EDGE_FIXTURE_ORIGIN . $_SERVER['REQUEST_URI'] );

		curl_setopt_array(
			$curl,
			array(
				CURLOPT_CUSTOMREQUEST  => $method,
				CURLOPT_NOBODY         => 'HEAD' === $method,
				CURLOPT_HTTPHEADER     => $headers,
				CURLOPT_FOLLOWLOCATION => false,
				CURLOPT_HEADERFUNCTION => static function ( $handle, string $line ) use ( &$status, &$replaced ): int {
					if ( preg_match( '#^HTTP/\S+ (\d{3})#', $line, $match ) ) {
						$status = (int) $match[1];

						if ( $status >= 200 ) {
							header_remove();
							http_response_code( $status );
						}
					} elseif ( $status >= 200 ) {
						if ( '' === trim( $line ) ) {
							http_response_code( $status );
							$replaced = apply_filters( 'axgrade_edge_before_origin_response', false );
						} elseif ( ! preg_match( '#^(transfer-encoding|content-length|connection|date|keep-alive):#i', $line ) ) {
							header( trim( $line ), false );
						}
					}

					return strlen( $line );
				},
				CURLOPT_WRITEFUNCTION  => static function ( $handle, string $chunk ) use ( &$replaced ): int {
					if ( $replaced ) {
						return 0;
					}

					echo $chunk;

					return strlen( $chunk );
				},
			)
		);

		if ( ! in_array( $method, array( 'GET', 'HEAD' ), true ) ) {
			curl_setopt( $curl, CURLOPT_POSTFIELDS, file_get_contents( 'php://input' ) );
		}

		curl_exec( $curl );
		exit;
	},
	PHP_INT_MAX
);
