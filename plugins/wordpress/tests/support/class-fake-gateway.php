<?php
/**
 * Gateway and public file host double answering through the WP_Fake HTTP hook.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

final class Fake_Gateway {

	const URL          = 'http://127.0.0.1:4802';
	const FILES_URL    = self::URL . '/public-files';
	const MCP_ROUTE    = '/mcp/shop';
	const MCP_EVENT    = "event: message\ndata: {}\n\n";
	const KEY          = 'axge_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa_dGVzdC1rZXk';
	const INSTALLATION = 'installation-a';
	const GENERATION   = 'generation-1';
	const ETAG         = '"manifest-v1"';

	const DIRECTORY_VERSION = '7';

	private ?Gateway_Fault $fault = null;

	private array $manifest_changes = array();

	private array $files = array();

	private array $receipt = array(
		'accepted'       => 1,
		'quotaExhausted' => false,
		'renewsAt'       => null,
	);

	public function __construct() {
		\WP_Fake::$http = fn ( string $url, array $args ) => $this->answer( $url, $args );
	}

	public function fail( Gateway_Fault $fault ): void {
		$this->fault = $fault;
	}

	public function recover(): void {
		$this->fault = null;
	}

	public function serve_manifest( array $changes ): void {
		$this->manifest_changes = $changes;
	}

	public function serve_file( string $url, string $body ): void {
		$this->files[ $url ] = $body;
	}

	public function serve_receipt( array $changes ): void {
		$this->receipt = array_merge( $this->receipt, $changes );
	}

	public static function manifest( array $changes = array() ): array {
		return array_merge(
			array(
				'contractVersion'          => 'edge-manifest/1',
				'installationId'           => self::INSTALLATION,
				'generationId'             => self::GENERATION,
				'approvedPrefixes'         => array( '/docs' ),
				'pathHashes'               => array( hash( 'sha256', '/pricing' ) ),
				'ttlSeconds'               => 60,
				'staleWindowSeconds'       => 30,
				'classifiedAgentOptIn'     => array(),
				'operatorDirectoryVersion' => 'directory-1',
				'mcpUrl'                   => 'https://mcp.test/mcp/shop',
				'files'                    => array(
					array(
						'path'        => '/llms.txt',
						'url'         => self::FILES_URL . '/shop/llms.txt',
						'contentType' => 'text/plain; charset=utf-8',
					),
					array(
						'path'        => '/.well-known/ucp',
						'url'         => self::FILES_URL . '/shop/ucp',
						'contentType' => 'application/json',
					),
				),
				'stepAside'                => array(
					'quotaExhausted' => false,
					'renewsAt'       => null,
				),
			),
			$changes
		);
	}

	/**
	 * The backend's operator directory: OpenAI and Anthropic agents, a disabled operator and malformed entries.
	 */
	public static function directory( array $changes = array() ): array {
		$agent = static fn ( string $name, string $agent_class ): array => array(
			'name'              => $name,
			'agentClass'        => $agent_class,
			'userAgentPatterns' => array( $name ),
			'ipRangesSourceUrl' => null,
			'ipRanges'          => array(),
		);

		return array_merge(
			array(
				'version'           => (int) self::DIRECTORY_VERSION,
				'contentHash'       => str_repeat( 'a', 64 ),
				'operators'         => array(
					array(
						'operatorKey'   => 'openai',
						'signatureKeys' => array(),
						'agents'        => array(
							$agent( 'GPTBot', 'training_crawler' ),
							$agent( 'OAI-SearchBot', 'search_crawler' ),
							$agent( 'ChatGPT-Agent', 'agent_browser' ),
							$agent( 'Unknown-Class-Bot', 'robot' ),
						),
					),
					array(
						'operatorKey'   => 'anthropic',
						'signatureKeys' => array(),
						'agents'        => array( $agent( 'ClaudeBot', 'training_crawler' ) ),
					),
					array(
						'operatorKey'   => 'blocked',
						'signatureKeys' => array(),
						'agents'        => array( $agent( 'BlockedBot', 'search_crawler' ) ),
					),
					array(
						'operatorKey' => 'not a token!',
						'agents'      => array( $agent( 'BadKeyBot', 'search_crawler' ) ),
					),
				),
				'disabledOperators' => array( 'blocked' ),
			),
			$changes
		);
	}

	public static function markdown_of( string $path, string $generation = self::GENERATION ): string {
		return '# ' . hash( 'sha256', $path ) . "\n\n{$generation}\n";
	}

	public static function file_of( string $url ): string {
		return 'file ' . $url;
	}

	/**
	 * Paths called, in order.
	 *
	 * @return string[]
	 */
	public function routes(): array {
		return array_map( static fn ( array $request ): string => (string) parse_url( $request[0], PHP_URL_PATH ), \WP_Fake::$requests );
	}

	/**
	 * Bodies of the telemetry batches posted, decoded.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public function batches(): array {
		$posts = array_filter( \WP_Fake::$requests, static fn ( array $request ): bool => str_ends_with( $request[0], '/v1/edge/agent-visits' ) );

		return array_map( static fn ( array $request ): array => json_decode( $request[1]['body'], true ), array_values( $posts ) );
	}

	private function answer( string $url, array $args ): array|\WP_Error {
		$route = (string) parse_url( $url, PHP_URL_PATH );

		return match ( true ) {
			Gateway_Fault::Down === $this->fault => new \WP_Error( 'http_request_failed', 'timed out' ),
			Gateway_Fault::Revoked === $this->fault => self::reply( 401, 'revoked' ),
			Gateway_Fault::ServerError === $this->fault => self::reply( 500, 'failure' ),
			Gateway_Fault::RateLimited === $this->fault => self::reply( 429, 'slow down', array( 'Retry-After' => '120' ) ),
			Gateway_Fault::BadRequest === $this->fault => self::reply( 400, 'invalid' ),
			Gateway_Fault::Garbage === $this->fault => self::reply( 200, "{\"contractVersion\": \x00" ),
			str_starts_with( $url, self::FILES_URL ) => self::reply( 200, $this->files[ $url ] ?? self::file_of( $url ) ),
			'/v1/edge/manifest' === $route => $this->manifest_reply( $args ),
			str_starts_with( $route, '/v1/edge/representations/' ) => $this->owned_reply( substr( $route, strlen( '/v1/edge/representations/' ) ) ),
			str_starts_with( $route, '/v1/edge/probe/' ) => self::reply( 200, 'probe received' ),
			'/v1/edge/agent-visits' === $route => self::reply( 202, json_encode( $this->receipt ) ),
			'/v1/edge/mcp-origin' === $route, '/v1/edge/discovery-origin' === $route => self::reply( 204, '' ),
			self::MCP_ROUTE === $route => self::reply(
				200,
				self::MCP_EVENT,
				array(
					'Content-Type'   => 'text/event-stream',
					'Mcp-Session-Id' => 'session-1',
					'Set-Cookie'     => 'mcp=upstream',
				)
			),
			'/v1/edge/operator-directory/' . self::DIRECTORY_VERSION === $route => self::reply( 200, json_encode( self::directory() ) ),
			default => self::reply( 404, 'not found' ),
		};
	}

	private function manifest_reply( array $args ): array {
		if ( Gateway_Fault::ManifestUnavailable === $this->fault ) {
			return self::reply( 503, 'unavailable' );
		}

		if ( Gateway_Fault::NotModified === $this->fault && self::ETAG === ( $args['headers']['If-None-Match'] ?? null ) ) {
			return self::reply( 304, '', array( 'ETag' => self::ETAG ) );
		}

		return self::reply( 200, json_encode( self::manifest( $this->manifest_changes ) ), array( 'ETag' => self::ETAG ) );
	}

	private function owned_reply( string $path_hash ): array {
		$installation = Gateway_Fault::ForeignTenant === $this->fault ? 'installation-foreign' : self::INSTALLATION;
		$generation   = Gateway_Fault::ForeignGeneration === $this->fault ? 'generation-foreign' : $this->generation();

		return self::reply(
			200,
			"# {$path_hash}\n\n{$this->generation()}\n",
			array(
				'X-AxGrade-Installation' => $installation,
				'x-axgrade-generation'   => $generation,
			)
		);
	}

	private function generation(): string {
		return $this->manifest_changes['generationId'] ?? self::GENERATION;
	}

	private static function reply( int $status, string $body, array $headers = array() ): array {
		return array(
			'response' => array( 'code' => $status ),
			'body'     => $body,
			'headers'  => $headers,
		);
	}
}
