<?php
/**
 * Wires the components into WordPress hooks.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Builds the object graph once and turns a decision into what WordPress sends.
 */
final class Plugin {

	const VERSION         = '0.1.0';
	const TEST_RESET_PATH = '/_axgrade/test/reset';
	const BUILD_OPTION    = 'axgrade_edge_build';
	const ORIGIN_RESPONSE = 'axgrade_edge_before_origin_response';
	const PUBLIC_PATH     = 'axgrade_edge_public_path';
	const ORIGIN_404      = 'axgrade_edge_origin_404';
	const IS_PUBLIC       = 'axgrade_edge_is_public';

	/**
	 * Dependencies.
	 *
	 * @param Config                    $config    Installation config.
	 * @param Edge_Handler              $handler   Decides.
	 * @param Discovery_Responder       $discovery Serves discovery files WordPress lacks.
	 * @param Mcp_Relay                 $mcp       Relays /mcp when WordPress has none.
	 * @param Mcp_Origin_Reporter       $mcp_origin Reports to the backend who answers /mcp.
	 * @param Discovery_Origin_Reporter $discovery_origin Reports to the backend which discovery files the plugin serves.
	 * @param Visit_Telemetry           $telemetry Persists visits on shutdown.
	 * @param Cache_Compatibility       $cache     Keeps agent responses out of page caches.
	 * @param bool                      $is_automatic Whether the plugin attests the response itself, without site code.
	 */
	public function __construct(
		private readonly Config $config,
		private readonly Edge_Handler $handler,
		private readonly Discovery_Responder $discovery,
		private readonly Mcp_Relay $mcp,
		private readonly Mcp_Origin_Reporter $mcp_origin,
		private readonly Discovery_Origin_Reporter $discovery_origin,
		private readonly Visit_Telemetry $telemetry,
		private readonly Cache_Compatibility $cache,
		private readonly bool $is_automatic,
	) {}

	/**
	 * Registers the hooks; without a saved key, nothing reaches the gateway.
	 *
	 * @param string $main_file Plugin main file.
	 */
	public static function boot( string $main_file ): void {
		register_activation_hook( $main_file, array( self::class, 'activate' ) );
		register_deactivation_hook( $main_file, array( self::class, 'deactivate' ) );

		if ( ! extension_loaded( 'sodium' ) ) {
			add_action( 'admin_notices', array( self::class, 'show_sodium_notice' ) );

			return;
		}

		$vault   = new Key_Vault();
		$cache   = new Cache_Compatibility();
		$cleaner = new State_Cleaner();

		if ( is_admin() ) {
			( new Settings_Page( $vault, $cleaner, $cache ) )->register();
		}

		add_action(
			'parse_request',
			static function () use ( $vault, $cache, $cleaner ): void {
				$installation = $vault->installation();

				if ( null === $installation ) {
					return;
				}

				// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Edge_Request narrows the request fields.
				$request = Edge_Request::from_server( $_SERVER );

				if ( ! in_array( $request->method, Contract::ANSWERED_METHODS, true ) && Contract::MCP_PATH !== $request->path ) {
					if ( self::is_test_reset( $request ) && is_fixture_gateway( $installation['url'] ) ) {
						if ( ! $vault->save( $installation['key'], $installation['url'] ) ) {
							status_header( 500 );
							exit;
						}

						// Constraint: a reset starts like a new installation, without a manifest; the suite loads one when it needs it.
						$cleaner->drop_runtime_state( $installation['revision'] );
						status_header( 204 );
						exit;
					}

					return;
				}//end if

				if ( 1 === preg_match( Contract::PROBE_PATH, $request->path ) ) {
					if ( self::create( $installation, $cache, false )->serve( $request ) ) {
						exit;
					}

					return;
				}

				add_filter(
					self::ORIGIN_RESPONSE,
					static function ( bool $replaced ) use ( $installation, $cache, $request ): bool {
						if ( $replaced ) {
							return true;
						}

						return Automatic_Mode::is_replaced_by_site_code() && self::replaces_origin( $installation, $cache, $request, false );
					}
				);

				self::answer_automatically( $installation, $cache, $request );
			},
			1
		);

		add_action(
			Manifest_Store::CRON_HOOK,
			static function ( string $revision = '' ) use ( $vault ): void {
				$installation = $vault->installation();

				if ( null === $installation || ( $revision !== $installation['revision']
					&& ! ( '' === $revision && is_fixture_gateway( $installation['url'] ) ) ) ) {
					return;
				}

				self::refresh_manifest( $installation );
			}
		);

		foreach ( array( Mcp_Origin_Reporter::class, Discovery_Origin_Reporter::class ) as $reporter ) {
			add_action(
				$reporter::CRON_HOOK,
				static function ( string $revision ) use ( $vault, $reporter ): void {
					$installation = $vault->installation();

					if ( null === $installation || $revision !== $installation['revision'] ) {
						return;
					}

					$config = self::config_for( $installation, true );
					( new $reporter( $config, new Gateway_Client( $config ) ) )->report();
				}
			);
		}

		add_action(
			Visit_Telemetry::CRON_HOOK,
			static function ( string $revision ) use ( $vault ): void {
				$installation = $vault->installation();

				if ( null === $installation || $revision !== $installation['revision'] ) {
					return;
				}

				$config = self::config_for( $installation, true );
				$buffer = new Visit_Buffer( $revision );
				( new Visit_Telemetry( $config, new Gateway_Client( $config ), $buffer, new Step_Aside( $config ) ) )->flush();
			}
		);
	}

