<?php
/**
 * Resolved configuration of one installation, with every tunable value.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Values the components receive; tests replace the clock and the tunables.
 */
final class Config {

	/**
	 * Trusted gateway base URL without a trailing slash.
	 *
	 * @var string|null
	 */
	public readonly ?string $gateway_url;

	/**
	 * Namespace belonging to this configuration, including rotations back to a previous key.
	 *
	 * @var string
	 */
	public readonly string $revision;

	/**
	 * Whether this configuration came from the saved installation.
	 *
	 * @var bool
	 */
	private readonly bool $persisted;

	/**
	 * Returns the current time in seconds.
	 *
	 * @var \Closure
	 */
	public readonly \Closure $clock;

	/**
	 * Applies defaults once.
	 *
	 * @param string        $gateway_url          Gateway base URL from the settings; empty for the default.
	 * @param string        $key                  Edge key.
	 * @param string        $edge_header          X-AxGrade-Edge value.
	 * @param bool          $negotiation_enabled  Whether the origin and the page cache allow negotiation.
	 * @param \Closure|null $clock                Returns the current time in seconds.
	 * @param float         $gateway_timeout      Seconds.
	 * @param float         $representation_timeout Seconds.
	 * @param float         $discovery_timeout    Seconds.
	 * @param float         $mcp_timeout          MCP relay timeout, in seconds.
	 * @param int           $manifest_retry       Seconds between manifest attempts while the gateway fails.
	 * @param int           $cache_ttl            Seconds a representation or discovery file stays in the cache.
	 * @param int           $max_visit_aggregates Telemetry buffer bound.
	 * @param int           $flush_interval       Seconds between telemetry batches.
	 * @param int           $flush_threshold      Aggregates that trigger a batch.
	 * @param string|null   $revision             Installation configuration revision.
	 */
	public function __construct(
		string $gateway_url,
		public readonly string $key,
		public readonly string $edge_header,
		public readonly bool $negotiation_enabled = true,
		?\Closure $clock = null,
		// Constraint: ADR-287 §5 — short timeouts; a slow gateway falls back to the origin.
		public readonly float $gateway_timeout = 2.0,
		public readonly float $representation_timeout = 1.5,
		public readonly float $discovery_timeout = 1.5,
		// Constraint: an MCP server slower than this keeps the origin's 404.
		public readonly float $mcp_timeout = 20.0,
		// Constraint: a down gateway is asked for the manifest at most this often, so it adds no latency.
		public readonly int $manifest_retry = 30,
		public readonly int $cache_ttl = 300,
		// Constraint: AXG-590 — bounded telemetry, sent in batches every minute or at 500 aggregates.
		public readonly int $max_visit_aggregates = 1000,
		public readonly int $flush_interval = 60,
		public readonly int $flush_threshold = 500,
		?string $revision = null,
	) {
		$this->persisted   = null !== $revision;
		$this->gateway_url = gateway_url_of( $gateway_url );
		$this->revision    = $revision ?? substr( hash( 'sha256', $gateway_url . '|' . $key ), 0, 32 );
		$this->clock       = $clock ?? static fn (): float => microtime( true );
	}

	/**
	 * Names a stored value owned by this revision.
	 *
	 * @param string $name Base state name.
	 */
	public function state( string $name ): string {
		return $name . '_' . $this->revision;
	}

	/**
	 * Checks the active installation directly so in-flight requests see rotations.
	 */
	public function is_current(): bool {
		if ( ! $this->persisted ) {
			return true;
		}

		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- request-local cache must not hide a key rotation.
		$raw = $wpdb->get_var(
			$wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", Key_Vault::OPTION )
		);

		$record   = maybe_unserialize( $raw );
		$revision = is_string( $record ) ? substr( hash( 'sha256', $record ), 0, 32 ) : ( $record['revision'] ?? null );

		return $this->revision === $revision;
	}

	/**
	 * Undoes a write that landed after a rotation, since the cleaner already ran for this revision.
	 *
	 * @param callable $undo Removes the write.
	 */
	public function discard_if_retired( callable $undo ): bool {
		if ( ! $this->is_current() ) {
			$undo();

			return true;
		}

		return false;
	}

	/**
	 * Caches a value for the current revision and removes a write that races rotation.
	 *
	 * @param string $key      Revision-scoped transient name.
	 * @param mixed  $value    Cached value.
	 * @param int    $lifetime Lifetime in seconds.
	 * @return bool Whether the revision remained current through the write.
	 */
	public function cache( string $key, mixed $value, int $lifetime ): bool {
		if ( ! $this->is_current() ) {
			return false;
		}

		try {
			set_transient( $key, $value, $lifetime );
		} finally {
			$retired = $this->discard_if_retired(
				static function () use ( $key ): void {
					if ( wp_using_ext_object_cache() || wp_installing() ) {
						delete_transient( $key );

						return;
					}

					// WordPress can create the timeout option before the value write fails.
					try {
						delete_option( '_transient_' . $key );
					} finally {
						delete_option( '_transient_timeout_' . $key );
					}
				}
			);
		}

		return ! $retired;
	}

	/**
	 * Current time in seconds.
	 */
	public function now(): float {
		return ( $this->clock )();
	}
}
