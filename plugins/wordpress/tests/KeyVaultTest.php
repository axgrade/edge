<?php
/**
 * Edge key: encrypted with the WordPress salts, saved from an admin form with nonce and capability checks.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Automatic_Mode;
use AxGrade\Edge\Cache_Compatibility;
use AxGrade\Edge\Key_Vault;
use AxGrade\Edge\Manifest_Store;
use AxGrade\Edge\Settings_Page;
use AxGrade\Edge\State_Cleaner;
use PHPUnit\Framework\TestCase;

final class KeyVaultTest extends TestCase {

	const KEY = Fake_Gateway::KEY;

	protected function setUp(): void {
		\WP_Fake::reset();
		$GLOBALS['wpdb'] = new Recording_Wpdb();
		$_POST           = array();
	}

	private function page(): Settings_Page {
		return new Settings_Page( new Key_Vault(), new State_Cleaner(), new Cache_Compatibility() );
	}

	private function notice(): mixed {
		return \WP_Fake::$transients[ Settings_Page::NOTICE_TRANSIENT . '1' ][0] ?? null;
	}

	public function test_stores_the_key_encrypted_and_reads_it_back(): void {
		( new Key_Vault() )->save( self::KEY );

		$this->assertStringNotContainsString( self::KEY, \WP_Fake::$options[ Key_Vault::OPTION ]['sealed'] );
		$this->assertSame( self::KEY, ( new Key_Vault() )->read() );
	}

	public function test_reads_no_key_once_the_salts_change(): void {
		( new Key_Vault() )->save( self::KEY );
		\WP_Fake::$salt = 'salt-two';

		$this->assertNull( ( new Key_Vault() )->read() );
	}

	public function test_reads_no_key_when_none_is_saved_or_the_option_is_garbage(): void {
		$this->assertNull( ( new Key_Vault() )->read() );

		\WP_Fake::$options[ Key_Vault::OPTION ] = '%%not base64%%';

		$this->assertNull( ( new Key_Vault() )->read() );
	}

	public function test_saves_a_pasted_key_and_drops_the_previous_installation_state(): void {
		\WP_Fake::$transients[ Manifest_Store::TRANSIENT ] = array( 'old', 60 );
		$_POST[ Settings_Page::KEY_FIELD ]                 = '  ' . self::KEY . ' ';

		$this->page()->save();

		$this->assertSame( self::KEY, ( new Key_Vault() )->read() );
		$this->assertArrayNotHasKey( Manifest_Store::TRANSIENT, \WP_Fake::$transients );
		$this->assertSame( 'http://shop.example.test/wp-admin/options-general.php?page=axgrade-edge', \WP_Fake::$redirect );
	}

	public function test_refuses_a_key_without_the_edge_key_prefix(): void {
		$_POST[ Settings_Page::KEY_FIELD ] = 'installation-token-123';

		$this->page()->save();

		$this->assertArrayNotHasKey( Key_Vault::OPTION, \WP_Fake::$options );
		$this->assertStringContainsString( 'axge_', (string) $this->notice() );
	}

	public function test_fixture_gateway_requires_a_key_and_saves_the_pair_together(): void {
		\WP_Fake::$transients[ Manifest_Store::TRANSIENT ] = array( 'old', 60 );
		$_POST[ Settings_Page::URL_FIELD ]                 = 'http://127.0.0.1:4802';

		$vault = new Key_Vault();
		$vault->save( self::KEY );
		$previous = \WP_Fake::$options[ Key_Vault::OPTION ];

		$this->page()->save();

		$this->assertSame( $previous, \WP_Fake::$options[ Key_Vault::OPTION ] );
		$this->assertStringContainsString( 'Paste an edge key', (string) $this->notice() );

		$_POST[ Settings_Page::KEY_FIELD ] = self::KEY;
		$this->page()->save();

		$this->assertSame( 'http://127.0.0.1:4802', \WP_Fake::$options[ Key_Vault::OPTION ]['url'] );
		$this->assertNotSame( $previous['revision'], \WP_Fake::$options[ Key_Vault::OPTION ]['revision'] );
		$this->assertSame( self::KEY, $vault->read() );
		$this->assertArrayNotHasKey( Manifest_Store::TRANSIENT, \WP_Fake::$transients );
	}

	public function test_refuses_a_gateway_url_in_clear_and_keeps_everything(): void {
		$_POST[ Settings_Page::KEY_FIELD ] = self::KEY;
		$_POST[ Settings_Page::URL_FIELD ] = 'http://gateway.example.test';

		$this->page()->save();

		$this->assertArrayNotHasKey( Settings_Page::URL_OPTION, \WP_Fake::$options );
		$this->assertArrayNotHasKey( Key_Vault::OPTION, \WP_Fake::$options );
		$this->assertStringContainsString( 'https', (string) $this->notice() );
	}

	public function test_refuses_a_user_without_the_capability(): void {
		\WP_Fake::$can_manage              = false;
		$_POST[ Settings_Page::KEY_FIELD ] = self::KEY;

		$this->expectException( \WP_Fake_Exit::class );

		try {
			$this->page()->save();
		} finally {
			$this->assertArrayNotHasKey( Key_Vault::OPTION, \WP_Fake::$options );
		}
	}

	public function test_refuses_a_request_without_a_valid_nonce(): void {
		\WP_Fake::$nonce_ok                = false;
		$_POST[ Settings_Page::KEY_FIELD ] = self::KEY;

		$this->expectException( \WP_Fake_Exit::class );

		try {
			$this->page()->save();
		} finally {
			$this->assertArrayNotHasKey( Key_Vault::OPTION, \WP_Fake::$options );
		}
	}

	public function test_never_prints_a_saved_key(): void {
		( new Key_Vault() )->save( self::KEY );
		Automatic_Mode::choose( Automatic_Mode::OFF );

		ob_start();
		$this->page()->render();
		$html = (string) ob_get_clean();

		$this->assertStringNotContainsString( self::KEY, $html );
		$this->assertStringContainsString( 'An edge key is saved', $html );
		$this->assertStringContainsString( 'name="_wpnonce"', $html );
		$this->assertStringContainsString( 'Off. Requires a configured probe, the public-path integration', $html );
		$this->assertStringContainsString( 'Off. Requires a configured probe, cURL connection pinning, and the final-404 integration', $html );
	}
}
