<?php
/**
 * Writes racing the installation rotation cannot recreate retired runtime state.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Agent_Class;
use AxGrade\Edge\Agent_Visit_Representation;
use AxGrade\Edge\Config;
use AxGrade\Edge\Gateway_Client;
use AxGrade\Edge\Key_Vault;
use AxGrade\Edge\Manifest_Store;
use AxGrade\Edge\Operator_Directory;
use AxGrade\Edge\State_Cleaner;
use AxGrade\Edge\Step_Aside;
use AxGrade\Edge\Visit;
use AxGrade\Edge\Visit_Telemetry;
use PHPUnit\Framework\Attributes\DataProvider;

final class RotationTest extends Edge_Test_Case {

	public static function manifest_writes(): array {
		return array(
			array( Manifest_Store::RETRY_OPTION, true ),
			array( Manifest_Store::CRON_HOOK, true ),
			array( Manifest_Store::CRON_HOOK, false ),
			array( Manifest_Store::PEERS_TRANSIENT, false ),
		);
	}

	#[DataProvider( 'manifest_writes' )]
	public function test_cleans_up_a_manifest_write_racing_rotation( string $target, bool $failed ): void {
		$config = $this->installation();
		$store  = new Manifest_Store( $config, new Gateway_Client( $config ), new Step_Aside( $config ), new Operator_Directory( $config, new Gateway_Client( $config ) ) );
		$hook   = Manifest_Store::CRON_HOOK === $target;

		if ( $failed ) {
			$this->gateway->fail( Gateway_Fault::ServerError );
		}

		$this->rotate_before(
			$config,
			$hook ? $target : $config->state( $target ),
			// A good refresh writes its final schedule after removing the temporary retry deadline.
			$hook && ! $failed ? static fn (): bool => false === get_option( $config->state( Manifest_Store::RETRY_OPTION ) ) : null
		);

		$store->refresh();

		$this->assertFalse( $config->is_current() );
		$this->assertFalse( get_option( $config->state( Manifest_Store::RETRY_OPTION ) ) );
		$this->assertFalse( get_transient( $config->state( Manifest_Store::TRANSIENT ) ) );
		$this->assertFalse( get_transient( $config->state( Manifest_Store::PEERS_TRANSIENT ) ) );
		$this->assertFalse( wp_next_scheduled( Manifest_Store::CRON_HOOK, array( $config->revision ) ) );
	}

	public static function incomplete_transient_writes(): array {
		return array( array( false ), array( true ) );
	}

	#[DataProvider( 'incomplete_transient_writes' )]
	public function test_removes_an_orphaned_timeout_when_a_transient_write_races_rotation( bool $throws ): void {
		$config  = $this->installation();
		$key     = $config->state( Manifest_Store::TRANSIENT );
		$option  = '_transient_' . $key;
		$timeout = '_transient_timeout_' . $key;

		$this->rotate_before( $config, $option );
		$rotate = \WP_Fake::$before_write;

		\WP_Fake::$before_write = function ( string $name ) use ( $rotate, $option, $timeout, $throws ): ?bool {
			$rotate( $name );

			if ( $name !== $option ) {
				return null;
			}

			$this->assertIsInt( get_option( $timeout ) );
			$this->assertFalse( get_option( $option ) );

			if ( $throws ) {
				throw new \RuntimeException( 'Transient value write failed.' );
			}

			return false;
		};

		if ( $throws ) {
			$this->expectException( \RuntimeException::class );
			$this->expectExceptionMessage( 'Transient value write failed.' );
		}

		try {
			$this->assertFalse( $config->cache( $key, 'retired', 60 ) );
		} finally {
			$this->assertFalse( $config->is_current() );
			$this->assertFalse( get_option( $option ) );
			$this->assertFalse( get_option( $timeout ) );
		}
	}

	public function test_discards_a_retired_object_cache_write_without_touching_database_options(): void {
		$config  = $this->installation();
		$key     = $config->state( Manifest_Store::TRANSIENT );
		$option  = '_transient_' . $key;
		$timeout = '_transient_timeout_' . $key;

		\WP_Fake::$external_object_cache = true;
		update_option( $option, 'database value' );
		update_option( $timeout, 123 );
		$this->rotate_before( $config, $key );

		$this->assertFalse( $config->cache( $key, 'retired', 60 ) );
		$this->assertFalse( get_transient( $key ) );
		$this->assertSame( 'database value', get_option( $option ) );
		$this->assertSame( 123, get_option( $timeout ) );
	}

	public static function telemetry_writes(): array {
		return array(
			array( Visit_Telemetry::DUE_OPTION, false ),
			array( Visit_Telemetry::CRON_HOOK, false ),
			array( Visit_Telemetry::RETRY_AT_OPTION, true ),
			array( Visit_Telemetry::RETRY_OPTION, true ),
		);
	}

	#[DataProvider( 'telemetry_writes' )]
	public function test_cleans_up_a_telemetry_write_racing_rotation( string $target, bool $retry ): void {
		$config    = $this->installation();
		$telemetry = new Visit_Telemetry( $config, new Gateway_Client( $config ), $this->buffer, new Step_Aside( $config ) );
		$telemetry->record( new Visit( '/docs/guide', Agent_Class::Other, Agent_Visit_Representation::Markdown, 10 ) );

		// Order: with a threshold of 1, persist() sends the batch at once, so a refused send writes the retry state.
		if ( $retry ) {
			$this->gateway->fail( Gateway_Fault::RateLimited );
		}

		$this->rotate_before( $config, Visit_Telemetry::CRON_HOOK === $target ? $target : $config->state( $target ) );
		$telemetry->persist();

		$this->assertFalse( $config->is_current() );
		$this->assertSame( array(), $this->buffer->aggregates );
		$this->assertFalse( get_option( $config->state( Visit_Telemetry::DUE_OPTION ) ) );
		$this->assertFalse( get_option( $config->state( Visit_Telemetry::RETRY_AT_OPTION ) ) );
		$this->assertFalse( get_option( $config->state( Visit_Telemetry::RETRY_OPTION ) ) );
		$this->assertFalse( wp_next_scheduled( Visit_Telemetry::CRON_HOOK, array( $config->revision ) ) );
	}

	private function installation(): Config {
		$vault = new Key_Vault();
		$this->assertTrue( $vault->save( Fake_Gateway::KEY, Fake_Gateway::URL ) );
		$saved = $vault->installation();

		return new Config( $saved['url'], $saved['key'], self::EDGE_HEADER, clock: fn (): float => $this->now, flush_threshold: 1, revision: $saved['revision'] );
	}

	private function rotate_before( Config $config, string $target, ?\Closure $when = null ): void {
		\WP_Fake::$before_write = function ( string $name ) use ( $config, $target, $when ): void {
			if ( $name !== $target || ( null !== $when && ! $when() ) ) {
				return;
			}

			\WP_Fake::$before_write = null;
			$this->assertTrue( ( new Key_Vault() )->save( Fake_Gateway::KEY, Fake_Gateway::URL ) );
			( new State_Cleaner() )->drop_runtime_state( $config->revision );
		};
	}
}
