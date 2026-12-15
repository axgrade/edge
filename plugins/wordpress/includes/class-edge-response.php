<?php
/**
 * A response the plugin sends itself.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Status, headers and body; HEAD sends no body.
 */
final class Edge_Response {

	/**
	 * Response fields.
	 *
	 * @param array<string,string> $headers Headers.
	 * @param string               $body    Body, empty for HEAD.
	 */
	public function __construct(
		public readonly array $headers,
		public readonly string $body,
	) {}

	/**
	 * Markdown representation with the exact ADR-133 headers.
	 *
	 * @param Edge_Request $request    Visitor request.
	 * @param string       $markdown   Representation.
	 * @param string       $generation Generation id.
	 * @param string       $html_path  HTML path the representation stands for.
	 */
	public static function markdown( Edge_Request $request, string $markdown, string $generation, string $html_path ): self {
		$canonical = ( is_ssl() ? 'https://' : 'http://' ) . $request->host . $html_path;

		return new self(
			array(
				Contract::HEADER_CONTENT_TYPE  => Contract::MARKDOWN_CONTENT_TYPE,
				Contract::HEADER_CACHE_CONTROL => Contract::MARKDOWN_CACHE_CONTROL,
				Contract::HEADER_VARY          => Contract::VARY_VALUE,
				Contract::HEADER_LINK          => '<' . $canonical . '>; rel="canonical"',
				Contract::HEADER_GENERATION    => $generation,
			),
			self::body_for( $request, $markdown )
		);
	}

	/**
	 * Body for the request method.
	 *
	 * @param Edge_Request $request Visitor request.
	 * @param string       $body    Full body.
	 */
	public static function body_for( Edge_Request $request, string $body ): string {
		return 'HEAD' === $request->method ? '' : $body;
	}

	/**
	 * Body bytes sent, for telemetry.
	 */
	public function bytes(): int {
		return strlen( $this->body );
	}
}
