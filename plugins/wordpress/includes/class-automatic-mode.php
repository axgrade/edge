<?php
/**
 * Automatic mode: the plugin decides by itself what the origin integration would attest.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Reads WordPress's own state at its last step before the template; anything not clearly public stays with WordPress.
 */
final class Automatic_Mode {

	const OPTION = 'axgrade_edge_automatic_mode';

	const PAGES = 'pages';
	const FILES = 'files';
	const OFF   = 'off';

	// Constraint: these plugins hide content inside a normal 200 page, which WordPress has no common signal for. One constant
	// or function each defines while active. A plugin that redirects, denies or answers no-store needs no entry.
	const RESTRICTED_ACCESS_PLUGINS = array(
		'MEPR_VERSION'                => 'MemberPress',
		'PMPRO_VERSION'               => 'Paid Memberships Pro',
		'wc_memberships'              => 'WooCommerce Memberships',
		'RCP_PLUGIN_VERSION'          => 'Restrict Content',
		'UM_VERSION'                  => 'Ultimate Member',
		'SIMPLE_WP_MEMBERSHIP_VER'    => 'Simple Membership',
		'WPMEM_VERSION'               => 'WP-Members',
		'WS_PLUGIN__S2MEMBER_VERSION' => 's2Member',
		'LEARNDASH_VERSION'           => 'LearnDash',
	);

	// Constraint: WooCommerce page key => shortcode and block that render it; a translated copy has another page ID.
	const WOOCOMMERCE_PAGES = array(
		'cart'      => array( 'woocommerce_cart', 'woocommerce/cart' ),
		'checkout'  => array( 'woocommerce_checkout', 'woocommerce/checkout' ),
		'myaccount' => array( 'woocommerce_my_account', null ),
	);

	/**
	 * Whether the site registered its own attestation, which turns automatic mode off.
	 */
	public static function is_replaced_by_site_code(): bool {
		return has_filter( Plugin::PUBLIC_PATH ) || has_filter( Plugin::ORIGIN_404 );
	}

	/**
	 * What automatic mode serves: the owner's choice, or the default for the active plugins.
	 */
	public static function current(): string {
		$chosen = get_option( self::OPTION );

		return self::is_mode( $chosen ) ? $chosen : self::default_mode();
	}

	/**
	 * Saves the owner's choice. The default is never stored, so a membership plugin activated later still turns pages off.
	 *
	 * @param string $mode Submitted mode.
	 */
	public static function choose( string $mode ): void {
		if ( self::default_mode() === $mode ) {
			delete_option( self::OPTION );
		} elseif ( self::is_mode( $mode ) ) {
			update_option( self::OPTION, $mode );
		}
	}

	/**
	 * Name of an active plugin that restricts content by visitor, or null.
	 */
	public static function restricted_access_plugin(): ?string {
		foreach ( self::RESTRICTED_ACCESS_PLUGINS as $symbol => $name ) {
			if ( defined( $symbol ) || function_exists( $symbol ) ) {
				return $name;
			}
		}

		return null;
	}

	/**
	 * Whether any anonymous visitor may read the page, after is_public_view() accepted it.
	 *
	 * @param string $path    Canonical HTML path.
	 * @param bool   $is_twin Whether the request is the `.md` twin, which WordPress answers with a 404.
	 */
	public static function allows_page( string $path, bool $is_twin ): bool {
		$has_woocommerce = function_exists( 'wc_get_page_id' );

		// Constraint: a store that is not launched answers "coming soon" with status 200.
		if ( is_user_logged_in() || ( ! $is_twin && self::is_marked_private() )
			|| ( $has_woocommerce && 'yes' === get_option( 'woocommerce_coming_soon' ) ) ) {
			return false;
		}

		if ( $is_twin ) {
			$post = self::post_at( $path );
		} else {
			$post = is_singular() ? get_queried_object() : null;
		}

		if ( ! $post instanceof \WP_Post ) {
			// Constraint: the latest-posts home is the only page without a post whose twin can be recognised.
			return Contract::ROOT_PATH === $path && 'posts' === get_option( 'show_on_front' ) && ( $is_twin || is_home() );
		}

		return $post->ID > 0 && '' === $post->post_password && is_post_publicly_viewable( $post )
			&& ! ( $has_woocommerce && self::is_woocommerce_personal_page( $post ) );
	}

	/**
	 * Whether a value is one of the modes.
	 *
	 * @param mixed $mode Stored or submitted value.
	 */
	private static function is_mode( mixed $mode ): bool {
		return in_array( $mode, array( self::PAGES, self::FILES, self::OFF ), true );
	}

	/**
	 * Pages and files, or only files while a plugin restricts content by visitor.
	 */
	private static function default_mode(): string {
		return null === self::restricted_access_plugin() ? self::PAGES : self::FILES;
	}

	/**
	 * Whether the prepared response says it belongs to one visitor.
	 */
	private static function is_marked_private(): bool {
		return array() !== array_filter(
			headers_list(),
			static fn ( string $header ): bool => 1 === preg_match( '#^cache-control:.*\b(?:private|no-store)\b#i', $header )
		);
	}

	/**
	 * The post whose own address is the path; null when WordPress would redirect it or shows a list there.
	 *
	 * @param string $path Canonical HTML path.
	 */
	private static function post_at( string $path ): ?\WP_Post {
		$home_path = rtrim( (string) wp_parse_url( home_url(), PHP_URL_PATH ), '/' );

		if ( ! str_starts_with( $path, $home_path . '/' ) ) {
			return null;
		}

		$id   = url_to_postid( home_url( substr( $path, strlen( $home_path ) ) ) );
		$post = $id > 0 ? get_post( $id ) : null;

		if ( ! $post instanceof \WP_Post ) {
			return null;
		}

		$permalink = (string) wp_parse_url( (string) get_permalink( $post ), PHP_URL_PATH );

		return rawurldecode( rtrim( $permalink, '/' ) ) === rawurldecode( rtrim( $path, '/' ) ) ? $post : null;
	}

	/**
	 * Whether the post is the cart, the checkout or the account, by WooCommerce's own answer or by what the post renders.
	 *
	 * @param \WP_Post $post Requested post.
	 */
	private static function is_woocommerce_personal_page( \WP_Post $post ): bool {
		if ( is_cart() || is_checkout() || is_account_page() ) {
			return true;
		}

		foreach ( self::WOOCOMMERCE_PAGES as $page => [ $shortcode, $block ] ) {
			if ( wc_get_page_id( $page ) === $post->ID || has_shortcode( $post->post_content, $shortcode )
				|| ( null !== $block && has_block( $block, $post ) ) ) {
				return true;
			}
		}

		return false;
	}
}
