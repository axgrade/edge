<?php
/**
 * The installation manifest, validated once at the boundary.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Fields of edge-manifest/1 (contracts/edge-manifest.schema.json) and the fields beyond ADR-287.
 */
final class Manifest {

	/**
	 * Manifest fields.
	 *
	 * @param string            $installation_id            Installation the manifest belongs to.
	 * @param string            $generation_id              Content generation.
	 * @param string            $operator_directory_version Operator directory version.
	 * @param string[]          $approved_prefixes          Approved path prefixes.
	 * @param string[]          $path_hashes                SHA-256 of approved paths.
	 * @param string[]          $classified_agent_opt_in    Agent classes that get markdown without asking.
	 * @param int|float         $ttl_seconds                Freshness.
	 * @param int|float         $stale_window_seconds       Extra time a stale copy may be used.
	 * @param Discovery_File[]  $files                      Discovery files to serve on the site.
	 * @param Step_Aside_Signal $step_aside                 Quota signal.
	 * @param string|null       $mcp_url                    Hosted MCP URL of the business.
	 */
	public function __construct(
		public readonly string $installation_id,
		public readonly string $generation_id,
		public readonly string $operator_directory_version,
		public readonly array $approved_prefixes,
		public readonly array $path_hashes,
		public readonly array $classified_agent_opt_in,
		public readonly int|float $ttl_seconds,
		public readonly int|float $stale_window_seconds,
		public readonly array $files,
		public readonly Step_Aside_Signal $step_aside,
		public readonly ?string $mcp_url = null,
	) {}

	/**
	 * Parses the gateway's JSON; anything invalid or of an unknown major version is null.
	 *
	 * @param string $text Manifest JSON.
	 */
	public static function parse( string $text ): ?self {
		$fields = fields_of( parse_json( $text ) );

		$is_supported = 1 === preg_match( Contract::CONTRACT_VERSION, text_of( $fields['contractVersion'] ?? null ) ?? '', $match )
			&& Contract::SUPPORTED_MAJOR === $match['major'];

		$values = complete_of(
			array(
				'installation_id'            => text_of( $fields['installationId'] ?? null ),
				'generation_id'              => text_of( $fields['generationId'] ?? null ),
				'operator_directory_version' => text_of( $fields['operatorDirectoryVersion'] ?? null ),
				'approved_prefixes'          => texts_of( $fields['approvedPrefixes'] ?? null ),
				'path_hashes'                => texts_of( $fields['pathHashes'] ?? null ),
				'classified_agent_opt_in'    => texts_of( $fields['classifiedAgentOptIn'] ?? null ),
				'ttl_seconds'                => seconds_of( $fields['ttlSeconds'] ?? null ),
				'stale_window_seconds'       => seconds_of( $fields['staleWindowSeconds'] ?? null ),
				'files'                      => entries_of( $fields['files'] ?? null, array( Discovery_File::class, 'of' ) ),
				'step_aside'                 => Step_Aside_Signal::of( $fields['stepAside'] ?? null ),
			)
		);

		if ( ! $is_supported || null === $values ) {
			return null;
		}

		// Constraint: a non-conforming mcpUrl is dropped, not fatal.
		return new self( ...$values, mcp_url: discovery_url_of( $fields['mcpUrl'] ?? null ) );
	}

	/**
	 * Whether a gateway answer belongs to this installation and generation (ADR-287 §6).
	 *
	 * @param Gateway_Reply $reply Gateway answer.
	 */
	public function owns( Gateway_Reply $reply ): bool {
		return $reply->header( Contract::HEADER_INSTALLATION ) === $this->installation_id
			&& $reply->header( Contract::HEADER_GENERATION ) === $this->generation_id;
	}

	/**
	 * Whether a gateway answer carries another generation of this installation, so this manifest is out of date.
	 *
	 * @param Gateway_Reply $reply Gateway answer.
	 */
	public function is_outdated_by( Gateway_Reply $reply ): bool {
		return $reply->header( Contract::HEADER_INSTALLATION ) === $this->installation_id
			&& $reply->header( Contract::HEADER_GENERATION ) !== $this->generation_id;
	}

	/**
	 * Whether the path is approved by its hash or by a prefix.
	 *
	 * @param string $html_path HTML path.
	 * @param string $path_hash Its hash.
	 */
	public function approves( string $html_path, string $path_hash ): bool {
		if ( in_array( $path_hash, $this->path_hashes, true ) ) {
			return true;
		}

		foreach ( $this->approved_prefixes as $prefix ) {
			if ( is_under_prefix( $html_path, $prefix ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * The discovery file listed at this exact path, if any.
	 *
	 * @param string $path Request path.
	 */
	public function file_at( string $path ): ?Discovery_File {
		foreach ( $this->files as $file ) {
			if ( $file->path === $path ) {
				return $file;
			}
		}

		return null;
	}
}
