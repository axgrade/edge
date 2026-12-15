<?php
/**
 * Step-aside while the agent answers quota is used up (ADR-380).
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Keeps the last signal of the manifest or a telemetry receipt, shared by every request of the site.
 */
final class Step_Aside {

	const OPTION = 'axgrade_edge_step_aside';

	/**
	 * Dependencies.
	 *
	 * @param Config $config Installation config.
	 */
	public function __construct( private readonly Config $config ) {}

	/**
	 * Keeps the latest signal.
	 *
	 * @param Step_Aside_Signal $signal Signal of the manifest or a receipt.
	 */
	public function update( Step_Aside_Signal $signal ): void {
		if ( $this->config->is_current() ) {
			$name = $this->config->state( self::OPTION );

			try {
				update_option( $name, $signal->to_array(), false );
			} finally {
				$this->config->discard_if_retired( static fn () => delete_option( $name ) );
			}
		}
	}

	/**
	 * Whether markdown is withheld now.
	 */
	public function is_active(): bool {
		$signal = Step_Aside_Signal::of( get_option( $this->config->state( self::OPTION ) ) );

		if ( null === $signal || ! $signal->quota_exhausted ) {
			return false;
		}

		// Constraint: ADR-380 — a null renewsAt lasts until a later receipt or manifest lifts it; an unreadable one lifts it.
		$renewal = null === $signal->renews_at ? PHP_INT_MAX : strtotime( $signal->renews_at );

		return false !== $renewal && $this->config->now() < $renewal;
	}
}
