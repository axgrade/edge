<?php
/**
 * In-memory stand-ins for the WordPress functions the plugin calls.
 *
 * @package AxGrade\Edge\Tests
 */

// phpcs:disable

final class WP_Fake {
	public static array $options    = array();
	public static array $transients = array();
	public static array $actions    = array();
	public static array $fired      = array();
	public static array $scheduled  = array();
	public static array $requests   = array();
	public static array $dns        = array();
	public static array $lookups    = array();
	public static array $headers    = array();
	public static bool $headers_sent = false;
	public static ?string $status_line = null;
	public static bool $external_object_cache = false;
	public static ?Closure $http    = null;
	public static ?Closure $before_write = null;
	public static array $curl_options = array();
	public static string $curl_body = 'ok';
	public static string $salt      = 'salt-one';
	public static bool $can_manage  = true;
	public static bool $nonce_ok    = true;
	public static ?string $redirect = null;
	public static bool $is_404      = false;
	public static array $locks     = array();
	public static array $sites     = array();
	public static int $blog        = 1;
	public static array $blog_stack = array();
	public static string $environment = 'production';
	public static bool $preview     = false;
	public static ?object $queried  = null;
	public static array $posts      = array();
	public static array $unsafe_urls = array();
	public static bool $singular    = false;
	public static bool $home        = false;
	public static bool $logged_in   = false;
	public static ?string $woocommerce_view = null;
	public static array $woocommerce_pages  = array();
	public static string $home_url  = 'https://site.test';

	public static function reset(): void {
		self::$options    = array();
		self::$transients = array();
		self::$actions    = array();
		self::$fired      = array();
		self::$scheduled  = array();
		self::$requests   = array();
		self::$dns        = array();
		self::$lookups    = array();
		self::$headers    = array();
		self::$headers_sent = false;
		self::$status_line = null;
		self::$external_object_cache = false;
		self::$http       = null;
		self::$before_write = null;
		self::$curl_options = array();
		self::$curl_body = 'ok';
		self::$salt       = 'salt-one';
		self::$can_manage = true;
		self::$nonce_ok   = true;
		self::$redirect   = null;
		self::$is_404     = false;
		self::$locks      = array();
		self::$sites      = array();
		self::$blog       = 1;
		self::$blog_stack = array();
		self::$environment = 'production';
		self::$preview    = false;
		self::$queried    = null;
		self::$posts      = array();
		self::$unsafe_urls = array();
		self::$singular   = false;
		self::$home       = false;
		self::$logged_in  = false;
		self::$woocommerce_view  = null;
		self::$woocommerce_pages = array();
		self::$home_url   = 'https://site.test';
		$_COOKIE          = array();
		$GLOBALS['wp_the_query'] = new WP_Query();
		\http_response_code( 200 );
	}

	public static function has_action( string $hook, $callback ): bool {
		return in_array( $callback, array_column( self::$actions[ $hook ] ?? array(), 0 ), true );
	}
}

final class WP_Fake_Exit extends RuntimeException {}

const MINUTE_IN_SECONDS = 60;
const LOGGED_IN_COOKIE  = 'wordpress_logged_in_test';

class WP_Error {
	public function __construct( public string $code = '', public string $message = '' ) {}
}

class WP {
	public array $query_vars = array();
}

class WP_Post {
	public function __construct( public int $ID = 1, public string $post_status = 'publish', public string $post_password = '', public string $post_content = '' ) {}
}

class WP_Query {}

class WP_Http {
	public function block_request( $url ) {
		return false;
	}
}

function wp_parse_url( $url, $component = -1 ) {
	return parse_url( $url, $component );
}

function get_option( $name, $default = false ) {
	return WP_Fake::$options[ $name ] ?? $default;
}

function update_option( $name, $value, $autoload = null ) {
	WP_Fake::$before_write?->__invoke( $name );
	WP_Fake::$options[ $name ] = $value;

	return true;
}

function delete_option( $name ) {
	$deleted = array_key_exists( $name, WP_Fake::$options );
	unset( WP_Fake::$options[ $name ] );

	if ( str_starts_with( $name, '_transient_' ) && ! str_starts_with( $name, '_transient_timeout_' ) ) {
		$key     = substr( $name, strlen( '_transient_' ) );
		$deleted = $deleted || array_key_exists( $key, WP_Fake::$transients );
		unset( WP_Fake::$transients[ $key ] );
	}

	return $deleted;
}

