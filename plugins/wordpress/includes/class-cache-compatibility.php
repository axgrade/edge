<?php
/**
 * Keeps page cache plugins from storing an agent response.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * WP Rocket, W3 Total Cache, LiteSpeed Cache and WP Super Cache all honour DONOTCACHEPAGE; LiteSpeed also takes its own action.
 * Another page cache drop-in gives no such guarantee, so negotiation is turned off and only the discovery files stay.
 */
final class Cache_Compatibility {

	// Constraint: a constant each supported plugin defines while active.
	const KNOWN_PAGE_CACHES = array(
		'WP_ROCKET_VERSION' => 'WP Rocket',
		'W3TC'              => 'W3 Total Cache',
		'LSCWP_V'           => 'LiteSpeed Cache',
		'WPCACHEHOME'       => 'WP Super Cache',
	);

	/**
	 * Whether every active page cache is one that honours the exclusion.
	 */
	public function allows_negotiation(): bool {
		$has_page_cache = defined( 'WP_CACHE' ) && WP_CACHE && file_exists( WP_CONTENT_DIR . '/advanced-cache.php' );

		if ( ! $has_page_cache ) {
			return true;
		}

		foreach ( array_keys( self::KNOWN_PAGE_CACHES ) as $constant ) {
			if ( defined( $constant ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Marks the response being sent as never cacheable as a page.
	 */
	public function exclude_current_response(): void {
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true );
		}

		do_action( 'litespeed_control_set_nocache', 'axgrade edge agent response' );
	}
}
