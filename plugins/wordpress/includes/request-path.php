<?php
/**
 * Pure helpers over request paths.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * HTML path a request names, and whether it asked for the .md twin.
 *
 * @param string $request_path URL path.
 * @return array{0:string,1:bool} HTML path and the twin flag.
 */
function request_path_of( string $request_path ): array {
	$path = rtrim( $request_path, '/' );
	$path = '' === $path ? Contract::ROOT_PATH : $path;

	if ( Contract::ROOT_TWIN === $path ) {
		return array( Contract::ROOT_PATH, true );
	}

	$suffix    = Contract::MARKDOWN_SUFFIX;
	$is_twin   = str_ends_with( $path, $suffix ) && strlen( $path ) > strlen( $suffix ) + 1;
	$html_path = $is_twin ? substr( $path, 0, -strlen( $suffix ) ) : $path;

	return array( $html_path, $is_twin );
}

/**
 * The .md twin of an HTML path.
 *
 * @param string $html_path HTML path.
 */
function markdown_twin_of( string $html_path ): string {
	return Contract::ROOT_PATH === $html_path ? Contract::ROOT_TWIN : $html_path . Contract::MARKDOWN_SUFFIX;
}

/**
 * Hex SHA-256 of a normalised path, as the manifest lists it.
 *
 * @param string $path HTML path.
 */
function hash_path( string $path ): string {
	return hash( Contract::PATH_HASH_ALGO, $path );
}

/**
 * Whether a path is the prefix itself or below it, by whole segments.
 *
 * @param string $path   HTML path.
 * @param string $prefix Approved prefix.
 */
function is_under_prefix( string $path, string $prefix ): bool {
	$boundary = str_ends_with( $prefix, '/' ) ? $prefix : $prefix . '/';

	// Constraint: prefixes match whole segments, so `/docs` never approves `/docs-private`.
	return $path === $prefix || str_starts_with( $path, $boundary );
}

/**
 * The agent.visit path template: per segment, digits become :n and a UUID or 16+ hex characters :id; at most 512 characters.
 *
 * @param string $html_path Normalised path, without query or trailing slash.
 */
function path_template_of( string $html_path ): string {
	$segment_template = static function ( string $segment ): string {
		if ( 1 === preg_match( Contract::PATH_DIGITS, $segment ) ) {
			return Contract::PATH_TEMPLATE_NUMBER;
		}

		return 1 === preg_match( Contract::PATH_IDENTIFIER, $segment ) ? Contract::PATH_TEMPLATE_ID : $segment;
	};

	return substr( implode( '/', array_map( $segment_template, explode( '/', $html_path ) ) ), 0, Contract::PATH_TEMPLATE_MAX );
}
