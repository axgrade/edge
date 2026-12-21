<?php
/**
 * Removes what the plugin stored.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Used when the key or gateway changes, by the test reset endpoint and on uninstall.
 */
final class State_Cleaner {

	private const RUNTIME_OPTIONS = array(
		Manifest_Store::RETRY_OPTION,
		Gateway_Client::REVOKED_OPTION,
		Step_Aside::OPTION,
		Visit_Telemetry::RETRY_OPTION,
		Visit_Telemetry::RETRY_AT_OPTION,
		Visit_Telemetry::DUE_OPTION,
		Mcp_Origin_Reporter::OPTION,
		Discovery_Origin_Reporter::OPTION,
	);

	/**
	 * Drops the legacy state and, when specified, the retired revision's state.
	 *
	 * @param string|null $revision Retired configuration revision.
	 */
	public function drop_runtime_state( ?string $revision = null ): void {
		$this->drop_state( '' );

		if ( null !== $revision ) {
			$this->drop_state( '_' . $revision );
			wp_clear_scheduled_hook( Manifest_Store::CRON_HOOK, array( $revision ) );
			wp_clear_scheduled_hook( Visit_Telemetry::CRON_HOOK, array( $revision ) );
			wp_clear_scheduled_hook( Mcp_Origin_Reporter::CRON_HOOK, array( $revision ) );
			wp_clear_scheduled_hook( Discovery_Origin_Reporter::CRON_HOOK, array( $revision ) );
			( new Visit_Buffer( $revision ) )->clear();
		}

		wp_clear_scheduled_hook( Manifest_Store::CRON_HOOK );
	}

	/**
	 * Removes the transient and options owned by a legacy or revision suffix.
	 *
	 * @param string $suffix State suffix.
	 */
	private function drop_state( string $suffix ): void {
		delete_transient( Manifest_Store::TRANSIENT . $suffix );
		delete_transient( Manifest_Store::PEERS_TRANSIENT . $suffix );
		delete_transient( Operator_Directory::TRANSIENT . $suffix );

		foreach ( self::RUNTIME_OPTIONS as $option ) {
			delete_option( $option . $suffix );
		}
	}

	/**
	 * Drops every revision, the key and settings, and the visit table of this blog.
	 */
	public function drop_everything(): void {
		global $wpdb;

		$installation = ( new Key_Vault() )->installation();
		delete_option( Key_Vault::OPTION );
		$this->drop_runtime_state( $installation['revision'] ?? null );
		wp_unschedule_hook( Manifest_Store::CRON_HOOK );
		wp_unschedule_hook( Visit_Telemetry::CRON_HOOK );
		wp_unschedule_hook( Mcp_Origin_Reporter::CRON_HOOK );
		wp_unschedule_hook( Discovery_Origin_Reporter::CRON_HOOK );

		// Transients in a persistent object cache expire there. Enumerate database names to invalidate WP option caches too.
		$prefixes = array(
			$wpdb->esc_like( 'axgrade_edge_' ) . '%',
			$wpdb->esc_like( '_transient_axgrade_edge_' ) . '%',
			$wpdb->esc_like( '_transient_timeout_axgrade_edge_' ) . '%',
		);

		$options = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s OR option_name LIKE %s",
				$prefixes[0],
				$prefixes[1],
				$prefixes[2]
			)
		);

		foreach ( $options as $option ) {
			delete_option( $option );
		}

		( new Visit_Buffer() )->drop();
		delete_option( Settings_Page::URL_OPTION );
		delete_option( Plugin::BUILD_OPTION );
	}
}
