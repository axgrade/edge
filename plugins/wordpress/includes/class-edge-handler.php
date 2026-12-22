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
		if ( ! in_array( $request->method, Contract::ANSWERED_METHODS, true ) && Contract::MCP_PATH !== $request->path ) {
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
	 * Probe first, then the manifest, then what that manifest decides.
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

		$decision = $this->decide_from( $manifest, $request, $allows_path );
		$newer    = $decision->is_manifest_outdated ? $this->manifests->replace( $manifest ) : null;

		// Constraint: one retry per request, decided again from the new manifest, which may no longer approve the path.
		return null === $newer ? $decision : $this->decide_from( $newer, $request, $allows_path );
	}

	/**
	 * The MCP relay, a discovery file or negotiation, as the manifest lists them.
	 *
	 * @param Manifest      $manifest    Usable manifest.
	 * @param Edge_Request  $request     Visitor request.
	 * @param callable|null $allows_path Runtime public-path attestation.
	 */
	private function decide_from( Manifest $manifest, Edge_Request $request, ?callable $allows_path ): Decision {
		if ( Contract::MCP_PATH === $request->path ) {
			return null === $manifest->mcp_url ? Decision::pass_through() : Decision::mcp( $manifest );
		}

		$file = $manifest->file_at( $request->path );

		if ( null !== $file ) {
			return Decision::file( $file, $manifest );
		}

		$is_home     = Contract::ROOT_PATH === $request->path && $this->config->negotiation_enabled;
		$negotiation = $this->config->negotiation_enabled ? Negotiation::of( $request, $manifest, $this->directory ) : null;

		if ( $is_home ) {
			$home = $this->home( $request, $manifest, $negotiation );

			if ( null !== $home && ( null === $allows_path || $allows_path( Contract::ROOT_PATH, $request ) ) ) {
				return $home;
			}
		}

		if ( null === $negotiation || ( null !== $allows_path && ! $allows_path( $negotiation->html_path, $request ) ) ) {
			return Decision::pass_through();
		}

		if ( Representation_Format::Markdown === $negotiation->format ) {
			return $this->markdown->answer( $request, $manifest, $negotiation );
		}

		// Constraint: a person reading html is not an agent visit; a declared agent is.
		$visit = $negotiation->is_agent_visit() ? $negotiation->visit( Agent_Visit_Representation::Origin ) : null;

		// Constraint: announcing a twin the backend lacks sends scanners to a 404; a path approved only by its prefix is not announced.
		$is_listed = in_array( $negotiation->path_hash, $manifest->path_hashes, true );

		$twin = $is_listed ? markdown_twin_of( $negotiation->html_path ) : null;

		if ( $is_home && null !== $manifest->file_at( Contract::ROOT_TWIN ) ) {
			$twin = Contract::ROOT_TWIN;
		}

		return Decision::alternate(
			$is_listed ? $negotiation->html_path : '',
			$visit,
			$is_home ? self::home_links( $manifest, $is_listed ) : array(),
			head_links_of( $manifest, $twin ),
			$negotiation->vary
		);
	}

	/**
	 * The home's /index.md file for an agent asking for markdown, or its Link headers; null when the manifest has none.
	 *
	 * @param Edge_Request     $request     Visitor request.
	 * @param Manifest         $manifest    Usable manifest.
	 * @param Negotiation|null $negotiation The home's negotiation when the home is an approved page.
	 */
	private function home( Edge_Request $request, Manifest $manifest, ?Negotiation $negotiation ): ?Decision {
		$file = $manifest->file_at( Contract::ROOT_TWIN );

		// Constraint: the q-aware rule every approved page uses; a person's browser never ranks markdown above html.
		if ( null !== $file && prefers_markdown( $request->accept ) ) {
			return Decision::file( $file, $manifest, true );
		}

		$links = self::home_links( $manifest, null !== $negotiation );

		if ( null !== $negotiation || array() === $links ) {
			return null;
		}

		$twin = null === $manifest->file_at( Contract::ROOT_TWIN ) ? null : Contract::ROOT_TWIN;

		return Decision::alternate( '', null, $links, head_links_of( $manifest, $twin ) );
	}

	/**
	 * RFC 8288 Link values to the discovery files the manifest serves.
	 *
	 * @param Manifest $manifest    Usable manifest.
	 * @param bool     $is_approved Whether the home is an approved page, whose alternate is already linked.
	 */
	private static function home_links( Manifest $manifest, bool $is_approved ): array {
		$links = array();

		if ( ! $is_approved && null !== $manifest->file_at( Contract::ROOT_TWIN ) ) {
			$links[] = '<' . Contract::ROOT_TWIN . '>; rel="alternate"; type="' . Contract::MEDIA_MARKDOWN . '"';
		}

		foreach ( Contract::HOME_LINKS as $path => $rel ) {
			if ( null !== $manifest->file_at( $path ) ) {
				$links[] = '<' . $path . '>; rel="' . $rel . '"';
			}
		}

		return $links;
	}
}
