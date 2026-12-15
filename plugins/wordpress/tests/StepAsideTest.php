<?php
/**
 * Step-aside while the agent answers quota is used up (ADR-380; contract.md §Request handling 8).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Agent_Visit_Representation;
use AxGrade\Edge\Decision_Kind;

final class StepAsideTest extends Edge_Test_Case {

	private function exhaust_quota( ?string $renews_at ): void {
		$this->serve_manifest(
			array(
				'stepAside' => array(
					'quotaExhausted' => true,
					'renewsAt'       => $renews_at,
				),
			)
		);
	}

	public function test_passes_markdown_requests_through_and_still_counts_them_as_origin(): void {
		$this->exhaust_quota( gmdate( 'c', (int) self::START + 3600 ) );

		$decision = $this->send( self::markdown_request( '/docs/step-aside' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
		$this->assertSame( Agent_Visit_Representation::Origin, $decision->visit->representation );
		$this->assertNotContains( '/v1/edge/representations/' . hash( 'sha256', '/docs/step-aside' ), $this->gateway->routes() );
	}

	public function test_keeps_the_link_alternate_and_discovery_files(): void {
		$this->exhaust_quota( null );

		$html = $this->send( self::html_request( '/docs/step-aside' ) );
		$file = $this->send( self::html_request( '/llms.txt' ) );

		$this->assertSame( Decision_Kind::Alternate, $html->kind );
		$this->assertSame( Decision_Kind::File, $file->kind );
	}

	public function test_serves_markdown_again_once_renews_at_has_passed(): void {
		$this->exhaust_quota( gmdate( 'c', (int) self::START + 30 ) );
		$this->send( self::markdown_request( '/docs/warm-up' ) );
		$this->now += 31;

		$decision = $this->send( self::markdown_request( '/docs/step-aside' ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
	}

	public function test_a_null_renews_at_waits_for_a_later_signal(): void {
		$this->exhaust_quota( null );
		$this->send( self::markdown_request( '/docs/warm-up' ) );
		$this->now += 10 * 365 * 86400;

		$this->assertTrue( $this->step_aside()->is_active() );
	}

	public function test_a_telemetry_receipt_starts_and_lifts_the_step_aside(): void {
		$telemetry = $this->telemetry();
		$visit     = $this->send( self::markdown_request( '/docs/telemetry' ) )->visit;

		$this->gateway->serve_receipt( array( 'quotaExhausted' => true ) );
		$telemetry->record( $visit );
		$this->run_telemetry_job( $telemetry );
		$this->now += 60;
		$this->run_telemetry_job( $telemetry );
		$exhausted = $this->step_aside()->is_active();

		$this->gateway->serve_receipt( array( 'quotaExhausted' => false ) );
		$telemetry->record( $visit );
		$this->run_telemetry_job( $telemetry );
		$this->now += 60;
		$this->run_telemetry_job( $telemetry );

		$this->assertTrue( $exhausted );
		$this->assertFalse( $this->step_aside()->is_active() );
	}
}
