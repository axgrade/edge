<?php
/**
 * Counts agent visits and sends them in batches (AXG-590).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Aggregates per minute, path template, class, representation and status; sends from WP-Cron.
 */
final class Visit_Telemetry {

	const RETRY_OPTION    = 'axgrade_edge_visit_retry';
	const RETRY_AT_OPTION = 'axgrade_edge_visit_retry_at';
	const DUE_OPTION      = 'axgrade_edge_visit_due_at';
	const CRON_HOOK       = 'axgrade_edge_flush_visits';
	const LOCK            = 'axgrade_edge_telemetry_lock';

	/**
	 * Visits recorded during this request; their status is read once WordPress has answered.
	 *
	 * @var Visit[]
	 */
	private array $visits = array();

	/**
	 * Dependencies.
	 *
	 * @param Config         $config     Installation config.
	 * @param Gateway_Client $gateway    Gateway.
	 * @param Visit_Buffer   $buffer     Aggregates shared by all requests.
	 * @param Step_Aside     $step_aside Receives the quota signal of each receipt.
	 */
	public function __construct(
		private readonly Config $config,
		private readonly Gateway_Client $gateway,
		private readonly Visit_Buffer $buffer,
		private readonly Step_Aside $step_aside,
	) {}

	/**
	 * Counts a visit; no IP, query or User-Agent is kept.
	 *
	 * @param Visit $visit Agent visit.
	 */
	public function record( Visit $visit ): void {
		$this->visits[] = $visit;
	}

	/**
	 * Stores this request's visits and schedules delivery without calling the gateway.
	 */
	public function persist(): void {
		$aggregates   = $this->aggregates();
		$this->visits = array();

		if ( array() === $aggregates ) {
			$due = get_option( $this->config->state( self::DUE_OPTION ) );

			if ( false !== $due ) {
				schedule_edge_job( self::CRON_HOOK, $this->config, (int) ceil( (float) $due ) );
			}

			return;
		}

		// Order: admission and delivery share a lock so the queue and buffer share their cap.
		$wait = (int) ceil( 2 * $this->config->gateway_timeout ) + 1;
		with_site_lock( $this->config->state( self::LOCK ), $wait, fn () => $this->process_locked( $aggregates ) );
	}

	/**
	 * Drains a due batch in the cron worker.
	 */
	public function flush(): void {
		if ( false === get_option( $this->config->state( self::DUE_OPTION ) ) ) {
			return;
		}

		// Order: the event has been consumed, so wait for any concurrent admission to finish.
		with_site_lock( $this->config->state( self::LOCK ), 1, fn () => $this->process_locked( array() ) );
	}

	/**
	 * Admits visitor aggregates or drains the due batch, depending on the caller.
	 *
	 * @param Visit_Aggregate[] $aggregates This request's visits.
	 */
	private function process_locked( array $aggregates ): void {
		if ( ! $this->config->is_current() ) {
			return;
		}

		try {
			$this->process( $aggregates );
		} finally {
			$this->config->discard_if_retired(
				function (): void {
					$this->buffer->clear();
					delete_option( $this->config->state( self::DUE_OPTION ) );
					delete_option( $this->config->state( self::RETRY_OPTION ) );
					delete_option( $this->config->state( self::RETRY_AT_OPTION ) );
				}
			);
		}
	}

	/**
	 * Updates the buffer and delivery state under the telemetry lock.
	 *
	 * @param Visit_Aggregate[] $aggregates This request's visits.
	 */
	private function process( array $aggregates ): void {
		$due_name   = $this->config->state( self::DUE_OPTION );
		$retry_name = $this->config->state( self::RETRY_OPTION );
		$retry_at   = $this->config->state( self::RETRY_AT_OPTION );

		// Constraint: WordPress's request-local option cache can predate a previous lock holder's writes.
		wp_cache_delete( 'alloptions', 'options' );
		wp_cache_delete( 'notoptions', 'options' );
		wp_cache_delete( $due_name, 'options' );
		wp_cache_delete( $retry_name, 'options' );
		wp_cache_delete( $retry_at, 'options' );

		$due         = get_option( $due_name );
		$now         = $this->config->now();
		$queued      = (array) get_option( $retry_name, array() );
		$retry_after = (float) get_option( $retry_at, 0 );

		if ( array() !== $aggregates ) {
			$max = $this->config->max_visit_aggregates;

			if ( array() !== $queued ) {
				$new      = $this->buffer->new_count( $aggregates );
				$overflow = count( $queued ) + $this->buffer->size() + $new - $max;

				if ( $overflow > 0 ) {
					$queued = array_slice( $queued, $overflow );
					update_option( $retry_name, $queued, false );
				}
			}

			$this->buffer->add( $aggregates, $max - count( $queued ) );
			$full = $this->buffer->size() + count( $queued ) >= $this->config->flush_threshold;

			$due = $full ? $now : ( false === $due ? $now + $this->config->flush_interval : (float) $due );
			$this->schedule_flush( max( $retry_after, $due ) );

			return;
		}//end if

		if ( false === $due ) {
			return;
		}

		if ( $now < max( $retry_after, (float) $due ) ) {
			$this->schedule_flush( max( $retry_after, (float) $due ) );

			return;
		}

		$fresh = $this->buffer->take( $this->config->max_visit_aggregates );

		if ( null === $fresh ) {
			$this->schedule_flush( $now + $this->config->flush_interval );

			return;
		}

		[ $queued, $retry_after ] = $this->send( $queued, $fresh, $retry_after );

		if ( ! $this->config->is_current() ) {
			return;
		}

		if ( $retry_after > $now ) {
			update_option( $retry_at, $retry_after, false );
		} else {
			delete_option( $retry_at );
		}

		if ( array() === $queued ) {
			delete_option( $retry_name );
			delete_option( $due_name );

			return;
		}

		update_option( $retry_name, $queued, false );
		$this->schedule_flush( max( $retry_after, $now + $this->config->flush_interval ) );
	}

