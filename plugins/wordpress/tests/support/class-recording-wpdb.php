<?php
/**
 * $wpdb double that records the SQL it is given.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

final class Recording_Wpdb {

	public string $options = 'wp_options';

	public string $prefix = 'wp_';

	public array $queries = array();

	public array $rows = array();

	public string $last_error = '';

	public bool $delete_fails = false;

	public array $counts = array();

	public function prepare( string $query, ...$args ): string {
		$args = is_array( $args[0] ?? null ) ? $args[0] : $args;

		// Constraint: strtr replaces in one pass, so the %s inside a quoted %i is not quoted again.
		return vsprintf(
			strtr(
				$query,
				array(
					'%i' => '`%s`',
					'%s' => "'%s'",
				)
			),
			$args
		);
	}

	public function esc_like( string $text ): string {
		return addcslashes( $text, '_%\\' );
	}

	public function get_charset_collate(): string {
		return 'DEFAULT CHARACTER SET utf8mb4';
	}

	public function query( string $query ): int|false {
		$this->queries[] = $query;

		return $this->delete_fails && str_starts_with( $query, 'DELETE' ) ? false : 1;
	}

	public function get_results( string $query ): array {
		$this->queries[] = $query;

		return $this->rows;
	}

	public function get_var( string $query ): ?string {
		if ( preg_match( "/^SELECT (GET_LOCK|RELEASE_LOCK)\('([a-f0-9]{64})'/", $query, $matches ) ) {
			[ , $operation, $lock ] = $matches;

			if ( 'RELEASE_LOCK' === $operation ) {
				unset( \WP_Fake::$locks[ $lock ] );

				return '1';
			}

			if ( isset( \WP_Fake::$locks[ $lock ] ) ) {
				return '0';
			}

			\WP_Fake::$locks[ $lock ] = true;

			return '1';
		}

		if ( str_starts_with( $query, 'SELECT COUNT(*)' ) ) {
			return array_shift( $this->counts ) ?? '0';
		}

		$configuration = \WP_Fake::$options[ \AxGrade\Edge\Key_Vault::OPTION ] ?? null;

		return is_array( $configuration ) ? serialize( $configuration ) : $configuration;
	}

	public function get_col( string $query ): array {
		$this->queries[] = $query;

		return array_keys( \WP_Fake::$options );
	}
}
