<?php
/**
 * What an approved request gets: markdown or html with the Link alternate.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Result of negotiating a request against the manifest.
 */
final class Negotiation {

	/**
	 * Negotiation fields.
	 *
	 * @param string                $html_path   Approved HTML path.
	 * @param string                $path_hash   Its hash.
	 * @param Representation_Format $format      Format the visitor gets.
	 * @param Agent_Class           $agent_class Declared agent class.
	 * @param Agent_Level           $level       Classification level.
	 */
	public function __construct(
		public readonly string $html_path,
		public readonly string $path_hash,
		public readonly Representation_Format $format,
		public readonly Agent_Class $agent_class,
		public readonly Agent_Level $level,
	) {}

	/**
	 * Negotiates an approved path; null when the path is not approved.
	 *
	 * @param Edge_Request $request  Visitor request.
	 * @param Manifest     $manifest Usable manifest.
	 */
	public static function of( Edge_Request $request, Manifest $manifest ): ?self {
		[ $html_path, $is_twin ] = request_path_of( $request->path );

		$path_hash = hash_path( $html_path );

		if ( ! $manifest->approves( $html_path, $path_hash ) ) {
			return null;
		}

		[ $agent_class, $level ] = classify_agent( $request->user_agent );

		$is_opted_in = Agent_Level::None !== $level
			&& in_array( $agent_class->value, $manifest->classified_agent_opt_in, true );

		$format = $is_twin || $is_opted_in || prefers_markdown( $request->accept )
			? Representation_Format::Markdown
			: Representation_Format::Html;

		return new self( $html_path, $path_hash, $format, $agent_class, $level );
	}

	/**
	 * Whether this visit counts as an agent visit.
	 */
	public function is_agent_visit(): bool {
		// Constraint: a person reading html is not an agent visit; a markdown request always is.
		return Representation_Format::Markdown === $this->format || Agent_Level::None !== $this->level;
	}

	/**
	 * This request as a visit to count.
	 *
	 * @param Agent_Visit_Representation $representation What the agent got.
	 * @param int                        $bytes          Body bytes the plugin sent.
	 */
	public function visit( Agent_Visit_Representation $representation, int $bytes = 0 ): Visit {
		return new Visit( $this->html_path, $this->agent_class, $representation, $bytes );
	}
}
