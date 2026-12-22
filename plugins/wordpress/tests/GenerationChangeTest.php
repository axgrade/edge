<?php
/**
 * The gateway serves a new generation while the stored manifest is still fresh (ADR-287 §6).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;
use AxGrade\Edge\Manifest_Store;

final class GenerationChangeTest extends Edge_Test_Case {

	const MANIFEST = '/v1/edge/manifest';

	public function test_answers_the_first_markdown_request_from_the_new_generation(): void {
		$this->gateway->serve_manifest( array( 'generationId' => 'generation-2' ) );

		$first  = $this->send( self::markdown_request( '/docs/changed' ) );
		$second = $this->send( self::markdown_request( '/docs/also-changed' ) );

		$this->assertSame( Decision_Kind::Respond, $first->kind );
		$this->assertSame( Fake_Gateway::markdown_of( '/docs/changed', 'generation-2' ), $first->response->body );
		$this->assertSame( 'generation-2', $first->response->headers['X-AxGrade-Generation'] );
		$this->assertSame( Decision_Kind::Respond, $second->kind );
		$this->assertSame( 1, $this->manifest_calls() );
	}

	public function test_leaves_the_operator_directory_to_a_wp_cron_run_due_at_once(): void {
		$this->gateway->serve_manifest(
			array(
				'generationId'             => 'generation-2',
				'operatorDirectoryVersion' => Fake_Gateway::DIRECTORY_VERSION,
			)
		);
		$directory = '/v1/edge/operator-directory/' . Fake_Gateway::DIRECTORY_VERSION;

		$this->send( self::markdown_request( '/docs/changed' ) );
		$during = $this->gateway->routes();
		$due    = \WP_Fake::$scheduled[ Manifest_Store::CRON_HOOK ];
		$this->run_manifest_job();

		$this->assertNotContains( $directory, $during );
		$this->assertSame( (int) self::START, $due );
		$this->assertContains( $directory, $this->gateway->routes() );
	}

	public function test_asks_for_the_manifest_once_per_retry_delay_while_the_generation_still_differs(): void {
		$this->gateway->fail( Gateway_Fault::ForeignGeneration );

		$first = $this->send( self::markdown_request( '/docs/one' ) );
		$this->send( self::markdown_request( '/docs/two' ) );
		$at_once = $this->manifest_calls();
		$this->run_manifest_job();
		$this->send( self::markdown_request( '/docs/three' ) );
		$after_cron = $this->manifest_calls();
		$this->now += 31;
		$this->send( self::markdown_request( '/docs/four' ) );

		$this->assertSame( Decision_Kind::PassThrough, $first->kind );
		$this->assertSame( 1, $at_once );
		$this->assertSame( 2, $after_cron );
		$this->assertSame( 3, $this->manifest_calls() );
	}

	public function test_passes_through_when_the_refresh_fails_and_does_not_ask_again_at_once(): void {
		$this->gateway->serve_manifest( array( 'generationId' => 'generation-2' ) );
		$this->gateway->fail( Gateway_Fault::ManifestUnavailable );

		$first  = $this->send( self::markdown_request( '/docs/one' ) );
		$second = $this->send( self::markdown_request( '/docs/two' ) );

		$this->assertSame( Decision_Kind::PassThrough, $first->kind );
		$this->assertNotNull( $first->visit );
		$this->assertSame( Decision_Kind::PassThrough, $second->kind );
		$this->assertSame( 1, $this->manifest_calls() );
	}

	public function test_passes_through_a_path_the_new_manifest_no_longer_approves(): void {
		$this->gateway->serve_manifest(
			array(
				'generationId'     => 'generation-2',
				'approvedPrefixes' => array( '/guides' ),
			)
		);

		$decision = $this->send( self::markdown_request( '/docs/dropped' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
		$this->assertNull( $decision->visit );
		$this->assertSame( 1, $this->manifest_calls() );
	}

	public function test_never_refreshes_for_another_installation(): void {
		$this->gateway->fail( Gateway_Fault::ForeignTenant );

		$decision = $this->send( self::markdown_request( '/docs/foreign' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
		$this->assertSame( 0, $this->manifest_calls() );
	}

	public function test_passes_through_while_another_request_holds_the_refresh(): void {
		$this->gateway->serve_manifest( array( 'generationId' => 'generation-2' ) );
		$decision = null;

		\AxGrade\Edge\with_site_lock(
			$this->config()->state( Manifest_Store::LOCK ),
			0,
			function () use ( &$decision ): void {
				$decision = $this->send( self::markdown_request( '/docs/changed' ) );
			}
		);

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
		$this->assertSame( 0, $this->manifest_calls() );
	}

	private function manifest_calls(): int {
		return count( array_keys( $this->gateway->routes(), self::MANIFEST, true ) );
	}
}
