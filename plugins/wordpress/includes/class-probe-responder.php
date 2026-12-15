<?php
/**
 * Answers the installation probe (AXG-588).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Forwards /_axgrade/probe/<nonce> to the gateway with the edge key.
 */
final class Probe_Responder {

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
	 * The probe answer, a pass-through when the gateway refuses, or null when the request is not a probe.
	 *
	 * @param Edge_Request $request Visitor request.
	 */
	public function answer( Edge_Request $request ): ?Decision {
		if ( 1 !== preg_match( Contract::PROBE_PATH, $request->path, $match ) ) {
			return null;
		}

		// Constraint: AXG-588 — the gateway checks nonce, key and host; a revoked key is not forwarded.
		if ( $this->gateway->is_revoked() ) {
			return Decision::pass_through();
		}

		// Constraint: a probe 401 never revokes, because any visitor can call the probe path.
		$reply = $this->gateway->call(
			Contract::GATEWAY_PROBE . $match['nonce'],
			$this->config->gateway_timeout,
			Gateway_Access::Credential,
			array( 'host' => $request->host )
		);

		if ( null === $reply || ! $reply->is_ok() ) {
			return Decision::pass_through();
		}

		return Decision::respond(
			new Edge_Response(
				array(
					Contract::HEADER_CONTENT_TYPE  => Contract::MEDIA_TEXT,
					Contract::HEADER_CACHE_CONTROL => Contract::PROBE_CACHE_CONTROL,
				),
				Edge_Response::body_for( $request, $reply->body )
			)
		);
	}
}
