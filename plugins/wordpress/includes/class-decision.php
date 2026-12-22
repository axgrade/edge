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
	 * @param string[]            $links      RFC 8288 Link values, for Alternate.
	 * @param Manifest|null       $manifest   Manifest with the MCP URL, for Mcp.
	 * @param bool                $is_home    Whether the file answers the home asked for markdown.
	 * @param array               $head       <link> tags for the page's <head>, for Alternate.
	 * @param string              $vary       Vary of the html, for Alternate.
	 * @param bool                $is_manifest_outdated Whether a newer manifest may answer this request, for PassThrough.
	 */
	private function __construct(
		public readonly Decision_Kind $kind,
		public readonly ?Visit $visit = null,
		public readonly ?Edge_Response $response = null,
		public readonly string $html_path = '',
		public readonly ?Discovery_File $file = null,
		public readonly string $generation = '',
		public readonly array $links = array(),
		public readonly ?Manifest $manifest = null,
		public readonly bool $is_home = false,
		public readonly array $head = array(),
		public readonly string $vary = Contract::VARY_VALUE,
		public readonly bool $is_manifest_outdated = false,
	) {}

	/**
	 * WordPress answers as if the plugin were not installed.
	 *
	 * @param Visit|null $visit                Agent visit to count, if any.
	 * @param bool       $is_manifest_outdated Whether the gateway already serves another generation.
	 */
	public static function pass_through( ?Visit $visit = null, bool $is_manifest_outdated = false ): self {
		return new self( Decision_Kind::PassThrough, $visit, is_manifest_outdated: $is_manifest_outdated );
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
	 * @param string     $html_path Approved HTML path, or empty for a home that only links its discovery files.
	 * @param Visit|null $visit     Agent visit to count, if any.
	 * @param string[]   $links     The home's Link values to the discovery files the manifest serves.
	 * @param array      $head      <link> tags announcing the agent version in the page's <head>.
	 * @param string     $vary      Vary of the html: Accept, plus User-Agent while the manifest opts a class in.
	 */
	public static function alternate( string $html_path, ?Visit $visit = null, array $links = array(), array $head = array(), string $vary = Contract::VARY_VALUE ): self {
		return new self( Decision_Kind::Alternate, $visit, null, $html_path, links: $links, head: $head, vary: $vary );
	}

	/**
	 * WordPress answers first; the file replaces only its 404.
	 *
	 * @param Discovery_File $file       Manifest entry for the request path.
	 * @param Manifest       $manifest   Manifest that listed it.
	 * @param bool           $is_home    Whether the file answers the home asked for markdown.
	 */
	public static function file( Discovery_File $file, Manifest $manifest, bool $is_home = false ): self {
		return new self( Decision_Kind::File, null, null, '', $file, $manifest->generation_id, manifest: $manifest, is_home: $is_home );
	}

	/**
	 * Relay /mcp to the manifest's MCP server once WordPress has answered 404.
	 *
	 * @param Manifest $manifest Manifest with an MCP URL.
	 */
	public static function mcp( Manifest $manifest ): self {
		return new self( Decision_Kind::Mcp, manifest: $manifest );
	}
}
