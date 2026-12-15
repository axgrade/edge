<?php
/**
 * What the plugin does with a request.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Pass through to WordPress, answer, add the Link alternate to WordPress's answer, or serve a file WordPress lacks.
 */
final class Decision {

	/**
	 * Decision fields.
	 *
	 * @param Decision_Kind       $kind      Kind.
	 * @param Visit|null          $visit     Agent visit to count, if any.
	 * @param Edge_Response|null  $response  Response to send, for Respond.
	 * @param string              $html_path Approved HTML path, for Alternate.
	 * @param Discovery_File|null $file      Manifest entry, for File.
	 * @param string              $generation Generation of the manifest that listed the file.
	 */
	private function __construct(
		public readonly Decision_Kind $kind,
		public readonly ?Visit $visit = null,
		public readonly ?Edge_Response $response = null,
		public readonly string $html_path = '',
		public readonly ?Discovery_File $file = null,
		public readonly string $generation = '',
	) {}

	/**
	 * WordPress answers as if the plugin were not installed.
	 *
	 * @param Visit|null $visit Agent visit to count, if any.
	 */
	public static function pass_through( ?Visit $visit = null ): self {
		return new self( Decision_Kind::PassThrough, $visit );
	}

	/**
	 * The plugin answers.
	 *
	 * @param Edge_Response $response Response.
	 * @param Visit|null    $visit    Agent visit to count, if any.
	 */
	public static function respond( Edge_Response $response, ?Visit $visit = null ): self {
		return new self( Decision_Kind::Respond, $visit, $response );
	}

	/**
	 * WordPress answers; an HTML 2xx gets the Link alternate.
	 *
	 * @param string     $html_path Approved HTML path.
	 * @param Visit|null $visit     Agent visit to count, if any.
	 */
	public static function alternate( string $html_path, ?Visit $visit = null ): self {
		return new self( Decision_Kind::Alternate, $visit, null, $html_path );
	}

	/**
	 * WordPress answers first; the file replaces only its 404.
	 *
	 * @param Discovery_File $file       Manifest entry for the request path.
	 * @param string         $generation Generation of the manifest that listed it.
	 */
	public static function file( Discovery_File $file, string $generation ): self {
		return new self( Decision_Kind::File, null, null, '', $file, $generation );
	}
}
