<?php
/**
 * Reports to the backend which discovery files the plugin serves (PUT /v1/edge/discovery-origin), from WP-Cron.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Discovery_Origin_Reporter;
use AxGrade\Edge\Gateway_Client;
use AxGrade\Edge\Key_Vault;
use AxGrade\Edge\Manifest_Store;
use AxGrade\Edge\Plugin;

final class DiscoveryOriginReportTest extends Edge_Test_Case {

	const PATHS    = array( '/llms.txt', '/.well-known/ucp' );
	const LLMS_URL = Fake_Gateway::FILES_URL . '/shop/llms.txt';

	private function reporter(): Discovery_Origin_Reporter {
		return new Discovery_Origin_Reporter( $this->config(), new Gateway_Client( $this->config() ) );
	}

	private function reports(): array {
		return array_values( array_filter( \WP_Fake::$requests, static fn ( array $request ): bool => str_ends_with( $request[0], '/v1/edge/discovery-origin' ) ) );
	}

	private function sent_files(): array {
		return array_map( static fn ( array $request ): array => json_decode( $request[1]['body'], true )['files'], $this->reports() );
	}

	private function observe( string $path, string $status ): void {
		$this->reporter()->observe( self::PATHS, self::HOST, array( $path => $status ) );
	}

	private function run_report_job(): void {
		// Order: WP-Cron removes a single event before it runs it.
		unset( \WP_Fake::$scheduled[ Discovery_Origin_Reporter::CRON_HOOK ] );
		$this->reporter()->report();
	}

	public function test_a_visit_only_queues_the_report_for_wp_cron(): void {
		$this->observe( '/llms.txt', Discovery_Origin_Reporter::SERVED );

		$this->assertSame( array(), $this->reports() );
		$this->assertArrayHasKey( Discovery_Origin_Reporter::CRON_HOOK, \WP_Fake::$scheduled );
	}

	public function test_sends_the_host_and_every_known_path_in_manifest_order_with_the_edge_key_as_a_put(): void {
		$this->observe( '/.well-known/ucp', Discovery_Origin_Reporter::SERVED );
		$this->observe( '/llms.txt', Discovery_Origin_Reporter::OWNED );
		$this->run_report_job();

		[ [ $url, $args ] ] = $this->reports();

		$this->assertSame( Fake_Gateway::URL . '/v1/edge/discovery-origin', $url );
		$this->assertSame( 'PUT', $args['method'] );
		$this->assertSame( 'Bearer ' . Fake_Gateway::KEY, $args['headers']['Authorization'] );
		$this->assertSame(
			array(
				'host'  => self::HOST,
				'files' => array(
					array(
						'path'   => '/llms.txt',
						'status' => 'origin_owned',
					),
					array(
						'path'   => '/.well-known/ucp',
						'status' => 'served',
					),
				),
			),
			json_decode( $args['body'], true )
		);
	}

	public function test_reports_nothing_before_a_status_is_known(): void {
		$this->reporter()->observe( self::PATHS, self::HOST );

		$this->assertArrayNotHasKey( Discovery_Origin_Reporter::CRON_HOOK, \WP_Fake::$scheduled );
	}

	public function test_sends_an_unchanged_snapshot_again_only_after_the_interval_and_a_flip_at_once(): void {
		$this->observe( '/llms.txt', Discovery_Origin_Reporter::SERVED );
		$this->run_report_job();
		$this->observe( '/llms.txt', Discovery_Origin_Reporter::SERVED );
		$this->run_report_job();
		$this->now += 6 * 60 * 60;
		$this->observe( '/llms.txt', Discovery_Origin_Reporter::SERVED );
		$this->run_report_job();
		$this->observe( '/llms.txt', Discovery_Origin_Reporter::OWNED );
		$this->run_report_job();

		$this->assertSame(
			array( 'served', 'served', 'origin_owned' ),
			array_map( static fn ( array $files ): string => $files[0]['status'], $this->sent_files() )
		);
	}

	public function test_a_new_manifest_drops_a_path_it_no_longer_lists(): void {
		$this->observe( '/llms.txt', Discovery_Origin_Reporter::SERVED );
		$this->observe( '/.well-known/ucp', Discovery_Origin_Reporter::SERVED );
		$this->run_report_job();

		$manifest = Fake_Gateway::manifest();
		$this->serve_manifest( array( 'files' => array( $manifest['files'][1] ) ) );
		$this->run_report_job();

		$this->assertSame(
			array(
				array(
					'path'   => '/.well-known/ucp',
					'status' => 'served',
				),
			),
			$this->sent_files()[0]
		);
	}

	public function test_reports_served_once_the_plugin_serves_a_file_on_the_confirmed_404(): void {
		$this->visit_discovery_path( '/llms.txt', 'HTTP/1.1 404 Not Found', Fake_Gateway::file_of( self::LLMS_URL ) );

		$this->assertSame( array( 'served' ), array_column( $this->sent_files()[0], 'status' ) );
	}

	public function test_reports_origin_owned_when_wordpress_answers_the_path_itself(): void {
		$this->visit_discovery_path( '/.well-known/ucp', 'HTTP/1.1 200 OK' );

		$this->assertSame( array( 'origin_owned' ), array_column( $this->sent_files()[0], 'status' ) );
	}

	public function test_reports_served_when_our_llms_txt_replaces_the_site_own(): void {
		$this->visit_discovery_path( '/llms.txt', 'HTTP/1.1 200 OK', Fake_Gateway::file_of( self::LLMS_URL ) );

		$this->assertSame( array( 'served' ), array_column( $this->sent_files()[0], 'status' ) );
	}

	public function test_serves_the_file_even_when_the_report_state_cannot_be_read(): void {
		\WP_Fake::$before_write = static function ( string $name ): void {
			if ( str_starts_with( $name, Discovery_Origin_Reporter::OPTION ) ) {
				throw new \RuntimeException( 'database down' );
			}
		};

		$this->visit_discovery_path( '/llms.txt', 'HTTP/1.1 404 Not Found', Fake_Gateway::file_of( self::LLMS_URL ) );

		$this->assertSame( array(), $this->reports() );
	}

	private function visit_discovery_path( string $path, string $status_line, string $expected_output = '' ): void {
		$vault = new Key_Vault();
		$this->assertTrue( $vault->save( Fake_Gateway::KEY, Fake_Gateway::URL ) );
		Plugin::boot( 'axgrade-edge.php' );
		[ $refresh ] = \WP_Fake::$actions[ Manifest_Store::CRON_HOOK ][0];
		$refresh( $vault->installation()['revision'] );
		\WP_Fake::$requests = array();

		$server  = $_SERVER;
		$_SERVER = array(
			'REQUEST_METHOD' => 'GET',
			'HTTP_HOST'      => self::HOST,
			'REQUEST_URI'    => $path,
			'HTTP_ACCEPT'    => self::HTML,
		);

		try {
			[ $parse ] = \WP_Fake::$actions['parse_request'][0];
			$parse();
		} finally {
			$_SERVER = $server;
		}

		add_filter( Plugin::ORIGIN_404, static fn (): bool => true );
		\AxGrade\Edge\header( $status_line );
		$this->expectOutputString( $expected_output );
		apply_filters( Plugin::ORIGIN_RESPONSE, false );

		// Order: the plugin's own WP-Cron action sends the report of this installation's revision.
		[ $report ] = \WP_Fake::$actions[ Discovery_Origin_Reporter::CRON_HOOK ][0];
		$report( $vault->installation()['revision'] );
	}
}
