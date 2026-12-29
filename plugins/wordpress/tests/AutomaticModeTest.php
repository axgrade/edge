<?php
/**
 * Automatic mode: with a saved key and no site code, public pages, files and /mcp work, and everything else stays WordPress's.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Automatic_Mode;
use AxGrade\Edge\Cache_Compatibility;
use AxGrade\Edge\Key_Vault;
use AxGrade\Edge\Plugin;
use AxGrade\Edge\Settings_Page;
use AxGrade\Edge\State_Cleaner;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\PreserveGlobalState;
use PHPUnit\Framework\Attributes\RunInSeparateProcess;

final class AutomaticModeTest extends Edge_Test_Case {

	const PAGE          = '/docs/guide';
	const TWIN          = '/docs/guide.md';
	const PERMALINK     = 'https://site.test/docs/guide';
	const HTML_TYPE     = array( 'content-type' => array( 'text/html; charset=utf-8' ) );
	const MARKDOWN_TYPE = array( 'text/markdown; charset=utf-8' );

	private function visit( string $path, string $method = 'HEAD', string $accept = self::MARKDOWN ): void {
		// Order: each visit is a new request, without the response hooks of the previous one.
		foreach ( array( 'template_redirect', 'exit_on_http_head', 'template_include', 'shutdown' ) as $hook ) {
			unset( \WP_Fake::$actions[ $hook ] );
		}

		$this->route_origin_request( $path, $method, $accept );

		$is_page            = self::PAGE === $path;
		\WP_Fake::$posts    = array( self::PERMALINK => new \WP_Post( 7 ) );
		\WP_Fake::$queried  = $is_page ? \WP_Fake::$posts[ self::PERMALINK ] : null;
		\WP_Fake::$singular = $is_page;
		\WP_Fake::$is_404   = ! $is_page;
		\WP_Fake::$headers  = self::HTML_TYPE;
		http_response_code( $is_page ? 200 : 404 );
	}

	private static function show_post( \WP_Post $post ): void {
		\WP_Fake::$posts   = array( self::PERMALINK => $post );
		\WP_Fake::$queried = null === \WP_Fake::$queried ? null : $post;
	}

	private static function with_state( string $property, mixed $value ): \Closure {
		return static function () use ( $property, $value ): void {
			\WP_Fake::${$property} = $value;
		};
	}

	private static function broken_database(): object {
		return new class() {

			public function __get( string $name ): never {
				throw new \Error( 'Broken on purpose: ' . esc_html( $name ) );
			}
		};
	}

	private function assert_served( array $content_type ): void {
		$this->assertTrue( apply_filters( 'exit_on_http_head', true ) );
		$this->assertSame( 200, http_response_code() );
		$this->assertSame( $content_type, \WP_Fake::$headers['content-type'] );
	}

	private function assert_left_to_wordpress(): void {
		$status  = http_response_code();
		$headers = \WP_Fake::$headers;

		$this->expectOutputString( '' );
		do_action( 'template_redirect' );
		$this->assertTrue( apply_filters( 'exit_on_http_head', true ) );
		$this->assertSame( 'theme.php', apply_filters( 'template_include', 'theme.php' ) );
		$this->assertSame( $status, http_response_code() );
		$this->assertSame( $headers, \WP_Fake::$headers );
	}

	private static function answer_of( string $method, string $path, int $origin_status ): string {
		$command = array( PHP_BINARY, __DIR__ . '/support/serve-request.php', $method, $path, (string) $origin_status );

		return (string) shell_exec( implode( ' ', array_map( 'escapeshellarg', $command ) ) . ' 2>&1' );
	}

	private static function settings(): Settings_Page {
		return new Settings_Page( new Key_Vault(), new State_Cleaner(), new Cache_Compatibility() );
	}

	private static function settings_html(): string {
		ob_start();
		self::settings()->render();

		return (string) ob_get_clean();
	}

	public function test_serves_a_public_page_and_its_twin_to_head_before_wordpress_exits(): void {
		$this->visit( self::PAGE );
		$this->assert_served( self::MARKDOWN_TYPE );

		$this->visit( self::TWIN );
		$this->assert_served( self::MARKDOWN_TYPE );
	}

	public function test_serves_the_page_the_twin_a_file_and_mcp_in_place_of_the_theme(): void {
		$markdown = Fake_Gateway::markdown_of( self::PAGE ) . "\n200 text/markdown; charset=utf-8";

		$this->assertSame( $markdown, self::answer_of( 'GET', self::PAGE, 200 ) );
		$this->assertSame( $markdown, self::answer_of( 'GET', self::TWIN, 404 ) );
		$this->assertSame( 'file ' . Fake_Gateway::FILES_URL . "/shop/ucp\n200 application/json; charset=utf-8", self::answer_of( 'GET', '/.well-known/ucp', 404 ) );
	}

	public function test_serves_our_llms_txt_over_the_404_and_over_the_site_own(): void {
		$ours = 'file ' . Fake_Gateway::FILES_URL . "/shop/llms.txt\n200 text/plain; charset=utf-8";

		$this->assertSame( $ours, self::answer_of( 'GET', '/llms.txt', 404 ) );
		$this->assertSame( $ours, self::answer_of( 'GET', '/llms.txt', 200 ) );
		$this->assertSame( "\n200 text/plain; charset=utf-8", self::answer_of( 'HEAD', '/llms.txt', 404 ) );
	}

	public function test_leaves_a_page_the_manifest_does_not_approve_to_the_theme(): void {
		$this->assertSame( "theme body\n200 text/html; charset=utf-8", self::answer_of( 'GET', '/about', 200 ) );
	}

	public static function mcp_methods(): array {
		return array(
			'POST'   => array( 'POST', Fake_Gateway::MCP_EVENT, 200 ),
			'DELETE' => array( 'DELETE', Fake_Gateway::MCP_EVENT, 200 ),
			'GET'    => array( 'GET', '', 405 ),
		);
	}

	#[DataProvider( 'mcp_methods' )]
	public function test_answers_mcp_only_over_the_final_404( string $method, string $body, int $status ): void {
		$this->serve_manifest( array( 'mcpUrl' => Fake_Gateway::URL . Fake_Gateway::MCP_ROUTE ) );

		$this->visit( '/mcp', $method );
		\WP_Fake::$is_404 = false;
		http_response_code( 200 );
		$this->assertSame( 'theme.php', apply_filters( 'template_include', 'theme.php' ) );

		$this->visit( '/mcp', $method );
		$this->expectOutputString( $body );
		// Constraint: exit_on_http_head runs the same decision as template_include, without ending this process.
		apply_filters( 'exit_on_http_head', true );
		$this->assertSame( $status, http_response_code() );
	}

	public function test_announces_the_twin_of_a_public_page_and_leaves_its_body_to_the_theme(): void {
		$this->serve_manifest( array( 'pathHashes' => array( hash( 'sha256', self::PAGE ) ) ) );
		$this->visit( self::PAGE, 'GET', self::HTML );

		$this->expectOutputString( '' );
		$this->assertSame( 'theme.php', apply_filters( 'template_include', 'theme.php' ) );
		$this->assertSame( array( '</docs/guide.md>; rel="alternate"; type="text/markdown"' ), \WP_Fake::$headers['link'] );
		$this->assertSame( array( 'Accept' ), \WP_Fake::$headers['vary'] );
	}

	public static function views_of_one_visitor(): array {
		return array(
			'draft'                 => array( static fn () => self::show_post( new \WP_Post( 7, 'draft' ) ) ),
			'private'               => array( static fn () => self::show_post( new \WP_Post( 7, 'private' ) ) ),
			'password'              => array( static fn () => self::show_post( new \WP_Post( 7, 'publish', 'secret' ) ) ),
			'logged-in cookie'      => array(
				static function (): void {
					$_COOKIE[ LOGGED_IN_COOKIE ] = 'session';
				},
			),
			'logged in by a plugin' => array( self::with_state( 'logged_in', true ) ),
			'preview'               => array( self::with_state( 'preview', true ) ),
			'redirect'              => array( static fn () => http_response_code( 302 ) ),
			'late denial'           => array( static fn () => http_response_code( 403 ) ),
			'cart page'             => array( self::with_state( 'woocommerce_pages', array( 'cart' => 7 ) ) ),
			'checkout page'         => array( self::with_state( 'woocommerce_pages', array( 'checkout' => 7 ) ) ),
			'account page'          => array( self::with_state( 'woocommerce_pages', array( 'myaccount' => 7 ) ) ),
			'checkout by filter'    => array( self::with_state( 'woocommerce_view', 'checkout' ) ),
			'cart shortcode'        => array( static fn () => self::show_post( new \WP_Post( 7, 'publish', '', '[woocommerce_cart]' ) ) ),
			'checkout block'        => array( static fn () => self::show_post( new \WP_Post( 7, 'publish', '', '<!-- wp:woocommerce/checkout -->' ) ) ),
			'store not launched'    => array( static fn () => update_option( 'woocommerce_coming_soon', 'yes' ) ),
			'site veto'             => array( static fn () => add_filter( Plugin::IS_PUBLIC, static fn (): bool => false ) ),
		);
	}

	#[DataProvider( 'views_of_one_visitor' )]
	public function test_leaves_a_page_that_is_not_public_to_wordpress( \Closure $arrange ): void {
		$this->visit( self::PAGE );
		$arrange();

		$this->assert_left_to_wordpress();
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	#[DataProvider( 'views_of_one_visitor' )]
	public function test_leaves_the_twin_of_a_page_that_is_not_public_to_wordpress( \Closure $arrange ): void {
		$this->visit( self::TWIN );
		$arrange();

		$this->assert_left_to_wordpress();
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public static function doubtful_pages(): array {
		return array(
			'query 404'            => array( self::PAGE, self::with_state( 'is_404', true ) ),
			'answer not HTML'      => array( self::PAGE, self::with_state( 'headers', array( 'content-type' => array( 'application/json' ) ) ) ),
			'marked private'       => array( self::PAGE, self::with_state( 'headers', self::HTML_TYPE + array( 'cache-control' => array( 'no-store, private' ) ) ) ),
			'list of posts'        => array( self::PAGE, self::with_state( 'singular', false ) ),
			'twin without a post'  => array( self::TWIN, self::with_state( 'posts', array() ) ),
			'twin of another path' => array( self::TWIN, self::with_state( 'home_url', 'https://site.test/shop' ) ),
			'twin the site owns'   => array( self::TWIN, self::with_state( 'is_404', false ) ),
		);
	}

	#[DataProvider( 'doubtful_pages' )]
	public function test_leaves_a_page_in_doubt_to_wordpress( string $path, \Closure $arrange ): void {
		$this->visit( $path );
		$arrange();

		$this->assert_left_to_wordpress();
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_recognises_a_twin_when_wordpress_lives_in_a_subdirectory(): void {
		$this->visit( self::TWIN );
		\WP_Fake::$home_url = 'https://site.test/docs';

		$this->assert_served( self::MARKDOWN_TYPE );
	}

	public function test_accepts_the_latest_posts_home_but_no_other_list(): void {
		\WP_Fake::$home                     = true;
		\WP_Fake::$options['show_on_front'] = 'posts';

		$this->assertTrue( Automatic_Mode::allows_page( '/', false ) );
		$this->assertTrue( Automatic_Mode::allows_page( '/', true ) );
		$this->assertFalse( Automatic_Mode::allows_page( '/blog', false ) );
	}

	public function test_a_file_never_replaces_an_answer_of_the_site(): void {
		$this->visit( '/.well-known/ucp' );
		http_response_code( 200 );

		$this->assert_left_to_wordpress();
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public static function site_filters(): array {
		return array( array( Plugin::PUBLIC_PATH ), array( Plugin::ORIGIN_404 ) );
	}

	#[DataProvider( 'site_filters' )]
	public function test_does_not_run_on_a_site_with_its_own_integration( string $filter ): void {
		foreach ( array( self::PAGE, '/llms.txt' ) as $path ) {
			$this->visit( $path );
			add_filter( $filter, static fn (): bool => true );

			$this->assert_left_to_wordpress();
			$this->assertSame( array(), \WP_Fake::$requests );
		}
	}

	public function test_does_not_answer_the_integration_hook_of_a_site_that_attests_nothing(): void {
		$this->visit( self::PAGE );

		$this->expectOutputString( '' );
		$this->assertFalse( apply_filters( Plugin::ORIGIN_RESPONSE, false ) );
	}

	public static function gateway_faults(): array {
		return array( array( Gateway_Fault::Down ), array( Gateway_Fault::ServerError ), array( Gateway_Fault::Garbage ), array( Gateway_Fault::Revoked ) );
	}

	#[DataProvider( 'gateway_faults' )]
	public function test_keeps_the_page_and_the_404_when_the_gateway_fails( Gateway_Fault $fault ): void {
		foreach ( array( self::PAGE, self::TWIN ) as $path ) {
			$this->gateway->recover();
			$this->visit( $path );
			$this->gateway->fail( $fault );

			$this->assert_left_to_wordpress();
		}
	}

	public function test_keeps_the_page_when_our_own_code_fails(): void {
		foreach ( array( self::PAGE, self::TWIN, '/llms.txt' ) as $path ) {
			$GLOBALS['wpdb'] = new Recording_Wpdb();
			$this->visit( $path );
			$GLOBALS['wpdb'] = self::broken_database();

			$this->assert_left_to_wordpress();
		}
	}

	public function test_a_failure_to_store_the_visit_never_reaches_the_finished_response(): void {
		$this->visit( self::PAGE );
		$this->assert_served( self::MARKDOWN_TYPE );
		$GLOBALS['wpdb'] = self::broken_database();

		do_action( 'shutdown' );

		$this->assertSame( 200, http_response_code() );
	}

	public function test_the_owner_can_keep_only_the_files_or_turn_it_off(): void {
		Automatic_Mode::choose( Automatic_Mode::FILES );
		$this->visit( '/.well-known/ucp' );
		$this->assert_served( array( 'application/json; charset=utf-8' ) );
		$this->visit( self::PAGE );
		$this->assert_left_to_wordpress();

		Automatic_Mode::choose( Automatic_Mode::OFF );
		$this->visit( '/.well-known/ucp' );
		$this->assert_left_to_wordpress();
	}

	#[RunInSeparateProcess]
	#[PreserveGlobalState( false )]
	public function test_a_membership_plugin_turns_pages_off_until_the_owner_turns_them_on(): void {
		Automatic_Mode::choose( Automatic_Mode::PAGES );
		define( 'PMPRO_VERSION', '3.0' );

		$this->visit( self::PAGE );
		$this->assert_left_to_wordpress();
		$this->visit( '/.well-known/ucp' );
		$this->assert_served( array( 'application/json; charset=utf-8' ) );
		$this->assertStringContainsString( 'Paid Memberships Pro is active', self::settings_html() );

		$_POST = array(
			Settings_Page::MODE_FIELD => Automatic_Mode::PAGES,
			Settings_Page::URL_FIELD  => Fake_Gateway::URL,
		);
		self::settings()->save();

		$this->visit( self::PAGE );
		$this->assert_served( self::MARKDOWN_TYPE );
	}

	public function test_settings_show_the_mode_in_use_and_save_the_choice(): void {
		$this->assertStringContainsString( 'Automatic, for pages and files.', self::settings_html() );

		$_POST = array( Settings_Page::MODE_FIELD => Automatic_Mode::OFF );
		self::settings()->save();

		$this->assertStringContainsString( 'Automatic mode is off.', self::settings_html() );

		$_POST = array( Settings_Page::MODE_FIELD => 'unknown' );
		self::settings()->save();

		$this->assertSame( Automatic_Mode::OFF, Automatic_Mode::current() );
	}

	public function test_settings_offer_no_switch_while_site_code_decides(): void {
		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );

		$html = self::settings_html();

		$this->assertStringContainsString( 'Site code.', $html );
		$this->assertStringNotContainsString( 'name="' . Settings_Page::MODE_FIELD . '"', $html );
	}
}
