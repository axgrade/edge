<?php
/**
 * Reports to the backend whether the plugin answers /mcp on the site (PUT /v1/edge/mcp-origin).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * A visitor never waits: the request only records the state, and a WP-Cron job sends it with the edge key.
 */
final class Mcp_Origin_Reporter {

	const CRON_HOOK = 'axgrade_edge_report_mcp_origin';
	const OPTION    = 'axgrade_edge_mcp_origin';
	const LOCK      = 'axgrade_edge_mcp_origin_lock';
	const SERVED    = 'served';
	const OWNED     = 'origin_owned';

	// Constraint: the backend trusts a served report for 24 h and asks for one at least every 12 h.
	const INTERVAL = 6 * 60 * 60;
	// Constraint: a failed report waits at least this long, or the gateway's Retry-After.
	const RETRY = 60;

	/**
	 * Dependencies.
	 *
	 * @param Config         $config  Installation config.
	 * @param Gateway_Client $gateway Sends the report with the edge key.
	 */
	public function __construct(
		private readonly Config $config,
		private readonly Gateway_Client $gateway,
	) {}

	/**
	 * Records who answers /mcp as the pending report, unless it is already pending or was reported within the interval.
	 *
	 * @param string $host   Site hostname, without port.
	 * @param string $status served or origin_owned.
	 */
	public function observe( string $host, string $status ): void {
		$state = $this->state();
		$now   = ( $this->config->clock )();

		$is_pending  = ( $state['pending_host'] ?? null ) === $host && ( $state['pending_status'] ?? null ) === $status;
		$is_reported = ! isset( $state['pending_status'] ) && ( $state['host'] ?? null ) === $host
			&& ( $state['status'] ?? null ) === $status && $now - ( $state['reported_at'] ?? 0 ) < self::INTERVAL;

		if ( $is_pending || $is_reported ) {
			return;
		}

		$this->save(
			array_merge(
				$state,
				array(
					'pending_host'   => $host,
					'pending_status' => $status,
					'pending_id'     => bin2hex( random_bytes( 8 ) ),
				)
			)
		);
		// Constraint: the newest state replaces an older pending one; a waiting retry delays the send, never drops it.
		schedule_edge_job( self::CRON_HOOK, $this->config, max( (int) $now, (int) ceil( (float) ( $state['retry_at'] ?? 0 ) ) ) );
	}

	/**
	 * Sends the pending report once, even when two WP-Cron runs pick the same event.
	 */
	public function report(): void {
		// Constraint: one sender per site; a concurrent run skips, and the sender reschedules any newer pending state.
		with_site_lock( $this->config->state( self::LOCK ), 0, $this->report_locked( ... ) );
	}

	/**
	 * Sends the pending report; a network error, 429 or 5xx is retried after the backoff.
	 */
	private function report_locked(): void {
		$state  = $this->state( true );
		$host   = $state['pending_host'] ?? null;
		$status = $state['pending_status'] ?? null;
		$sent   = $state['pending_id'] ?? null;

		if ( ! is_string( $host ) || ! is_string( $status ) ) {
			return;
		}

		$now   = ( $this->config->clock )();
		$reply = $this->gateway->call(
			Contract::GATEWAY_MCP_ORIGIN,
			$this->config->gateway_timeout,
			Gateway_Access::Revocable,
			body: (string) wp_json_encode(
				array(
					'host'   => $host,
					'status' => $status,
				)
			),
			method: 'PUT'
		);

		$current = $this->state( true );

		// Constraint: a reset, or a newer observation while this report was in flight, wins over its result.
		if ( ( $current['pending_id'] ?? null ) !== $sent ) {
			if ( isset( $current['pending_id'] ) ) {
				schedule_edge_job( self::CRON_HOOK, $this->config, (int) ( $this->config->clock )() );
			}

			return;
		}

		if ( is_retryable( $reply ) ) {
			$retry_at = max( retry_at_of( $reply, $now ), $now + self::RETRY );

			$this->save( array_merge( $current, array( 'retry_at' => $retry_at ) ) );
			schedule_edge_job( self::CRON_HOOK, $this->config, (int) ceil( $retry_at ) );

			return;
		}

		// Constraint: a refused report (400, 401, 403) is not retried before the next interval or state change.
		$this->save(
			array(
				'host'        => $host,
				'status'      => $status,
				'reported_at' => $now,
			)
		);
	}

	/**
	 * The stored report state of this installation.
	 *
	 * @param bool $is_fresh Whether to bypass this request's option cache, to see another request's write or a reset.
	 */
	private function state( bool $is_fresh = false ): array {
		if ( $is_fresh ) {
			wp_cache_delete( $this->config->state( self::OPTION ), 'options' );
			wp_cache_delete( 'notoptions', 'options' );
		}

		$state = get_option( $this->config->state( self::OPTION ), array() );

		return is_array( $state ) ? $state : array();
	}

	/**
	 * Stores the report state of this installation.
	 *
	 * @param array $state Report state.
	 */
	private function save( array $state ): void {
		if ( $this->config->is_current() ) {
			update_option( $this->config->state( self::OPTION ), $state, false );
		}
	}
}
