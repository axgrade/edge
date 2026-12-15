<?php
/**
 * Request handling of approved paths (contract.md §Request handling).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;

final class MarkdownTest extends Edge_Test_Case {

	public function test_serves_the_representation_to_get_with_accept_markdown(): void {
		$decision = $this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
		$this->assertSame( Fake_Gateway::markdown_of( '/docs/guide' ), $decision->response->body );

		$this->assertSame(
			array(
				'Content-Type'         => 'text/markdown; charset=utf-8',
				'Cache-Control'        => 'private, max-age=300',
				'Vary'                 => 'Accept',
				'Link'                 => '<http://shop.example.test/docs/guide>; rel="canonical"',
				'X-AxGrade-Generation' => Fake_Gateway::GENERATION,
			),
			$decision->response->headers
		);
	}

	public function test_asks_the_gateway_for_the_representation_by_path_hash_host_and_format(): void {
		$this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame(
			Fake_Gateway::URL . '/v1/edge/representations/' . hash( 'sha256', '/docs/guide' ) . '?host=shop.example.test&format=markdown',
			\WP_Fake::$requests[0][0]
		);
	}

	public function test_answers_head_with_the_representation_headers_and_no_body(): void {
		$decision = $this->send( self::markdown_request( '/docs/head', 'HEAD' ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
		$this->assertSame( '', $decision->response->body );
		$this->assertSame( 'text/markdown; charset=utf-8', $decision->response->headers['Content-Type'] );
	}

	public function test_serves_the_md_twin_of_an_approved_path(): void {
		$decision = $this->send( self::html_request( '/docs/twin.md' ) );

		$this->assertSame( Fake_Gateway::markdown_of( '/docs/twin' ), $decision->response->body );
		$this->assertSame( '<http://shop.example.test/docs/twin>; rel="canonical"', $decision->response->headers['Link'] );
	}

	public function test_serves_the_root_twin_as_index_md(): void {
		$this->serve_manifest( array( 'approvedPrefixes' => array( '/' ) ) );

		$decision = $this->send( self::html_request( '/index.md' ) );

		$this->assertSame( Fake_Gateway::markdown_of( '/' ), $decision->response->body );
	}

	public function test_serves_a_path_approved_by_its_hash(): void {
		$by_accept = $this->send( self::markdown_request( '/pricing' ) );
		$by_twin   = $this->send( self::html_request( '/pricing.md' ) );

		$this->assertSame( Fake_Gateway::markdown_of( '/pricing' ), $by_accept->response->body );
		$this->assertSame( Fake_Gateway::markdown_of( '/pricing' ), $by_twin->response->body );
	}

	public function test_ignores_trailing_slashes(): void {
		$decision = $this->send( self::markdown_request( '/docs/guide/' ) );

		$this->assertSame( Fake_Gateway::markdown_of( '/docs/guide' ), $decision->response->body );
	}

	public function test_lets_wordpress_answer_html_of_an_approved_path_with_the_link_alternate(): void {
		$decision = $this->send( self::html_request( '/docs/html' ) );

		$this->assertSame( Decision_Kind::Alternate, $decision->kind );
		$this->assertSame( '/docs/html', $decision->html_path );
	}

	public function test_serves_markdown_to_an_opted_in_classified_agent_without_asking(): void {
		$this->serve_manifest( array( 'classifiedAgentOptIn' => array( 'assistant_user' ) ) );

		$decision = $this->send( self::html_request( '/docs/guide', 'Mozilla/5.0 (compatible; ChatGPT-User/1.0)' ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
	}

	public function test_serves_from_the_cache_without_calling_the_gateway_again(): void {
		$this->send( self::markdown_request( '/docs/guide' ) );
		$this->gateway->fail( Gateway_Fault::Down );

		$decision = $this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame( Fake_Gateway::markdown_of( '/docs/guide' ), $decision->response->body );
	}
}
