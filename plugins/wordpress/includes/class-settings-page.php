<?php
/**
 * Settings page where the site owner pastes the edge key.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Saving the key is the owner's consent: before it, the plugin never contacts the gateway.
 */
final class Settings_Page {

	const SLUG             = 'axgrade-edge';
	const ACTION           = 'axgrade_edge_save_settings';
	const KEY_FIELD        = 'axgrade_edge_key';
	const URL_FIELD        = 'axgrade_edge_gateway_url';
	const MODE_FIELD       = 'axgrade_edge_mode';
	const URL_OPTION       = 'axgrade_edge_gateway_url';
	const NOTICE_TRANSIENT = 'axgrade_edge_notice_';

	/**
	 * Dependencies.
	 *
	 * @param Key_Vault           $vault   Key storage.
	 * @param State_Cleaner       $cleaner Drops the previous installation's state.
	 * @param Cache_Compatibility $cache   Page cache check.
	 */
	public function __construct(
		private readonly Key_Vault $vault,
		private readonly State_Cleaner $cleaner,
		private readonly Cache_Compatibility $cache,
	) {}

	/**
	 * Hooks the page, the form handler and the notices.
	 */
	public function register(): void {
		add_action( 'admin_menu', array( $this, 'add_page' ) );
		add_action( 'admin_post_' . self::ACTION, array( $this, 'save' ) );
		add_action( 'admin_notices', array( $this, 'show_notices' ) );
	}

	/**
	 * Adds Settings > AxGrade Edge.
	 */
	public function add_page(): void {
		add_options_page( 'AxGrade Edge', 'AxGrade Edge', 'manage_options', self::SLUG, array( $this, 'render' ) );
	}

	/**
	 * Renders the form; a saved key is never printed.
	 */
	public function render(): void {
		$installation = $this->vault->installation();
		$has_key      = null !== $installation;
		$probe        = $has_key && extension_loaded( 'curl' );
		$is_custom    = Automatic_Mode::is_replaced_by_site_code();
		$mode         = Automatic_Mode::current();
		$markdown     = $probe && $this->cache->allows_negotiation() && ( $is_custom ? has_filter( Plugin::PUBLIC_PATH ) : Automatic_Mode::PAGES === $mode );
		$discovery    = $probe && defined( 'CURLOPT_CONNECT_TO' ) && ( $is_custom ? has_filter( Plugin::ORIGIN_404 ) : Automatic_Mode::OFF !== $mode );
		$notice       = get_transient( self::NOTICE_TRANSIENT . get_current_user_id() );

		delete_transient( self::NOTICE_TRANSIENT . get_current_user_id() );
		?>
		<div class="wrap">
			<h1>AxGrade Edge</h1>
			<?php if ( is_string( $notice ) ) : ?>
				<div class="notice notice-error"><p><?php echo esc_html( $notice ); ?></p></div>
			<?php endif; ?>
			<p>
				<?php
				echo esc_html(
					$has_key
						? __( 'An edge key is saved. Paste a new one to replace it.', 'axgrade-edge' )
						: __( 'Paste the edge key from your AxGrade admin. Until you save it, this plugin makes no external request.', 'axgrade-edge' )
				);
				?>
			</p>
			<dl>
				<dt><?php esc_html_e( 'Mode in use', 'axgrade-edge' ); ?></dt>
				<dd><?php echo esc_html( self::mode_text( $is_custom, $mode ) ); ?></dd>
				<dt><?php esc_html_e( 'Installation probe', 'axgrade-edge' ); ?></dt>
				<dd>
					<?php
					echo esc_html(
						$probe
							? __( 'Configured. Check reachability in AxGrade.', 'axgrade-edge' )
							: __( 'Unavailable. A saved key and PHP cURL are required.', 'axgrade-edge' )
					);
					?>
				</dd>
				<dt><?php esc_html_e( 'Markdown and alternate links', 'axgrade-edge' ); ?></dt>
				<dd>
					<?php
					echo esc_html(
						$markdown
							? __( 'On. Verify a public URL on this site.', 'axgrade-edge' )
							: __( 'Off. Requires a configured probe, the public-path integration or automatic mode for pages, and a compatible page cache.', 'axgrade-edge' )
					);
					?>
				</dd>
				<dt><?php esc_html_e( 'Discovery files and /mcp', 'axgrade-edge' ); ?></dt>
				<dd>
					<?php
					echo esc_html(
						$discovery
							? __( 'On. Verify a listed URL on this site.', 'axgrade-edge' )
							: __( 'Off. Requires a configured probe, cURL connection pinning, and the final-404 integration or automatic mode.', 'axgrade-edge' )
					);
					?>
				</dd>
			</dl>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="<?php echo esc_attr( self::ACTION ); ?>">
				<?php wp_nonce_field( self::ACTION ); ?>
				<table class="form-table" role="presentation">
					<?php
					if ( ! $is_custom ) {
						self::render_mode_switch( $mode );
					}
					?>
					<tr>
						<th scope="row"><label for="<?php echo esc_attr( self::KEY_FIELD ); ?>"><?php esc_html_e( 'Edge key', 'axgrade-edge' ); ?></label></th>
						<td><input type="password" class="regular-text" autocomplete="off" placeholder="axge_…" id="<?php echo esc_attr( self::KEY_FIELD ); ?>" name="<?php echo esc_attr( self::KEY_FIELD ); ?>" value=""></td>
					</tr>
					<tr>
						<th scope="row"><label for="<?php echo esc_attr( self::URL_FIELD ); ?>"><?php esc_html_e( 'Gateway URL (optional)', 'axgrade-edge' ); ?></label></th>
						<td>
							<input type="url" class="regular-text" placeholder="<?php echo esc_attr( Contract::DEFAULT_GATEWAY_URL ); ?>" id="<?php echo esc_attr( self::URL_FIELD ); ?>" name="<?php echo esc_attr( self::URL_FIELD ); ?>" value="<?php echo esc_attr( $installation['url'] ?? '' ); ?>">
							<p class="description">
								<?php
								/* translators: %s: default gateway URL. */
								echo esc_html( sprintf( __( 'Leave empty for %s. Paste a key again when changing the destination.', 'axgrade-edge' ), Contract::DEFAULT_GATEWAY_URL ) );
								?>
							</p>
						</td>
					</tr>
				</table>
				<?php submit_button( __( 'Save settings', 'axgrade-edge' ) ); ?>
			</form>
		</div>
		<?php
	}

