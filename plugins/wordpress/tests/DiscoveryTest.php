<?php
/**
 * Discovery files of the manifest, served only where WordPress has none (contract.md §Request handling 7).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Agent_Visit_Representation;
use AxGrade\Edge\Decision_Kind;
use AxGrade\Edge\Discovery_File;
use AxGrade\Edge\Discovery_Responder;
use AxGrade\Edge\Edge_Request;
use AxGrade\Edge\Key_Vault;
use AxGrade\Edge\Manifest_Store;
use AxGrade\Edge\Plugin;
use AxGrade\Edge\Representation_Loader;
use AxGrade\Edge\State_Cleaner;
use PHPUnit\Framework\Attributes\DataProvider;
use AxGrade\Edge\Contract;
use function AxGrade\Edge\discovery_peer_of;
use function AxGrade\Edge\discovery_type_of;
use function AxGrade\Edge\discovery_url_of;

final class DiscoveryTest extends Edge_Test_Case {

	const LLMS_URL          = Fake_Gateway::FILES_URL . '/shop/llms.txt';
	const SITEMAP_URL       = Fake_Gateway::FILES_URL . '/shop/sitemap.xml';
	const XML               = 'application/xml; charset=utf-8';
	const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';
	const URLSET            = '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . '<urlset xmlns="' . self::SITEMAP_NAMESPACE . '"><url><loc>https://shop.example.test/</loc></url></urlset>' . "\n";

	private static function llms_txt(): Discovery_File {
		return new Discovery_File( '/llms.txt', self::LLMS_URL, 'text/plain; charset=utf-8' );
	}

	public function test_defers_a_listed_path_to_wordpress_first(): void {
		$decision = $this->send( self::html_request( '/llms.txt' ) );

		$this->assertSame( Decision_Kind::File, $decision->kind );
		$this->assertEquals( self::llms_txt(), $decision->file );
		$this->assertSame( Fake_Gateway::GENERATION, $decision->generation );
	}

	public function test_defers_a_listed_path_even_when_negotiation_is_off(): void {
		$decision = $this->send( self::html_request( '/.well-known/ucp' ), false );

		$this->assertSame( Decision_Kind::File, $decision->kind );
	}

	public function test_leaves_a_path_the_manifest_does_not_list_to_wordpress(): void {
		$decision = $this->send( self::html_request( '/agents.md' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}

	public function test_serves_the_file_from_its_public_url_with_the_entry_content_type_and_counts_it(): void {
		$decision = $this->discovery()->answer( self::html_request( '/llms.txt', 'GPTBot/1.2' ), self::llms_txt(), Fake_Gateway::GENERATION );

		$this->assertSame( Fake_Gateway::file_of( self::LLMS_URL ), $decision->response->body );
		$this->assertSame(
			array(
				'Content-Type'            => 'text/plain; charset=utf-8',
				'X-Content-Type-Options'  => 'nosniff',
				'Content-Security-Policy' => "default-src 'none'; sandbox",
			),
			$decision->response->headers
		);
		$this->assertSame( Agent_Visit_Representation::File, $decision->visit->representation );
		$this->assertSame( strlen( Fake_Gateway::file_of( self::LLMS_URL ) ), $decision->visit->bytes );
		$this->assertSame( '/llms.txt', $decision->visit->html_path );
	}

	public function test_fetches_the_file_without_the_key(): void {
		$this->discovery()->answer( self::html_request( '/llms.txt' ), self::llms_txt(), Fake_Gateway::GENERATION );

		[ $url, $args ] = \WP_Fake::$requests[0];

		$this->assertSame( self::LLMS_URL, $url );
		$this->assertSame( array( 'X-AxGrade-Edge' => self::EDGE_HEADER ), $args['headers'] );
	}

	public function test_answers_head_with_no_body(): void {
		$head = new Edge_Request( 'HEAD', self::HOST, '/llms.txt', self::HTML, self::VISITOR_AGENT );

		$decision = $this->discovery()->answer( $head, self::llms_txt(), Fake_Gateway::GENERATION );

		$this->assertSame( '', $decision->response->body );
		$this->assertSame( 0, $decision->visit->bytes );
	}

	public function test_caches_the_file_per_generation(): void {
		$this->discovery()->answer( self::html_request( '/llms.txt' ), self::llms_txt(), Fake_Gateway::GENERATION );
		$this->gateway->fail( Gateway_Fault::Down );

		$same = $this->discovery()->answer( self::html_request( '/llms.txt' ), self::llms_txt(), Fake_Gateway::GENERATION );
		$next = $this->discovery()->answer( self::html_request( '/llms.txt' ), self::llms_txt(), 'generation-2' );

		$this->assertSame( Fake_Gateway::file_of( self::LLMS_URL ), $same->response->body );
		$this->assertNull( $next );
	}

	public function test_keeps_the_wordpress_404_when_the_file_cannot_be_fetched(): void {
		$this->gateway->fail( Gateway_Fault::ServerError );

		$decision = $this->discovery()->answer( self::html_request( '/llms.txt' ), self::llms_txt(), Fake_Gateway::GENERATION );

		$this->assertNull( $decision );
	}

	public function test_resolves_discovery_hosts_in_the_manifest_worker_and_only_uses_public_pins(): void {
		$public                              = 'https://files.example.test/llms.txt';
		$mixed                               = 'https://mixed.example.test/agents.md';
		\WP_Fake::$dns['files.example.test'] = array( '93.184.216.34' );
		\WP_Fake::$dns['mixed.example.test'] = array( '93.184.216.34', '10.0.0.1' );

		$this->assertNull( discovery_peer_of( $this->config(), $public ) );
		$this->assertSame( array(), \WP_Fake::$lookups );

		$this->serve_manifest(
			array(
				'files' => array(
					array(
						'path'        => '/llms.txt',
						'url'         => $public,
						'contentType' => 'text/plain',
					),
					array(
						'path'        => '/agents.md',
						'url'         => $mixed,
						'contentType' => 'text/plain',
					),
				),
			)
		);

		$this->assertSame( '93.184.216.34', discovery_peer_of( $this->config(), $public ) );
		$this->assertNull( discovery_peer_of( $this->config(), $mixed ) );
		$this->assertSame( array( 'files.example.test', 'mixed.example.test' ), \WP_Fake::$lookups );
	}

	public static function discovery_methods(): array {
		return array( array( 'GET' ), array( 'HEAD' ) );
	}

	public function test_the_home_markdown_replaces_the_wordpress_no_cache_with_a_private_cache_control(): void {
		$index_url = Fake_Gateway::FILES_URL . '/shop/index.md';
		$this->gateway->serve_manifest(
			array(
				'files' => array(
					array(
						'path'        => '/index.md',
						'url'         => $index_url,
						'contentType' => 'text/markdown; charset=utf-8',
					),
				),
			)
		);
		$this->route_origin_request( '/' );
		add_filter( Plugin::PUBLIC_PATH, static fn (): bool => true );
		\WP_Fake::$headers = array(
			'content-type'  => array( 'text/html; charset=utf-8' ),
			'cache-control' => array( 'no-cache, must-revalidate, max-age=0' ),
		);
		\AxGrade\Edge\header( 'HTTP/1.1 200 OK' );

		$this->expectOutputString( Fake_Gateway::file_of( $index_url ) );
		$this->assertTrue( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( array( 'private, max-age=300' ), \WP_Fake::$headers['cache-control'] );
		$this->assertSame( array( 'Accept' ), \WP_Fake::$headers['vary'] );
	}

	#[DataProvider( 'discovery_methods' )]
	public function test_replacement_clears_old_entity_headers_and_preserves_each_cookie( string $method ): void {
		$this->route_origin_request( '/llms.txt', $method );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		add_filter( 'status_header', static fn () => throw new \RuntimeException( 'Replacement invoked a site status filter.' ) );
		\WP_Fake::$is_404  = false;
		\WP_Fake::$headers = array(
			'content-length'   => array( '123' ),
			'content-encoding' => array( 'gzip' ),
			'etag'             => array( '"old"' ),
			'set-cookie'       => array( 'first=one', 'second=two' ),
		);
		\AxGrade\Edge\header( 'HTTP/1.1 404 Not Found' );

		$this->expectOutputString( 'GET' === $method ? Fake_Gateway::file_of( self::LLMS_URL ) : '' );
		$this->assertTrue( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( self::LLMS_URL, \WP_Fake::$requests[0][0] ?? null );
		$this->assertSame( 200, http_response_code() );
		$this->assertSame( 'HTTP/1.1 200 OK', \WP_Fake::$status_line );
		$this->assertSame(
			array(
				'set-cookie'              => array( 'first=one', 'second=two' ),
				'content-type'            => array( 'text/plain; charset=utf-8' ),
				'x-content-type-options'  => array( 'nosniff' ),
				'content-security-policy' => array( "default-src 'none'; sandbox" ),
			),
			\WP_Fake::$headers
		);
	}

	public function test_the_response_hook_preserves_the_final_404_when_discovery_fetch_fails(): void {
		$this->route_origin_request( '/llms.txt' );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		http_response_code( 404 );
		$headers           = array(
			'content-length' => array( '123' ),
			'set-cookie'     => array( 'first=one', 'second=two' ),
		);
		\WP_Fake::$headers = $headers;

		$this->gateway->fail( Gateway_Fault::ServerError );

		$this->expectOutputString( '' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( self::LLMS_URL, \WP_Fake::$requests[0][0] ?? null );
		$this->assertSame( $headers, \WP_Fake::$headers );
		$this->assertSame( 404, http_response_code() );
	}

	public function test_serves_our_llms_txt_in_place_of_the_site_own(): void {
		$this->route_origin_request( '/llms.txt' );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => false );
		\AxGrade\Edge\header( 'HTTP/1.1 200 OK' );

		$this->expectOutputString( Fake_Gateway::file_of( self::LLMS_URL ) );
		$this->assertTrue( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( array( 'text/plain; charset=utf-8' ), \WP_Fake::$headers['content-type'] );
	}

	public function test_keeps_the_site_own_llms_txt_when_ours_fails_and_waits_before_asking_again(): void {
		$this->route_origin_request( '/llms.txt' );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => false );
		http_response_code( 200 );
		$this->gateway->fail( Gateway_Fault::Down );

		$this->expectOutputString( '' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( 200, http_response_code() );
		$this->assertCount( 1, \WP_Fake::$requests );
	}

	public static function scanner_user_agents(): array {
		return array(
			array( 'AxGradeBot/1.0 (+https://axgrade.example/bot)' ),
			array( 'axgrade/1.0 (site audit requested by a visitor)' ),
		);
	}

	#[DataProvider( 'scanner_user_agents' )]
	public function test_lets_the_axgrade_scan_read_the_site_own_llms_txt( string $user_agent ): void {
		$this->route_origin_request( '/llms.txt', 'GET', self::HTML, $user_agent );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => false );
		http_response_code( 200 );

		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_lets_any_other_file_of_the_site_win(): void {
		$this->route_origin_request( '/.well-known/ucp' );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );

		\WP_Fake::$is_404 = true;
		http_response_code( 200 );

		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public static function origin_responses_to_keep(): array {
		return array(
			'absent'                    => array( '/docs/guide', 'GET', 200, null ),
			'late deny'                 => array( '/docs/guide', 'GET', 403, true ),
			'late redirect'             => array( '/docs/guide', 'HEAD', 302, true ),
			'private HTML'              => array( '/docs/guide', 'GET', 200, false ),
			'own twin'                  => array( '/docs/guide.md', 'GET', 200, true ),
			'claimed 404'               => array( '/docs/guide.md', 'HEAD', 404, false ),
			'unconfirmed discovery 404' => array( '/llms.txt', 'GET', 404, false ),
		);
	}

	#[DataProvider( 'origin_responses_to_keep' )]
	public function test_the_response_hook_refuses_replacement( string $path, string $method, int $status, ?bool $attested ): void {
		$this->route_origin_request( $path, $method );
		if ( null !== $attested ) {
			add_filter( Plugin::PUBLIC_PATH, static fn (): bool => $attested );
			add_filter( Plugin::ORIGIN_404, static fn (): bool => $attested );
		}
		http_response_code( $status );
		$headers = array( 'content-type' => array( 'text/html; charset=utf-8' ) );

		\WP_Fake::$headers = $headers;

		$this->expectOutputString( '' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( $status, http_response_code() );
		$this->assertSame( $headers, \WP_Fake::$headers );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_the_response_hook_serves_a_free_twin_to_head(): void {
		$this->route_origin_request( '/docs/guide.md', 'HEAD' );
		add_filter(
			Plugin::PUBLIC_PATH,
			static fn ( bool $attested, string $canonical, string $requested ): bool =>
				'/docs/guide' === $canonical && '/docs/guide.md' === $requested,
			10,
			3
		);
		http_response_code( 404 );

		$this->expectOutputString( '' );
		$this->assertTrue( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( 200, http_response_code() );
		$this->assertSame( array( 'text/markdown; charset=utf-8' ), \WP_Fake::$headers['content-type'] );
	}

	public function test_the_response_hook_appends_link_and_leaves_body_emission_to_the_origin(): void {
		$this->serve_manifest( array( 'pathHashes' => array( hash( 'sha256', '/docs/guide' ) ) ) );
		$this->route_origin_request( '/docs/guide', 'GET', self::HTML );
		add_filter( Plugin::PUBLIC_PATH, static fn (): bool => true );
		\WP_Fake::$headers = array(
			'content-type' => array( 'text/html; charset=utf-8' ),
			'link'         => array( '</css>; rel="preload"' ),
			'set-cookie'   => array( 'first=one', 'second=two' ),
		);
		$buffer_level      = ob_get_level();

		$this->expectOutputString( 'first chunk second chunk' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( $buffer_level, ob_get_level() );
		echo 'first chunk ';
		echo 'second chunk';

		$this->assertSame(
			array( '</css>; rel="preload"', '</docs/guide.md>; rel="alternate"; type="text/markdown"' ),
			\WP_Fake::$headers['link']
		);
		$this->assertSame( array( 'Accept' ), \WP_Fake::$headers['vary'] );
		$this->assertSame( array( 'first=one', 'second=two' ), \WP_Fake::$headers['set-cookie'] );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_the_response_hook_keeps_an_already_emitting_origin(): void {
		$this->route_origin_request( '/llms.txt' );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		http_response_code( 404 );
		\WP_Fake::$headers_sent = true;

		$this->expectOutputString( '' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( 404, http_response_code() );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public static function body_caches(): array {
		return array(
			array( '/llms.txt', 404, Discovery_Responder::TRANSIENT_PREFIX ),
			array( '/docs/guide', 200, Representation_Loader::TRANSIENT_PREFIX ),
		);
	}

	#[DataProvider( 'body_caches' )]
	public function test_a_body_cache_write_racing_rotation_keeps_the_origin( string $path, int $status, string $prefix ): void {
		$this->route_origin_request( $path );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		add_filter( Plugin::PUBLIC_PATH, static fn (): bool => true );
		http_response_code( $status );
		\WP_Fake::$headers = array( 'content-type' => array( 'text/html; charset=utf-8' ) );

		$vault    = new Key_Vault();
		$revision = $vault->installation()['revision'];
		$written  = null;

		\WP_Fake::$before_write = function ( string $key ) use ( $prefix, $vault, $revision, &$written ): void {
			if ( str_starts_with( $key, $prefix . '_' . $revision ) ) {
				$written                = $key;
				\WP_Fake::$before_write = null;
				$this->assertTrue( $vault->save( Fake_Gateway::KEY, Fake_Gateway::URL ) );
				( new State_Cleaner() )->drop_runtime_state( $revision );
			}
		};

		$this->expectOutputString( '' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertNotNull( $written );
		$this->assertFalse( get_transient( $written ) );
		$this->assertFalse( get_option( '_transient_' . $written ) );
		$this->assertFalse( get_option( '_transient_timeout_' . $written ) );
		$this->assertSame( $status, http_response_code() );
	}

	public function test_rechecks_the_revision_after_the_cache_integration_at_emission(): void {
		$this->route_origin_request( '/llms.txt' );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		\AxGrade\Edge\header( 'HTTP/1.1 404 Not Found' );
		$headers           = array(
			'content-length' => array( '24' ),
			'content-type'   => array( 'text/html' ),
			'set-cookie'     => array( 'first=one', 'second=two' ),
		);
		\WP_Fake::$headers = $headers;
		$vault             = new Key_Vault();
		$revision          = $vault->installation()['revision'];

		add_action(
			'litespeed_control_set_nocache',
			function () use ( $vault, $revision ): void {
				$this->assertTrue( $vault->save( Fake_Gateway::KEY, Fake_Gateway::URL ) );
				( new State_Cleaner() )->drop_runtime_state( $revision );
			}
		);

		$this->expectOutputString( 'first chunk second chunk' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		echo 'first chunk ';
		echo 'second chunk';

		$this->assertNotSame( $revision, $vault->installation()['revision'] );
		$this->assertSame( 404, http_response_code() );
		$this->assertSame( 'HTTP/1.1 404 Not Found', \WP_Fake::$status_line );
		$this->assertSame( $headers, \WP_Fake::$headers );
	}

	public function test_discovery_url_profile_accepts_https_443_and_refuses_other_ports_and_ipv6_literals(): void {
		$supported = 'https://public.example.test:443/v1/ucp/shop/.well-known/ucp';

		$this->assertSame( $supported, discovery_url_of( $supported ) );
		$this->assertNull( discovery_url_of( 'https://public.example.test:8443/v1/agent-surface/shop/llms.txt' ) );
		$this->assertNull( discovery_url_of( 'https://[2606:4700::1111]/v1/agent-surface/shop/llms.txt' ) );
	}

	private function route_origin_request( string $path, string $method = 'GET', string $accept = self::MARKDOWN, string $user_agent = self::VISITOR_AGENT ): void {
		$vault = new Key_Vault();
		$this->assertTrue( $vault->save( Fake_Gateway::KEY, Fake_Gateway::URL ) );
		Plugin::boot( 'axgrade-edge.php' );
		[ $refresh ] = \WP_Fake::$actions[ Manifest_Store::CRON_HOOK ][0];
		$refresh( $vault->installation()['revision'] );
		\WP_Fake::$requests = array();

		$server  = $_SERVER;
		$_SERVER = array(
			'REQUEST_METHOD'  => $method,
			'HTTP_HOST'       => self::HOST,
			'REQUEST_URI'     => $path,
			'HTTP_ACCEPT'     => $accept,
			'HTTP_USER_AGENT' => $user_agent,
		);

		try {
			[ $parse ] = \WP_Fake::$actions['parse_request'][0];
			$parse();
		} finally {
			$_SERVER = $server;
		}
	}

	public function test_drops_a_listed_file_whose_url_is_neither_https_nor_loopback(): void {
		$this->serve_manifest(
			array(
				'files' => array(
					array(
						'path'        => '/llms.txt',
						'url'         => 'http://files.example.test/llms.txt',
						'contentType' => 'text/plain',
					),
				),
			)
		);

		$decision = $this->send( self::html_request( '/llms.txt' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}

	public function test_rejects_active_discovery_types_and_malformed_media_parameters(): void {
		foreach ( array( 'text/html', 'image/svg+xml', 'text/plain; charset=us-ascii', "text/plain\r\nX-Injected: 1", "application/json\n" ) as $type ) {
			$file = Discovery_File::of(
				array(
					'path'        => '/llms.txt',
					'url'         => self::LLMS_URL,
					'contentType' => $type,
				)
			);

			$this->assertNull( $file );
		}

		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_serves_every_inert_type_with_a_utf8_charset(): void {
		$types = array(
			'text/plain'                      => 'text/plain; charset=utf-8',
			'Text/Markdown'                   => 'text/markdown; charset=utf-8',
			'application/json; charset=UTF-8' => 'application/json; charset=utf-8',
		);

		foreach ( $types as $type => $served ) {
			$file = Discovery_File::of(
				array(
					'path'        => '/llms.txt',
					'url'         => self::LLMS_URL,
					'contentType' => $type,
				)
			);

			$this->assertSame( $served, $file?->content_type );
		}
	}

	public function test_resolves_no_peer_for_a_url_wordpress_rejects_as_unsafe(): void {
		$public                = 'https://files.example.test/shop/llms.txt';
		\WP_Fake::$dns         = array( 'files.example.test' => array( '93.184.216.34' ) );
		\WP_Fake::$unsafe_urls = array( $public );

		$this->serve_manifest(
			array(
				'files' => array(
					array(
						'path'        => '/llms.txt',
						'url'         => $public,
						'contentType' => 'text/plain',
					),
				),
			)
		);

		$this->assertNull( discovery_peer_of( $this->config(), $public ) );
		$this->assertSame( array(), \WP_Fake::$lookups );
	}

	public function test_the_is_public_filter_vetoes_markdown_and_the_link(): void {
		$this->route_origin_request( '/docs/guide', 'GET', self::HTML );
		add_filter( Plugin::PUBLIC_PATH, static fn (): bool => true );
		$seen = null;
		add_filter(
			Plugin::IS_PUBLIC,
			static function ( bool $is_public, \WP_Query $query ) use ( &$seen ): bool {
				$seen = array( $is_public, $query );

				return false;
			},
			10,
			2
		);
		\WP_Fake::$headers = array( 'content-type' => array( 'text/html; charset=utf-8' ) );

		$this->expectOutputString( '' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertTrue( $seen[0] );
		$this->assertSame( $GLOBALS['wp_the_query'], $seen[1] );
		$this->assertArrayNotHasKey( 'link', \WP_Fake::$headers );
	}

	public function test_accepts_the_api_catalog_linkset_type_exactly(): void {
		$this->assertSame( Contract::MEDIA_API_CATALOG, discovery_type_of( Contract::MEDIA_API_CATALOG, '/.well-known/api-catalog' ) );
		$this->assertNull( discovery_type_of( 'application/linkset+json', '/.well-known/api-catalog' ) );
		$this->assertNull( discovery_type_of( Contract::MEDIA_API_CATALOG . "\r\nX-Injected: 1", '/.well-known/api-catalog' ) );
	}

	public function test_accepts_application_xml_only_at_the_sitemap_path(): void {
		$this->assertSame( self::XML, discovery_type_of( 'application/xml', '/sitemap.xml' ) );
		$this->assertSame( self::XML, discovery_type_of( 'Application/XML; charset=UTF-8', '/sitemap.xml' ) );

		foreach ( array( 'text/xml', 'application/xhtml+xml', 'application/xml; charset=utf-16', "application/xml\r\nX-Injected: 1" ) as $type ) {
			$this->assertNull( discovery_type_of( $type, '/sitemap.xml' ) );
		}

		$this->assertNull( discovery_type_of( 'application/xml', '/llms.txt' ) );
		$this->assertNull( discovery_type_of( self::XML, '/.well-known/feed.xml' ) );
	}

	public function test_serves_the_sitemap_as_xml_with_nosniff_and_a_sandboxing_csp(): void {
		$this->gateway->serve_file( self::SITEMAP_URL, self::URLSET );

		$decision = $this->discovery()->answer( self::html_request( '/sitemap.xml' ), self::sitemap(), Fake_Gateway::GENERATION );

		$this->assertSame( self::URLSET, $decision->response->body );
		$this->assertSame(
			array(
				'Content-Type'            => self::XML,
				'X-Content-Type-Options'  => 'nosniff',
				'Content-Security-Policy' => "default-src 'none'; sandbox",
			),
			$decision->response->headers
		);
	}

	public function test_serves_a_sitemap_index_without_a_declaration(): void {
		$index = "<sitemapindex xmlns='" . self::SITEMAP_NAMESPACE . "'><sitemap><loc>https://shop.example.test/a.xml</loc></sitemap></sitemapindex>";
		$this->gateway->serve_file( self::SITEMAP_URL, $index );

		$decision = $this->discovery()->answer( self::html_request( '/sitemap.xml' ), self::sitemap(), Fake_Gateway::GENERATION );

		$this->assertSame( $index, $decision->response->body );
	}

	public function test_lets_the_site_own_sitemap_win(): void {
		$this->serve_sitemap_manifest();
		$this->route_origin_request( '/sitemap.xml' );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );

		http_response_code( 200 );

		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_replaces_the_wordpress_404_with_the_sitemap(): void {
		$this->serve_sitemap_manifest();
		$this->gateway->serve_file( self::SITEMAP_URL, self::URLSET );
		$this->route_origin_request( '/sitemap.xml' );
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		http_response_code( 404 );

		$this->expectOutputString( self::URLSET );
		$this->assertTrue( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
		$this->assertSame( 200, http_response_code() );
		$this->assertSame( array( self::XML ), \WP_Fake::$headers['content-type'] );
		$this->assertSame( array( "default-src 'none'; sandbox" ), \WP_Fake::$headers['content-security-policy'] );
	}

	public static function unsafe_sitemaps(): array {
		$root = '<urlset xmlns="' . self::SITEMAP_NAMESPACE . '">';

		return array(
			'xml-stylesheet'              => array( '<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="/x.xsl"?>' . $root . '</urlset>' ),
			'stylesheet as declaration'   => array( '<?xml-stylesheet href="/x.xsl"?>' . $root . '</urlset>' ),
			'instruction inside root'     => array( $root . '<?php echo 1 ?></urlset>' ),
			'DOCTYPE'                     => array( '<?xml version="1.0"?><!DOCTYPE urlset>' . $root . '</urlset>' ),
			'ENTITY'                      => array( $root . '<!ENTITY x "y"></urlset>' ),
			'HTML root'                   => array( '<html><script>alert(1)</script></html>' ),
			'root in another namespace'   => array( '<urlset xmlns="http://www.w3.org/1999/xhtml"></urlset>' ),
			'namespace on a child only'   => array( '<urlset><url xmlns="' . self::SITEMAP_NAMESPACE . '"/></urlset>' ),
			'text before the declaration' => array( ' <?xml version="1.0"?>' . $root . '</urlset>' ),
		);
	}

	#[DataProvider( 'unsafe_sitemaps' )]
	public function test_keeps_the_wordpress_404_for_an_unsafe_sitemap( string $body ): void {
		$this->gateway->serve_file( self::SITEMAP_URL, $body );

		$this->assertNull( $this->discovery()->answer( self::html_request( '/sitemap.xml' ), self::sitemap(), Fake_Gateway::GENERATION ) );
	}

	private static function sitemap(): Discovery_File {
		return new Discovery_File( '/sitemap.xml', self::SITEMAP_URL, self::XML );
	}

	private function serve_sitemap_manifest(): void {
		$this->serve_manifest(
			array(
				'files' => array(
					array(
						'path'        => '/sitemap.xml',
						'url'         => self::SITEMAP_URL,
						'contentType' => self::XML,
					),
				),
			)
		);
	}
}
