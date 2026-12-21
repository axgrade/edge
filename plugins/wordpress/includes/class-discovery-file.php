<?php
/**
 * One entry of manifest.files.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * A file served at `path` on the site; the backend builds `url` from its own public base.
 */
final class Discovery_File {

	/**
	 * Entry fields.
	 *
	 * @param string $path         Path on the customer host.
	 * @param string $url          Absolute public URL of the body, fetched without the key.
	 * @param string $content_type Content-Type to serve.
	 */
	public function __construct(
		public readonly string $path,
		public readonly string $url,
		public readonly string $content_type,
	) {}

	/**
	 * Reads one decoded entry; null when it is malformed.
	 *
	 * @param mixed $entry Decoded JSON entry.
	 */
	public static function of( mixed $entry ): ?self {
		$fields = fields_of( $entry );
		$path   = text_of( $fields['path'] ?? null );

		$values = complete_of(
			array(
				'path'         => $path,
				'url'          => discovery_url_of( $fields['url'] ?? null ),
				'content_type' => discovery_type_of( $fields['contentType'] ?? null, $path ?? '' ),
			)
		);

		if ( null === $values || ! str_starts_with( $values['path'], '/' )
			|| str_starts_with( $values['path'], '//' ) || preg_match( '/[\x00-\x20\x7f?#]/', $values['path'] ) ) {
			return null;
		}

		return new self( ...$values );
	}
}
