<?php
/**
 * Manifest in a transient, refreshed in a separate WP-Cron request (contract.md §Manifest).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;
use AxGrade\Edge\Manifest_Store;
use AxGrade\Edge\Operator_Directory;
use AxGrade\Edge\Step_Aside;

final class ManifestStoreTest extends Edge_Test_Case {

	public function test_retains_the_manifest_for_revalidation_after_its_serving_window(): void {
		[ $stored, $lifetime ] = \WP_Fake::$transients[ $this->config()->state( Manifest_Store::TRANSIENT ) ];

		$this->assertSame( self::START, $stored['fetched_at'] );
		$this->assertSame( 120, $lifetime );
	}

	public function test_schedules_a_wp_cron_refresh_when_the_manifest_turns_stale(): void {
		$this->assertSame( (int) self::START + 60, \WP_Fake::$scheduled[ Manifest_Store::CRON_HOOK ] );
	}

	public function test_reads_a_fresh_manifest_without_calling_the_gateway_or_planning_a_refresh(): void {
		$this->now += 59;

		$manifest = $this->store()->read();

		$this->assertSame( Fake_Gateway::INSTALLATION, $manifest->installation_id );
		$this->assertSame( array(), $this->gateway->routes() );
		$this->assertArrayNotHasKey( 'shutdown', \WP_Fake::$actions );
	}

	public function test_serves_a_stale_manifest_and_refreshes_it_only_after_the_response(): void {
		$this->gateway->serve_manifest( array( 'generationId' => 'generation-2' ) );
		$this->now += 61;

		$stale  = $this->store()->read();
		$before = $this->gateway->routes();
		$this->run_manifest_job();
		$refreshed = $this->store()->read();

		$this->assertSame( Fake_Gateway::GENERATION, $stale->generation_id );
		$this->assertSame( array(), $before );
		$this->assertSame( 'generation-2', $refreshed->generation_id );
	}

	public function test_passes_through_past_the_stale_window_and_refreshes_after_the_response(): void {
		$this->gateway->serve_manifest( array( 'generationId' => 'generation-2' ) );
		$this->now += 91;

		$expired = $this->store()->read();
		$before  = $this->gateway->routes();
		$this->run_manifest_job();

		$this->assertNull( $expired );
		$this->assertSame( array(), $before );
		$this->assertSame( 'generation-2', $this->store()->read()->generation_id );
	}

	public function test_passes_through_without_a_manifest_and_queues_a_due_cron_job(): void {
		$this->forget_manifest();

		$missing = $this->store()->read();
		$before  = $this->gateway->routes();
		$this->assertSame( (int) self::START, \WP_Fake::$scheduled[ Manifest_Store::CRON_HOOK ] );
		$this->run_manifest_job();

		$this->assertNull( $missing );
		$this->assertSame( array(), $before );
		$this->assertSame( Fake_Gateway::INSTALLATION, $this->store()->read()->installation_id );
	}

	public function test_lets_only_the_request_holding_the_lock_refresh(): void {
		$this->forget_manifest();
		$lock                     = hash( 'sha256', DB_NAME . '|wp_options|' . $this->config()->state( Manifest_Store::LOCK ) );
		\WP_Fake::$locks[ $lock ] = true;

		$this->store()->read();
		$this->run_manifest_job();

		$this->assertSame( array(), $this->gateway->routes() );
	}

	public function test_releases_the_lock_after_refreshing(): void {
		$this->forget_manifest();

		$this->store()->read();
		$this->run_manifest_job();

		$this->assertSame( array(), \WP_Fake::$locks );
	}

	public function test_asks_a_failing_gateway_for_the_manifest_at_most_once_per_retry_delay(): void {
		$this->forget_manifest();
		$this->gateway->fail( Gateway_Fault::Down );

		foreach ( array( 0, 0, 31 ) as $wait ) {
			$this->now += $wait;
			$this->store()->read();
			$this->run_manifest_job();
		}

		$this->assertSame( array( '/v1/edge/manifest', '/v1/edge/manifest' ), $this->gateway->routes() );
	}

	public function test_revalidates_with_the_last_etag_and_keeps_the_manifest_on_a_304(): void {
		$this->gateway->fail( Gateway_Fault::NotModified );
		$this->now += 91;

		$expired = $this->store()->read();
		$this->run_manifest_job();

		[ $stored ] = \WP_Fake::$transients[ $this->config()->state( Manifest_Store::TRANSIENT ) ];

		$this->assertNull( $expired );
		$this->assertSame( Fake_Gateway::ETAG, \WP_Fake::$requests[0][1]['headers']['If-None-Match'] );
		$this->assertSame( self::START + 91, $stored['fetched_at'] );
		$this->assertSame( Fake_Gateway::INSTALLATION, $this->store()->read()->installation_id );
	}

	public function test_keeps_the_mcp_url_and_files_of_the_manifest(): void {
		$manifest = $this->store()->read();

		$this->assertSame( 'https://mcp.test/mcp/shop', $manifest->mcp_url );
		$this->assertSame( array( '/llms.txt', '/.well-known/ucp' ), array_column( $manifest->files, 'path' ) );
	}

	public function test_passes_the_step_aside_signal_of_the_manifest_on(): void {
		$this->serve_manifest(
			array(
				'stepAside' => array(
					'quotaExhausted' => true,
					'renewsAt'       => null,
				),
			)
		);

		$this->assertTrue( $this->step_aside()->is_active() );
		$this->assertSame(
			array(
				'quotaExhausted' => true,
				'renewsAt'       => null,
			),
			\WP_Fake::$options[ $this->config()->state( Step_Aside::OPTION ) ]
		);
	}

	public function test_never_serves_an_entry_cached_for_an_older_generation(): void {
		$this->send( self::markdown_request( '/docs/generation-check' ) );
		$this->gateway->serve_manifest( array( 'generationId' => 'generation-2' ) );
		$this->now += 61;
		$this->send( self::markdown_request( '/docs/warm-up' ) );
		$this->run_manifest_job();

		$decision = $this->send( self::markdown_request( '/docs/generation-check' ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
		$this->assertSame( Fake_Gateway::markdown_of( '/docs/generation-check', 'generation-2' ), $decision->response->body );
		$this->assertSame( 'generation-2', $decision->response->headers['X-AxGrade-Generation'] );
	}

	public function test_a_manifest_response_in_flight_cannot_restore_state_after_key_rotation(): void {
		$vault = new \AxGrade\Edge\Key_Vault();
		$vault->save( Fake_Gateway::KEY, Fake_Gateway::URL );
		$old    = $vault->installation();
		$config = new \AxGrade\Edge\Config( $old['url'], $old['key'], self::EDGE_HEADER, revision: $old['revision'] );
		$client = new \AxGrade\Edge\Gateway_Client( $config );

		\WP_Fake::$http = static function () use ( $vault ): array {
			$vault->save( Fake_Gateway::KEY, Fake_Gateway::URL );

			return array(
				'response' => array( 'code' => 200 ),
				'body'     => json_encode( Fake_Gateway::manifest() ),
				'headers'  => array( 'ETag' => Fake_Gateway::ETAG ),
			);
		};

		( new Manifest_Store( $config, $client, new Step_Aside( $config ), new Operator_Directory( $config, $client ) ) )->refresh();

		$this->assertNotSame( $old['revision'], $vault->installation()['revision'] );
		$this->assertArrayNotHasKey( $config->state( Manifest_Store::TRANSIENT ), \WP_Fake::$transients );
		$this->assertArrayNotHasKey( $config->state( Step_Aside::OPTION ), \WP_Fake::$options );
		$this->assertArrayNotHasKey( $config->state( Manifest_Store::RETRY_OPTION ), \WP_Fake::$options );
	}
}