	/**
	 * Without site code, answers at WordPress's own last steps: after every redirect and just before the template.
	 *
	 * @param array{key:string,url:string,revision:string} $installation Installation snapshot.
	 * @param Cache_Compatibility                          $cache        Page cache check.
	 * @param Edge_Request                                 $request      Visitor request.
	 */
	private static function answer_automatically( array $installation, Cache_Compatibility $cache, Edge_Request $request ): void {
		$answers = static function () use ( $installation, $cache, $request ): bool {
			try {
				// Order: read at the response, once the theme and every plugin had the chance to register.
				return ! Automatic_Mode::is_replaced_by_site_code() && Automatic_Mode::OFF !== Automatic_Mode::current()
					&& self::replaces_origin( $installation, $cache, $request, true );
			} catch ( \Throwable $error ) {
				// Constraint: never break the customer's site; an unexpected error leaves the response to WordPress.
				return false;
			}
		};

		// Constraint: /llms.txt is ours even when a plugin of the site prints its own at template_redirect; AxGrade's scan reads that one.
		if ( Contract::LLMS_TXT_PATH === $request->path && ! $request->is_axgrade_scan() ) {
			add_action(
				'template_redirect',
				static function () use ( $answers ): void {
					if ( $answers() ) {
						exit;
					}
				},
				PHP_INT_MIN
			);
		}

		// Constraint: WordPress ends HEAD here, before the template; with false the site renders HEAD and template_include follows.
		add_filter(
			'exit_on_http_head',
			static function ( $exits ) use ( $answers ) {
				if ( $exits ) {
					$answers();
				}

				return $exits;
			},
			PHP_INT_MAX
		);

		add_filter(
			'template_include',
			static function ( $template ) use ( $answers ) {
				if ( $answers() ) {
					exit;
				}

				return $template;
			},
			PHP_INT_MAX
		);
	}

	/**
	 * Decides an unsent 200 or 404 of the origin.
	 *
	 * @param array{key:string,url:string,revision:string} $installation Installation snapshot.
	 * @param Cache_Compatibility                          $cache        Page cache check.
	 * @param Edge_Request                                 $request      Visitor request.
	 * @param bool                                         $is_automatic Whether the plugin attests the response itself.
	 * @return bool Whether the plugin emitted a replacement.
	 */
	private static function replaces_origin( array $installation, Cache_Compatibility $cache, Edge_Request $request, bool $is_automatic ): bool {
		return ! headers_sent() && in_array( http_response_code(), array( 200, 404 ), true )
			&& self::create( $installation, $cache, $is_automatic )->serve( $request );
	}

	/**
	 * Downloads the manifest of an installation.
	 *
	 * @param array{key:string,url:string,revision:string} $installation Installation snapshot.
	 */
	private static function refresh_manifest( array $installation ): void {
		$config = self::config_for( $installation, true );

		$gateway = new Gateway_Client( $config );

		( new Manifest_Store( $config, $gateway, new Step_Aside( $config ), new Operator_Directory( $config, $gateway ) ) )->refresh();
	}

	/**
	 * Without Sodium the key cannot be stored, so the plugin stays off.
	 */
	public static function show_sodium_notice(): void {
		if ( current_user_can( 'manage_options' ) ) {
			printf(
				'<div class="notice notice-error"><p>%s</p></div>',
				esc_html__( 'AxGrade Edge is off: it needs the PHP Sodium extension to store the edge key.', 'axgrade-edge' )
			);
		}
	}

