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
	 * @param string               $body    Body, empty for HEAD and 304.
	 * @param int                  $status  HTTP status.
	 */
	public function __construct(
		public readonly array $headers,
		public readonly string $body,
		public readonly int $status = Contract::OK,
	) {}

	/**
	 * Markdown representation with the exact ADR-133 headers.
	 *
	 * @param Edge_Request $request    Visitor request.
	 * @param string       $markdown   Representation.
	 * @param string       $generation Generation id.
	 * @param Negotiation  $negotiation Path, Vary and type of the representation.
	 */
	public static function markdown( Edge_Request $request, string $markdown, string $generation, Negotiation $negotiation ): self {
		$html_path = $negotiation->html_path;

		$canonical = ( is_ssl() ? 'https://' : 'http://' ) . $request->host . $html_path;

		$etag = '"' . $generation . '"';

		// Constraint: RFC 9110 §13.1.2 — If-None-Match uses weak comparison; `*` matches any current representation.
		$tags      = array_map(
			static fn ( string $tag ): string => str_starts_with( trim( $tag ), Contract::WEAK_ETAG_PREFIX ) ? substr( trim( $tag ), strlen( Contract::WEAK_ETAG_PREFIX ) ) : trim( $tag ),
			explode( Contract::ETAG_LIST_SEPARATOR, $request->if_none_match )
		);
		$unchanged = in_array( Contract::ANY_ETAG, $tags, true ) || in_array( $etag, $tags, true );

		return new self(
			array(
				Contract::HEADER_ETAG          => $etag,
				Contract::HEADER_CONTENT_TYPE  => $negotiation->content_type,
				Contract::HEADER_CACHE_CONTROL => Contract::MARKDOWN_CACHE_CONTROL,
				Contract::HEADER_VARY          => $negotiation->vary,
				Contract::HEADER_LINK          => '<' . $canonical . '>; rel="canonical"',
				Contract::HEADER_GENERATION    => $generation,
			),
			$unchanged ? '' : self::body_for( $request, $markdown ),
			$unchanged ? Contract::NOT_MODIFIED : Contract::OK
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
