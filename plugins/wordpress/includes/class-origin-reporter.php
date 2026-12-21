<?php
/**
 * Reports to the backend who answers a path on the site: the edge (served) or the site itself (origin_owned).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * A visitor never waits: the request only records the report, and a WP-Cron job sends it with the edge key.
 */
abstract class Origin_Reporter {

	const SERVED = 'served';
	const OWNED  = 'origin_owned';

	// Constraint: the backend trusts a served report for 24 h and asks for one at least every 12 h.
	const INTERVAL = 6 * 60 * 60;
	// Constraint: a failed report waits at least this long, or the gateway's Retry-After.
	const RETRY = 60;

	// Each report sets these: its WP-Cron hook, state option, lock and gateway route.
	const CRON_HOOK = '';
	const OPTION    = '';
	const LOCK      = '';
	const ROUTE     = '';

	/**
	 * Dependencies.
	 *
	 * @param Config         $config  Installation config.
	 * @param Gateway_Client $gateway Sends the report with the edge key.
	 */
	public function __construct(
		protected readonly Config $config,
		private readonly Gateway_Client $gateway,
	) {}

	/**
	 * Sends the pending report once, even when two WP-Cron runs pick the same event.
	 */
	public function report(): void {
		// Constraint: one sender per site; a concurrent run skips, and the sender reschedules any newer pending report.
		with_site_lock( $this->config->state( static::LOCK ), 0, $this->report_locked( ... ) );
	}

	/**
	 * Records the whole report as pending, unless it is already pending or was reported within the interval.
	 *
	 * @param string $body  Report JSON; an equal body is an unchanged report.
	 * @param array  $known State the report keeps with it.
	 */
	protected function queue( string $body, array $known = array() ): void {
		$state = $this->state();
		$now   = ( $this->config->clock )();

		$is_pending  = ( $state['pending'] ?? null ) === $body;
		$is_reported = ! isset( $state['pending'] ) && ( $state['reported'] ?? null ) === $body
			&& $now - ( $state['reported_at'] ?? 0 ) < self::INTERVAL;

		if ( $is_pending || $is_reported ) {
			return;
		}

		$this->save(
			array_merge(
				$state,
				$known,
				array(
					'pending'    => $body,
					'pending_id' => bin2hex( random_bytes( 8 ) ),
				)
			)
		);
		// Constraint: the newest report replaces an older pending one; a waiting retry delays the send, never drops it.
		schedule_edge_job( static::CRON_HOOK, $this->config, max( (int) $now, (int) ceil( (float) ( $state['retry_at'] ?? 0 ) ) ) );
	}

	/**
	 * Sends the pending report; a network error, 429 or 5xx is retried after the backoff.
	 */
	private function report_locked(): void {
		$state = $this->state( true );
		$body  = $state['pending'] ?? null;
		$sent  = $state['pending_id'] ?? null;

		if ( ! is_string( $body ) ) {
			return;
		}

		$now   = ( $this->config->clock )();
		$reply = $this->gateway->call( static::ROUTE, $this->config->gateway_timeout, Gateway_Access::Revocable, body: $body, method: 'PUT' );

		$current = $this->state( true );

		// Constraint: a reset, or a newer observation while this report was in flight, wins over its result.
		if ( ( $current['pending_id'] ?? null ) !== $sent ) {
			if ( isset( $current['pending_id'] ) ) {
				schedule_edge_job( static::CRON_HOOK, $this->config, (int) ( $this->config->clock )() );
			}

			return;
		}

		if ( is_retryable( $reply ) ) {
			$retry_at = max( retry_at_of( $reply, $now ), $now + self::RETRY );

			$this->save( array_merge( $current, array( 'retry_at' => $retry_at ) ) );
			schedule_edge_job( static::CRON_HOOK, $this->config, (int) ceil( $retry_at ) );

			return;
		}

		unset( $current['pending'], $current['pending_id'], $current['retry_at'] );

		// Constraint: a refused report (400, 401, 403) is not retried before the next interval or change.
		$this->save(
			array_merge(
				$current,
				array(
					'reported'    => $body,
					'reported_at' => $now,
				)
			)
		);
	}

	/**
	 * The stored report state of this installation.
	 *
	 * @param bool $is_fresh Whether to bypass this request's option cache, to see another request's write or a reset.
	 */
	protected function state( bool $is_fresh = false ): array {
		if ( $is_fresh ) {
			wp_cache_delete( $this->config->state( static::OPTION ), 'options' );
			wp_cache_delete( 'notoptions', 'options' );
		}

		$state = get_option( $this->config->state( static::OPTION ), array() );

		return is_array( $state ) ? $state : array();
	}

	/**
	 * Stores the report state of this installation.
	 *
	 * @param array $state Report state.
	 */
	private function save( array $state ): void {
		if ( $this->config->is_current() ) {
			update_option( $this->config->state( static::OPTION ), $state, false );
		}
	}
}
