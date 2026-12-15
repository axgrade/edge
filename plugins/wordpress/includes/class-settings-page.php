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
		$markdown     = $probe && has_filter( Plugin::PUBLIC_PATH ) && $this->cache->allows_negotiation();
		$discovery    = $probe && defined( 'CURLOPT_CONNECT_TO' ) && has_filter( Plugin::ORIGIN_404 );
		$notice       = get_transient( self::NOTICE_TRANSIENT . get_current_user_id() );

		delete_transient( self::NOTICE_TRANSIENT . get_current_user_id() );
		?>
		<div class="wrap">
			<h1>AxGrade Edge</h1>
			<?php if ( is_string( $notice ) ) : ?>
				<div class="notice notice-error"><p><?php echo esc_html( $notice ); ?></p></div>
			<?php endif; ?>
			<p><?php echo esc_html( $has_key ? 'An edge key is saved. Paste a new one to replace it.' : 'Paste the edge key from your AxGrade admin. Until you save it, this plugin makes no external request.' ); ?></p>
			<dl>
				<dt>Installation probe</dt>
				<dd><?php echo esc_html( $probe ? 'Configured. Check reachability in AxGrade.' : 'Unavailable. A saved key and PHP cURL are required.' ); ?></dd>
				<dt>Markdown and alternate links</dt>
				<dd><?php echo esc_html( $markdown ? 'Origin integration registered. Verify a public URL on this site.' : 'Off. Requires a configured probe, the public-path integration, and a compatible page cache.' ); ?></dd>
				<dt>Discovery files</dt>
				<dd><?php echo esc_html( $discovery ? 'Origin integration registered. Verify a listed URL on this site.' : 'Off. Requires a configured probe, cURL connection pinning, and the final-404 integration.' ); ?></dd>
			</dl>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="<?php echo esc_attr( self::ACTION ); ?>">
				<?php wp_nonce_field( self::ACTION ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="<?php echo esc_attr( self::KEY_FIELD ); ?>">Edge key</label></th>
						<td><input type="password" class="regular-text" autocomplete="off" placeholder="axge_…" id="<?php echo esc_attr( self::KEY_FIELD ); ?>" name="<?php echo esc_attr( self::KEY_FIELD ); ?>" value=""></td>
					</tr>
					<tr>
						<th scope="row"><label for="<?php echo esc_attr( self::URL_FIELD ); ?>">Gateway URL (optional)</label></th>
						<td>
							<input type="url" class="regular-text" placeholder="<?php echo esc_attr( Contract::DEFAULT_GATEWAY_URL ); ?>" id="<?php echo esc_attr( self::URL_FIELD ); ?>" name="<?php echo esc_attr( self::URL_FIELD ); ?>" value="<?php echo esc_attr( $installation['url'] ?? '' ); ?>">
							<p class="description">Leave empty for <?php echo esc_html( Contract::DEFAULT_GATEWAY_URL ); ?>. Paste a key again when changing the destination.</p>
						</td>
					</tr>
				</table>
				<?php submit_button( 'Save settings' ); ?>
			</form>
		</div>
		<?php
	}

	/**
	 * Saves the key and the gateway URL after the capability and nonce checks.
	 */
	public function save(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'Sorry, you are not allowed to manage options for this site.', 'axgrade-edge' ), 403 );
		}

		check_admin_referer( self::ACTION );

		$key = isset( $_POST[ self::KEY_FIELD ] ) ? sanitize_text_field( wp_unslash( $_POST[ self::KEY_FIELD ] ) ) : '';
		$url = isset( $_POST[ self::URL_FIELD ] ) ? sanitize_text_field( wp_unslash( $_POST[ self::URL_FIELD ] ) ) : '';

		$previous = $this->vault->installation();
		$gateway  = gateway_url_of( $url );

		$error = match ( true ) {
			null === $gateway => 'Use an HTTPS gateway URL on an axgrade.info host, such as ' . Contract::DEFAULT_GATEWAY_URL . '.',
			'' === $key && ( $previous['url'] ?? Contract::DEFAULT_GATEWAY_URL ) !== $gateway => 'Paste an edge key when changing the gateway URL.',
			'' !== $key && ! Key_Vault::is_valid( $key ) => 'Enter a valid ' . Contract::EDGE_KEY_PREFIX . ' edge key from your AxGrade admin.',
			default => null,
		};

		// Order: admin-post.php ends the request right after this handler returns.
		wp_safe_redirect( admin_url( 'options-general.php?page=' . self::SLUG ) );

		if ( null !== $error ) {
			set_transient( self::NOTICE_TRANSIENT . get_current_user_id(), $error, MINUTE_IN_SECONDS );

			return;
		}

		if ( '' === $key ) {
			return;
		}

		if ( ! $this->vault->save( $key, $gateway ) ) {
			set_transient( self::NOTICE_TRANSIENT . get_current_user_id(), 'The edge key could not be saved.', MINUTE_IN_SECONDS );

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
			esc_html( 'AxGrade Edge: an unsupported page cache is active, so markdown negotiation is off to keep agent responses out of the page cache. Discovery files require a final-404 origin integration. Supported caches: WP Rocket, W3 Total Cache, LiteSpeed Cache, WP Super Cache.' )
		);
	}
}
