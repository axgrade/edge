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
	 * @param string|null           $operator    Directory operatorKey, when the directory names the agent.
	 * @param string|null           $agent       Directory agent name.
	 * @param string                $vary        Vary of both answers: Accept, plus User-Agent while the manifest opts a class in.
	 * @param string                $content_type Markdown type: text/markdown when Accept names it or on a .md twin, else text/plain.
	 */
	public function __construct(
		public readonly string $html_path,
		public readonly string $path_hash,
		public readonly Representation_Format $format,
		public readonly Agent_Class $agent_class,
		public readonly Agent_Level $level,
		public readonly ?string $operator,
		public readonly ?string $agent,
		public readonly string $vary,
		public readonly string $content_type,
	) {}

	/**
	 * Negotiates an approved path; null when the path is not approved.
	 *
	 * @param Edge_Request       $request   Visitor request.
	 * @param Manifest           $manifest  Usable manifest.
	 * @param Operator_Directory $directory Stored operator directory.
	 */
	public static function of( Edge_Request $request, Manifest $manifest, Operator_Directory $directory ): ?self {
		[ $html_path, $is_twin ] = request_path_of( $request->path );

		$path_hash = hash_path( $html_path );

		if ( ! $manifest->approves( $html_path, $path_hash ) ) {
			return null;
		}

		// Order: only an approved path is classified, so other requests never read the directory.
		[ $agent_class, $level, $operator, $agent ] = classify_agent( $request->user_agent, $directory->agents() );

		// Constraint: ADR-287 — agent_browser is never opted in, whatever the manifest lists.
		$is_opted_in = Agent_Level::None !== $level && Agent_Class::AgentBrowser !== $agent_class
			&& in_array( $agent_class->value, $manifest->classified_agent_opt_in, true );

		$format = $is_twin || $is_opted_in || prefers_markdown( $request->accept )
			? Representation_Format::Markdown
			: Representation_Format::Html;

		$opts_in = array() !== array_diff( $manifest->classified_agent_opt_in, array( Agent_Class::AgentBrowser->value ) );

		$vary = $opts_in ? Contract::VARY_AGENT_VALUE : Contract::VARY_VALUE;

		$content_type = $is_twin || names_markdown( $request->accept ) ? Contract::MARKDOWN_CONTENT_TYPE : Contract::PLAIN_TEXT_CONTENT_TYPE;

		return new self( $html_path, $path_hash, $format, $agent_class, $level, $operator, $agent, $vary, $content_type );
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
		return new Visit( $this->html_path, $this->agent_class, $representation, $bytes, $this->operator, $this->agent );
	}
}
