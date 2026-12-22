<?php
/**
 * Pure helpers over what a visitor declares: Accept and User-Agent.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Quality of a media type in an Accept header; the most specific matching range wins (RFC 9110 §12.5.1).
 *
 * @param string $accept     Accept header.
 * @param string $media_type Full media type.
 */
function accept_quality( string $accept, string $media_type ): float {
	$ranges = array();

	foreach ( explode( ',', $accept ) as $entry ) {
		$parts   = array_map( static fn ( string $part ): string => strtolower( trim( $part ) ), explode( ';', $entry ) );
		$range   = array_shift( $parts );
		$quality = 1.0;

		foreach ( $parts as $parameter ) {
			if ( str_starts_with( $parameter, 'q=' ) ) {
				$quality = (float) substr( $parameter, 2 );
			}
		}

		$ranges[ $range ] ??= $quality;
	}

	$type = strtok( $media_type, '/' );

	return $ranges[ $media_type ] ?? $ranges[ $type . '/*' ] ?? $ranges['*/*'] ?? 0.0;
}

/**
 * Whether Accept names text/markdown itself with a quality above zero; a wildcard does not ask for it.
 *
 * @param string $accept Accept header.
 */
function names_markdown( string $accept ): bool {
	foreach ( explode( ',', $accept ) as $entry ) {
		$parts = array_map( static fn ( string $part ): string => strtolower( trim( $part ) ), explode( ';', $entry ) );

		if ( Contract::MEDIA_MARKDOWN === array_shift( $parts ) ) {
			return accept_quality( $accept, Contract::MEDIA_MARKDOWN ) > 0;
		}
	}

	return false;
}

/**
 * Whether Accept ranks markdown strictly above html (ADR-133).
 *
 * @param string $accept Accept header.
 */
function prefers_markdown( string $accept ): bool {
	$markdown = accept_quality( $accept, Contract::MEDIA_MARKDOWN );

	return $markdown > 0 && $markdown > accept_quality( $accept, Contract::MEDIA_HTML );
}

/**
 * Agent class, level, operator and agent declared by the User-Agent.
 *
 * @param string                                                                   $user_agent User-Agent header.
 * @param list<array{operator:string,agent:string,class:string,patterns:string[]}> $agents     Stored directory agents.
 * @return array{0:Agent_Class,1:Agent_Level,2:?string,3:?string}
 */
function classify_agent( string $user_agent, array $agents ): array {
	$lowered = strtolower( $user_agent );

	// Order: the directory names the operator and agent; without it, the built-in tokens still give the class.
	foreach ( $agents as $agent ) {
		foreach ( $agent['patterns'] as $pattern ) {
			if ( str_contains( $lowered, $pattern ) ) {
				return array( Agent_Class::from( $agent['class'] ), Agent_Level::Declared, $agent['operator'], $agent['agent'] );
			}
		}
	}

	foreach ( Contract::DECLARED_AGENT_TOKENS as $token => $agent_class ) {
		if ( str_contains( $lowered, $token ) ) {
			return array( $agent_class, Agent_Level::Declared, null, null );
		}
	}

	return array( Agent_Class::Other, Agent_Level::None, null, null );
}
