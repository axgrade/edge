<?php
/**
 * Agent visits persisted on shutdown and sent after the response or from WP-Cron (AXG-590).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Agent_Class;
use AxGrade\Edge\Agent_Visit_Representation;
use AxGrade\Edge\Edge_Request;
use AxGrade\Edge\Visit;
use AxGrade\Edge\Visit_Aggregate;
use AxGrade\Edge\Visit_Telemetry;
use AxGrade\Edge\Visit_Buffer;

final class TelemetryTest extends Edge_Test_Case {

	private Visit_Telemetry $telemetry;

	protected function setUp(): void {
		parent::setUp();
		$this->telemetry = $this->telemetry();
	}

	private function visit( Edge_Request $request ): void {
		$visit = $this->send( $request )->visit;

		if ( null !== $visit ) {
			$this->telemetry->record( $visit );
		}
	}

	private function record( string $path ): void {
		$this->telemetry->record( new Visit( $path, Agent_Class::Other, Agent_Visit_Representation::Markdown, 10 ) );
	}

	/**
	 * Persists the visitor aggregates and runs the worker once the batch is due.
	 */
	private function flush_and_wait_a_minute(): void {
		$this->run_telemetry_job( $this->telemetry );
		$this->now += 60;
		$this->run_telemetry_job( $this->telemetry );
	}

	private function event_ids( int $batch ): array {
		return array_column( $this->gateway->batches()[ $batch ]['events'], 'eventId' );
	}

	private static function minute(): string {
		return gmdate( 'Y-m-d\TH:i', (int) self::START );
	}

	public function test_sends_the_core_agent_visit_payload_aggregated_by_path_template(): void {
		$this->visit( self::markdown_request( '/docs/orders/123' ) );
		$this->visit( self::markdown_request( '/docs/orders/456' ) );
		$this->flush_and_wait_a_minute();

		$batch = $this->gateway->batches()[0];
		$event = $batch['events'][0];

		$this->assertSame( self::EDGE_HEADER, $batch['adapterVersion'] );
		$this->assertCount( 1, $batch['events'] );
		$this->assertMatchesRegularExpression( '/^[0-9a-f]{64}$/', $event['eventId'] );
		$this->assertSame( self::minute() . ':00.000Z', $event['occurredAt'] );
		$this->assertSame(
			array(
				'class'          => 'other',
				'confidence'     => 'declared',
				'pathTemplate'   => '/docs/orders/:n',
				'representation' => 'markdown',
				'status'         => 200,
				'bytes'          => strlen( Fake_Gateway::markdown_of( '/docs/orders/123' ) ) + strlen( Fake_Gateway::markdown_of( '/docs/orders/456' ) ),
				'count'          => 2,
				'windowSeconds'  => 60,
			),
			$event['payload']
		);
	}

	public function test_never_sends_a_raw_ip_query_or_user_agent(): void {
		$this->visit( self::markdown_request( '/docs/guide' ) );
		$this->flush_and_wait_a_minute();

		$this->assertStringNotContainsString( 'visitor-secret-agent', json_encode( \WP_Fake::$requests ) );
	}

	public function test_counts_a_declared_agent_reading_html_as_origin_but_not_a_person(): void {
		$this->visit( self::html_request( '/docs/guide' ) );
		$this->visit( self::html_request( '/docs/guide', 'GPTBot/1.2' ) );
		$this->flush_and_wait_a_minute();

		$payloads = array_column( $this->gateway->batches()[0]['events'], 'payload' );

		$this->assertSame( array( 'training_crawler' ), array_column( $payloads, 'class' ) );
		$this->assertSame( array( 'origin' ), array_column( $payloads, 'representation' ) );
		$this->assertSame( array( 0 ), array_column( $payloads, 'bytes' ) );
	}

	public function test_counts_a_markdown_request_answered_by_wordpress_as_origin(): void {
		$this->gateway->fail( Gateway_Fault::ServerError );
		$this->visit( self::markdown_request( '/docs/broken' ) );
		$this->gateway->recover();
		$this->flush_and_wait_a_minute();

		$this->assertSame( 'origin', $this->gateway->batches()[0]['events'][0]['payload']['representation'] );
	}

	public function test_waits_until_the_oldest_aggregate_is_a_minute_old(): void {
		$this->record( '/docs/guide' );
		$this->run_telemetry_job( $this->telemetry );
		$this->now += 59;
		$this->run_telemetry_job( $this->telemetry );

		$this->assertSame( array(), $this->gateway->batches() );
		$this->assertSame( self::START + 60, \WP_Fake::$options[ $this->config()->state( Visit_Telemetry::DUE_OPTION ) ] );
	}

	public function test_flushes_in_the_scheduled_worker_once_a_batch_is_due(): void {
		$this->record( '/docs/guide' );
		$this->run_telemetry_job( $this->telemetry );
		$this->now += 60;

		$this->run_telemetry_job( $this->telemetry() );

		$this->assertCount( 1, $this->gateway->batches() );
		$this->assertArrayNotHasKey( $this->config()->state( Visit_Telemetry::DUE_OPTION ), \WP_Fake::$options );
		$this->assertSame( array(), \WP_Fake::$locks );
	}

	public function test_sends_early_once_500_aggregates_are_buffered(): void {
		$aggregates = array_map(
			static fn ( int $page ): Visit_Aggregate => new Visit_Aggregate( self::minute(), '/docs/page-' . $page, 'other', 'markdown', 200, 1, 10 ),
			range( 1, 499 )
		);

		$this->buffer->add( $aggregates, 1000 );
		$this->record( '/docs/guide' );
		$this->telemetry->persist();

		$this->assertCount( 1, $this->gateway->batches() );
		$this->assertCount( 500, $this->gateway->batches()[0]['events'] );
		$this->assertArrayNotHasKey( $this->config()->state( Visit_Telemetry::DUE_OPTION ), \WP_Fake::$options );
		$this->assertSame( array(), \WP_Fake::$locks );
	}

	public function test_waits_for_500_fresh_aggregates_after_a_timed_out_batch(): void {
		$aggregates = array_map(
			static fn ( int $page ): Visit_Aggregate => new Visit_Aggregate( self::minute(), '/docs/page-' . $page, 'other', 'markdown', 200, 1, 10 ),
			range( 1, 499 )
		);

		$this->buffer->add( $aggregates, 1000 );
		$this->gateway->fail( Gateway_Fault::Down );
		$this->record( '/docs/guide' );
		$this->telemetry->persist();
		$this->gateway->recover();

		$this->record( '/docs/next' );
		$this->telemetry->persist();

		$this->assertCount( 1, $this->gateway->batches() );
		$this->assertCount( 500, \WP_Fake::$options[ $this->config()->state( Visit_Telemetry::RETRY_OPTION ) ] );
		$this->assertCount( 1, $this->buffer->aggregates );
	}

	public function test_leaves_a_due_batch_to_the_request_already_sending(): void {
		$aggregates = array_map(
			static fn ( int $page ): Visit_Aggregate => new Visit_Aggregate( self::minute(), '/docs/page-' . $page, 'other', 'markdown', 200, 1, 10 ),
			range( 1, 499 )
		);
		$lock       = hash( 'sha256', DB_NAME . '|wp_options|' . $this->config()->state( Visit_Telemetry::SEND_LOCK ) );

		$this->buffer->add( $aggregates, 1000 );
		\WP_Fake::$locks[ $lock ] = true;
		$this->record( '/docs/guide' );
		$this->telemetry->persist();

		$this->assertSame( array(), $this->gateway->batches() );
		$this->assertCount( 500, $this->buffer->aggregates );
		$this->assertSame( (int) self::START, \WP_Fake::$scheduled[ Visit_Telemetry::CRON_HOOK ] );
	}

	public function test_keeps_the_aggregates_when_another_request_holds_the_lock(): void {
		$this->record( '/docs/guide' );
		$this->run_telemetry_job( $this->telemetry );
		$lock                     = hash( 'sha256', DB_NAME . '|wp_options|' . $this->config()->state( Visit_Telemetry::LOCK ) );
		\WP_Fake::$locks[ $lock ] = true;
		$this->now               += 60;
		$this->run_telemetry_job( $this->telemetry );

		$this->assertSame( array(), $this->gateway->batches() );
		$this->assertCount( 1, $this->buffer->aggregates );
	}

	public function test_adds_no_query_to_a_request_without_an_agent_visit_or_a_due_batch(): void {
		$this->run_telemetry_job( $this->telemetry );

		$this->assertSame( 0, $this->buffer->size_calls );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_sends_at_most_500_events_per_batch_within_a_bound_of_1000(): void {
		$aggregates = array_map(
			static fn ( int $page ): Visit_Aggregate => new Visit_Aggregate( self::minute(), '/docs/page-' . $page, 'other', 'markdown', 200, 1, 10 ),
			range( 1, 1200 )
		);

		$this->buffer->add( $aggregates, 1000 );
		$this->record( '/docs/guide' );
		$this->run_telemetry_job( $this->telemetry );

		$this->assertSame( array( 500, 500 ), array_map( static fn ( array $batch ): int => count( $batch['events'] ), $this->gateway->batches() ) );
	}

	public function test_resends_a_failed_batch_once_with_the_same_event_ids(): void {
		$this->record( '/docs/first' );
		$this->run_telemetry_job( $this->telemetry );
		$this->now += 60;
		$this->gateway->fail( Gateway_Fault::ServerError );
		$this->run_telemetry_job( $this->telemetry );
		$this->gateway->recover();

		$this->record( '/docs/second' );
		$this->flush_and_wait_a_minute();

		$this->assertCount( 2, $this->event_ids( 1 ) );
		$this->assertSame( $this->event_ids( 0 )[0], $this->event_ids( 1 )[0] );
		$this->assertArrayNotHasKey( $this->config()->state( Visit_Telemetry::RETRY_OPTION ), \WP_Fake::$options );
	}

	public function test_resends_a_failed_batch_on_a_quiet_site(): void {
		$this->record( '/docs/first' );
		$this->run_telemetry_job( $this->telemetry );
		$this->now += 60;
		$this->gateway->fail( Gateway_Fault::ServerError );
		$this->run_telemetry_job( $this->telemetry );
		$this->gateway->recover();

		$this->now += 60;
		$this->run_telemetry_job( $this->telemetry );

		$this->assertSame( $this->event_ids( 0 ), $this->event_ids( 1 ) );
	}

	public function test_drops_a_batch_that_fails_twice_and_keeps_only_the_fresh_events(): void {
		$this->gateway->fail( Gateway_Fault::Down );
		$this->record( '/docs/first' );
		$this->flush_and_wait_a_minute();

		$this->record( '/docs/second' );
		$this->flush_and_wait_a_minute();

		$retry = \WP_Fake::$options[ $this->config()->state( Visit_Telemetry::RETRY_OPTION ) ];

		$this->assertSame( array( '/docs/second' ), array_column( array_column( $retry, 'payload' ), 'pathTemplate' ) );
	}

	public function test_drops_a_batch_refused_with_another_4xx(): void {
		$this->record( '/docs/guide' );
		$this->gateway->fail( Gateway_Fault::BadRequest );
		$this->flush_and_wait_a_minute();

		$this->assertArrayNotHasKey( $this->config()->state( Visit_Telemetry::RETRY_OPTION ), \WP_Fake::$options );
	}

	public function test_waits_for_retry_after_before_the_next_flush(): void {
		$this->record( '/docs/guide' );
		$this->run_telemetry_job( $this->telemetry );
		$this->now += 60;
		$this->gateway->fail( Gateway_Fault::RateLimited );
		$this->run_telemetry_job( $this->telemetry );
		$this->gateway->recover();

		$this->now += 119;
		$this->run_telemetry_job( $this->telemetry );
		$batches_while_waiting = count( $this->gateway->batches() );

		$this->now += 1;
		$this->run_telemetry_job( $this->telemetry );

		$this->assertSame( 1, $batches_while_waiting );
		$this->assertCount( 2, $this->gateway->batches() );
	}

	public function test_defers_unsent_batches_after_429_and_preserves_retry_ids(): void {
		foreach ( range( 1, 501 ) as $page ) {
			$this->record( '/docs/page-' . $page );
		}

		$this->gateway->fail( Gateway_Fault::RateLimited );
		$this->run_telemetry_job( $this->telemetry );

		$this->assertCount( 1, $this->gateway->batches() );
		$this->assertSame( self::START + 120, \WP_Fake::$options[ $this->config()->state( Visit_Telemetry::RETRY_AT_OPTION ) ] );

		$this->now += 120;
		$this->gateway->fail( Gateway_Fault::ServerError );
		$this->run_telemetry_job( $this->telemetry );

		$this->assertSame( array( 500, 500, 1 ), array_map( static fn ( array $batch ): int => count( $batch['events'] ), $this->gateway->batches() ) );
		$this->assertSame( $this->event_ids( 0 ), $this->event_ids( 1 ) );

		$this->now += 60;
		$this->gateway->recover();
		$this->run_telemetry_job( $this->telemetry );

		$this->assertSame( $this->event_ids( 2 ), $this->event_ids( 3 ) );
		$this->assertArrayNotHasKey( 'attempted', $this->gateway->batches()[3]['events'][0] );
	}

	public function test_evicts_only_the_oldest_retries_when_the_next_batch_exceeds_the_cap(): void {
		$state = $this->config()->state( Visit_Telemetry::RETRY_OPTION );
		$this->record( '/docs/first' );
		$this->record( '/docs/second' );
		$this->run_telemetry_job( $this->telemetry );
		$this->now += 60;
		$this->gateway->fail( Gateway_Fault::RateLimited );
		$this->run_telemetry_job( $this->telemetry );

		$retried = array_column( \WP_Fake::$options[ $state ], 'eventId' );

		foreach ( range( 1, 999 ) as $page ) {
			$this->record( '/docs/page-' . $page );
			$this->record( '/docs/page-' . $page );
		}

		$this->run_telemetry_job( $this->telemetry );

		$this->assertCount( 999, $this->buffer->aggregates );
		$this->assertCount( 1, $this->gateway->batches() );

		$this->now += 120;
		$this->gateway->recover();
		$this->run_telemetry_job( $this->telemetry );

		$sent = array_merge( $this->event_ids( 1 ), $this->event_ids( 2 ) );

		$this->assertCount( 1000, $sent );
		$this->assertNotContains( $retried[0], $sent );
		$this->assertContains( $retried[1], $sent );
	}

	public function test_buffer_returns_no_events_and_rolls_back_when_it_cannot_delete_the_locked_rows(): void {
		$wpdb = $GLOBALS['wpdb'];
		\WP_Fake::$options[ Visit_Buffer::SCHEMA_OPTION ] = Visit_Buffer::SCHEMA_VERSION;
		$wpdb->rows                                       = array( (object) array( 'id' => hash( 'sha256', '/docs/example' ) ) );
		$wpdb->delete_fails                               = true;

		$taken = ( new Visit_Buffer( $this->config()->revision ) )->take( 500 );

		$this->assertNull( $taken );
		$this->assertSame( 'START TRANSACTION', $wpdb->queries[0] );
		$this->assertStringContainsString( 'LIMIT 500 FOR UPDATE', $wpdb->queries[1] );
		$this->assertStringStartsWith( 'DELETE FROM ', $wpdb->queries[2] );
		$this->assertSame( 'ROLLBACK', $wpdb->queries[3] );
	}

	public function test_buffer_counts_concurrent_inserts_so_the_last_writer_sees_it_full(): void {
		$wpdb = $GLOBALS['wpdb'];
		\WP_Fake::$options[ Visit_Buffer::SCHEMA_OPTION ] = Visit_Buffer::SCHEMA_VERSION;
		// Order: 498 rows before this request's insert; another request's insert lands before the recount.
		$wpdb->counts = array( '498', '500' );
		$aggregate    = new Visit_Aggregate( '2026-12-21T04:00:00Z', '/docs/example', 'other', 'markdown', 200, 1, 10 );

		$size = ( new Visit_Buffer( $this->config()->revision ) )->add( array( $aggregate ), 500 );

		$this->assertSame( 500, $size );
	}
}
