<?php
/**
 * Status change allowlist (brief §8.5).
 *
 * @package GA_Order_Screen
 */

defined( 'ABSPATH' ) || exit;

/**
 * Which status changes staff users may make. Everything else (refunds,
 * cancellation, deletion, editing items or amounts) stays in WooCommerce
 * admin for administrators.
 */
final class GA_OS_Transitions {

	const OPTION = 'ga_order_screen_transitions';

	/**
	 * Every transition the settings may switch on. TODO(Q5): the client
	 * confirms the list at kick-off; `pending → on-hold` is optional.
	 *
	 * @return array<string, array{0:string,1:string,2:bool}> key => [from, to, on by default]
	 */
	public static function catalogue() {
		return array(
			'processing_to_completed' => array( 'processing', 'completed', true ),
			'processing_to_on-hold'   => array( 'processing', 'on-hold', true ),
			'on-hold_to_processing'   => array( 'on-hold', 'processing', true ),
			'pending_to_on-hold'      => array( 'pending', 'on-hold', false ),
		);
	}

	/** Statuses no configuration may ever allow as a target. */
	const NEVER = array( 'refunded', 'cancelled', 'trash', 'failed', 'checkout-draft' );

	/**
	 * Allowed transitions as from => [to, ...].
	 *
	 * @return array<string, string[]>
	 */
	public static function allowed() {
		$catalogue = self::catalogue();
		$enabled   = get_option( self::OPTION, null );
		$keys      = is_array( $enabled )
			? array_values( array_intersect( array_keys( $catalogue ), $enabled ) )
			: array_keys( array_filter( $catalogue, static fn( $t ) => $t[2] ) );
		$map       = array();
		foreach ( $keys as $key ) {
			list( $from, $to ) = $catalogue[ $key ];
			$map[ $from ][]    = $to;
		}
		/**
		 * Filters the status allowlist for the order screen.
		 *
		 * @param array<string, string[]> $map from => [to, ...], statuses without "wc-".
		 */
		$map = apply_filters( 'ga_order_screen_allowed_transitions', $map );
		return self::sanitize_map( $map );
	}

	/**
	 * Drops malformed entries and forbidden targets, whatever a filter returned.
	 *
	 * @param mixed $map Candidate map.
	 * @return array<string, string[]>
	 */
	public static function sanitize_map( $map ) {
		$out = array();
		if ( ! is_array( $map ) ) {
			return $out;
		}
		foreach ( $map as $from => $targets ) {
			$from = sanitize_key( (string) $from );
			if ( '' === $from || ! is_array( $targets ) ) {
				continue;
			}
			foreach ( $targets as $to ) {
				$to = sanitize_key( (string) $to );
				if ( '' !== $to && $to !== $from && ! in_array( $to, self::NEVER, true ) ) {
					$out[ $from ][] = $to;
				}
			}
			if ( isset( $out[ $from ] ) ) {
				$out[ $from ] = array_values( array_unique( $out[ $from ] ) );
			}
		}
		return $out;
	}

	/**
	 * Whether a change is allowed.
	 *
	 * @param string $from Current status (no "wc-").
	 * @param string $to   Requested status (no "wc-").
	 * @return bool
	 */
	public static function is_allowed( $from, $to ) {
		$map = self::allowed();
		return isset( $map[ $from ] ) && in_array( $to, $map[ $from ], true );
	}
}
