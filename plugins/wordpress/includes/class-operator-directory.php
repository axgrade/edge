<?php
/**
 * Keeps the operator directory the manifest names, for declared User-Agent matching.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Downloaded only from WP-Cron with the manifest; a request reads the stored agents and never waits for the gateway.
 */
final class Operator_Directory {

	const TRANSIENT = 'axgrade_edge_operator_directory';

	// Constraint: a published directory version never changes; the backend lets caches keep it a day (ADR-384 §6).
	const LIFETIME = 86400;

	/**
	 * Dependencies.
	 *
	 * @param Config         $config  Installation config.
	 * @param Gateway_Client $gateway Gateway.
	 */
	public function __construct(
		private readonly Config $config,
		private readonly Gateway_Client $gateway,
	) {}

	/**
	 * Agents of the stored directory; none until WP-Cron stored one.
	 *
	 * @return list<array{operator:string,agent:string,class:string,patterns:string[]}>
	 */
	public function agents(): array {
		$stored = fields_of( get_transient( $this->config->state( self::TRANSIENT ) ) );

		return is_array( $stored['agents'] ?? null ) ? $stored['agents'] : array();
	}

	/**
	 * Downloads the version the manifest names unless it is stored; a failure keeps the stored one.
	 *
	 * @param string $version Manifest operatorDirectoryVersion.
	 */
	public function refresh( string $version ): void {
		$name   = $this->config->state( self::TRANSIENT );
		$stored = fields_of( get_transient( $name ) );

		// Constraint: only a published version is fetched; `none` or anything else keeps the declared tokens.
		if ( 1 !== preg_match( Contract::DIRECTORY_VERSION, $version ) || ( $stored['version'] ?? null ) === $version ) {
			return;
		}

		// Constraint: the directory never revokes the key; only the manifest and representations do.
		$reply  = $this->gateway->call( Contract::GATEWAY_DIRECTORY . $version, $this->config->gateway_timeout, Gateway_Access::Credential );
		$agents = null !== $reply && Contract::OK === $reply->status ? directory_agents_of( $reply->body, $version ) : null;

		if ( null !== $agents ) {
			$this->config->cache(
				$name,
				array(
					'version' => $version,
					'agents'  => $agents,
				),
				self::LIFETIME
			);
		}
	}
}
