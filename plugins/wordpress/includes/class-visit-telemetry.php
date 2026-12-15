<?php
/**
 * Counts agent visits and sends them in batches (AXG-590).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Aggregates per minute, path template, class, representation and status; sends after the response that fills a batch, else from WP-Cron.
 */
final class Visit_Telemetry {

	const RETRY_OPTION    = 'axgrade_edge_visit_retry';
	const RETRY_AT_OPTION = 'axgrade_edge_visit_retry_at';
	const DUE_OPTION      = 'axgrade_edge_visit_due_at';
	const CRON_HOOK       = 'axgrade_edge_flush_visits';
	const LOCK            = 'axgrade_edge_telemetry_lock';
	const SEND_LOCK       = 'axgrade_edge_telemetry_send_lock';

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
	 * Stores this request's visits; when they make a batch due, sends it after the response, as the core does.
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

		if ( ! $this->admit( $aggregates ) ) {
			return;
		}

		// Order: the visitor gets the response before the batch goes to the gateway.
		if ( function_exists( 'fastcgi_finish_request' ) ) {
			fastcgi_finish_request();
		}

		$this->flush();
	}

	/**
	 * Sends the due batch; one sender at a time, and admissions never wait for the gateway.
	 */
	public function flush(): void {
		if ( false === get_option( $this->config->state( self::DUE_OPTION ) ) ) {
			return;
		}

		with_site_lock( $this->config->state( self::SEND_LOCK ), 0, $this->send_due( ... ) );
	}

	/**
	 * Takes the due events, sends them outside the admission lock, then records what is left.
	 */
	private function send_due(): void {
		$taken = null;
		$wait  = (int) ceil( 2 * $this->config->gateway_timeout ) + 1;

		$this->locked(
			$wait,
			function () use ( &$taken ): void {
				$taken = $this->take();
			}
		);

		if ( null === $taken ) {
			return;
		}

		[ $queued, $retry_after ] = $this->send( ...$taken );

		$this->locked( $wait, fn () => $this->settle( $queued, $retry_after ) );
	}

	/**
	 * Runs work under the delivery lock with fresh options; a retired revision drops its state.
	 *
	 * @param int      $wait Maximum wait for the lock in seconds.
	 * @param callable $work Work on the buffer and delivery state.
	 */
	private function locked( int $wait, callable $work ): void {
		// Order: taking a batch and recording its outcome share a lock with the cron worker.
		with_site_lock(
			$this->config->state( self::LOCK ),
			$wait,
			function () use ( $work ): void {
				if ( ! $this->config->is_current() ) {
					return;
				}

				// Constraint: WordPress's request-local option cache can predate a previous lock holder's writes.
				wp_cache_delete( 'alloptions', 'options' );
				wp_cache_delete( 'notoptions', 'options' );

				foreach ( array( self::DUE_OPTION, self::RETRY_OPTION, self::RETRY_AT_OPTION ) as $option ) {
					wp_cache_delete( $this->config->state( $option ), 'options' );
				}

				try {
					$work();
				} finally {
					$this->config->discard_if_retired( $this->discard_state( ... ) );
				}
			}
		);
	}

	/**
	 * Adds this request's aggregates without the lock and plans the next batch.
	 *
	 * Constraint: each upsert is atomic, so admission takes no lock; the cap check counts before inserting, so
	 * concurrent admissions may overshoot the cap by the aggregates they insert at once (one per PHP worker in practice).
	 *
	 * @param Visit_Aggregate[] $aggregates This request's visits.
	 * @return bool Whether a batch is due now.
	 */
	private function admit( array $aggregates ): bool {
		// Order: options as this request loaded them; take() rereads them under the lock before sending.
		$due         = get_option( $this->config->state( self::DUE_OPTION ) );
		$queued      = count( (array) get_option( $this->config->state( self::RETRY_OPTION ), array() ) );
		$retry_after = (float) get_option( $this->config->state( self::RETRY_AT_OPTION ), 0 );
		$now         = $this->config->now();
		$full        = $this->buffer->add( $aggregates, $this->config->max_visit_aggregates ) + $queued >= $this->config->flush_threshold;

		if ( false === $due ) {
			$next = $full ? $now : $now + $this->config->flush_interval;
		} else {
			$next = $full ? min( (float) $due, $now ) : (float) $due;
		}

		$at = max( $retry_after, $next );

		try {
			// Constraint: an unchanged deadline writes nothing, so a busy site adds no option write per visit.
			if ( false === $due || $at !== (float) $due ) {
				$this->schedule_flush( $at );
			}
		} finally {
			$retired = $this->config->discard_if_retired( $this->discard_state( ... ) );
		}

		return ! $retired && $at <= $now;
	}

	/**
	 * Drops the buffer and delivery state of a revision retired while this request wrote to it.
	 */
	private function discard_state(): void {
		$this->buffer->clear();
		delete_option( $this->config->state( self::DUE_OPTION ) );
		delete_option( $this->config->state( self::RETRY_OPTION ) );
		delete_option( $this->config->state( self::RETRY_AT_OPTION ) );
	}

	/**
	 * The retried events, the fresh aggregates and the retry deadline of a due batch; null when none is due.
	 *
	 * @return array{array<int,array<string,mixed>>,Visit_Aggregate[],float}|null
	 */
	private function take(): ?array {
		$due         = get_option( $this->config->state( self::DUE_OPTION ) );
		$now         = $this->config->now();
		$retry_after = (float) get_option( $this->config->state( self::RETRY_AT_OPTION ), 0 );
		$queued      = (array) get_option( $this->config->state( self::RETRY_OPTION ), array() );
		$max         = $this->config->max_visit_aggregates;

		if ( false === $due ) {
			return null;
		}

		// Constraint: lock-free admissions can race on the deadline, so a full buffer is due whatever it says.
		$is_full = $this->buffer->size() + count( $queued ) >= $this->config->flush_threshold;

		if ( $now < $retry_after || ( $now < (float) $due && ! $is_full ) ) {
			$this->schedule_flush( max( $retry_after, (float) $due ) );

			return null;
		}

		$fresh = $this->buffer->take( $max );

		if ( null === $fresh ) {
			$this->schedule_flush( $now + $this->config->flush_interval );

			return null;
		}

		// Constraint: the cap holds retried events too; as in the core, the oldest retried go first.
		$overflow = count( $queued ) + count( $fresh ) - $max;

		return array( array_slice( $queued, max( 0, $overflow ) ), $fresh, $retry_after );
	}

	/**
	 * Records the events kept for a retry and plans the next batch.
	 *
	 * @param array<int,array<string,mixed>> $queued      Events kept for one retry.
	 * @param float                          $retry_after Retry deadline.
	 */
	private function settle( array $queued, float $retry_after ): void {
		$now      = $this->config->now();
		$retry_at = $this->config->state( self::RETRY_AT_OPTION );

		if ( $retry_after > $now ) {
			update_option( $retry_at, $retry_after, false );
		} else {
			delete_option( $retry_at );
		}

		if ( array() === $queued ) {
			delete_option( $this->config->state( self::RETRY_OPTION ) );
		} else {
			update_option( $this->config->state( self::RETRY_OPTION ), $queued, false );
		}

		// Order: visits admitted while the batch was in flight wait for the next interval.
		if ( array() === $queued && 0 === $this->buffer->size() ) {
			delete_option( $this->config->state( self::DUE_OPTION ) );

			return;
		}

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
