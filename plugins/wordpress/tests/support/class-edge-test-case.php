<?php
/**
 * Shared arrangement: components wired like Plugin::create, against the fake gateway and a fixed clock.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Config;
use AxGrade\Edge\Decision;
use AxGrade\Edge\Discovery_Responder;
use AxGrade\Edge\Edge_Handler;
use AxGrade\Edge\Edge_Request;
use AxGrade\Edge\Gateway_Client;
use AxGrade\Edge\Key_Vault;
use AxGrade\Edge\Manifest_Store;
use AxGrade\Edge\Operator_Directory;
use AxGrade\Edge\Markdown_Responder;
use AxGrade\Edge\Plugin;
use AxGrade\Edge\Probe_Responder;
use AxGrade\Edge\Representation_Loader;
use AxGrade\Edge\Step_Aside;
use AxGrade\Edge\Visit_Telemetry;
use PHPUnit\Framework\TestCase;

abstract class Edge_Test_Case extends TestCase {

	const HOST          = 'shop.example.test';
	const MARKDOWN      = 'text/markdown, text/html;q=0.5';
	const HTML          = 'text/html, text/markdown;q=0.5';
	const VISITOR_AGENT = 'Mozilla/5.0 (visitor-secret-agent)';
	const START         = 1_800_000_000.0;
	const EDGE_HEADER   = 'wordpress/0.1.0+0000000000000000000000000000000000000000000000000000000000000000';

	protected Fake_Gateway $gateway;

	protected Memory_Visit_Buffer $buffer;

	protected float $now = self::START;

	protected function setUp(): void {
		\WP_Fake::reset();
		$GLOBALS['wpdb'] = new Recording_Wpdb();
		$this->gateway   = new Fake_Gateway();
		$this->buffer    = new Memory_Visit_Buffer();
		$this->now       = self::START;

		// Order: a visitor reads the cron worker's cached manifest.
		$this->store()->refresh();
		\WP_Fake::$requests = array();
	}

	protected function serve_manifest( array $changes ): void {
		$this->gateway->serve_manifest( $changes );
		$this->store()->refresh();
		\WP_Fake::$requests = array();
	}

	protected function forget_manifest(): void {
		delete_transient( $this->config()->state( Manifest_Store::TRANSIENT ) );
	}

	protected function config( bool $negotiation_enabled = true ): Config {
		return new Config(
			Fake_Gateway::URL . '/',
			Fake_Gateway::KEY,
			self::EDGE_HEADER,
			$negotiation_enabled,
			fn (): float => $this->now
		);
	}

	protected function step_aside(): Step_Aside {
		return new Step_Aside( $this->config() );
	}

	protected function store(): Manifest_Store {
		$config = $this->config();

		$gateway = new Gateway_Client( $config );

		return new Manifest_Store( $config, $gateway, $this->step_aside(), new Operator_Directory( $config, $gateway ) );
	}

	protected function telemetry(): Visit_Telemetry {
		$config = $this->config();

		return new Visit_Telemetry( $config, new Gateway_Client( $config ), $this->buffer, $this->step_aside() );
	}

	protected function discovery(): Discovery_Responder {
		$config = $this->config();

		$gateway = new Gateway_Client( $config );

		return new Discovery_Responder( $config, $gateway, new Operator_Directory( $config, $gateway ) );
	}

	protected function handler( bool $negotiation_enabled = true ): Edge_Handler {
		$config  = $this->config( $negotiation_enabled );
		$gateway = new Gateway_Client( $config );

		$directory = new Operator_Directory( $config, $gateway );

		return new Edge_Handler(
			$config,
			new Manifest_Store( $config, $gateway, $this->step_aside(), $directory ),
			new Probe_Responder( $config, $gateway ),
			new Markdown_Responder( new Representation_Loader( $config, $gateway ), $this->step_aside() ),
			$directory
		);
	}

	protected function send( Edge_Request $request, bool $negotiation_enabled = true ): Decision {
		return $this->handler( $negotiation_enabled )->handle( $request );
	}

	protected static function markdown_request( string $path, string $method = 'GET' ): Edge_Request {
		return new Edge_Request( $method, self::HOST, $path, self::MARKDOWN, self::VISITOR_AGENT );
	}

	protected static function html_request( string $path, string $user_agent = self::VISITOR_AGENT ): Edge_Request {
		return new Edge_Request( 'GET', self::HOST, $path, self::HTML, $user_agent );
	}

	protected function run_manifest_job(): void {
		if ( ( \WP_Fake::$scheduled[ Manifest_Store::CRON_HOOK ] ?? INF ) <= $this->now ) {
			unset( \WP_Fake::$scheduled[ Manifest_Store::CRON_HOOK ] );
			$this->store()->refresh();
		}
	}

	protected function run_telemetry_job( Visit_Telemetry $telemetry ): void {
		$telemetry->persist();

		if ( ( \WP_Fake::$scheduled[ Visit_Telemetry::CRON_HOOK ] ?? INF ) <= $this->now ) {
			unset( \WP_Fake::$scheduled[ Visit_Telemetry::CRON_HOOK ] );
			$telemetry->flush();
		}
	}

	protected function route_origin_request( string $path, string $method = 'GET', string $accept = self::MARKDOWN, string $user_agent = self::VISITOR_AGENT ): void {
		$vault = new Key_Vault();
		$this->assertTrue( $vault->save( Fake_Gateway::KEY, Fake_Gateway::URL ) );
		Plugin::boot( 'axgrade-edge.php' );
		[ $refresh ] = \WP_Fake::$actions[ Manifest_Store::CRON_HOOK ][0];
		$refresh( $vault->installation()['revision'] );
		\WP_Fake::$requests = array();

		$server  = $_SERVER;
		$_SERVER = array(
			'REQUEST_METHOD'  => $method,
			'HTTP_HOST'       => self::HOST,
			'REQUEST_URI'     => $path,
			'HTTP_ACCEPT'     => $accept,
			'HTTP_USER_AGENT' => $user_agent,
		);

		try {
			[ $parse ] = \WP_Fake::$actions['parse_request'][0];
			$parse();
		} finally {
			$_SERVER = $server;
		}
	}
}
