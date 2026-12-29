<?php
/**
 * Helpers for PHP and WordPress runtime operations.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Appends a header (the Link alternate by default) to an unsent 2xx HTML response.
 *
 * @param string $link Header value.
 * @param string $name Header name.
 */
function add_alternate_link( string $link, string $name = Contract::HEADER_LINK ): void {
	$status = http_response_code();
	$is_ok  = is_int( $status ) && $status >= 200 && $status < 300;

	if ( ! headers_sent() && $is_ok && has_html_content_type() ) {
		header( $name . ': ' . $link, false );
	}
}

/**
 * Checks the origin's prepared Content-Type before its body is written.
 */
function has_html_content_type(): bool {
	return array() !== array_filter(
		headers_list(),
		static fn ( string $header ): bool => 1 === preg_match( '#^content-type:\s*text/html(?:\s*;|\s*$)#i', $header )
	);
}

/**
 * Whether WordPress itself would answer the canonical page publicly, read after the main query.
 *
 * @param string $path    Canonical HTML path.
 * @param bool   $is_twin Whether the request is the `.md` twin, which WordPress answers with a 404.
 */
function is_public_view( string $path, bool $is_twin ): bool {
	if ( is_preview() || ( defined( 'LOGGED_IN_COOKIE' ) && isset( $_COOKIE[ LOGGED_IN_COOKIE ] ) ) ) {
		return false;
	}

	if ( $is_twin ) {
		$post = post_at( $path );

		// Constraint: below a subdirectory a path without a post may be another application's or a draft's, so it is refused.
		if ( null === $post && '' !== home_path() ) {
			return false;
		}
	} elseif ( is_404() ) {
		return false;
	} else {
		$post = get_queried_object();
	}

	return ! $post instanceof \WP_Post || ( 'publish' === get_post_status( $post ) && '' === $post->post_password );
}

/**
 * Path of the subdirectory WordPress answers in, without a trailing slash; empty at the root of the host.
 */
function home_path(): string {
	return rtrim( (string) wp_parse_url( home_url(), PHP_URL_PATH ), '/' );
}

/**
 * The post WordPress resolves a path of the host to, whatever its status; null when there is none.
 *
 * @param string $path Canonical HTML path, with the subdirectory.
 */
function post_at( string $path ): ?\WP_Post {
	$home_path = home_path();

	if ( ! str_starts_with( $path . '/', $home_path . '/' ) ) {
		return null;
	}

	// Constraint: home_url() adds the subdirectory again.
	$id   = url_to_postid( home_url( substr( $path, strlen( $home_path ) ) ) );
	$post = $id > 0 ? get_post( $id ) : null;

	return $post instanceof \WP_Post ? $post : null;
}

/**
 * SHA-256 of the plugin's PHP sources, so the gateway knows the exact build running.
 *
 * @param string $plugin_dir Plugin directory.
 */
function build_hash( string $plugin_dir ): string {
	$files = array_merge( glob( $plugin_dir . '/*.php' ), glob( $plugin_dir . '/includes/*.php' ) );
	$hash  = hash_init( 'sha256' );

	sort( $files );

	foreach ( $files as $file ) {
		hash_update_file( $hash, $file );
	}

	return hash_final( $hash );
}

/**
 * Resolves each approved discovery hostname once in the manifest cron worker.
 *
 * @param Config           $config   Installation config.
 * @param Discovery_File[] $files    Validated manifest entries.
 * @param int              $lifetime Manifest cache lifetime in seconds.
 */
function prime_discovery_peers( Config $config, array $files, int $lifetime ): void {
	$peers = array();

	foreach ( $files as $file ) {
		// Constraint: the reject_unsafe_urls check of wp_safe_remote_get; the transport below pins the vetted IP.
		if ( is_fixture_gateway( $file->url ) || ( new \WP_Http() )->block_request( $file->url ) || false === wp_http_validate_url( $file->url ) ) {
			continue;
		}

		$host = strtolower( wp_parse_url( $file->url, PHP_URL_HOST ) );

		if ( isset( $peers[ $host ] ) || false !== filter_var( $host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 ) ) {
			continue;
		}

		$ips            = gethostbynamel( $host );
		$peers[ $host ] = $ips && count( $ips ) === count( array_filter( $ips, is_public_ipv4( ... ) ) ) ? $ips[0] : '';
	}

	$config->cache( $config->state( Manifest_Store::PEERS_TRANSIENT ), $peers, $lifetime );
}

