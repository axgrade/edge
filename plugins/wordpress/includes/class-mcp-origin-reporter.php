<?php
/**
 * Reports to the backend whether the plugin answers /mcp on the site (PUT /v1/edge/mcp-origin).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * One status for /mcp.
 */
final class Mcp_Origin_Reporter extends Origin_Reporter {

	const CRON_HOOK = 'axgrade_edge_report_mcp_origin';
	const OPTION    = 'axgrade_edge_mcp_origin';
	const LOCK      = 'axgrade_edge_mcp_origin_lock';
	const ROUTE     = Contract::GATEWAY_MCP_ORIGIN;

	/**
	 * Records who answers /mcp as the pending report.
	 *
	 * @param string $host   Site hostname, without port.
	 * @param string $status served or origin_owned.
	 */
	public function observe( string $host, string $status ): void {
		$this->queue(
			(string) wp_json_encode(
				array(
					'host'   => $host,
					'status' => $status,
				)
			)
		);
	}
}
