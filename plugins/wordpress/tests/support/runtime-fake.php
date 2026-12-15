<?php
/**
 * Captures the PHP runtime calls that CLI SAPI cannot observe as HTTP.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge;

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

function header( string $line, bool $replace = true ): void {
	[ $name, $value ] = explode( ': ', $line, 2 );
	$name             = strtolower( $name );

	if ( $replace ) {
		\WP_Fake::$headers[ $name ] = array();
	}

	\WP_Fake::$headers[ $name ][] = $value;
}