function get_transient( $name ) {
	return WP_Fake::$transients[ $name ][0] ?? false;
}

function set_transient( $name, $value, $expiration = 0 ) {
	WP_Fake::$before_write?->__invoke( $name );

	if ( ! wp_using_ext_object_cache() ) {
		if ( $expiration > 0 ) {
			WP_Fake::$options[ '_transient_timeout_' . $name ] = time() + $expiration;
		}

		$option = '_transient_' . $name;

		if ( false === WP_Fake::$before_write?->__invoke( $option ) ) {
			return false;
		}

		WP_Fake::$options[ $option ] = $value;
	}

	WP_Fake::$transients[ $name ] = array( $value, $expiration );

	return true;
}

function delete_transient( $name ) {
	if ( wp_using_ext_object_cache() ) {
		unset( WP_Fake::$transients[ $name ] );

		return true;
	}

	$deleted = delete_option( '_transient_' . $name );

	if ( $deleted ) {
		delete_option( '_transient_timeout_' . $name );
	}

	return $deleted;
}

function add_action( $hook, $callback, $priority = 10, $args = 1 ) {
	if ( ! WP_Fake::has_action( $hook, $callback ) ) {
		WP_Fake::$actions[ $hook ][] = array( $callback, $priority );
	}

	return true;
}

function add_filter( $hook, $callback, $priority = 10, $args = 1 ) {
	return add_action( $hook, $callback, $priority, $args );
}

function do_action( $hook, ...$args ) {
	WP_Fake::$fired[] = array( $hook, $args );

	foreach ( array_column( WP_Fake::$actions[ $hook ] ?? array(), 0 ) as $callback ) {
		$callback( ...$args );
	}
}

function register_activation_hook( $file, $callback ) {}

function register_deactivation_hook( $file, $callback ) {}

function is_admin() {
	return false;
}

function is_ssl() {
	return false;
}

function wp_next_scheduled( $hook, $args = array() ) {
	return WP_Fake::$scheduled[ $hook ] ?? false;
}

function wp_schedule_single_event( $timestamp, $hook, $args = array() ) {
	WP_Fake::$before_write?->__invoke( $hook );
	WP_Fake::$scheduled[ $hook ] = $timestamp;

	return true;
}

function wp_clear_scheduled_hook( $hook, $args = array() ) {
	unset( WP_Fake::$scheduled[ $hook ] );

	return 1;
}

function wp_doing_cron() {
	return false;
}

function status_header( $status ) {
	$protocol    = wp_get_server_protocol();
	$description = 200 === $status ? 'OK' : '';
	$line        = apply_filters( 'status_header', rtrim( "$protocol $status $description" ), $status, $description, $protocol );

	\AxGrade\Edge\header( $line, true, $status );
}

function get_status_header_desc( $code ) {
	return array(
		200 => 'OK',
		304 => 'Not Modified',
	)[ $code ] ?? '';
}

function wp_get_server_protocol() {
	return 'HTTP/1.1';
}

function wp_salt( $scheme = 'auth' ) {
	return WP_Fake::$salt . $scheme;
}

function wp_json_encode( $value ) {
	return json_encode( $value );
}

function is_wp_error( $thing ) {
	return $thing instanceof WP_Error;
}

function wp_remote_request( $url, $args = array() ) {
	WP_Fake::$requests[] = array( $url, $args );

	return ( WP_Fake::$http )( $url, $args );
}

function wp_remote_retrieve_response_code( $response ) {
	return $response['response']['code'] ?? '';
}

function wp_remote_retrieve_body( $response ) {
	return $response['body'] ?? '';
}

function wp_remote_retrieve_headers( $response ) {
	return $response['headers'] ?? array();
}

function current_user_can( $capability ) {
	return WP_Fake::$can_manage;
}

function check_admin_referer( $action ) {
	if ( ! WP_Fake::$nonce_ok ) {
		throw new WP_Fake_Exit( 'nonce' );
	}

	return 1;
}

function wp_die( $message = '', $code = 0 ) {
	throw new WP_Fake_Exit( 'die' );
}

function wp_unslash( $value ) {
	return stripslashes( $value );
}

function sanitize_text_field( $value ) {
	return trim( strip_tags( $value ) );
}

function admin_url( $path = '' ) {
	return 'http://shop.example.test/wp-admin/' . $path;
}

function wp_safe_redirect( $location ) {
	WP_Fake::$redirect = $location;

	return true;
}

function esc_html( $text ) {
	return htmlspecialchars( $text, ENT_QUOTES );
}

