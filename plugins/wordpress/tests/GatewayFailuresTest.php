<?php
/**
 * Every gateway failure ends in pass-through, never an error page.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;
use PHPUnit\Framework\Attributes\DataProvider;

final class GatewayFailuresTest extends Edge_Test_Case {

	public static function faults(): array {
		return array(
			'down or slow' => array( Gateway_Fault::Down ),
			'server error' => array( Gateway_Fault::ServerError ),
			'garbage'      => array( Gateway_Fault::Garbage ),
			'revoked'      => array( Gateway_Fault::Revoked ),
		);
	}

	#[DataProvider( 'faults' )]
	public function test_passes_through_before_the_manifest_is_loaded( Gateway_Fault $fault ): void {
		$this->forget_manifest();
		$this->gateway->fail( $fault );

		$markdown = $this->send( self::markdown_request( '/docs/guide' ) );
		$twin     = $this->send( self::html_request( '/docs/guide.md' ) );
		$before   = $this->gateway->routes();
		$this->run_manifest_job();

		$this->assertSame( Decision_Kind::PassThrough, $markdown->kind );
		$this->assertSame( Decision_Kind::PassThrough, $twin->kind );
		$this->assertSame( array(), $before );
		$this->assertSame( array( '/v1/edge/manifest' ), $this->gateway->routes() );
	}

	#[DataProvider( 'faults' )]
	public function test_passes_through_when_the_representation_call_fails( Gateway_Fault $fault ): void {
		$this->send( self::markdown_request( '/docs/warm-up' ) );
		$this->gateway->fail( $fault );

		$decision = $this->send( self::markdown_request( '/docs/failure' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}

	public function test_passes_through_when_the_manifest_has_an_unknown_contract_major(): void {
		$this->serve_manifest( array( 'contractVersion' => 'edge-manifest/2' ) );

		$decision = $this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}

	public function test_passes_through_when_the_manifest_is_invalid(): void {
		$this->serve_manifest( array( 'ttlSeconds' => -1 ) );

		$decision = $this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}

	public function test_passes_through_without_calling_more_when_the_manifest_has_nothing_to_serve(): void {
		$this->serve_manifest(
			array(
				'approvedPrefixes' => array(),
				'pathHashes'       => array(),
				'files'            => array(),
			)
		);

		$markdown = $this->send( self::markdown_request( '/docs/guide' ) );
		$file     = $this->send( self::html_request( '/llms.txt' ) );

		$this->assertSame( Decision_Kind::PassThrough, $markdown->kind );
		$this->assertSame( Decision_Kind::PassThrough, $file->kind );
		$this->assertSame( array(), $this->gateway->routes() );
	}

	public function test_passes_through_when_the_manifest_lacks_files_or_step_aside(): void {
		$without_files = Fake_Gateway::manifest();
		unset( $without_files['files'] );

		$this->serve_manifest( array( 'stepAside' => array( 'quotaExhausted' => 'no' ) ) );
		$bad_step_aside = $this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame( Decision_Kind::PassThrough, $bad_step_aside->kind );
		$this->assertNull( \AxGrade\Edge\Manifest::parse( (string) json_encode( $without_files ) ) );
	}

	public function test_passes_through_once_the_manifest_is_older_than_ttl_and_stale_window_and_cannot_be_refreshed(): void {
		$this->send( self::markdown_request( '/docs/warm-up' ) );
		$this->gateway->fail( Gateway_Fault::ManifestUnavailable );
		$this->now += 91;

		$decision = $this->send( self::markdown_request( '/docs/expired' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}

	public function test_passes_everything_through_after_a_401_cached_representations_and_the_link_included(): void {
		$this->send( self::markdown_request( '/docs/warm-up' ) );
		$this->gateway->fail( Gateway_Fault::Revoked );
		$this->send( self::markdown_request( '/docs/after-revocation' ) );

		$cached = $this->send( self::markdown_request( '/docs/warm-up' ) );
		$html   = $this->send( self::html_request( '/docs/warm-up' ) );

		$this->assertSame( Decision_Kind::PassThrough, $cached->kind );
		$this->assertSame( Decision_Kind::PassThrough, $html->kind );
	}

	public function test_serves_again_once_a_manifest_refresh_succeeds_after_a_revocation(): void {
		$this->gateway->fail( Gateway_Fault::Revoked );
		$this->send( self::markdown_request( '/docs/guide' ) );
		$this->gateway->recover();
		$this->now += 31;

		$this->send( self::markdown_request( '/docs/guide' ) );
		$this->run_manifest_job();
		$decision = $this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
	}
}
