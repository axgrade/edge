<?php
/**
 * Installation probe (AXG-588; contract.md §6).
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Decision_Kind;

final class ProbeTest extends Edge_Test_Case {

	const PROBE = '/_axgrade/probe/conformance-nonce-7f3a';

	public function test_forwards_the_probe_with_the_key_and_host_and_answers_no_store(): void {
		$decision = $this->send( self::html_request( self::PROBE ) );

		[ $url, $args ] = \WP_Fake::$requests[0];

		$this->assertSame( Decision_Kind::Respond, $decision->kind );
		$this->assertSame( 'probe received', $decision->response->body );
		$this->assertSame( 'no-store', $decision->response->headers['Cache-Control'] );
		$this->assertSame( Fake_Gateway::URL . '/v1/edge/probe/conformance-nonce-7f3a?host=shop.example.test', $url );
		$this->assertSame( 'Bearer ' . Fake_Gateway::KEY, $args['headers']['Authorization'] );
	}

	public function test_answers_the_probe_before_any_manifest_exists(): void {
		$this->forget_manifest();
		$this->send( self::html_request( self::PROBE ) );

		$this->assertSame( array( '/v1/edge/probe/conformance-nonce-7f3a' ), $this->gateway->routes() );
	}

	public function test_passes_the_probe_through_when_the_gateway_is_down(): void {
		$this->gateway->fail( Gateway_Fault::Down );

		$decision = $this->send( self::html_request( self::PROBE ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}

	public function test_does_not_forward_the_probe_once_the_key_is_revoked(): void {
		$this->gateway->fail( Gateway_Fault::Revoked );
		$this->send( self::markdown_request( '/docs/guide' ) );
		\WP_Fake::$requests = array();

		$decision = $this->send( self::html_request( self::PROBE ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
		$this->assertSame( array(), \WP_Fake::$requests );
	}

	public function test_never_revokes_the_key_on_a_probe_401(): void {
		$this->gateway->fail( Gateway_Fault::Revoked );
		$probe = $this->send( self::html_request( self::PROBE ) );
		$this->gateway->recover();

		$markdown = $this->send( self::markdown_request( '/docs/after-probe' ) );

		$this->assertSame( Decision_Kind::PassThrough, $probe->kind );
		$this->assertSame( Decision_Kind::Respond, $markdown->kind );
	}

	public function test_leaves_other_axgrade_paths_to_wordpress(): void {
		$decision = $this->send( self::html_request( '/_axgrade/health' ) );

		$this->assertSame( Decision_Kind::PassThrough, $decision->kind );
	}
}
