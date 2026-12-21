<?php
/**
 * Accept negotiation and declared agent classification.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Agent_Class;
use AxGrade\Edge\Agent_Level;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

use function AxGrade\Edge\classify_agent;
use function AxGrade\Edge\path_template_of;
use function AxGrade\Edge\prefers_markdown;

final class AgentSignalsTest extends TestCase {

	public static function accept_headers(): array {
		return array(
			'markdown first'         => array( 'text/markdown, text/html;q=0.5', true ),
			'html first'             => array( 'text/html, text/markdown;q=0.5', false ),
			'markdown alone'         => array( 'text/markdown', true ),
			'equal quality'          => array( 'text/markdown, text/html', false ),
			'browser'                => array( 'text/html,application/xhtml+xml,*/*;q=0.8', false ),
			'wildcard only'          => array( '*/*', false ),
			'markdown refused'       => array( 'text/markdown;q=0, */*;q=0.1', false ),
			'text wildcard for html' => array( 'text/markdown;q=0.9, text/*;q=0.5', true ),
			'empty'                  => array( '', false ),
		);
	}

	#[DataProvider( 'accept_headers' )]
	public function test_markdown_only_when_accept_ranks_it_strictly_above_html( string $accept, bool $expected ): void {
		$this->assertSame( $expected, prefers_markdown( $accept ) );
	}

	public function test_classifies_a_declared_agent_by_its_user_agent_token(): void {
		$this->assertSame( array( Agent_Class::SearchCrawler, Agent_Level::Declared, null, null ), classify_agent( 'Mozilla/5.0 (compatible; PerplexityBot/1.0)', array() ) );
		$this->assertSame( array( Agent_Class::Other, Agent_Level::None, null, null ), classify_agent( 'Mozilla/5.0 Safari', array() ) );
		$this->assertSame( array( Agent_Class::AssistantUser, Agent_Level::Declared, null, null ), classify_agent( 'Claude-User/1.0', array() ) );
	}

	public static function path_templates(): array {
		return array(
			'digits'      => array( '/orders/123', '/orders/:n' ),
			'uuid'        => array( '/u/550e8400-e29b-41d4-a716-446655440000', '/u/:id' ),
			'16 hex'      => array( '/c/0123456789abcdef', '/c/:id' ),
			'15 hex kept' => array( '/c/0123456789abcde', '/c/0123456789abcde' ),
			'mixed kept'  => array( '/docs/v2-guide', '/docs/v2-guide' ),
			'root'        => array( '/', '/' ),
			'at most 512' => array( '/' . str_repeat( 'z', 600 ), '/' . str_repeat( 'z', 511 ) ),
		);
	}

	#[DataProvider( 'path_templates' )]
	public function test_normalises_the_path_template_like_the_core( string $path, string $expected ): void {
		$this->assertSame( $expected, path_template_of( $path ) );
	}
}
