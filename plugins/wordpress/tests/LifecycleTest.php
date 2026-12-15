<?php
/**
 * Deactivation returns the site to 100% origin; uninstall removes options, transients and the visit table.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Gateway_Client;
use AxGrade\Edge\Manifest_Store;
use AxGrade\Edge\Plugin;
use AxGrade\Edge\State_Cleaner;
use AxGrade\Edge\Key_Vault;
use AxGrade\Edge\Settings_Page;
use AxGrade\Edge\Step_Aside;
use AxGrade\Edge\Visit_Telemetry;
use AxGrade\Edge\Visit_Buffer;
use PHPUnit\Framework\TestCase;

final class LifecycleTest extends TestCase {

	private Recording_Wpdb $wpdb;

	protected function setUp(): void {
		\WP_Fake::reset();
		$this->wpdb      = new Recording_Wpdb();
		$GLOBALS['wpdb'] = $this->wpdb;
	}

	public function test_deactivation_drops_the_cron_refresh(): void {
		\WP_Fake::$scheduled[ Manifest_Store::CRON_HOOK ]  = 1;
		\WP_Fake::$scheduled[ Visit_Telemetry::CRON_HOOK ] = 1;

		Plugin::deactivate();

		$this->assertArrayNotHasKey( Manifest_Store::CRON_HOOK, \WP_Fake::$scheduled );
		$this->assertArrayNotHasKey( Visit_Telemetry::CRON_HOOK, \WP_Fake::$scheduled );
	}

	public function test_uninstall_removes_the_key_settings_options_transients_and_visit_table(): void {
		\WP_Fake::$options[ Key_Vault::OPTION ]                = 'sealed';
		\WP_Fake::$options[ Settings_Page::URL_OPTION ]        = 'https://gateway.test';
		\WP_Fake::$options[ Plugin::BUILD_OPTION ]             = array( 'version' => Plugin::VERSION );
		\WP_Fake::$options[ Gateway_Client::REVOKED_OPTION ]   = 1;
		\WP_Fake::$options[ Manifest_Store::RETRY_OPTION ]     = 1.0;
		\WP_Fake::$options[ Step_Aside::OPTION ]               = array( 'quotaExhausted' => true );
		\WP_Fake::$options[ Visit_Telemetry::RETRY_OPTION ]    = array();
		\WP_Fake::$options[ Visit_Telemetry::RETRY_AT_OPTION ] = 1.0;
		\WP_Fake::$options[ Visit_Telemetry::DUE_OPTION ]      = 1.0;
		\WP_Fake::$options[ Visit_Buffer::SCHEMA_OPTION ]      = Visit_Buffer::SCHEMA_VERSION;
		\WP_Fake::$transients[ Manifest_Store::TRANSIENT ]     = array( 'manifest', 60 );
		\WP_Fake::$scheduled[ Manifest_Store::CRON_HOOK ]      = 1;

		( new State_Cleaner() )->drop_everything();

		$this->assertSame( array(), \WP_Fake::$options );
		$this->assertSame( array(), \WP_Fake::$transients );
		$this->assertSame( array(), \WP_Fake::$scheduled );
		$this->assertSame(
			array(
				"SELECT option_name FROM wp_options WHERE option_name LIKE 'axgrade\_edge\_%' OR option_name LIKE '\_transient\_axgrade\_edge\_%' OR option_name LIKE '\_transient\_timeout\_axgrade\_edge\_%'",
				'DROP TABLE IF EXISTS `wp_axgrade_edge_visits`',
			),
			$this->wpdb->queries
		);
	}

	public function test_network_deactivation_unschedules_each_blog_and_restores_context(): void {
		\WP_Fake::$sites = array( 1, 2, 3 );

		Plugin::deactivate( true );

		$this->assertSame(
			array( array( 'unscheduled', 1 ), array( 'unscheduled', 1 ), array( 'unscheduled', 2 ), array( 'unscheduled', 2 ), array( 'unscheduled', 3 ), array( 'unscheduled', 3 ) ),
			\WP_Fake::$fired
		);
		$this->assertSame( 1, \WP_Fake::$blog );
		$this->assertSame( array(), \WP_Fake::$blog_stack );
	}

	public function test_creates_the_visit_table_once_per_schema_version(): void {
		( new Visit_Buffer() )->ensure_table();
		( new Visit_Buffer() )->ensure_table();

		$this->assertCount( 1, $this->wpdb->queries );
		$this->assertStringStartsWith( 'CREATE TABLE IF NOT EXISTS `wp_axgrade_edge_visits`', $this->wpdb->queries[0] );
	}

	public function test_uninstall_runs_only_from_wordpress(): void {
		$output = shell_exec( escapeshellarg( PHP_BINARY ) . ' ' . escapeshellarg( dirname( __DIR__ ) . '/uninstall.php' ) . ' 2>&1' );

		$this->assertSame( '', (string) $output );
	}
}
