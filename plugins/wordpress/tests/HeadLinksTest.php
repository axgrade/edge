<?php
/**
 * The <link> tags that announce the agent version of a page inside its <head>, printed on wp_head.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;
use AxGrade\Edge\Edge_Request;

use function AxGrade\Edge\head_html_of;
use function AxGrade\Edge\print_head_links_on_wp_head;

final class HeadLinksTest extends Edge_Test_Case {

	const CARD_PATH = '/.well-known/mcp/server-card.json';

	const TWIN = array(
		'rel'  => 'alternate',
		'type' => 'text/markdown',
		'href' => '/pricing.md',
	);

	const LLMS = array(
		'rel'  => 'describedby',
		'type' => 'text/plain; charset=utf-8',
		'href' => '/llms.txt',
	);

	public function test_announces_the_twin_and_llms_txt_of_a_listed_page(): void {
		$decision = $this->send( self::html_request( '/pricing' ) );

		$this->assertSame( Decision_Kind::Alternate, $decision->kind );
		$this->assertSame( array( self::TWIN, self::LLMS ), $decision->head );
	}

	public function test_names_the_mcp_server_card_when_the_manifest_serves_it(): void {
		$files   = Fake_Gateway::manifest()['files'];
		$files[] = array(
			'path'        => self::CARD_PATH,
			'url'         => Fake_Gateway::FILES_URL . '/shop/server-card.json',
			'contentType' => 'application/json; charset=utf-8',
		);
		$this->serve_manifest( array( 'files' => $files ) );

		$decision = $this->send( self::html_request( '/pricing' ) );

		$this->assertSame(
			array(
				self::TWIN,
				self::LLMS,
				array(
					'rel'  => 'mcp',
					'type' => 'application/json; charset=utf-8',
					'href' => self::CARD_PATH,
				),
			),
			$decision->head
		);
	}

	public function test_announces_nothing_in_the_head_of_a_page_approved_only_by_its_prefix(): void {
		$decision = $this->send( self::html_request( '/docs/html' ) );

		$this->assertSame( Decision_Kind::Alternate, $decision->kind );
		$this->assertSame( array(), $decision->head );
	}

	public function test_announces_the_home_through_its_index_md_file(): void {
		$this->serve_manifest(
			array(
				'files' => array(
					array(
						'path'        => '/index.md',
						'url'         => Fake_Gateway::FILES_URL . '/shop/index.md',
						'contentType' => 'text/markdown; charset=utf-8',
					),
				),
			)
		);

		$decision = $this->send( new Edge_Request( 'GET', self::HOST, '/', self::HTML, self::VISITOR_AGENT ) );

		$this->assertSame(
			array(
				array(
					'rel'  => 'alternate',
					'type' => 'text/markdown',
					'href' => '/index.md',
				),
			),
			$decision->head
		);
	}

	public function test_writes_escaped_link_tags(): void {
		$html = head_html_of(
			array(
				array(
					'rel'  => 'alternate',
					'type' => 'text/markdown',
					'href' => '/a"b<c>.md',
				),
			)
		);

		$this->assertSame( '<link rel="alternate" type="text/markdown" href="/a&quot;b&lt;c&gt;.md" />' . "\n", $html );
	}

	public function test_prints_the_tags_once_on_wp_head(): void {
		print_head_links_on_wp_head( array( self::TWIN ) );

		$this->expectOutputString( '<link rel="alternate" type="text/markdown" href="/pricing.md" />' . "\n" );

		do_action( 'wp_head' );
		do_action( 'wp_head' );
	}

	public function test_prints_nothing_on_a_response_marked_no_transform(): void {
		\WP_Fake::$headers['cache-control'] = array( 'public, no-transform' );
		print_head_links_on_wp_head( array( self::TWIN ) );

		$this->expectOutputString( '' );

		do_action( 'wp_head' );
	}
}
