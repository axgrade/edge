<?php
/**
 * The home page: markdown from /index.md for agents, Link headers to the discovery files and Vary: Accept for everyone.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;
use AxGrade\Edge\Discovery_File;
use AxGrade\Edge\Edge_Request;

final class HomeTest extends Edge_Test_Case {

	const INDEX_URL = Fake_Gateway::FILES_URL . '/shop/index.md';
	const BROWSER   = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
	const ALTERNATE = '</index.md>; rel="alternate"; type="text/markdown"';

	protected function setUp(): void {
		parent::setUp();
		$this->serve_manifest(
			array(
				'files' => array(
					self::entry( '/index.md', self::INDEX_URL, 'text/markdown; charset=utf-8' ),
					self::entry( '/sitemap.xml', Fake_Gateway::FILES_URL . '/shop/sitemap.xml', 'application/xml; charset=utf-8' ),
					self::entry( '/llms.txt', Fake_Gateway::FILES_URL . '/shop/llms.txt', 'text/plain; charset=utf-8' ),
				),
			)
		);
	}

	private static function entry( string $path, string $url, string $content_type ): array {
		return array(
			'path'        => $path,
			'url'         => $url,
			'contentType' => $content_type,
		);
	}

	private static function home( string $accept ): Edge_Request {
		return new Edge_Request( 'GET', self::HOST, '/', $accept, self::VISITOR_AGENT );
	}

	public function test_answers_markdown_from_index_md_private_and_varying_on_accept(): void {
		$decision = $this->send( self::home( 'text/markdown' ) );

		$this->assertSame( Decision_Kind::File, $decision->kind );
		$this->assertTrue( $decision->is_home );

		$served = $this->discovery()->answer( self::home( 'text/markdown' ), $decision->file, $decision->generation, true );

		$this->assertSame( Fake_Gateway::file_of( self::INDEX_URL ), $served->response->body );
		$this->assertSame( 'text/markdown; charset=utf-8', $served->response->headers['Content-Type'] );
		$this->assertSame( 'Accept', $served->response->headers['Vary'] );
		$this->assertSame( 'private, max-age=300', $served->response->headers['Cache-Control'] );
	}

	public function test_keeps_the_html_home_for_a_browser_and_links_only_the_served_files(): void {
		foreach ( array( self::BROWSER, 'text/markdown;q=0.5, text/html', '' ) as $accept ) {
			$decision = $this->send( self::home( $accept ) );

			$this->assertSame( Decision_Kind::Alternate, $decision->kind );
			$this->assertSame( '', $decision->html_path );
			$this->assertSame( array( self::ALTERNATE, '</sitemap.xml>; rel="sitemap"' ), $decision->links );
		}
	}

	public function test_links_the_markdown_alternate_once_on_a_listed_home(): void {
		$this->serve_manifest(
			array(
				'approvedPrefixes' => array( '/' ),
				'pathHashes'       => array( hash( 'sha256', '/' ) ),
				'files'            => array( self::entry( '/index.md', self::INDEX_URL, 'text/markdown' ) ),
			)
		);

		$decision = $this->send( self::home( self::BROWSER ) );

		$this->assertSame( '/', $decision->html_path );
		$this->assertSame( array(), $decision->links );
	}

	public function test_keeps_the_index_md_alternate_on_a_home_approved_only_by_a_prefix(): void {
		$this->serve_manifest(
			array(
				'approvedPrefixes' => array( '/' ),
				'files'            => array( self::entry( '/index.md', self::INDEX_URL, 'text/markdown' ) ),
			)
		);

		$decision = $this->send( self::home( self::BROWSER ) );

		$this->assertSame( '', $decision->html_path );
		$this->assertSame( array( self::ALTERNATE ), $decision->links );
	}

	public function test_leaves_a_home_the_manifest_says_nothing_about_to_wordpress(): void {
		$this->serve_manifest( array( 'files' => array() ) );

		$this->assertSame( Decision_Kind::PassThrough, $this->send( self::home( self::BROWSER ) )->kind );
	}

	public function test_needs_the_site_to_attest_the_home_as_public(): void {
		$decision = $this->handler()->handle( self::home( 'text/markdown' ), static fn (): bool => false );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}
}
