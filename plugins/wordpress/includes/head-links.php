<?php
/**
 * The <link> tags that announce the agent version of a page inside its <head>.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * The page's markdown twin, then the discovery files of Contract::HEAD_LINKS the manifest serves; none without a twin.
 *
 * @param Manifest    $manifest Usable manifest.
 * @param string|null $twin     Announced markdown twin of the page, null when the page has none.
 * @return array<int, array{rel:string,type:string,href:string}>
 */
function head_links_of( Manifest $manifest, ?string $twin ): array {
	if ( null === $twin ) {
		return array();
	}

	$head = array(
		array(
			'rel'  => 'alternate',
			'type' => Contract::MEDIA_MARKDOWN,
			'href' => $twin,
		),
	);

	foreach ( Contract::HEAD_LINKS as $path => $rel ) {
		$file = $manifest->file_at( $path );

		if ( null !== $file ) {
			$head[] = array(
				'rel'  => $rel,
				'type' => $file->content_type,
				'href' => $path,
			);
		}
	}

	return $head;
}

/**
 * One <link> per head link, its attributes escaped.
 *
 * @param array<int, array{rel:string,type:string,href:string}> $head Head links.
 */
function head_html_of( array $head ): string {
	$html = '';

	foreach ( $head as $link ) {
		$html .= sprintf( '<link rel="%s" type="%s" href="%s" />', esc_attr( $link['rel'] ), esc_attr( $link['type'] ), esc_attr( $link['href'] ) ) . "\n";
	}

	return $html;
}

/**
 * Prints the head links once, on the theme's wp_head, unless the response forbids changes to its body.
 *
 * @param array<int, array{rel:string,type:string,href:string}> $head Head links.
 */
function print_head_links_on_wp_head( array $head ): void {
	$is_printed = false;

	add_action(
		'wp_head',
		static function () use ( $head, &$is_printed ): void {
			// Constraint: no double injection when a theme calls wp_head twice; RFC 9111 no-transform keeps the page as it is.
			if ( $is_printed || has_no_transform() ) {
				return;
			}

			$is_printed = true;
			echo head_html_of( $head ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- head_html_of escapes every attribute.
		},
		1
	);
}

/**
 * Whether the response's prepared Cache-Control forbids any change to its body.
 */
function has_no_transform(): bool {
	return array() !== array_filter(
		headers_list(),
		static fn ( string $header ): bool => 1 === preg_match( '#^cache-control:.*\bno-transform\b#i', $header )
	);
}
