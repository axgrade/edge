<?php
/**
 * Stores the edge key encrypted with the WordPress salts.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

/**
 * Sodium secretbox keyed by the auth salt; the key is never shown again once saved.
 */
final class Key_Vault {

	const OPTION = 'axgrade_edge_key';

	/**
	 * Saves the key and trusted destination together under a new revision.
	 *
	 * @param string $key Edge key from the AxGrade admin.
	 * @param string $url Trusted gateway base.
	 */
	public function save( string $key, string $url = '' ): bool {
		$gateway = gateway_url_of( $url );

		if ( null === $gateway || ! self::is_valid( $key ) || ! extension_loaded( 'sodium' ) ) {
			return false;
		}

		$nonce = random_bytes( SODIUM_CRYPTO_SECRETBOX_NONCEBYTES );

		return update_option(
			self::OPTION,
			array(
				'sealed'   => sodium_bin2base64( $nonce . sodium_crypto_secretbox( $key, $nonce, $this->secretbox_key() ), SODIUM_BASE64_VARIANT_ORIGINAL ),
				'url'      => $gateway,
				'revision' => bin2hex( random_bytes( 16 ) ),
			),
			false
		);
	}

	/**
	 * The decrypted key, or null when none is saved or the salts changed since.
	 */
	public function read(): ?string {
		return $this->installation()['key'] ?? null;
	}

	/**
	 * Reads a single snapshot of the installation. Legacy keys work with the default gateway.
	 *
	 * @return array{key:string,url:string,revision:string}|null
	 */
	public function installation(): ?array {
		if ( ! extension_loaded( 'sodium' ) ) {
			return null;
		}

		$stored = get_option( self::OPTION );
		$legacy = is_string( $stored );
		$fields = fields_of( $stored );
		$url    = text_of( $legacy ? get_option( Settings_Page::URL_OPTION, '' ) : ( $fields['url'] ?? null ) );
		$sealed = $legacy ? $stored : text_of( $fields['sealed'] ?? null );

		$gateway  = null === $url ? null : gateway_url_of( $url );
		$revision = $legacy ? substr( hash( 'sha256', $stored ), 0, 32 ) : text_of( $fields['revision'] ?? null );

		if ( null === $sealed || null === $gateway || null === $revision
			|| 1 !== preg_match( '/\A[0-9a-f]{32}\z/', $revision )
			|| ( $legacy && Contract::DEFAULT_GATEWAY_URL !== $gateway ) ) {
			return null;
		}

		try {
			$bytes = sodium_base642bin( $sealed, SODIUM_BASE64_VARIANT_ORIGINAL );

			if ( strlen( $bytes ) < SODIUM_CRYPTO_SECRETBOX_NONCEBYTES + SODIUM_CRYPTO_SECRETBOX_MACBYTES ) {
				return null;
			}

			$key = sodium_crypto_secretbox_open(
				substr( $bytes, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ),
				substr( $bytes, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ),
				$this->secretbox_key()
			);
		} catch ( \SodiumException $error ) {
			return null;
		}

		return false === $key || ! self::is_valid( $key ) ? null : array(
			'key'      => $key,
			'url'      => $gateway,
			'revision' => $revision,
		);
	}

	/**
	 * Validates the key's wire format before it becomes a header.
	 *
	 * @param string $key Edge key.
	 */
	public static function is_valid( string $key ): bool {
		return 1 === preg_match( '/\Aaxge_[a-f0-9]{32}_[A-Za-z0-9_-]+\z/i', $key ) && strlen( $key ) <= 1024;
	}

	/**
	 * Secretbox key derived from the site's auth salt.
	 */
	private function secretbox_key(): string {
		return sodium_crypto_generichash( wp_salt( 'auth' ), '', SODIUM_CRYPTO_SECRETBOX_KEYBYTES );
	}
}
