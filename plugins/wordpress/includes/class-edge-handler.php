<?php
/**
 * Routes a request to the component that decides.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Any failure ends in pass-through: WordPress answers as if the plugin were not installed.
 */
final class Edge_Handler {

	/**
	 * Dependencies.
	 *
	 * @param Config             $config    Installation config.
	 * @param Manifest_Store     $manifests Manifest source.
	 * @param Probe_Responder    $probe     Install probe.
	 * @param Markdown_Responder $markdown  Markdown representations.
	 * @param Operator_Directory $directory Stored operator directory.
	 */
	public function __construct(
		private readonly Config $config,
		private readonly Manifest_Store $manifests,
		private readonly Probe_Responder $probe,
		private readonly Markdown_Responder $markdown,
		private readonly Operator_Directory $directory,
	) {}

	/**
	 * What to do with the request.
	 *
	 * @param Edge_Request  $request     Visitor request.
	 * @param callable|null $allows_path Runtime public-path attestation.
	 */
	public function handle( Edge_Request $request, ?callable $allows_path = null ): Decision {
		if ( ! in_array( $request->method, Contract::ANSWERED_METHODS, true ) ) {
			return Decision::pass_through();
		}

		try {
			return $this->decide( $request, $allows_path );
		} catch ( \Throwable $error ) {
			// Constraint: never break the customer's site; an unexpected error passes through.
			return Decision::pass_through();
		}
	}

	/**
	 * Probe first, then the manifest, then a discovery file or negotiation.
	 *
	 * @param Edge_Request  $request     Visitor request.
	 * @param callable|null $allows_path Runtime public-path attestation.
	 */
	private function decide( Edge_Request $request, ?callable $allows_path ): Decision {
		$probe = $this->probe->answer( $request );

		if ( null !== $probe ) {
			return $probe;
		}

		$manifest = $this->manifests->read();

		if ( null === $manifest ) {
			return Decision::pass_through();
		}

		$file = $manifest->file_at( $request->path );

		if ( null !== $file ) {
			return Decision::file( $file, $manifest->generation_id );
		}

		$negotiation = $this->config->negotiation_enabled ? Negotiation::of( $request, $manifest, $this->directory ) : null;

		if ( null === $negotiation || ( null !== $allows_path && ! $allows_path( $negotiation->html_path, $request ) ) ) {
			return Decision::pass_through();
		}

		if ( Representation_Format::Markdown === $negotiation->format ) {
			return $this->markdown->answer( $request, $manifest, $negotiation );
		}

		// Constraint: a person reading html is not an agent visit; a declared agent is.
		$visit = $negotiation->is_agent_visit() ? $negotiation->visit( Agent_Visit_Representation::Origin ) : null;

		return Decision::alternate( $negotiation->html_path, $visit );
	}
}
