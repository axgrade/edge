<?php
/**
 * Loads a markdown representation from the cache or the gateway.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Representations are cached in transients under tenant|host|path|generation|format (ADR-287 §6).
 */
final class Representation_Loader {

	const TRANSIENT_PREFIX = 'axgrade_edge_rep_';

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
	 * The markdown when the gateway can provide it, and whether the manifest is out of date.
	 *
	 * @param Manifest    $manifest    Usable manifest.
	 * @param string      $host        Site host.
	 * @param Negotiation $negotiation Approved markdown request.
	 */
	public function load( Manifest $manifest, string $host, Negotiation $negotiation ): Loaded_Representation {
		// Constraint: ADR-287 §6 — tenant and generation in the key, so no cross-tenant or stale hit.
		$key = $this->config->state( self::TRANSIENT_PREFIX ) . md5(
			implode(
				Contract::CACHE_KEY_SEPARATOR,
				array( $this->config->revision, $manifest->installation_id, $host, $negotiation->html_path, $manifest->generation_id, Representation_Format::Markdown->value )
			)
		);

		$cached = get_transient( $key );

		if ( is_string( $cached ) ) {
			return new Loaded_Representation( $this->config->is_current() ? $cached : null );
		}

		$reply = $this->gateway->call(
			Contract::GATEWAY_REPRESENTATIONS . $negotiation->path_hash,
			$this->config->representation_timeout,
			Gateway_Access::Revocable,
			array(
				'host'   => $host,
				'format' => Representation_Format::Markdown->value,
			)
		);

		// Constraint: ADR-287 §6 — a representation of another tenant or generation is neither served nor cached.
		if ( null === $reply || 200 !== $reply->status || ! $manifest->owns( $reply ) ) {
			return new Loaded_Representation( is_manifest_outdated: 200 === $reply?->status && $manifest->is_outdated_by( $reply ) );
		}

		return new Loaded_Representation( $this->config->cache( $key, $reply->body, $this->config->cache_ttl ) ? $reply->body : null );
	}
}
