<?php
/**
 * Visit aggregates shared by every PHP request of the site.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * One row per aggregate in the plugin's own table, counted with atomic SQL so concurrent requests lose no visit.
 */
class Visit_Buffer {

	const TABLE          = 'axgrade_edge_visits';
	const SCHEMA_OPTION  = 'axgrade_edge_schema';
	const SCHEMA_VERSION = '3';

	/**
	 * Uses the site's table and one installation's key prefix.
	 *
	 * @param string $revision Installation configuration revision.
	 */
	public function __construct( private readonly string $revision = '' ) {}

	/**
	 * Creates the table once per schema version; the version option is autoloaded, so the check costs no query.
	 */
	public function ensure_table(): void {
		global $wpdb;

		if ( self::SCHEMA_VERSION === get_option( self::SCHEMA_OPTION ) ) {
			return;
		}

		// Constraint: the aggregate key holds a 512-character path template, so the primary key is its SHA-256.
		$created = $wpdb->query(
			$wpdb->prepare(
				'CREATE TABLE IF NOT EXISTS %i (
					id CHAR(64) NOT NULL,
					minute CHAR(16) NOT NULL,
					path_template VARCHAR(512) NOT NULL,
					agent_class VARCHAR(32) NOT NULL,
					operator VARCHAR(80) NOT NULL DEFAULT \'\',
					agent VARCHAR(80) NOT NULL DEFAULT \'\',
					representation VARCHAR(16) NOT NULL,
					status SMALLINT UNSIGNED NOT NULL,
					visits BIGINT UNSIGNED NOT NULL,
					bytes BIGINT UNSIGNED NOT NULL,
					PRIMARY KEY (id)
				) ENGINE=InnoDB ' . $wpdb->get_charset_collate(),
				$this->table()
			)
		);

		$previous = get_option( self::SCHEMA_OPTION );

		if ( '1' === $previous && false !== $created ) {
			$created = $wpdb->query( $wpdb->prepare( 'ALTER TABLE %i ENGINE=InnoDB', $this->table() ) );
		}

		// Constraint: a table from schema 1 or 2 gains the operator and agent columns once; a concurrent upgrade may have added them.
		$is_upgrade = in_array( $previous, array( '1', '2' ), true ) && false !== $created
			&& array() === $wpdb->get_results( $wpdb->prepare( 'SHOW COLUMNS FROM %i LIKE %s', $this->table(), 'operator' ) );

		if ( $is_upgrade ) {
			$created = $wpdb->query(
				$wpdb->prepare( "ALTER TABLE %i ADD COLUMN operator VARCHAR(80) NOT NULL DEFAULT '', ADD COLUMN agent VARCHAR(80) NOT NULL DEFAULT ''", $this->table() )
			);
		}

