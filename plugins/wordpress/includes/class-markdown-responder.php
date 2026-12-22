<?php
/**
 * Answers a markdown request of an approved path.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Serves the representation, or passes through while the quota is used up or when it cannot be loaded.
 */
final class Markdown_Responder {

	/**
	 * Dependencies.
	 *
	 * @param Representation_Loader $representations Representation source.
	 * @param Step_Aside            $step_aside      Quota signal.
	 */
	public function __construct(
		private readonly Representation_Loader $representations,
		private readonly Step_Aside $step_aside,
	) {}

	/**
	 * Markdown response or pass-through; the visit counts either way.
	 *
	 * @param Edge_Request $request     Visitor request.
	 * @param Manifest     $manifest    Usable manifest.
	 * @param Negotiation  $negotiation Markdown negotiation.
	 */
	public function answer( Edge_Request $request, Manifest $manifest, Negotiation $negotiation ): Decision {
		$fallback = $negotiation->visit( Agent_Visit_Representation::Origin );

		// Constraint: ADR-380 — while the quota is used up, agents get the origin and the visit still counts.
		if ( $this->step_aside->is_active() ) {
			return Decision::pass_through( $fallback );
		}

		$loaded = $this->representations->load( $manifest, $request->host, $negotiation );

		if ( null === $loaded->markdown ) {
			return Decision::pass_through( $fallback, $loaded->is_manifest_outdated );
		}

		$response = Edge_Response::markdown( $request, $loaded->markdown, $manifest->generation_id, $negotiation );

		return Decision::respond( $response, $negotiation->visit( Agent_Visit_Representation::Markdown, $response->bytes() ) );
	}
}