	/**
	 * Persists the deadline and dispatches the cron worker when it is due.
	 *
	 * @param float $due Deadline in seconds.
	 */
	private function schedule_flush( float $due ): void {
		if ( ! $this->config->is_current() ) {
			return;
		}

		update_option( $this->config->state( self::DUE_OPTION ), $due, true );
		$at = $due <= $this->config->now() ? floor( $due ) : ceil( $due );
		schedule_edge_job( self::CRON_HOOK, $this->config, (int) $at );
	}

	/**
	 * This request's visits as aggregates, with the status WordPress or the plugin answered.
	 *
	 * @return Visit_Aggregate[]
	 */
	private function aggregates(): array {
		$status = http_response_code();
		$status = is_int( $status ) ? $status : 200;

		$aggregates = array();

		foreach ( $this->visits as $visit ) {
			$aggregate = Visit_Aggregate::of( $visit, $status, $this->config->now() );
			$counted   = $aggregates[ $aggregate->key() ] ?? null;

			$aggregates[ $aggregate->key() ] = null === $counted ? $aggregate : new Visit_Aggregate(
				$aggregate->minute,
				$aggregate->path_template,
				$aggregate->agent_class,
				$aggregate->representation,
				$aggregate->status,
				$counted->count + 1,
				$counted->bytes + $aggregate->bytes
			);
		}

		return array_values( $aggregates );
	}

	/**
	 * Sends at most 500 events at a time, keeping unsent events eligible for their first attempt.
	 *
	 * @param array<int,array<string,mixed>> $queued      Events retained from the last flush.
	 * @param Visit_Aggregate[]              $aggregates  Fresh aggregates.
	 * @param float                          $retry_after Last retry deadline.
	 * @return array{array<int,array<string,mixed>>,float}
	 */
	private function send( array $queued, array $aggregates, float $retry_after ): array {
		$batch_id = bin2hex( random_bytes( 16 ) );
		$fresh    = array_map( static fn ( Visit_Aggregate $aggregate ): array => $aggregate->event( $batch_id ) + array( 'attempted' => false ), $aggregates );
		$pending  = array_merge( $queued, $fresh );
		$failed   = array();

		while ( array() !== $pending ) {
			$batch  = array_splice( $pending, 0, Contract::MAX_BATCH_EVENTS );
			$events = array_map(
				static function ( array $event ): array {
					unset( $event['attempted'] );

					return $event;
				},
				$batch
			);

			$reply   = $this->post( $events );
			$receipt = null !== $reply && $reply->is_ok() ? Step_Aside_Signal::of( parse_json( $reply->body ) ) : null;

			if ( null !== $receipt ) {
				$this->step_aside->update( $receipt );
			}

			if ( ! is_retryable( $reply ) ) {
				continue;
			}

			foreach ( $batch as $event ) {
				if ( ! ( $event['attempted'] ?? true ) ) {
					$event['attempted'] = true;
					$failed[]           = $event;
				}
			}

			$now         = $this->config->now();
			$retry_after = max( $retry_after, retry_at_of( $reply, $now ) );

			if ( Contract::TOO_MANY_REQUESTS === $reply?->status || $retry_after > $now ) {
				return array( array_merge( $failed, $pending ), max( $retry_after, $now + $this->config->flush_interval ) );
			}
		}//end while

		return array( $failed, $retry_after );
	}

	/**
	 * Posts one batch.
	 *
	 * @param array<int,array<string,mixed>> $events At most 500 events.
	 */
	private function post( array $events ): ?Gateway_Reply {
		return $this->gateway->call(
			Contract::GATEWAY_AGENT_VISITS,
			$this->config->gateway_timeout,
			Gateway_Access::Credential,
			array(),
			wp_json_encode(
				array(
					'adapterVersion' => $this->config->edge_header,
					'events'         => $events,
				)
			)
		);
	}
}
