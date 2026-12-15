<?php
/**
 * Everything outside the approved, negotiated GET/HEAD is left to WordPress.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;
use PHPUnit\Framework\Attributes\DataProvider;

final class PassThroughTest extends Edge_Test_Case {

	public static function write_methods(): array {
		return array( array( 'POST' ), array( 'PUT' ), array( 'PATCH' ), array( 'DELETE' ) );
	}

	#[DataProvider( 'write_methods' )]
	public function test_passes_write_methods_through_even_on_an_approved_path_asking_for_markdown( string $method ): void {
		$decision = $this->send( self::markdown_request( '/docs/guide', $method ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_passes_a_path_outside_the_manifest_through(): void {
		$decision = $this->send( self::markdown_request( '/blog/post' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}

	public function test_passes_through_without_contacting_anything_else_when_negotiation_is_off(): void {
		$markdown = $this->send( self::markdown_request( '/docs/guide' ), false );
		$html     = $this->send( self::html_request( '/docs/guide' ), false );

		$this->assertSame( Decision_Kind::PassThrough, $markdown->kind );
		$this->assertSame( Decision_Kind::PassThrough, $html->kind );
		$this->assertSame( array(), $this->gateway->routes() );
	}
}