		if ( false !== $created ) {
			update_option( self::SCHEMA_OPTION, self::SCHEMA_VERSION, true );
		}
	}

	/**
	 * Adds aggregates with atomic upserts; a new one is dropped once the buffer holds the maximum.
	 *
	 * Constraint: one COUNT guards the cap without a lock, so concurrent requests can each add their new keys past it.
	 *
	 * @param Visit_Aggregate[] $aggregates Aggregates of this request.
	 * @param int               $max        Buffer bound.
	 * @return int Buffer size counted after this request's writes.
	 */
	public function add( array $aggregates, int $max ): int {
		global $wpdb;

		if ( self::SCHEMA_VERSION !== get_option( self::SCHEMA_OPTION ) ) {
			return 0;
		}

		$size = $this->size();

		foreach ( $aggregates as $aggregate ) {
			$id = $this->id( $aggregate );

			if ( $size < $max ) {
				$changed = $wpdb->query(
					$wpdb->prepare(
						'INSERT INTO %i (id, minute, path_template, agent_class, operator, agent, representation, status, visits, bytes) VALUES (%s, %s, %s, %s, %s, %s, %s, %d, %d, %d) ON DUPLICATE KEY UPDATE visits = visits + %d, bytes = bytes + %d',
						$this->table(),
						$id,
						$aggregate->minute,
						$aggregate->path_template,
						$aggregate->agent_class,
						$aggregate->operator,
						$aggregate->agent,
						$aggregate->representation,
						$aggregate->status,
						$aggregate->count,
						$aggregate->bytes,
						$aggregate->count,
						$aggregate->bytes
					)
				);
				$size   += 1 === $changed ? 1 : 0;

				continue;
			}//end if

			$wpdb->query(
				$wpdb->prepare(
					'UPDATE %i SET visits = visits + %d, bytes = bytes + %d WHERE id = %s',
					$this->table(),
					$aggregate->count,
					$aggregate->bytes,
					$id
				)
			);
		}//end foreach

		// Constraint: a fresh COUNT, not $size, so the request that writes last sees concurrent inserts and starts the flush.
		return $this->size();
	}

	/**
	 * Removes up to $max aggregates in one transaction while the caller holds the buffer lock.
	 *
	 * @param int $max Batch bound.
	 * @return Visit_Aggregate[]|null Null on a database failure.
	 */
	public function take( int $max ): ?array {
		global $wpdb;

		if ( self::SCHEMA_VERSION !== get_option( self::SCHEMA_OPTION ) || false === $wpdb->query( 'START TRANSACTION' ) ) {
			return null;
		}

		$committed = false;

		try {
			$rows = $wpdb->get_results(
				$wpdb->prepare(
					'SELECT id, minute, path_template, agent_class, operator, agent, representation, status, visits, bytes FROM %i WHERE id LIKE %s ORDER BY minute, id LIMIT %d FOR UPDATE',
					$this->table(),
					$this->revision . '%',
					$max
				)
			);

			if ( '' !== $wpdb->last_error || ! is_array( $rows ) ) {
				return null;
			}

			$ids = array_column( $rows, 'id' );

			if ( array() !== $ids ) {
				$deleted = $wpdb->query(
					$wpdb->prepare(
						'DELETE FROM %i WHERE id IN (' . implode( ', ', array_fill( 0, count( $ids ), '%s' ) ) . ')',
						array_merge( array( $this->table() ), $ids )
					)
				);

				if ( count( $ids ) !== $deleted ) {
					return null;
				}
			}

			$committed = false !== $wpdb->query( 'COMMIT' );

			if ( ! $committed ) {
				return null;
			}

			return array_map(
				static fn ( object $row ): Visit_Aggregate => new Visit_Aggregate(
					$row->minute,
					$row->path_template,
					$row->agent_class,
					$row->representation,
					(int) $row->status,
					(int) $row->visits,
					(int) $row->bytes,
					$row->operator,
					$row->agent
				),
				$rows
			);
		} finally {
			if ( ! $committed ) {
				$wpdb->query( 'ROLLBACK' );
			}
		}//end try
	}

	/**
	 * Drops this revision's aggregates.
	 */
	public function clear(): void {
		global $wpdb;

		if ( false !== get_option( self::SCHEMA_OPTION ) ) {
			$wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE id LIKE %s', $this->table(), $this->revision . '%' ) );
		}
	}

	/**
	 * Drops the table itself, on uninstall, after clear().
	 */
	public function drop(): void {
		global $wpdb;

		$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $this->table() ) );
		delete_option( self::SCHEMA_OPTION );
	}

	/**
	 * Aggregates currently buffered.
	 */
	public function size(): int {
		global $wpdb;

		return (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i WHERE id LIKE %s', $this->table(), $this->revision . '%' ) );
	}

	/**
	 * The storage key starts with the installation's revision.
	 *
	 * @param Visit_Aggregate $aggregate Aggregate of one time window.
	 */
	private function id( Visit_Aggregate $aggregate ): string {
		return $this->revision . substr( hash( 'sha256', $aggregate->key() ), strlen( $this->revision ) );
	}

	/**
	 * Table name with the site's prefix.
	 */
	private function table(): string {
		global $wpdb;

		return $wpdb->prefix . self::TABLE;
	}
}
