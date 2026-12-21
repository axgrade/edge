<?php
/**
 * Reports to the backend which discovery files the plugin serves on the site (PUT /v1/edge/discovery-origin).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * A snapshot of who answered each discovery path the plugin has seen, limited to the manifest's current paths.
 */
final class Discovery_Origin_Reporter extends Origin_Reporter {

	const CRON_HOOK = 'axgrade_edge_report_discovery_origin';
	const OPTION    = 'axgrade_edge_discovery_origin';
	const LOCK      = 'axgrade_edge_discovery_origin_lock';
	const ROUTE     = Contract::GATEWAY_DISCOVERY_ORIGIN;
	// Constraint: PUT /v1/edge/discovery-origin accepts at most 32 files.
	const MAX_FILES = 32;

	/**
	 * Records who answered a discovery path, or a new manifest, and queues the snapshot as the pending report.
	 *
	 * @param string[]              $paths   Paths the manifest lists, in its order.
	 * @param string                $host    Site hostname, without port; empty keeps the last one.
	 * @param array<string, string> $outcome Path to served or origin_owned; empty when nothing was asked.
	 */
	public function observe( array $paths, string $host = '', array $outcome = array() ): void {
		$state    = $this->state();
		$statuses = array_merge( (array) ( $state['statuses'] ?? array() ), $outcome );
		$host     = '' === $host ? (string) ( $state['host'] ?? '' ) : $host;

		// Constraint: nothing is reported before a status and the host are known; an unknown path is omitted, never guessed.
		if ( array() === $statuses || '' === $host ) {
			return;
		}

		$files = array();

		// Constraint: only the manifest's current paths, each once; a path the manifest dropped leaves the report.
		foreach ( array_unique( $paths ) as $path ) {
			if ( isset( $statuses[ $path ] ) && count( $files ) < self::MAX_FILES ) {
				$files[] = array(
					'path'   => $path,
					'status' => $statuses[ $path ],
				);
			}
		}

		$this->queue(
			(string) wp_json_encode(
				array(
					'host'  => $host,
					'files' => $files,
				)
			),
			array(
				'host'     => $host,
				'statuses' => $statuses,
			)
		);
	}
}
