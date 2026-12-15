<?php
/**
 * The quota signal of ADR-380, in the manifest and in every telemetry receipt.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Whether the agent answers quota is used up, and until when.
 */
final class Step_Aside_Signal {

	/**
	 * Signal fields.
	 *
	 * @param bool        $quota_exhausted Whether the quota is used up.
	 * @param string|null $renews_at       ISO datetime the quota renews; null waits for a later signal.
	 */
	public function __construct(
		public readonly bool $quota_exhausted,
		public readonly ?string $renews_at,
	) {}

	/**
	 * Reads a decoded signal; null when it is malformed.
	 *
	 * @param mixed $signal Decoded JSON object.
	 */
	public static function of( mixed $signal ): ?self {
		$fields          = fields_of( $signal );
		$quota_exhausted = flag_of( $fields['quotaExhausted'] ?? null );
		$renews_at       = $fields['renewsAt'] ?? null;

		// Constraint: renewsAt is required and may be null; only its absence or another type is malformed.
		$is_renewal = array_key_exists( 'renewsAt', $fields ) && ( null === $renews_at || is_string( $renews_at ) );

		return null !== $quota_exhausted && $is_renewal ? new self( $quota_exhausted, $renews_at ) : null;
	}

	/**
	 * The signal as the gateway sends it, for storage.
	 *
	 * @return array{quotaExhausted:bool,renewsAt:?string}
	 */
	public function to_array(): array {
		return array(
			'quotaExhausted' => $this->quota_exhausted,
			'renewsAt'       => $this->renews_at,
		);
	}
}
