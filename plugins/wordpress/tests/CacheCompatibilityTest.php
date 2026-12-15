<?php
/**
 * Page cache plugins never store an agent response; an unsupported one turns negotiation off.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Cache_Compatibility;
use PHPUnit\Framework\Attributes\RunInSeparateProcess;
use PHPUnit\Framework\TestCase;

final class CacheCompatibilityTest extends TestCase {

	protected function setUp(): void {
		\WP_Fake::reset();
	}

	private static function with_page_cache_drop_in(): void {
		$content_dir = sys_get_temp_dir() . '/axgrade-edge-' . getmypid();

		if ( ! is_dir( $content_dir ) ) {
			mkdir( $content_dir );
		}

		touch( $content_dir . '/advanced-cache.php' );
		define( 'WP_CONTENT_DIR', $content_dir );
		define( 'WP_CACHE', true );
	}

	#[RunInSeparateProcess]
	public function test_allows_negotiation_without_a_page_cache(): void {
		define( 'WP_CONTENT_DIR', sys_get_temp_dir() . '/axgrade-edge-none' );

		$this->assertTrue( ( new Cache_Compatibility() )->allows_negotiation() );
	}

	#[RunInSeparateProcess]
	public function test_allows_negotiation_with_a_supported_page_cache(): void {
		self::with_page_cache_drop_in();
		define( 'WP_ROCKET_VERSION', '3.17' );

		$this->assertTrue( ( new Cache_Compatibility() )->allows_negotiation() );
	}

	#[RunInSeparateProcess]
	public function test_turns_negotiation_off_with_an_unsupported_page_cache(): void {
		self::with_page_cache_drop_in();

		$this->assertFalse( ( new Cache_Compatibility() )->allows_negotiation() );
	}

	#[RunInSeparateProcess]
	public function test_marks_an_agent_response_as_never_page_cached(): void {
		( new Cache_Compatibility() )->exclude_current_response();

		$this->assertTrue( DONOTCACHEPAGE );
		$this->assertSame( 'litespeed_control_set_nocache', \WP_Fake::$fired[0][0] );
	}
}