	/**
	 * Builds the object graph for one installation.
	 *
	 * @param array{key:string,url:string,revision:string} $installation Installation snapshot.
	 * @param Cache_Compatibility                          $cache Page cache check.
	 * @param bool                                         $is_automatic Whether the plugin attests the response itself.
	 */
	private static function create( array $installation, Cache_Compatibility $cache, bool $is_automatic ): self {
		$has_pages  = $is_automatic ? Automatic_Mode::PAGES === Automatic_Mode::current() : has_filter( self::PUBLIC_PATH );
		$config     = self::config_for( $installation, $has_pages && $cache->allows_negotiation() );
		$gateway    = new Gateway_Client( $config );
		$step_aside = new Step_Aside( $config );
		$buffer     = new Visit_Buffer( $config->revision );
		$directory  = new Operator_Directory( $config, $gateway );

		$buffer->ensure_table();

		$handler = new Edge_Handler(
			$config,
			new Manifest_Store( $config, $gateway, $step_aside, $directory ),
			new Probe_Responder( $config, $gateway ),
			new Markdown_Responder( new Representation_Loader( $config, $gateway ), $step_aside ),
			$directory
		);

		return new self(
			$config,
			$handler,
			new Discovery_Responder( $config, $gateway, $directory ),
			new Mcp_Relay( $gateway ),
			new Mcp_Origin_Reporter( $config, $gateway ),
			new Discovery_Origin_Reporter( $config, $gateway ),
			new Visit_Telemetry( $config, $gateway, $buffer, $step_aside ),
			$cache,
			$is_automatic
		);
	}

	/**
	 * Applies a decision at the origin's response boundary, or answers the reserved probe.
	 *
	 * @param Edge_Request $request Request to decide.
	 * @return bool Whether the plugin emitted a replacement.
	 */
	private function serve( Edge_Request $request ): bool {
		$status   = http_response_code();
		$decision = $this->handler->handle( $request, $this->allows_public_path( ... ) );

		if ( Decision_Kind::File === $decision->kind ) {
			$decision = $this->discovery_decision( $request, $decision );
		} elseif ( Decision_Kind::Mcp === $decision->kind ) {
			$decision = $this->mcp_decision( $request, $decision );
		}

		if ( null === $decision || headers_sent() || http_response_code() !== $status
			|| ( Decision_Kind::PassThrough === $decision->kind && null === $decision->visit ) ) {
			return false;
		}

		$status_line = null;

		try {
			if ( ! $this->config->is_current() ) {
				return false;
			}

			if ( Decision_Kind::Respond === $decision->kind ) {
				$this->cache->exclude_current_response();
				$status_line = wp_get_server_protocol() . ' ' . $decision->response->status . ' ' . get_status_header_desc( $decision->response->status );

				// Order: finish site callbacks and the revision read before checking the native response state.
				if ( ! $this->config->is_current() || headers_sent() || http_response_code() !== $status ) {
					return false;
				}
			}
		} catch ( \Throwable $error ) {
			return false;
		}

		if ( null !== $status_line ) {
			$this->send( $decision->response, $status_line );
		}

		if ( null !== $decision->visit ) {
			$this->telemetry->record( $decision->visit );
			add_action( 'shutdown', $this->persist_visits( ... ), PHP_INT_MAX - 1 );
		}

		if ( Decision_Kind::Alternate === $decision->kind ) {
			$this->link( $decision );
		}

		return null !== $status_line;
	}

	/**
	 * Stores the visits; a failure never reaches the visitor's finished response.
	 */
	private function persist_visits(): void {
		try {
			$this->telemetry->persist();
		} catch ( \Throwable $error ) {
			return;
		}
	}

	/**
	 * WordPress must answer the page publicly, the origin integration or automatic mode must attest it, and the site may veto.
	 *
	 * @param string       $path    Canonical HTML path.
	 * @param Edge_Request $request Request being negotiated.
	 */
	private function allows_public_path( string $path, Edge_Request $request ): bool {
		$status        = http_response_code();
		[ , $is_twin ] = request_path_of( $request->path );
		$can_serve     = $is_twin ? 404 === $status : 200 === $status && has_html_content_type();
		$query         = $GLOBALS['wp_the_query'] ?? null;

		return $can_serve && $query instanceof \WP_Query && is_public_view( $path, $is_twin )
			&& ( $this->is_automatic
				? ( ! $is_twin || is_404() ) && Automatic_Mode::allows_page( $path, $is_twin )
				: true === apply_filters( self::PUBLIC_PATH, false, $path, $request->path ) )
			&& true === apply_filters( self::IS_PUBLIC, true, $query );
	}

