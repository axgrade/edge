<?php
/**
 * Captures the PHP runtime calls that CLI SAPI cannot observe as HTTP.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge;

function curl_init( string $url ): string {
	return $url;
}

function curl_setopt_array( string $url, array $options ): bool {
	\WP_Fake::$curl_options[ $url ] = $options;

	return true;
}

function curl_exec( string $url ): bool {
	$options = \WP_Fake::$curl_options[ $url ];
	$write   = $options[ CURLOPT_WRITEFUNCTION ];
	$body    = \WP_Fake::$curl_body;

	return strlen( $body ) === $write( $url, $body );
}

function curl_getinfo( string $url, int $option ): int {
	return isset( \WP_Fake::$curl_options[ $url ] ) && CURLINFO_RESPONSE_CODE === $option ? 200 : 0;
}

function gethostbynamel( string $hostname ): array|false {
	\WP_Fake::$lookups[] = $hostname;

	return \WP_Fake::$dns[ $hostname ] ?? false;
}

function headers_sent(): bool {
	return \WP_Fake::$headers_sent;
}

function headers_list(): array {
	$lines = array();

	foreach ( \WP_Fake::$headers as $name => $values ) {
		foreach ( $values as $value ) {
			$lines[] = $name . ': ' . $value;
		}
	}

	return $lines;
}

function header_remove( string $name ): void {
	unset( \WP_Fake::$headers[ strtolower( $name ) ] );
}

function header( string $line, bool $replace = true, int $status = 0 ): void {
	if ( str_starts_with( $line, 'HTTP/' ) ) {
		\WP_Fake::$status_line = $line;
		http_response_code( (int) explode( ' ', $line, 3 )[1] );

		return;
	}

	if ( 0 !== $status ) {
		http_response_code( $status );
	}

	[ $name, $value ] = explode( ': ', $line, 2 );
	$name             = strtolower( $name );

	if ( $replace ) {
		\WP_Fake::$headers[ $name ] = array();
	}

	\WP_Fake::$headers[ $name ][] = $value;
}
