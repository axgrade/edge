<?php
/**
 * Agent visit counts of one minute, path template, class, representation and status.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * One aggregate and its wire form, exactly as the core sends it.
 */
final class Visit_Aggregate {

	/**
	 * Aggregate fields.
	 *
	 * @param string $minute         UTC minute, YYYY-MM-DDTHH:MM.
	 * @param string $path_template  Path template.
	 * @param string $agent_class    Agent class.
	 * @param string $representation Representation.
	 * @param int    $status         Response status.
	 * @param int    $count          Visits.
	 * @param int    $bytes          Body bytes sent.
	 * @param string $operator       Directory operatorKey; empty when the directory did not name the agent.
	 * @param string $agent          Directory agent name; empty when unnamed.
	 */
	public function __construct(
		public readonly string $minute,
		public readonly string $path_template,
		public readonly string $agent_class,
		public readonly string $representation,
		public readonly int $status,
		public readonly int $count,
		public readonly int $bytes,
		public readonly string $operator = '',
		public readonly string $agent = '',
	) {}

	/**
	 * One visit, counted once.
	 *
	 * @param Visit $visit  Visit.
	 * @param int   $status Status WordPress or the plugin answered.
	 * @param float $now    Current time in seconds.
	 */
	public static function of( Visit $visit, int $status, float $now ): self {
		return new self(
			gmdate( 'Y-m-d\TH:i', (int) $now ),
			path_template_of( $visit->html_path ),
			$visit->agent_class->value,
			$visit->representation->value,
			$status,
			1,
			$visit->bytes,
			$visit->operator ?? '',
			$visit->agent ?? ''
		);
	}

	/**
	 * Aggregate key: minute|pathTemplate|class|representation|status.
	 */
	public function key(): string {
		return implode(
			Contract::CACHE_KEY_SEPARATOR,
			array( $this->minute, $this->path_template, $this->agent_class, $this->operator, $this->agent, $this->representation, (string) $this->status )
		);
	}

	/**
	 * The batch event.
	 *
	 * @param string $batch_id Random id of this flush.
	 * @return array{eventId:string,occurredAt:string,payload:array<string,string|int>}
	 */
	public function event( string $batch_id ): array {
		return array(
			// Constraint: ADR-380 dedupes by eventId; the batch id keeps two processes or two flushes of one minute apart.
			'eventId'    => hash( 'sha256', $batch_id . Contract::CACHE_KEY_SEPARATOR . $this->key() ),
			'occurredAt' => $this->minute . Contract::ISO_MINUTE_START,
			// Constraint: operator and agent are optional; an unnamed agent carries neither key.
			'payload'    => array_filter(
				array(
					'class'          => $this->agent_class,
					'operator'       => $this->operator,
					'agent'          => $this->agent,
					// Constraint: verified classification is not implemented; a markdown request declares agent intent itself.
					'confidence'     => Contract::AGENT_CONFIDENCE,
					'pathTemplate'   => $this->path_template,
					'representation' => $this->representation,
					'status'         => $this->status,
					'bytes'          => $this->bytes,
					'count'          => $this->count,
					'windowSeconds'  => Contract::VISIT_WINDOW_SECONDS,
				),
				static fn ( string|int $field ): bool => '' !== $field
			),
		);
	}
}
