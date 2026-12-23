<?php
/**
 * Serves the discovery files of the manifest (llms.txt, agents.md, /.well-known/*).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Called once WordPress has answered: a 404 for any listed path, or its own /llms.txt, which ours replaces. Nothing is written to disk.
 */
final class Discovery_Responder {

	const TRANSIENT_PREFIX = 'axgrade_edge_file_';
	// Constraint: never a string, so a failed download is never served as a file.
	const FAILED = array();

	/**
	 * Dependencies.
	 *
	 * @param Config             $config    Installation config.
	 * @param Gateway_Client     $gateway   Fetches the public file URL, without the key.
	 * @param Operator_Directory $directory Stored operator directory.
	 */
	public function __construct(
		private readonly Config $config,
		private readonly Gateway_Client $gateway,
		private readonly Operator_Directory $directory,
	) {}

	/**
	 * The file, or null to keep WordPress's answer on any failure.
	 *
	 * @param Edge_Request   $request    Visitor request.
	 * @param Discovery_File $file       Manifest entry for the request path.
	 * @param string         $generation Generation of the manifest that listed it.
	 * @param bool           $is_home    Whether the file answers the home asked for markdown, which varies by Accept.
	 */
	public function answer( Edge_Request $request, Discovery_File $file, string $generation, bool $is_home = false ): ?Decision {
		$body = $this->load( $file, $generation );

		if ( null === $body ) {
			return null;
		}

		$headers = array(
			Contract::HEADER_CONTENT_TYPE => $file->content_type,
			Contract::HEADER_NOSNIFF      => 'nosniff',
			Contract::HEADER_CSP          => Contract::DISCOVERY_CSP,
		);

		// Constraint: like any markdown, the home's stays out of shared caches and varies on Accept; it replaces
		// WordPress's own Cache-Control (no-cache), and the response is already excluded from page caches.
		if ( $is_home ) {
			$headers[ Contract::HEADER_CACHE_CONTROL ] = Contract::MARKDOWN_CACHE_CONTROL;
			$headers[ Contract::HEADER_VARY ]          = Contract::VARY_VALUE;
		}

		$response = new Edge_Response(
			$headers,
			Edge_Response::body_for( $request, $body )
		);

		[ $agent_class, , $operator, $agent ] = classify_agent( $request->user_agent, $this->directory->agents() );

		return Decision::respond(
			$response,
			new Visit( $file->path, $agent_class, Agent_Visit_Representation::File, $response->bytes(), $operator, $agent )
		);
	}

	/**
	 * The file body from the cache of this generation or from its public URL.
	 *
	 * @param Discovery_File $file       Manifest entry.
	 * @param string         $generation Content generation.
	 */
	private function load( Discovery_File $file, string $generation ): ?string {
		// Constraint: cached per content generation, so a new generation never serves an old file.
		$key    = $this->config->state( self::TRANSIENT_PREFIX ) . md5( $generation . Contract::CACHE_KEY_SEPARATOR . $file->url );
		$cached = get_transient( $key );

		if ( is_string( $cached ) ) {
			return $this->config->is_current() ? $cached : null;
		}

		if ( self::FAILED === $cached ) {
			return null;
		}

		$reply = $this->gateway->call( $file->url, $this->config->discovery_timeout, Gateway_Access::Public );

		$body = null !== $reply && 200 === $reply->status ? discovery_body_of( $file->path, $reply->body ) : null;

		if ( null === $body ) {
			// Constraint: PHP cannot download after the response, so a down gateway delays the site's own /llms.txt once per retry time.
			if ( Contract::LLMS_TXT_PATH === $file->path ) {
				$this->config->cache( $key, self::FAILED, $this->config->manifest_retry );
			}

			return null;
		}

		return $this->config->cache( $key, $body, $this->config->cache_ttl ) ? $body : null;
	}
}