/**
 * Gets a pinned peer without resolving DNS on a visitor request.
 *
 * @param Config $config Installation config.
 * @param string $url    Validated discovery URL.
 */
function discovery_peer_of( Config $config, string $url ): ?string {
	$host = strtolower( wp_parse_url( $url, PHP_URL_HOST ) );

	if ( false !== filter_var( $host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 ) ) {
		return is_public_ipv4( $host ) ? $host : null;
	}

	$peers = get_transient( $config->state( Manifest_Store::PEERS_TRANSIENT ) );
	$ip    = $peers[ $host ] ?? '';

	return is_string( $ip ) && is_public_ipv4( $ip ) ? $ip : null;
}

/**
 * Keeps one cron event per installation, moving it forward when work is due sooner.
 *
 * @param string $hook      Cron hook.
 * @param Config $config   Installation config.
 * @param int    $at       Earliest dispatch time.
 */
function schedule_edge_job( string $hook, Config $config, int $at ): void {
	if ( ! $config->is_current() ) {
		return;
	}

	$args = array( $config->revision );
	$next = wp_next_scheduled( $hook, $args );

	if ( false === $next || $next > $at ) {
		if ( false !== $next ) {
			wp_clear_scheduled_hook( $hook, $args );
		}

		try {
			wp_schedule_single_event( $at, $hook, $args );
		} finally {
			$retired = $config->discard_if_retired( static fn () => wp_clear_scheduled_hook( $hook, $args ) );
		}

		if ( $retired ) {
			return;
		}
	}

	if ( $at <= time() && ! wp_doing_cron() && ! ( defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON )
		&& ! ( defined( 'ALTERNATE_WP_CRON' ) && ALTERNATE_WP_CRON ) ) {
		// Order: WordPress may check for due cron work before routing queues this job.
		add_action( 'shutdown', __NAMESPACE__ . '\\wake_edge_cron', PHP_INT_MAX );
	}
}

/**
 * Starts WordPress's normal loopback worker without flushing the visitor response.
 */
function wake_edge_cron(): void {
	spawn_cron();
}

/**
 * Holds a database-session lock shared by PHP requests of this site.
 *
 * @param string   $name    Lock name.
 * @param int      $wait    Maximum wait for the lock in seconds.
 * @param callable $work    Work that owns the lock.
 */
function with_site_lock( string $name, int $wait, callable $work ): void {
	global $wpdb;

	$lock = hash( 'sha256', DB_NAME . '|' . $wpdb->options . '|' . $name );

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- advisory locks belong to the live database session.
	if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, %d)', $lock, $wait ) ) ) {
		return;
	}

	try {
		$work();
	} finally {
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- release the lock on the same database session.
		$wpdb->get_var( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
	}
}

/**
 * Runs cleanup for each blog in the selected scope.
 *
 * @param callable $work       Cleanup for the current blog.
 * @param int      $network_id Network ID, or zero for every network.
 */
function for_each_site( callable $work, int $network_id = 0 ): void {
	if ( ! is_multisite() ) {
		$work();

		return;
	}

	$limit = 100;

	for ( $offset = 0; ; $offset += $limit ) {
		$sites = get_sites(
			array(
				'fields'     => 'ids',
				'network_id' => $network_id,
				'number'     => $limit,
				'offset'     => $offset,
				'orderby'    => 'id',
				'order'      => 'ASC',
			)
		);

		foreach ( $sites as $site ) {
			switch_to_blog( (int) $site );

			try {
				$work();
			} finally {
				restore_current_blog();
			}
		}

		if ( count( $sites ) < $limit ) {
			return;
		}
	}//end for
}
