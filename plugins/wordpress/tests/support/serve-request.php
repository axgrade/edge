<?php
/**
 * One request through WordPress's template loader steps, in its own process because a replacement ends the request.
 *
 * Usage: php serve-request.php <method> <path> <WordPress status>. Prints the body, then status and Content-Type.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

require_once __DIR__ . '/../bootstrap.php';

[ , $method, $path, $origin_status ] = $argv;

ob_start();

$request = new class( 'request' ) extends Edge_Test_Case {

	public function arrive( string $method, string $path ): void {
		$this->setUp();
		$this->route_origin_request( $path, $method );
	}
};

$request->arrive( $method, $path );

\WP_Fake::$is_404   = '404' === $origin_status;
\WP_Fake::$singular = ! \WP_Fake::$is_404;
\WP_Fake::$queried  = \WP_Fake::$is_404 ? null : new \WP_Post( 7 );
\WP_Fake::$posts    = array( 'https://site.test/docs/guide' => new \WP_Post( 7 ) );
\WP_Fake::$headers  = array( 'content-type' => array( 'text/html; charset=utf-8' ) );
http_response_code( (int) $origin_status );

register_shutdown_function(
	static function (): void {
		echo esc_html( "\n" . http_response_code() . ' ' . \WP_Fake::$headers['content-type'][0] );
	}
);

do_action( 'template_redirect' );

if ( 'HEAD' === $method && apply_filters( 'exit_on_http_head', true ) ) {
	exit;
}

apply_filters( 'template_include', 'theme.php' );
echo 'theme body';