	/**
	 * What decides the plugin's answers right now.
	 *
	 * @param bool   $is_custom Whether the site registered its own integration.
	 * @param string $mode      Automatic mode in use without one.
	 */
	private static function mode_text( bool $is_custom, string $mode ): string {
		if ( $is_custom ) {
			return __( 'Site code. Your theme or a plugin registered the AxGrade integration, so it decides and automatic mode does not run.', 'axgrade-edge' );
		}

		return match ( $mode ) {
			Automatic_Mode::PAGES => __( 'Automatic, for pages and files.', 'axgrade-edge' ),
			Automatic_Mode::FILES => __( 'Automatic, only for files.', 'axgrade-edge' ),
			default => __( 'Automatic mode is off.', 'axgrade-edge' ),
		};
	}

	/**
	 * Renders the automatic mode choice, and why pages start off next to a membership plugin.
	 *
	 * @param string $mode Automatic mode in use.
	 */
	private static function render_mode_switch( string $mode ): void {
		$restricting = Automatic_Mode::restricted_access_plugin();
		$choices     = array(
			Automatic_Mode::PAGES => __( 'On: public pages in Markdown, discovery files and /mcp', 'axgrade-edge' ),
			Automatic_Mode::FILES => __( 'Only discovery files and /mcp', 'axgrade-edge' ),
			Automatic_Mode::OFF   => __( 'Off', 'axgrade-edge' ),
		);
		?>
		<tr>
			<th scope="row"><?php esc_html_e( 'Automatic mode', 'axgrade-edge' ); ?></th>
			<td>
				<fieldset>
					<legend class="screen-reader-text"><?php esc_html_e( 'Automatic mode', 'axgrade-edge' ); ?></legend>
					<?php foreach ( $choices as $value => $label ) : ?>
						<label><input type="radio" name="<?php echo esc_attr( self::MODE_FIELD ); ?>" value="<?php echo esc_attr( $value ); ?>"<?php checked( $value, $mode ); ?>> <?php echo esc_html( $label ); ?></label><br>
					<?php endforeach; ?>
				</fieldset>
				<p class="description"><?php esc_html_e( 'Only published pages that any visitor can open are served. Drafts, password-protected pages, previews, logged-in visitors and the WooCommerce cart, checkout and account always get your normal page.', 'axgrade-edge' ); ?></p>
				<?php if ( null !== $restricting ) : ?>
					<p class="description">
						<?php
						/* translators: %s: name of the active membership plugin. */
						echo esc_html( sprintf( __( '%s is active and can hide content from some visitors, so pages start off. Turn them on only if the pages approved in AxGrade are open to everyone.', 'axgrade-edge' ), $restricting ) );
						?>
					</p>
				<?php endif; ?>
			</td>
		</tr>
		<?php
	}

