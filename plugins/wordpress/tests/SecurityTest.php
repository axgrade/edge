<?php
/**
 * Security cases (testing.md: describe('security')).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Config;
use AxGrade\Edge\Decision_Kind;
use AxGrade\Edge\Edge_Request;
use AxGrade\Edge\Plugin;
use PHPUnit\Framework\Attributes\DataProvider;

final class SecurityTest extends Edge_Test_Case {

	public function test_gateway_calls_carry_only_the_key_and_the_edge_header(): void {
		$this->send( self::markdown_request( '/docs/leak' ) );
		$this->send( self::html_request( '/_axgrade/probe/nonce-1' ) );

		$headers = array_unique( array_map( static fn ( array $request ): string => json_encode( $request[1]['headers'] ), \WP_Fake::$requests ) );

		$this->assertSame(
			array(
				json_encode(
					array(
						'X-AxGrade-Edge' => self::EDGE_HEADER,
						'Authorization'  => 'Bearer ' . Fake_Gateway::KEY,
					)
				),
			),
			array_values( $headers )
		);
		$this->assertStringNotContainsString( 'visitor-secret-agent', json_encode( \WP_Fake::$requests ) );
	}

	public function test_reads_no_cookie_authorization_or_ip_from_the_visitor_request(): void {
		$request = Edge_Request::from_server(
			array(
				'REQUEST_METHOD'     => 'get',
				'REQUEST_URI'        => '/docs/guide?utm=1',
				'HTTP_HOST'          => self::HOST,
				'HTTP_ACCEPT'        => self::MARKDOWN,
				'HTTP_USER_AGENT'    => self::VISITOR_AGENT,
				'HTTP_COOKIE'        => 'session=visitor-secret-cookie',
				'HTTP_AUTHORIZATION' => 'Bearer visitor-secret-token',
				'REMOTE_ADDR'        => '203.0.113.77',
			)
		);

		$this->assertEquals( new Edge_Request( 'GET', self::HOST, '/docs/guide', self::MARKDOWN, self::VISITOR_AGENT ), $request );
	}

	public function test_reads_the_visitor_request_without_wordpress_magic_quotes(): void {
		$request = Edge_Request::from_server(
			array(
				'REQUEST_METHOD'     => 'GET',
				'REQUEST_URI'        => '/docs/guide',
				'HTTP_HOST'          => self::HOST,
				'HTTP_ACCEPT'        => self::MARKDOWN,
				'HTTP_USER_AGENT'    => 'Agent \\"quoted\\"',
				'HTTP_IF_NONE_MATCH' => '\\"generation-1\\"',
			)
		);

		$this->assertSame( 'Agent "quoted"', $request->user_agent );
		$this->assertSame( '"generation-1"', $request->if_none_match );
	}

	public static function foreign_answers(): array {
		return array(
			'another tenant'     => array( Gateway_Fault::ForeignTenant ),
			'another generation' => array( Gateway_Fault::ForeignGeneration ),
		);
	}

	#[DataProvider( 'foreign_answers' )]
	public function test_never_serves_or_caches_a_foreign_representation( Gateway_Fault $fault ): void {
		$this->send( self::markdown_request( '/docs/warm-up' ) );
		$this->gateway->fail( $fault );

		$foreign = $this->send( self::markdown_request( '/docs/foreign' ) );
		$this->gateway->fail( Gateway_Fault::Down );
		$again = $this->send( self::markdown_request( '/docs/foreign' ) );

		$this->assertSame( Decision_Kind::PassThrough, $foreign->kind );
		$this->assertSame( Decision_Kind::PassThrough, $again->kind );
	}

	public static function near_misses(): array {
		return array( array( '/docs-private/keys' ), array( '/docsearch' ), array( '/pricing/extra' ), array( '/pricing-old' ), array( '/DOCS/guide' ) );
	}

	#[DataProvider( 'near_misses' )]
	public function test_matches_approved_paths_exactly_never_by_a_looser_prefix_or_by_case( string $path ): void {
		$markdown = $this->send( self::markdown_request( $path ) );
		$twin     = $this->send( self::html_request( $path . '.md' ) );

		$this->assertSame( Decision_Kind::PassThrough, $markdown->kind );
		$this->assertSame( Decision_Kind::PassThrough, $twin->kind );
		$this->assertSame( array(), $this->gateway->routes() );
	}

	public static function untrusted_gateway_urls(): array {
		return array(
			array( 'http://gateway.example.test' ),
			array( 'ftp://gateway.test' ),
			array( 'not a url' ),
			array( 'https://gateway.test' ),
			array( 'https://10.0.0.1' ),
			array( 'https://axgrade.info.evil.test' ),
			array( 'https://evilaxgrade.info' ),
			array( 'http://edge.axgrade.info' ),
			array( 'https://edge.axgrade.info:8443' ),
			array( 'https://edge.axgrade.info/v1' ),
			array( 'https://user@edge.axgrade.info' ),
			array( 'https://edge.axgrade.info?next=x' ),
			array( 'http://localhost:8787' ),
		);
	}

	#[DataProvider( 'untrusted_gateway_urls' )]
	public function test_never_sends_the_key_to_a_gateway_url_in_clear( string $url ): void {
		$config = new Config( $url, Fake_Gateway::KEY, self::EDGE_HEADER );

		$this->assertNull( $config->gateway_url );
		$gateway = new \AxGrade\Edge\Gateway_Client( $config );
		$this->assertNull( $gateway->call( '/v1/edge/manifest', 1.0, \AxGrade\Edge\Gateway_Access::Revocable ) );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_accepts_a_loopback_gateway_url_over_http(): void {
		$config = new Config( 'http://127.0.0.1:4802/', Fake_Gateway::KEY, self::EDGE_HEADER );

		$this->assertSame( 'http://127.0.0.1:4802', $config->gateway_url );
	}

	public function test_accepts_https_hosts_under_axgrade_info(): void {
		$this->assertSame( 'https://edge.axgrade.info', ( new Config( 'https://Edge.AxGrade.info/', Fake_Gateway::KEY, self::EDGE_HEADER ) )->gateway_url );
		$this->assertSame( 'https://eu.edge.axgrade.info', ( new Config( 'https://eu.edge.axgrade.info', Fake_Gateway::KEY, self::EDGE_HEADER ) )->gateway_url );
	}

	public function test_accepts_a_loopback_gateway_in_clear_only_on_a_local_or_development_site(): void {
		foreach ( array( 'local', 'development' ) as $environment ) {
			\WP_Fake::$environment = $environment;

			$this->assertSame( 'http://localhost:8787', ( new Config( 'http://localhost:8787/', Fake_Gateway::KEY, self::EDGE_HEADER ) )->gateway_url );
		}

		\WP_Fake::$environment = 'staging';
		$this->assertNull( ( new Config( 'http://localhost:8787', Fake_Gateway::KEY, self::EDGE_HEADER ) )->gateway_url );
	}

	public static function loopback_gateways(): array {
		return array(
			array( 'http://localhost:8787', array( '::127.0.0.1:' ) ),
			array( 'http://127.0.0.1:8787', null ),
			array( 'http://[::1]:8787', null ),
		);
	}

	#[DataProvider( 'loopback_gateways' )]
	public function test_keyed_loopback_uses_only_a_bounded_direct_connection( string $base, ?array $pin ): void {
		if ( ! extension_loaded( 'curl' ) || ! defined( 'CURLOPT_CONNECT_TO' ) ) {
			$this->markTestSkipped( 'PHP cURL with connection pinning is required.' );
		}

		\WP_Fake::$environment = 'development';
		$gateway               = new \AxGrade\Edge\Gateway_Client( new Config( $base, Fake_Gateway::KEY, self::EDGE_HEADER ) );
		$route                 = '/v1/edge/probe/test';
		$access                = \AxGrade\Edge\Gateway_Access::Credential;

		$this->assertSame( 'ok', $gateway->call( $route, 1.0, $access )?->body );
		$options = \WP_Fake::$curl_options[ $base . $route ];
		$this->assertSame( '', $options[ CURLOPT_PROXY ] );
		$this->assertFalse( $options[ CURLOPT_FOLLOWLOCATION ] );
		$this->assertSame( CURLPROTO_HTTP, $options[ CURLOPT_PROTOCOLS ] );
		$this->assertSame( $pin, $options[ CURLOPT_CONNECT_TO ] ?? null );
		$this->assertGreaterThan( 0, $options[ CURLOPT_TIMEOUT_MS ] );
		$this->assertLessThanOrEqual( 1000, $options[ CURLOPT_TIMEOUT_MS ] );
		$this->assertContains( 'Authorization: Bearer ' . Fake_Gateway::KEY, $options[ CURLOPT_HTTPHEADER ] );

		\WP_Fake::$curl_body = str_repeat( 'a', \AxGrade\Edge\Gateway_Client::RECEIPT_BYTES + 1 );
		$this->assertNull( $gateway->call( $route, 1.0, $access ) );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_caps_each_reply_body_by_its_type(): void {
		$limits         = array();
		\WP_Fake::$http = static function ( string $url, array $args ) use ( &$limits ): array {
			$limits[ wp_parse_url( $url, PHP_URL_PATH ) ] = $args['limit_response_size'];

			return array( 'response' => array( 'code' => 500 ) );
		};
		$gateway        = new \AxGrade\Edge\Gateway_Client( $this->config() );

		$gateway->call( '/v1/edge/manifest', 1.0, \AxGrade\Edge\Gateway_Access::Revocable );
		$gateway->call( '/v1/edge/representations/abc', 1.0, \AxGrade\Edge\Gateway_Access::Revocable );

		$this->assertSame( 1024 * 1024 + 1, $limits['/v1/edge/manifest'] );
		$this->assertSame( 5 * 1024 * 1024 + 1, $limits['/v1/edge/representations/abc'] );
	}

	public static function private_views(): array {
		return array(
			'preview'              => array(
				'/docs/guide',
				false,
				static function (): void {
						\WP_Fake::$preview = true;
				},
			),
			'logged-in cookie'     => array(
				'/docs/guide',
				false,
				static function (): void {
						$_COOKIE[ LOGGED_IN_COOKIE ] = 'session';
				},
			),
			'query 404'            => array(
				'/docs/guide',
				false,
				static function (): void {
						\WP_Fake::$is_404 = true;
				},
			),
			'draft'                => array(
				'/docs/guide',
				false,
				static function (): void {
						\WP_Fake::$queried = new \WP_Post( 7, 'draft' );
				},
			),
			'private'              => array(
				'/docs/guide',
				false,
				static function (): void {
						\WP_Fake::$queried = new \WP_Post( 7, 'private' );
				},
			),
			'password'             => array(
				'/docs/guide',
				false,
				static function (): void {
						\WP_Fake::$queried = new \WP_Post( 7, 'publish', 'secret' );
				},
			),
			'twin of a draft'      => array(
				'/docs/guide',
				true,
				static function (): void {
						\WP_Fake::$posts['https://site.test/docs/guide'] = new \WP_Post( 7, 'draft' );
				},
			),
			'twin with a password' => array(
				'/docs/guide',
				true,
				static function (): void {
						\WP_Fake::$posts['https://site.test/docs/guide'] = new \WP_Post( 7, 'publish', 'secret' );
				},
			),
		);
	}

	#[DataProvider( 'private_views' )]
	public function test_refuses_a_view_wordpress_would_not_answer_publicly( string $path, bool $is_twin, \Closure $arrange ): void {
		$arrange();

		$this->assertFalse( \AxGrade\Edge\is_public_view( $path, $is_twin ) );
	}

	public function test_accepts_a_published_post_and_its_twin(): void {
		\WP_Fake::$queried                               = new \WP_Post( 7 );
		\WP_Fake::$posts['https://site.test/docs/guide'] = new \WP_Post( 7 );

		$this->assertTrue( \AxGrade\Edge\is_public_view( '/docs/guide', false ) );
		$this->assertTrue( \AxGrade\Edge\is_public_view( '/docs/guide', true ) );
	}

	public static function twins_to_refuse_in_a_subdirectory(): array {
		return array(
			'draft'            => array( '/blog/guide', new \WP_Post( 7, 'draft' ) ),
			'password'         => array( '/blog/guide', new \WP_Post( 7, 'publish', 'secret' ) ),
			'no post found'    => array( '/blog/other', new \WP_Post( 7 ) ),
			'outside the blog' => array( '/guide', new \WP_Post( 7 ) ),
		);
	}

	#[DataProvider( 'twins_to_refuse_in_a_subdirectory' )]
	public function test_refuses_a_twin_in_doubt_when_wordpress_lives_in_a_subdirectory( string $path, \WP_Post $post ): void {
		\WP_Fake::$home_url = 'https://site.test/blog';
		\WP_Fake::$posts    = array( 'https://site.test/blog/guide' => $post );

		$this->assertFalse( \AxGrade\Edge\is_public_view( $path, true ) );
	}

	public function test_accepts_the_twin_of_a_published_post_when_wordpress_lives_in_a_subdirectory(): void {
		\WP_Fake::$home_url = 'https://site.test/blog';
		\WP_Fake::$posts    = array( 'https://site.test/blog/guide' => new \WP_Post( 7 ) );

		$this->assertTrue( \AxGrade\Edge\is_public_view( '/blog/guide', true ) );
	}

	public function test_contacts_nothing_before_a_key_is_saved(): void {
		Plugin::boot( 'axgrade-edge.php' );

		foreach ( array_column( \WP_Fake::$actions['parse_request'] ?? array(), 0 ) as $callback ) {
			$callback();
		}

		$this->assertNotEmpty( \WP_Fake::$actions['parse_request'] );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_does_not_fetch_markdown_for_a_path_the_origin_has_not_attested(): void {
		$request = self::markdown_request( '/docs/restricted.md' );
		$seen    = array();
		$allows  = static function ( string $path ) use ( &$seen ): bool {
			$seen[] = $path;

			return false;
		};

		$decision = $this->handler()->handle( $request, $allows );

		$this->assertSame( array( '/docs/restricted' ), $seen );
		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_discards_a_reply_at_the_transport_truncation_threshold(): void {
		\WP_Fake::$http = static fn ( string $url, array $args ): array => array(
			'response' => array( 'code' => 200 ),
			'body'     => str_repeat( 'a', $args['limit_response_size'] ),
		);

		$decision = $this->send( self::html_request( '/_axgrade/probe/nonce-1' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
		$this->assertSame( 0, \WP_Fake::$requests[0][1]['redirection'] );
	}

	public function test_only_accepts_public_ipv4_peers_for_discovery(): void {
		foreach ( array( '10.0.0.1', '127.0.0.1', '100.64.0.1', '192.0.2.1' ) as $address ) {
			$this->assertFalse( \AxGrade\Edge\is_public_ipv4( $address ) );
		}

		$this->assertTrue( \AxGrade\Edge\is_public_ipv4( '8.8.8.8' ) );
	}
}