function esc_attr( $text ) {
	return htmlspecialchars( $text, ENT_QUOTES );
}

function esc_url( $url ) {
	return $url;
}

function esc_html__( $text, $domain = 'default' ) {
	return esc_html( $text );
}

function wp_nonce_field( $action ) {
	echo '<input type="hidden" name="_wpnonce" value="nonce">';
}

function submit_button( $text ) {
	echo '<button>' . esc_html( $text ) . '</button>';
}

function add_options_page( ...$args ) {}

function get_current_user_id() {
	return 1;
}

function is_404() {
	return WP_Fake::$is_404;
}

function wp_cache_delete( $key, $group = '' ) {}

function wp_using_ext_object_cache() {
	return WP_Fake::$external_object_cache;
}

function wp_installing() {
	return false;
}

function maybe_unserialize( $value ) {
	return is_string( $value ) && str_starts_with( $value, 'a:' ) ? unserialize( $value ) : $value;
}

function is_multisite() {
	return array() !== WP_Fake::$sites;
}

function get_current_network_id() {
	return 1;
}

function get_sites( $args ) {
	return array_slice( WP_Fake::$sites, $args['offset'], $args['number'] );
}

function switch_to_blog( $id ) {
	WP_Fake::$blog_stack[] = WP_Fake::$blog;
	WP_Fake::$blog         = $id;
	$GLOBALS['wpdb']->prefix  = 'wp_' . $id . '_';
	$GLOBALS['wpdb']->options = 'wp_' . $id . '_options';
}

function restore_current_blog() {
	WP_Fake::$blog = array_pop( WP_Fake::$blog_stack );
	$GLOBALS['wpdb']->prefix  = 1 === WP_Fake::$blog ? 'wp_' : 'wp_' . WP_Fake::$blog . '_';
	$GLOBALS['wpdb']->options = $GLOBALS['wpdb']->prefix . 'options';
}

function wp_unschedule_hook( $hook ) {
	WP_Fake::$fired[] = array( 'unscheduled', WP_Fake::$blog );
	wp_clear_scheduled_hook( $hook );
}

function is_preview() {
	return WP_Fake::$preview;
}

function wp_get_environment_type() {
	return WP_Fake::$environment;
}

function wp_http_validate_url( $url ) {
	return in_array( $url, WP_Fake::$unsafe_urls, true ) ? false : $url;
}

function home_url( $path = '' ) {
	return WP_Fake::$home_url . $path;
}

function url_to_postid( $url ) {
	return WP_Fake::$posts[ $url ]->ID ?? 0;
}

function get_post( $id ) {
	foreach ( WP_Fake::$posts as $post ) {
		if ( $post->ID === $id ) {
			return $post;
		}
	}

	return null;
}

function get_queried_object() {
	return WP_Fake::$queried;
}

function get_post_status( $post ) {
	return $post->post_status;
}

function has_filter( $hook ) {
	return ! empty( WP_Fake::$actions[ $hook ] );
}

function apply_filters( $hook, $value, ...$args ) {
	foreach ( array_column( WP_Fake::$actions[ $hook ] ?? array(), 0 ) as $callback ) {
		$value = $callback( $value, ...$args );
	}

	return $value;
}

function __( $text, $domain = 'default' ) {
	return $text;
}

function esc_html_e( $text, $domain = 'default' ) {
	echo esc_html( $text );
}

function checked( $value, $current ) {
	echo $value === $current ? " checked='checked'" : '';
}

function is_user_logged_in() {
	return WP_Fake::$logged_in;
}

function is_singular() {
	return WP_Fake::$singular;
}

function is_home() {
	return WP_Fake::$home;
}

function is_post_publicly_viewable( $post ) {
	return 'publish' === $post->post_status;
}

function get_permalink( $post ) {
	return array_search( $post, WP_Fake::$posts, true );
}

function has_shortcode( $content, $tag ) {
	return str_contains( $content, '[' . $tag . ']' );
}

function has_block( $name, $post ) {
	return str_contains( $post->post_content, '<!-- wp:' . $name . ' ' );
}

function wc_get_page_id( $page ) {
	return WP_Fake::$woocommerce_pages[ $page ] ?? -1;
}

function is_cart() {
	return 'cart' === WP_Fake::$woocommerce_view;
}

function is_checkout() {
	return 'checkout' === WP_Fake::$woocommerce_view;
}

function is_account_page() {
	return 'myaccount' === WP_Fake::$woocommerce_view;
}
