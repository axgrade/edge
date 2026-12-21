<?php
/**
 * One agent visit, before it is counted.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * What an agent asked for and what it got; the status is read once WordPress has answered.
 */
final class Visit {

	/**
	 * Visit fields; no IP, query or User-Agent.
	 *
	 * @param string                     $html_path      Normalised path of the page or discovery file.
	 * @param Agent_Class                $agent_class    Declared agent class.
	 * @param Agent_Visit_Representation $representation What the agent got.
	 * @param int                        $bytes          Body bytes the plugin sent; 0 when WordPress answered.
	 * @param string|null                $operator       Directory operatorKey, when the directory names the agent.
	 * @param string|null                $agent          Directory agent name.
	 */
	public function __construct(
		public readonly string $html_path,
		public readonly Agent_Class $agent_class,
		public readonly Agent_Visit_Representation $representation,
		public readonly int $bytes = 0,
		public readonly ?string $operator = null,
		public readonly ?string $agent = null,
	) {}
}
