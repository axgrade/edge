<?php
/**
 * An HTTP answer from the gateway or a public file URL.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Status, body and headers (names lowercased).
 */
final class Gateway_Reply {

	/**
	 * Answer fields.
	 *
	 * @param int                  $status  HTTP status.
	 * @param string               $body    Body.
	 * @param array<string,string> $headers Headers by lowercased name.
	 */
	public function __construct(
		public readonly int $status,
		public readonly string $body,
		private readonly array $headers = array(),
	) {}

	/**
	 * Whether this is an answer at all (ADR-287 §5): only a 2xx or a 304; anything else means pass-through.
	 */
	public function is_ok(): bool {
		return ( $this->status >= 200 && $this->status < 300 ) || Contract::NOT_MODIFIED === $this->status;
	}

	/**
	 * Header value, empty when absent.
	 *
	 * @param string $name Header name, any case.
	 */
	public function header( string $name ): string {
		return $this->headers[ strtolower( $name ) ] ?? '';
	}
}
