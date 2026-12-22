<?php
/**
 * MCP on the customer origin: /mcp relayed to the manifest's MCP server only where WordPress has none.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;
use AxGrade\Edge\Edge_Request;
use AxGrade\Edge\Gateway_Client;
use AxGrade\Edge\Key_Vault;
use AxGrade\Edge\Manifest;
use AxGrade\Edge\Manifest_Store;
use AxGrade\Edge\Mcp_Origin_Reporter;
use AxGrade\Edge\Mcp_Relay;
use AxGrade\Edge\Plugin;

final class McpTest extends Edge_Test_Case {

	const MCP_URL      = Fake_Gateway::URL . Fake_Gateway::MCP_ROUTE;
	const INITIALIZE   = '{"jsonrpc":"2.0","id":1,"method":"initialize"}';
	const AGENT_BEARER = 'Bearer agent-token';

	protected function setUp(): void {
		parent::setUp();
		$this->serve_manifest( array( 'mcpUrl' => self::MCP_URL ) );
	}

	private static function mcp_request( string $method = 'POST', string $path = '/mcp' ): Edge_Request {
		return new Edge_Request( $method, self::HOST, $path, 'application/json, text/event-stream', self::VISITOR_AGENT );
	}

	private function relay(): Mcp_Relay {
		return new Mcp_Relay( new Gateway_Client( $this->config() ) );
	}

	private function manifest(): Manifest {
		$manifest = $this->store()->read();

		$this->assertNotNull( $manifest );
		\WP_Fake::$requests = array();

		return $manifest;
	}

	private static function server( array $extra = array() ): array {
		return array_merge(
			array(
				'HTTP_ACCEPT'               => 'application/json, text/event-stream',
				'CONTENT_TYPE'              => 'application/json',
				'HTTP_MCP_SESSION_ID'       => 'session-1',
				'HTTP_MCP_PROTOCOL_VERSION' => '2025-06-18',
				'HTTP_USER_AGENT'           => 'Claude-User/1.0',
				'HTTP_COOKIE'               => 'wordpress_logged_in=secret',
				'HTTP_X_FORWARDED_FOR'      => '203.0.113.9',
			),
			$extra
		);
	}

	public function test_defers_post_get_and_delete_on_exactly_mcp_to_wordpress_first(): void {
		foreach ( array( 'POST', 'GET', 'DELETE' ) as $method ) {
			$this->assertSame( Decision_Kind::Mcp, $this->send( self::mcp_request( $method ) )->kind );
		}
	}

	public function test_never_relays_another_path(): void {
		foreach ( array( '/mcp/', '/mcp/extra', '/mcpx', '/api/mcp' ) as $path ) {
			$this->assertSame( Decision_Kind::PassThrough, $this->send( self::mcp_request( 'POST', $path ) )->kind );
		}
	}

	public function test_passes_mcp_through_without_an_mcp_server_in_the_manifest(): void {
		$this->serve_manifest( array( 'mcpUrl' => null ) );

		$this->assertSame( Decision_Kind::PassThrough, $this->send( self::mcp_request() )->kind );
	}

	public function test_relays_the_body_and_the_mcp_headers_only_and_keeps_a_bearer(): void {
		$response = $this->relay()->answer( self::mcp_request(), $this->manifest(), self::server( array( 'HTTP_AUTHORIZATION' => self::AGENT_BEARER ) ), self::INITIALIZE );

		[ $url, $args ] = \WP_Fake::$requests[0];

		$this->assertSame( self::MCP_URL, $url );
		$this->assertSame( 'POST', $args['method'] );
		$this->assertSame( self::INITIALIZE, $args['body'] );
		$this->assertSame(
			array(
				'Accept'               => 'application/json, text/event-stream',
				'Content-Type'         => 'application/json',
				'Mcp-Protocol-Version' => '2025-06-18',
				'Mcp-Session-Id'       => 'session-1',
				'User-Agent'           => 'Claude-User/1.0',
				'Authorization'        => self::AGENT_BEARER,
			),
			$args['headers']
		);
		$this->assertSame( 200, $response->status );
		$this->assertSame( Fake_Gateway::MCP_EVENT, $response->body );
		$this->assertSame(
			array(
				'content-type'           => 'text/event-stream',
				'mcp-session-id'         => 'session-1',
				'X-Content-Type-Options' => 'nosniff',
				'x-axgrade-installation' => Fake_Gateway::INSTALLATION,
			),
			$response->headers
		);
	}

	public function test_never_sends_the_sites_basic_credentials(): void {
		$this->relay()->answer( self::mcp_request(), $this->manifest(), self::server( array( 'HTTP_AUTHORIZATION' => 'Basic c2l0ZTpzZWNyZXQ=' ) ), self::INITIALIZE );

		$this->assertArrayNotHasKey( 'Authorization', \WP_Fake::$requests[0][1]['headers'] );
	}

	public function test_answers_get_with_405_since_php_offers_no_event_stream(): void {
		$response = $this->relay()->answer( self::mcp_request( 'GET' ), $this->manifest(), self::server(), '' );

		$this->assertSame( 405, $response->status );
		$this->assertSame( array( 'Allow' => 'POST, DELETE' ), $response->headers );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_keeps_the_wordpress_404_for_a_body_over_the_limit(): void {
		$response = $this->relay()->answer( self::mcp_request(), $this->manifest(), self::server(), str_repeat( 'x', 1024 * 1024 + 1 ) );

		$this->assertNull( $response );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_keeps_the_wordpress_404_when_the_mcp_server_is_down(): void {
		$manifest = $this->manifest();

		$this->gateway->fail( Gateway_Fault::Down );

		$this->assertNull( $this->relay()->answer( self::mcp_request(), $manifest, self::server(), self::INITIALIZE ) );
	}

	public function test_keeps_the_wordpress_404_when_the_mcp_server_answers_a_5xx(): void {
		$manifest = $this->manifest();

		$this->gateway->fail( Gateway_Fault::ServerError );

		$this->assertNull( $this->relay()->answer( self::mcp_request(), $manifest, self::server(), self::INITIALIZE ) );
	}

	public function test_relays_only_once_wordpress_confirms_its_final_404(): void {
		$this->route_origin_request();
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		\AxGrade\Edge\header( 'HTTP/1.1 404 Not Found' );

		$this->expectOutputString( Fake_Gateway::MCP_EVENT );
		$this->assertTrue( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( self::MCP_URL, \WP_Fake::$requests[0][0] ?? null );
		$this->assertSame( 200, http_response_code() );
		$this->assertArrayHasKey( Mcp_Origin_Reporter::CRON_HOOK, \WP_Fake::$scheduled );
	}

	public function test_lets_wordpress_keep_its_own_mcp(): void {
		$this->route_origin_request();
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		\AxGrade\Edge\header( 'HTTP/1.1 200 OK' );

		$this->expectOutputString( '' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	private function route_origin_request(): void {
		$vault = new Key_Vault();
		$this->assertTrue( $vault->save( Fake_Gateway::KEY, Fake_Gateway::URL ) );
		Plugin::boot( 'axgrade-edge.php' );
		[ $refresh ] = \WP_Fake::$actions[ Manifest_Store::CRON_HOOK ][0];
		$refresh( $vault->installation()['revision'] );
		\WP_Fake::$requests = array();

		$server  = $_SERVER;
		$_SERVER = array(
			'REQUEST_METHOD' => 'POST',
			'HTTP_HOST'      => self::HOST,
			'REQUEST_URI'    => '/mcp',
			'HTTP_ACCEPT'    => 'application/json, text/event-stream',
		);

		try {
			[ $parse ] = \WP_Fake::$actions['parse_request'][0];
			$parse();
		} finally {
			$_SERVER = $server;
		}
	}
}
