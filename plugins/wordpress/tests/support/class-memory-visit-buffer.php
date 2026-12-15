<?php
/**
 * Visit buffer kept in memory; the SQL one runs in the conformance fixture.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

use AxGrade\Edge\Visit_Aggregate;
use AxGrade\Edge\Visit_Buffer;

final class Memory_Visit_Buffer extends Visit_Buffer {

	/**
	 * Aggregates by key.
	 *
	 * @var array<string,Visit_Aggregate>
	 */
	public array $aggregates = array();

	public int $size_calls = 0;

	public function ensure_table(): void {}

	public function add( array $aggregates, int $max ): void {
		foreach ( $aggregates as $aggregate ) {
			$counted = $this->aggregates[ $aggregate->key() ] ?? null;

			if ( null === $counted && count( $this->aggregates ) >= $max ) {
				continue;
			}

			$this->aggregates[ $aggregate->key() ] = null === $counted ? $aggregate : new Visit_Aggregate(
				$aggregate->minute,
				$aggregate->path_template,
				$aggregate->agent_class,
				$aggregate->representation,
				$aggregate->status,
				$counted->count + $aggregate->count,
				$counted->bytes + $aggregate->bytes
			);
		}
	}

	public function new_count( array $aggregates ): int {
		return count( array_filter( $aggregates, fn ( Visit_Aggregate $aggregate ): bool => ! isset( $this->aggregates[ $aggregate->key() ] ) ) );
	}

	public function size(): int {
		++$this->size_calls;

		return count( $this->aggregates );
	}

	public function take( int $max ): array {
		$taken            = array_slice( $this->aggregates, 0, $max );
		$this->aggregates = array_slice( $this->aggregates, $max );

		return array_values( $taken );
	}

	public function clear(): void {
		$this->aggregates = array();
	}

	public function drop(): void {}
}
