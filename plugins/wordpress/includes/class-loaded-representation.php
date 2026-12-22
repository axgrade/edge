<?php
/**
 * What the representation loader found.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * The markdown, or why there is none.
 */
final class Loaded_Representation {

	/**
	 * Result fields.
	 *
	 * @param string|null $markdown             Markdown, or null when the gateway cannot provide it.
	 * @param bool        $is_manifest_outdated Whether the gateway already serves another generation of this installation.
	 */
	public function __construct(
		public readonly ?string $markdown = null,
		public readonly bool $is_manifest_outdated = false,
	) {}
}