	/**
	 * Whether the origin's final answer is a 404 that no route or handler of the site owns.
	 *
	 * @param Edge_Request $request Visitor request.
	 */
	private function is_final_404( Edge_Request $request ): bool {
		return 404 === http_response_code()
			&& ( $this->is_automatic ? is_404() : true === apply_filters( self::ORIGIN_404, false, $request->path ) );
	}

	/**
	 * Loads a listed file only when the origin confirms its final 404, and /llms.txt also in place of the site's own.
	 *
	 * @param Edge_Request $request Visitor request.
	 * @param Decision     $file    Manifest entry and generation.
	 */
	private function discovery_decision( Edge_Request $request, Decision $file ): ?Decision {
		try {
			// Constraint: the home asked for markdown replaces the attested public home; any other file only a 404.
			if ( $file->is_home ) {
				return $this->discovery->answer( $request, $file->file, $file->generation, true );
			}

			$is_404      = $this->is_final_404( $request );
			$is_llms_txt = Contract::LLMS_TXT_PATH === $file->file->path;

			// Constraint: /llms.txt is ours even when WordPress has one; AxGrade's scan still reads the site's own.
			$is_ours = $is_llms_txt && 200 === http_response_code() && ! $request->is_axgrade_scan();
			$answer  = $is_404 || $is_ours ? $this->discovery->answer( $request, $file->file, $file->generation ) : null;
		} catch ( \Throwable $error ) {
			// Constraint: keep the origin's answer when the integration or the gateway fails.
			return null;
		}

		// Constraint: the origin's non-404 owns the path, except /llms.txt, which is never the origin's; our file is served;
		// a failed download tells nothing.
		if ( null !== $answer || ( ! $is_404 && ! $is_llms_txt ) ) {
			$this->observe_discovery( $request, $file, null === $answer ? Origin_Reporter::OWNED : Origin_Reporter::SERVED );
		}

		return $answer;
	}

	/**
	 * Records who answered a discovery path for the backend; a failure never changes the answer.
	 *
	 * @param Edge_Request $request Visitor request.
	 * @param Decision     $file    Manifest entry and manifest.
	 * @param string       $status  served or origin_owned.
	 */
	private function observe_discovery( Edge_Request $request, Decision $file, string $status ): void {
		try {
			$host = strtolower( (string) wp_parse_url( 'http://' . $request->host, PHP_URL_HOST ) );

			if ( '' !== $host && null !== $file->manifest ) {
				$this->discovery_origin->observe( array_column( $file->manifest->files, 'path' ), $host, array( $file->file->path => $status ) );
			}
		} catch ( \Throwable $error ) {
			// Constraint: the report is a side effect; the visitor keeps the answer already decided.
			return;
		}
	}

	/**
	 * Relays /mcp only when the origin confirms its final 404, so the site's own /mcp always wins.
	 *
	 * @param Edge_Request $request Visitor request.
	 * @param Decision     $mcp     Manifest with the MCP URL.
	 */
	private function mcp_decision( Edge_Request $request, Decision $mcp ): ?Decision {
		try {
			$is_served = $this->is_final_404( $request );
			$host      = strtolower( (string) wp_parse_url( 'http://' . $request->host, PHP_URL_HOST ) );

			// Constraint: the backend advertises https://<host>/mcp only while the plugin reports it serves /mcp.
			if ( '' !== $host ) {
				$this->mcp_origin->observe( $host, $is_served ? Mcp_Origin_Reporter::SERVED : Mcp_Origin_Reporter::OWNED );
			}

			if ( null === $mcp->manifest || ! $is_served ) {
				return null;
			}

			// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Mcp_Relay keeps only the MCP headers, without CR or LF.
			$response = $this->mcp->answer( $request, $mcp->manifest, $_SERVER, (string) file_get_contents( 'php://input', false, null, 0, Contract::MCP_MAX_BODY_BYTES + 1 ) );

			return null === $response ? null : Decision::respond( $response );
		} catch ( \Throwable $error ) {
			// Constraint: keep the origin's 404 when the integration or the MCP server fails.
			return null;
		}//end try
	}

