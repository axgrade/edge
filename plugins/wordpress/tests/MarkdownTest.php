<?php
/**
 * Request handling of approved paths (contract.md §Request handling).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;
use AxGrade\Edge\Edge_Request;

final class MarkdownTest extends Edge_Test_Case {

	const BROWSER   = 'text/html, application/xhtml+xml, */*;q=0.8';
	const ASSISTANT = 'Mozilla/5.0 (compatible; ChatGPT-User/1.0)';

	public function test_serves_the_representation_to_get_with_accept_markdown(): void {
		$decision = $this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
		$this->assertSame( Fake_Gateway::markdown_of( '/docs/guide' ), $decision->response->body );

		$this->assertSame(
			array(
				'etag'                 => '"' . Fake_Gateway::GENERATION . '"',
				'Content-Type'         => 'text/markdown; charset=utf-8',
				'Cache-Control'        => 'private, max-age=300',
				'Vary'                 => 'Accept',
				'Link'                 => '<http://shop.example.test/docs/guide>; rel="canonical"',
				'X-AxGrade-Generation' => Fake_Gateway::GENERATION,
			),
			$decision->response->headers
		);
	}

	/**
	 * @dataProvider matching_validators
	 */
	public function test_answers_304_with_no_body_when_if_none_match_matches( string $method, string $validator ): void {
		$etag     = '"' . Fake_Gateway::GENERATION . '"';
		$request  = self::markdown_request( '/docs/guide', $method );
		$decision = $this->send( new Edge_Request( $method, $request->host, $request->path, $request->accept, $request->user_agent, sprintf( $validator, $etag ) ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
		$this->assertSame( 304, $decision->response->status );
		$this->assertSame( '', $decision->response->body );
		$this->assertSame( $etag, $decision->response->headers['etag'] );
		$this->assertSame( 'text/markdown; charset=utf-8', $decision->response->headers['Content-Type'] );
		$this->assertSame( 0, $decision->visit->bytes );
	}

	public static function matching_validators(): array {
		return array(
			'GET exact'  => array( 'GET', '%s' ),
			'HEAD exact' => array( 'HEAD', '%s' ),
			'GET weak'   => array( 'GET', 'W/%s' ),
			'GET list'   => array( 'GET', '"other", %s' ),
			'GET any'    => array( 'GET', '*' ),
			'HEAD any'   => array( 'HEAD', '*' ),
		);
	}

	public function test_answers_200_with_the_body_when_if_none_match_differs(): void {
		$request  = self::markdown_request( '/docs/guide' );
		$decision = $this->send( new Edge_Request( 'GET', $request->host, $request->path, $request->accept, $request->user_agent, '"stale"' ) );

		$this->assertSame( 200, $decision->response->status );
		$this->assertSame( Fake_Gateway::markdown_of( '/docs/guide' ), $decision->response->body );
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

	public function test_lets_wordpress_answer_html_of_a_listed_path_with_the_link_alternate(): void {
		$this->serve_manifest( array( 'pathHashes' => array( hash( 'sha256', '/docs/html' ) ) ) );

		$decision = $this->send( self::html_request( '/docs/html' ) );

		$this->assertSame( Decision_Kind::Alternate, $decision->kind );
		$this->assertSame( '/docs/html', $decision->html_path );
	}

	public function test_announces_no_link_alternate_for_a_path_approved_only_by_its_prefix(): void {
		$html     = $this->send( self::html_request( '/docs/html' ) );
		$markdown = $this->send( self::markdown_request( '/docs/html' ) );

		$this->assertSame( Decision_Kind::Alternate, $html->kind );
		$this->assertSame( '', $html->html_path );
		$this->assertSame( array(), $html->links );
		$this->assertSame( Fake_Gateway::markdown_of( '/docs/html' ), $markdown->response->body );
	}

	public function test_serves_markdown_to_an_opted_in_classified_agent_without_asking(): void {
		$this->serve_manifest( array( 'classifiedAgentOptIn' => array( 'assistant_user' ) ) );

		$decision = $this->send( self::html_request( '/docs/guide', 'Mozilla/5.0 (compatible; ChatGPT-User/1.0)' ) );

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
	}

	public function test_answers_an_opted_in_agent_that_does_not_name_markdown_as_text_plain_varying_on_user_agent(): void {
		$this->serve_manifest( array( 'classifiedAgentOptIn' => array( 'assistant_user' ) ) );

		$decision = $this->send( new Edge_Request( 'GET', self::HOST, '/docs/guide', self::BROWSER, self::ASSISTANT ) );

		$this->assertSame( Fake_Gateway::markdown_of( '/docs/guide' ), $decision->response->body );
		$this->assertSame( 'text/plain; charset=utf-8', $decision->response->headers['Content-Type'] );
		$this->assertSame( 'Accept, User-Agent', $decision->response->headers['Vary'] );
	}

	/**
	 * @dataProvider markdown_naming_requests
	 */
	public function test_keeps_text_markdown_for_an_opted_in_agent_that_names_it_or_asks_the_twin( string $path, string $accept ): void {
		$this->serve_manifest( array( 'classifiedAgentOptIn' => array( 'assistant_user' ) ) );

		$decision = $this->send( new Edge_Request( 'GET', self::HOST, $path, $accept, self::ASSISTANT ) );

		$this->assertSame( 'text/markdown; charset=utf-8', $decision->response->headers['Content-Type'] );
	}

	public static function markdown_naming_requests(): array {
		return array(
			'Accept names it' => array( '/docs/guide', 'text/html, text/markdown' ),
			'.md twin'        => array( '/docs/guide.md', self::BROWSER ),
		);
	}

	/**
	 * @dataProvider opt_in_varies
	 */
	public function test_varies_the_html_of_an_approved_path_on_user_agent_only_while_a_class_is_opted_in( array $opt_in, string $vary ): void {
		$this->serve_manifest( array( 'classifiedAgentOptIn' => $opt_in ) );

		$decision = $this->send( self::html_request( '/docs/guide' ) );

		$this->assertSame( Decision_Kind::Alternate, $decision->kind );
		$this->assertSame( $vary, $decision->vary );
	}

	public static function opt_in_varies(): array {
		return array(
			'assistant opted in'    => array( array( 'assistant_user' ), 'Accept, User-Agent' ),
			'only an agent browser' => array( array( 'agent_browser' ), 'Accept' ),
			'nothing opted in'      => array( array(), 'Accept' ),
		);
	}

	public function test_serves_from_the_cache_without_calling_the_gateway_again(): void {
		$this->send( self::markdown_request( '/docs/guide' ) );
		$this->gateway->fail( Gateway_Fault::Down );

		$decision = $this->send( self::markdown_request( '/docs/guide' ) );

		$this->assertSame( Fake_Gateway::markdown_of( '/docs/guide' ), $decision->response->body );
	}
}
