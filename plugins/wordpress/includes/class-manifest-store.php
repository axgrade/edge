<?php
/**
 * Keeps the installation manifest fresh.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Manifest in a transient, refreshed by a separate WP-Cron request.
 */
final class Manifest_Store {

	const TRANSIENT       = 'axgrade_edge_manifest';
	const PEERS_TRANSIENT = 'axgrade_edge_discovery_peers';
	const RETRY_OPTION    = 'axgrade_edge_manifest_retry_at';
	const CRON_HOOK       = 'axgrade_edge_refresh_manifest';
	const LOCK            = 'axgrade_edge_manifest_lock';

	/**
	 * Dependencies.
	 *
	 * @param Config             $config     Installation config.
	 * @param Gateway_Client     $gateway    Gateway.
	 * @param Step_Aside         $step_aside Receives the manifest's quota signal.
	 * @param Operator_Directory $directory Downloaded with the manifest, never during a request.
	 */
	public function __construct(
		private readonly Config $config,
		private readonly Gateway_Client $gateway,
		private readonly Step_Aside $step_aside,
		private readonly Operator_Directory $directory,
	) {}

	/**
	 * The usable manifest, or null to pass everything through; a refresh it needs runs after the response.
	 */
	public function read(): ?Manifest {
		if ( $this->gateway->is_revoked() ) {
			$this->schedule_refresh();

			return null;
		}

		$stored    = $this->stored();
		$freshness = $this->freshness( $stored );

		// Constraint: a human page view never waits for the manifest gateway call.
		if ( Manifest_Freshness::Fresh !== $freshness ) {
			$this->schedule_refresh();
		}

		return Manifest_Freshness::Expired === $freshness ? null : $stored['manifest'];
	}

	/**
	 * Downloads the manifest from WP-Cron unless a failed attempt is too recent.
	 */
	public function refresh(): void {
		with_site_lock( $this->config->state( self::LOCK ), 0, $this->refresh_locked( ... ) );
	}

	/**
	 * Refreshes while holding the installation lock.
	 */
	private function refresh_locked(): void {
		if ( ! $this->config->is_current() ) {
			return;
		}

		$retry_name = $this->config->state( self::RETRY_OPTION );
		$cache_name = $this->config->state( self::TRANSIENT );
		wp_cache_delete( $retry_name, 'options' );
		wp_cache_delete( 'notoptions', 'options' );

		if ( ! wp_using_ext_object_cache() ) {
			wp_cache_delete( '_transient_' . $cache_name, 'options' );
			wp_cache_delete( '_transient_timeout_' . $cache_name, 'options' );
		}

		$retry_at = (float) get_option( $this->config->state( self::RETRY_OPTION ), 0 );

		if ( $this->config->now() < $retry_at ) {
			return;
		}

		$stored = $this->stored();
		$reply  = $this->gateway->call(
			Contract::GATEWAY_MANIFEST,
			$this->config->gateway_timeout,
			Gateway_Access::Revocable,
			array(),
			null,
			$stored['etag'] ?? null
		);

		if ( ! $this->config->is_current() ) {
			return;
		}

		try {
			update_option( $retry_name, $this->config->now() + $this->config->manifest_retry, false );
		} finally {
			$retired = $this->config->discard_if_retired( static fn () => delete_option( $retry_name ) );
		}

		if ( $retired ) {
			return;
		}

		$this->schedule_refresh();

		// Order: an unreachable gateway keeps the stale manifest; an invalid one drops it.
		if ( null === $reply || ! $reply->is_ok() ) {
			return;
		}

		// Constraint: ADR-384 — a 304 keeps the manifest; only its age resets.
		if ( Contract::NOT_MODIFIED === $reply->status ) {
			if ( null !== $stored ) {
				$this->store( $stored['text'], $stored['manifest'], $stored['etag'] );
			}

			return;
		}

		$manifest = Manifest::parse( $reply->body );

		if ( null === $manifest ) {
			delete_transient( $this->config->state( self::TRANSIENT ) );

			return;
		}

		$this->step_aside->update( $manifest->step_aside );

		$this->store( $reply->body, $manifest, etag_of( $reply->header( Contract::HEADER_ETAG ) ) );
	}

	/**
	 * Saves a good manifest and plans its next refresh.
	 *
	 * @param string      $text     Manifest JSON as received.
	 * @param Manifest    $manifest Parsed manifest.
	 * @param string|null $etag     ETag of the reply that carried it.
	 */
	private function store( string $text, Manifest $manifest, ?string $etag ): void {
		$now = $this->config->now();

		// Keep the validator and the body for a 304 even after the manifest stops being usable.
		$lifetime = (int) max( 1, ceil( $manifest->ttl_seconds + $manifest->stale_window_seconds ) ) + $this->config->manifest_retry;

		$cached = $this->config->cache(
			$this->config->state( self::TRANSIENT ),
			array(
				'text'       => $text,
				'fetched_at' => $now,
				'etag'       => $etag,
			),
			$lifetime
		);

		if ( ! $cached ) {
			return;
		}

		delete_option( $this->config->state( self::RETRY_OPTION ) );
		$this->gateway->restore();

		$args = array( $this->config->revision );
		wp_clear_scheduled_hook( self::CRON_HOOK, $args );
		schedule_edge_job( self::CRON_HOOK, $this->config, (int) ceil( $now + $manifest->ttl_seconds ) );

		prime_discovery_peers( $this->config, $manifest->files, $lifetime );
		// Constraint: a new manifest drops a path it no longer lists from the report, and a due interval resends it.
		( new Discovery_Origin_Reporter( $this->config, $this->gateway ) )->observe( array_column( $manifest->files, 'path' ) );
		$this->directory->refresh( $manifest->operator_directory_version );
	}

	/**
	 * Stored manifest, its JSON, fetch time and ETag; null when none is stored.
	 *
	 * @return array{manifest:Manifest,text:string,fetched_at:float,etag:?string}|null
	 */
	private function stored(): ?array {
		$fields   = fields_of( get_transient( $this->config->state( self::TRANSIENT ) ) );
		$text     = text_of( $fields['text'] ?? null ) ?? '';
		$manifest = Manifest::parse( $text );

		if ( null === $manifest ) {
			return null;
		}

		return array(
			'manifest'   => $manifest,
			'text'       => $text,
			'fetched_at' => (float) seconds_of( $fields['fetched_at'] ?? null ),
			'etag'       => etag_of( $fields['etag'] ?? null ),
		);
	}

	/**
	 * Age of the stored manifest against its ttl and stale window.
	 *
	 * @param array{manifest:Manifest,fetched_at:float}|null $stored Stored manifest.
	 */
	private function freshness( ?array $stored ): Manifest_Freshness {
		if ( null === $stored ) {
			return Manifest_Freshness::Expired;
		}

		$manifest = $stored['manifest'];
		$age      = $this->config->now() - $stored['fetched_at'];

		if ( $age < $manifest->ttl_seconds ) {
			return Manifest_Freshness::Fresh;
		}

		return $age < $manifest->ttl_seconds + $manifest->stale_window_seconds
			? Manifest_Freshness::Stale
			: Manifest_Freshness::Expired;
	}

	/**
	 * Plans a refresh in the cron worker, respecting the retry deadline.
	 */
	private function schedule_refresh(): void {
		$retry_at = (float) get_option( $this->config->state( self::RETRY_OPTION ), 0 );
		$at       = (int) max( floor( $this->config->now() ), ceil( $retry_at ) );

		schedule_edge_job( self::CRON_HOOK, $this->config, $at );
	}
}