	/**
	 * Appends the markdown alternate of an approved page, the home's discovery links and the negotiated Vary to an HTML 2xx.
	 *
	 * @param Decision $alternate Approved path and links.
	 */
	private function link( Decision $alternate ): void {
		$links = $alternate->links;

		if ( '' !== $alternate->html_path ) {
			array_unshift( $links, '<' . markdown_twin_of( $alternate->html_path ) . '>; rel="alternate"; type="' . Contract::MEDIA_MARKDOWN . '"' );
		}

		foreach ( $links as $link ) {
			if ( 1 === preg_match( '#\A</(?!/)[^<>\x00-\x20\x7f]*>;#', $link ) ) {
				add_alternate_link( $link );
			}
		}

		add_alternate_link( $alternate->vary, Contract::HEADER_VARY );

		if ( array() !== $alternate->head ) {
			print_head_links_on_wp_head( $alternate->head );
		}
	}

	/**
	 * Activation: the build hash is computed again for the new sources.
	 */
	public static function activate(): void {
		delete_option( self::BUILD_OPTION );
	}

	/**
	 * Deactivation: unschedules background jobs on the affected blogs.
	 *
	 * @param bool $network_wide Whether the plugin was deactivated across the network.
	 */
	public static function deactivate( bool $network_wide = false ): void {
		$unschedule = static function (): void {
			wp_unschedule_hook( Manifest_Store::CRON_HOOK );
			wp_unschedule_hook( Visit_Telemetry::CRON_HOOK );
		};

		if ( $network_wide && is_multisite() ) {
			for_each_site( $unschedule, get_current_network_id() );

			return;
		}

		$unschedule();
	}

	/**
	 * Installation config.
	 *
	 * @param array{key:string,url:string,revision:string} $installation Installation snapshot.
	 * @param bool                                         $negotiation_enabled Whether page caches allow negotiation.
	 */
	private static function config_for( array $installation, bool $negotiation_enabled ): Config {
		return new Config(
			$installation['url'],
			$installation['key'],
			// Constraint: ADR-287 §5 — X-AxGrade-Edge: <runtime>/<semver>+<sha256>.
			Contract::RUNTIME . '/' . self::VERSION . '+' . self::build(),
			$negotiation_enabled,
			revision: $installation['revision']
		);
	}

	/**
	 * SHA-256 of this version's sources, computed once per version.
	 */
	private static function build(): string {
		$stored = fields_of( get_option( self::BUILD_OPTION ) );

		if ( self::VERSION === ( $stored['version'] ?? null ) ) {
			return (string) ( $stored['hash'] ?? '' );
		}

		$hash = build_hash( dirname( __DIR__ ) );

		update_option(
			self::BUILD_OPTION,
			array(
				'version' => self::VERSION,
				'hash'    => $hash,
			)
		);

		return $hash;
	}

	/**
	 * Whether the request is the conformance reset, enabled only by a constant in the test fixture.
	 *
	 * @param Edge_Request $request Visitor request.
	 */
	private static function is_test_reset( Edge_Request $request ): bool {
		return defined( 'AXGRADE_EDGE_TEST_RESET' ) && true === AXGRADE_EDGE_TEST_RESET
			&& 'POST' === $request->method
			&& self::TEST_RESET_PATH === $request->path;
	}

	/**
	 * Sends a plugin response.
	 *
	 * @param Edge_Response $response    Response.
	 * @param string        $status_line Prepared HTTP status line.
	 */
	private function send( Edge_Response $response, string $status_line ): void {
		// Constraint: status_header() invokes site filters after the final guard.
		header( $status_line, true, $response->status );

		// Order: discard metadata for the previous body without removing origin cookies or security headers.
		foreach ( array(
			'Content-Length',
			'Content-Encoding',
			'Content-Range',
			'Content-Location',
			'Content-Language',
			'Content-Disposition',
			'Content-MD5',
			'Digest',
			'Content-Digest',
			'Repr-Digest',
			'ETag',
			'Last-Modified',
			'Accept-Ranges',
			'Transfer-Encoding',
			'Trailer',
		) as $header ) {
			header_remove( $header );
		}

		foreach ( $response->headers as $name => $value ) {
			header( $name . ': ' . $value );
		}

		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- markdown or a discovery file, sent as is with its own Content-Type.
		echo $response->body;
	}
}