	/**
	 * Saves the automatic mode, the key and the gateway URL after the capability and nonce checks.
	 */
	public function save(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'Sorry, you are not allowed to manage options for this site.', 'axgrade-edge' ), 403 );
		}

		check_admin_referer( self::ACTION );

		$key  = isset( $_POST[ self::KEY_FIELD ] ) ? sanitize_text_field( wp_unslash( $_POST[ self::KEY_FIELD ] ) ) : '';
		$url  = isset( $_POST[ self::URL_FIELD ] ) ? sanitize_text_field( wp_unslash( $_POST[ self::URL_FIELD ] ) ) : '';
		$mode = isset( $_POST[ self::MODE_FIELD ] ) ? sanitize_text_field( wp_unslash( $_POST[ self::MODE_FIELD ] ) ) : '';

		$previous = $this->vault->installation();
		$gateway  = gateway_url_of( $url );

		$error = match ( true ) {
			/* translators: %s: default gateway URL. */
			null === $gateway => sprintf( __( 'Use an HTTPS gateway URL on an axgrade.info host, such as %s.', 'axgrade-edge' ), Contract::DEFAULT_GATEWAY_URL ),
			'' === $key && ( $previous['url'] ?? Contract::DEFAULT_GATEWAY_URL ) !== $gateway => __( 'Paste an edge key when changing the gateway URL.', 'axgrade-edge' ),
			/* translators: %s: prefix of every edge key. */
			'' !== $key && ! Key_Vault::is_valid( $key ) => sprintf( __( 'Enter a valid %s edge key from your AxGrade admin.', 'axgrade-edge' ), Contract::EDGE_KEY_PREFIX ),
			default => null,
		};

		// Order: admin-post.php ends the request right after this handler returns.
		wp_safe_redirect( admin_url( 'options-general.php?page=' . self::SLUG ) );

		if ( null !== $error ) {
			set_transient( self::NOTICE_TRANSIENT . get_current_user_id(), $error, MINUTE_IN_SECONDS );

			return;
		}

		Automatic_Mode::choose( $mode );

		if ( '' === $key ) {
			return;
		}

		if ( ! $this->vault->save( $key, $gateway ) ) {
			set_transient( self::NOTICE_TRANSIENT . get_current_user_id(), __( 'The edge key could not be saved.', 'axgrade-edge' ), MINUTE_IN_SECONDS );

			return;
		}

		$this->cleaner->drop_runtime_state( $previous['revision'] ?? null );
		delete_option( self::URL_OPTION );
	}

	/**
	 * Warns when a page cache prevents negotiation.
	 */
	public function show_notices(): void {
		if ( ! current_user_can( 'manage_options' ) || null === $this->vault->read() || $this->cache->allows_negotiation() ) {
			return;
		}

		printf(
			'<div class="notice notice-warning"><p>%s</p></div>',
			esc_html__( 'AxGrade Edge: an unsupported page cache is active, so markdown negotiation is off to keep agent responses out of the page cache. Discovery files are not affected. Supported caches: WP Rocket, W3 Total Cache, LiteSpeed Cache, WP Super Cache.', 'axgrade-edge' )
		);
	}
}
