<?php
/**
 * Declared agents named by the operator directory, downloaded only from WP-Cron.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Agent_Class;
use AxGrade\Edge\Agent_Level;
use AxGrade\Edge\Edge_Request;
use AxGrade\Edge\Operator_Directory;
use AxGrade\Edge\Visit_Aggregate;
use AxGrade\Edge\Visit_Buffer;
use PHPUnit\Framework\Attributes\DataProvider;

use function AxGrade\Edge\classify_agent;
use function AxGrade\Edge\directory_agents_of;

final class OperatorDirectoryTest extends Edge_Test_Case {

	const DIRECTORY_ROUTE = '/v1/edge/operator-directory/' . Fake_Gateway::DIRECTORY_VERSION;

	private static function agents(): array {
		return directory_agents_of( json_encode( Fake_Gateway::directory() ), Fake_Gateway::DIRECTORY_VERSION ) ?? array();
	}

	private function publish_directory(): void {
		$this->serve_manifest( array( 'operatorDirectoryVersion' => Fake_Gateway::DIRECTORY_VERSION ) );
	}

	public static function user_agents(): array {
		return array(
			'GPTBot'              => array( 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)', Agent_Class::TrainingCrawler, 'openai', 'GPTBot' ),
			'GPTBot in lowercase' => array( 'Mozilla/5.0 (compatible; gptbot/1.2)', Agent_Class::TrainingCrawler, 'openai', 'GPTBot' ),
			'OAI-SearchBot'       => array( 'Mozilla/5.0 (compatible; OAI-SEARCHBOT/1.0)', Agent_Class::SearchCrawler, 'openai', 'OAI-SearchBot' ),
			'ClaudeBot'           => array( 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)', Agent_Class::TrainingCrawler, 'anthropic', 'ClaudeBot' ),
			'agent browser'       => array( 'Mozilla/5.0 ChatGPT-Agent/1.0', Agent_Class::AgentBrowser, 'openai', 'ChatGPT-Agent' ),
			'unknown bot'         => array( 'UnknownBot/1.0', Agent_Class::Other, null, null ),
			'disabled operator'   => array( 'BlockedBot/1.0', Agent_Class::Other, null, null ),
			'unknown agent class' => array( 'Unknown-Class-Bot/1.0', Agent_Class::Other, null, null ),
			'malformed operator'  => array( 'BadKeyBot/1.0', Agent_Class::Other, null, null ),
		);
	}

	#[DataProvider( 'user_agents' )]
	public function test_names_a_declared_agent_from_the_directory_case_insensitively( string $user_agent, Agent_Class $agent_class, ?string $operator, ?string $agent ): void {
		$level = null === $operator ? Agent_Level::None : Agent_Level::Declared;

		$this->assertSame( array( $agent_class, $level, $operator, $agent ), classify_agent( $user_agent, self::agents() ) );
	}

	public function test_classifies_a_token_bot_without_a_directory_with_no_operator(): void {
		$this->assertSame(
			array( Agent_Class::TrainingCrawler, Agent_Level::Declared, null, null ),
			classify_agent( 'Mozilla/5.0 (compatible; GPTBot/1.2)', array() )
		);
	}

	public function test_rejects_a_directory_of_another_version_or_without_its_lists(): void {
		$this->assertNull( directory_agents_of( json_encode( Fake_Gateway::directory( array( 'version' => 8 ) ) ), Fake_Gateway::DIRECTORY_VERSION ) );
		$this->assertNull( directory_agents_of( json_encode( Fake_Gateway::directory( array( 'disabledOperators' => null ) ) ), Fake_Gateway::DIRECTORY_VERSION ) );
		$this->assertNull( directory_agents_of( '{"operators":', Fake_Gateway::DIRECTORY_VERSION ) );
	}

	public function test_downloads_the_directory_the_manifest_names_from_cron_once_per_version(): void {
		$this->gateway->serve_manifest( array( 'operatorDirectoryVersion' => Fake_Gateway::DIRECTORY_VERSION ) );

		$this->store()->refresh();
		$this->store()->refresh();

		$this->assertSame( 1, count( array_keys( $this->gateway->routes(), self::DIRECTORY_ROUTE, true ) ) );
		$this->assertSame( array( 'X-AxGrade-Edge', 'Authorization' ), array_keys( \WP_Fake::$requests[1][1]['headers'] ) );
		$this->assertEquals( self::agents(), ( new Operator_Directory( $this->config(), new \AxGrade\Edge\Gateway_Client( $this->config() ) ) )->agents() );
	}

	public function test_never_downloads_an_unpublished_directory_version(): void {
		$this->store()->refresh();

		$this->assertNotContains( self::DIRECTORY_ROUTE, $this->gateway->routes() );
	}

	public function test_keeps_the_stored_directory_when_the_download_fails(): void {
		$this->publish_directory();
		$this->gateway->serve_manifest( array( 'operatorDirectoryVersion' => '8' ) );

		$this->store()->refresh();

		$this->assertEquals( self::agents(), ( new Operator_Directory( $this->config(), new \AxGrade\Edge\Gateway_Client( $this->config() ) ) )->agents() );
	}

	public function test_a_request_never_downloads_the_directory(): void {
		$this->gateway->serve_manifest( array( 'operatorDirectoryVersion' => Fake_Gateway::DIRECTORY_VERSION ) );

		$decision = $this->send( new Edge_Request( 'GET', self::HOST, '/docs/guide', self::MARKDOWN, 'GPTBot/1.2' ) );

		$this->assertNull( $decision->visit->operator );
		$this->assertNotContains( self::DIRECTORY_ROUTE, $this->gateway->routes() );
	}

	public function test_the_visit_event_carries_the_operator_and_agent(): void {
		$this->publish_directory();

		$named   = $this->send( new Edge_Request( 'GET', self::HOST, '/docs/guide', self::MARKDOWN, 'Mozilla/5.0 (compatible; GPTBot/1.2)' ) );
		$unnamed = $this->send( new Edge_Request( 'GET', self::HOST, '/docs/guide', self::MARKDOWN, 'UnknownBot/1.0' ) );

		$this->assertSame(
			array(
				'class'      => 'training_crawler',
				'operator'   => 'openai',
				'agent'      => 'GPTBot',
				'confidence' => 'declared',
			),
			array_slice( Visit_Aggregate::of( $named->visit, 200, $this->now )->event( 'batch' )['payload'], 0, 4 )
		);
		$this->assertSame(
			array(
				'class'      => 'other',
				'confidence' => 'declared',
			),
			array_slice( Visit_Aggregate::of( $unnamed->visit, 200, $this->now )->event( 'batch' )['payload'], 0, 2 )
		);
	}

	public function test_a_discovery_file_visit_carries_the_operator_and_agent(): void {
		$this->publish_directory();

		$decision = $this->discovery()->answer(
			new Edge_Request( 'GET', self::HOST, '/llms.txt', self::HTML, 'ClaudeBot/1.0' ),
			new \AxGrade\Edge\Discovery_File( '/llms.txt', Fake_Gateway::FILES_URL . '/shop/llms.txt', 'text/plain; charset=utf-8' ),
			Fake_Gateway::GENERATION
		);

		$this->assertSame( array( 'anthropic', 'ClaudeBot' ), array( $decision->visit->operator, $decision->visit->agent ) );
	}

	public function test_an_agent_browser_is_never_opted_in(): void {
		$this->serve_manifest(
			array(
				'operatorDirectoryVersion' => Fake_Gateway::DIRECTORY_VERSION,
				'classifiedAgentOptIn'     => array( 'agent_browser' ),
			)
		);

		$decision = $this->send( new Edge_Request( 'GET', self::HOST, '/docs/guide', self::HTML, 'ChatGPT-Agent/1.0' ) );

		$this->assertSame( 'openai', $decision->visit->operator );
		$this->assertSame( \AxGrade\Edge\Agent_Visit_Representation::Origin, $decision->visit->representation );
	}

	public function test_the_buffer_stores_the_operator_and_agent(): void {
		$wpdb = $GLOBALS['wpdb'];
		\WP_Fake::$options[ Visit_Buffer::SCHEMA_OPTION ] = Visit_Buffer::SCHEMA_VERSION;
		$aggregate                                        = new Visit_Aggregate( '2026-12-21T04:00', '/docs/example', 'training_crawler', 'markdown', 200, 1, 10, 'openai', 'GPTBot' );

		( new Visit_Buffer( $this->config()->revision ) )->add( array( $aggregate ), 500 );

		$insert = implode( "\n", array_filter( $wpdb->queries, static fn ( string $query ): bool => str_starts_with( $query, 'INSERT' ) ) );

		$this->assertStringContainsString( "'training_crawler', 'openai', 'GPTBot', 'markdown'", $insert );
	}

	public function test_upgrades_a_schema_2_table_with_the_operator_and_agent_columns(): void {
		$wpdb = $GLOBALS['wpdb'];
		\WP_Fake::$options[ Visit_Buffer::SCHEMA_OPTION ] = '2';

		( new Visit_Buffer() )->ensure_table();

		$this->assertStringStartsWith( 'SHOW COLUMNS FROM `wp_axgrade_edge_visits`', $wpdb->queries[1] );
		$this->assertStringContainsString( 'ADD COLUMN operator VARCHAR(80)', $wpdb->queries[2] );
		$this->assertSame( Visit_Buffer::SCHEMA_VERSION, \WP_Fake::$options[ Visit_Buffer::SCHEMA_OPTION ] );
	}
}
