<?php
/**
 * Reports to the backend who answers /mcp (PUT /v1/edge/mcp-origin), from WP-Cron, never during a visit.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Gateway_Client;
use AxGrade\Edge\Mcp_Origin_Reporter;

final class McpOriginReportTest extends Edge_Test_Case {

	private function reporter(): Mcp_Origin_Reporter {
		return new Mcp_Origin_Reporter( $this->config(), new Gateway_Client( $this->config() ) );
	}

	private function reports(): array {
		return array_values( array_filter( \WP_Fake::$requests, static fn ( array $request ): bool => str_ends_with( $request[0], '/v1/edge/mcp-origin' ) ) );
	}

	public function test_a_visit_only_queues_the_report_for_wp_cron(): void {
		$this->reporter()->observe( self::HOST, Mcp_Origin_Reporter::SERVED );

		$this->assertSame( array(), $this->reports() );
		$this->assertArrayHasKey( Mcp_Origin_Reporter::CRON_HOOK, \WP_Fake::$scheduled );
	}

	public function test_sends_the_host_and_status_with_the_edge_key_as_a_put(): void {
		$this->reporter()->observe( self::HOST, Mcp_Origin_Reporter::SERVED );
		$this->reporter()->report();

		[ [ $url, $args ] ] = $this->reports();

		$this->assertSame( Fake_Gateway::URL . '/v1/edge/mcp-origin', $url );
		$this->assertSame( 'PUT', $args['method'] );
		$this->assertSame( 'Bearer ' . Fake_Gateway::KEY, $args['headers']['Authorization'] );
		$this->assertSame(
			array(
				'host'   => self::HOST,
				'status' => 'served',
			),
			json_decode( $args['body'], true )
		);
	}

	public function test_sends_an_unchanged_state_again_only_after_the_interval_and_a_change_at_once(): void {
		$reporter = $this->reporter();

		$reporter->observe( self::HOST, Mcp_Origin_Reporter::SERVED );
		$reporter->report();
		$reporter->observe( self::HOST, Mcp_Origin_Reporter::SERVED );
		$reporter->report();
		$this->now += 6 * 60 * 60;
		$reporter->observe( self::HOST, Mcp_Origin_Reporter::SERVED );
		$reporter->report();
		$reporter->observe( self::HOST, Mcp_Origin_Reporter::OWNED );
		$reporter->report();

		$this->assertSame(
			array( 'served', 'served', 'origin_owned' ),
			array_map( static fn ( array $request ): string => json_decode( $request[1]['body'], true )['status'], $this->reports() )
		);
	}

	public function test_retries_a_throttled_report_after_retry_after(): void {
		$reporter = $this->reporter();

		$this->gateway->fail( Gateway_Fault::RateLimited );
		$reporter->observe( self::HOST, Mcp_Origin_Reporter::SERVED );
		// Order: WP-Cron removes a single event before it runs it.
		unset( \WP_Fake::$scheduled[ Mcp_Origin_Reporter::CRON_HOOK ] );
		$reporter->report();
		$this->gateway->recover();
		$reporter->observe( self::HOST, Mcp_Origin_Reporter::OWNED );

		$this->assertSame( self::START + 120, (float) \WP_Fake::$scheduled[ Mcp_Origin_Reporter::CRON_HOOK ] );

		$this->now += 120;
		$reporter->report();

		$this->assertSame(
			array( 'served', 'origin_owned' ),
			array_map( static fn ( array $request ): string => json_decode( $request[1]['body'], true )['status'], $this->reports() )
		);
	}

	public function test_a_concurrent_wp_cron_run_never_sends_the_report_twice(): void {
		$reporter = $this->reporter();
		$lock     = hash( 'sha256', DB_NAME . '|wp_options|' . $this->config()->state( Mcp_Origin_Reporter::LOCK ) );

		$reporter->observe( self::HOST, Mcp_Origin_Reporter::SERVED );
		\WP_Fake::$locks[ $lock ] = true;
		$reporter->report();
		unset( \WP_Fake::$locks[ $lock ] );
		$reporter->report();
		$reporter->report();

		$this->assertCount( 1, $this->reports() );
		$this->assertSame( array(), \WP_Fake::$locks );
	}

	public function test_a_reset_during_a_slow_report_is_never_undone(): void {
		$reporter = $this->reporter();
		$answer   = \WP_Fake::$http;
		$option   = $this->config()->state( Mcp_Origin_Reporter::OPTION );

		$reporter->observe( self::HOST, Mcp_Origin_Reporter::SERVED );
		unset( \WP_Fake::$scheduled[ Mcp_Origin_Reporter::CRON_HOOK ] );

		// Order: the test reset drops the state while the report is still waiting for the gateway, which then fails.
		\WP_Fake::$http = static function () use ( $option ) {
			delete_option( $option );

			return array(
				'response' => array( 'code' => 503 ),
				'body'     => '',
				'headers'  => array(),
			);
		};

		$reporter->report();
		\WP_Fake::$http = $answer;

		$this->assertFalse( get_option( $option ) );
		$this->assertArrayNotHasKey( Mcp_Origin_Reporter::CRON_HOOK, \WP_Fake::$scheduled );
	}

	public function test_an_observation_during_a_report_is_sent_next_never_dropped(): void {
		$reporter = $this->reporter();
		$answer   = \WP_Fake::$http;

		$reporter->observe( self::HOST, Mcp_Origin_Reporter::SERVED );

		// Order: the site starts answering /mcp itself while the served report is in flight.
		\WP_Fake::$http = function ( string $url, array $args ) use ( $answer ) {
			$this->reporter()->observe( self::HOST, Mcp_Origin_Reporter::OWNED );

			return $answer( $url, $args );
		};

		$reporter->report();
		\WP_Fake::$http = $answer;
		$reporter->report();

		$this->assertSame(
			array( 'served', 'origin_owned' ),
			array_map( static fn ( array $request ): string => json_decode( $request[1]['body'], true )['status'], $this->reports() )
		);
	}
}
