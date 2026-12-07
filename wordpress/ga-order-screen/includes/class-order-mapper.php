<?php
/**
 * WC_Order → the order screen's JSON shape (same fields as src/staff/types.ts).
 *
 * @package GA_Order_Screen
 */

defined( 'ABSPATH' ) || exit;

/**
 * Pure mapping through WooCommerce CRUD getters. Only what staff need to find
 * and fulfil an order is returned: no payment tokens, card data, gateway meta,
 * customer IP or user agent, and no private (underscore) item meta.
 */
final class GA_OS_Order_Mapper {

	/** Comment meta that marks notes written on the order screen. */
	const NOTE_META = '_ga_order_screen_note';

	/** Item meta keys never shown, even if a plugin registers them as visible. */
	const HIDDEN_META_PATTERN = '/(card|token|cvv|cvc|pan|secret|password|iban|account|auth|nonce|signature|hash)/i';

	/**
	 * Summary for the list (no notes: one query per order is avoided).
	 *
	 * @param WC_Order $order Order.
	 * @return array<string, mixed>
	 */
	public static function summary( $order ) {
		$created = $order->get_date_created();
		$paid    = $order->get_date_paid();
		return array(
			'id'            => (int) $order->get_id(),
			'number'        => (string) $order->get_order_number(),
			'createdAt'     => $created ? gmdate( 'c', $created->getTimestamp() ) : null,
			'modifiedAt'    => self::modified( $order ),
			'paidAt'        => $paid ? gmdate( 'c', $paid->getTimestamp() ) : null,
			'status'        => (string) $order->get_status(),
			'statusLabel'   => wc_get_order_status_name( $order->get_status() ),
			'customer'      => self::customer( $order ),
			'lines'         => self::lines( $order ),
			'subtotal'      => (float) $order->get_subtotal(),
			'shipping'      => (float) $order->get_shipping_total(),
			'tax'           => (float) $order->get_total_tax(),
			'total'         => (float) $order->get_total(),
			'currency'      => (string) $order->get_currency(),
			'paymentMethod' => self::text( $order->get_payment_method_title() ) ?? self::text( $order->get_payment_method() ),
			'transactionId' => self::text( $order->get_transaction_id() ),
			'customerNote'  => self::text( $order->get_customer_note() ),
			'allowedNext'   => self::allowed_next( $order ),
			'events'        => array(),
		);
	}

	/**
	 * Full detail: summary plus the history from order notes.
	 *
	 * @param WC_Order $order Order.
	 * @return array<string, mixed>
	 */
	public static function detail( $order ) {
		$out    = self::summary( $order );
		$events = array();
		if ( $out['createdAt'] ) {
			$events[] = array(
				'at'   => $out['createdAt'],
				'kind' => 'created',
				'text' => __( 'Order placed', 'ga-order-screen' ),
			);
		}
		if ( $out['paidAt'] ) {
			$events[] = array(
				'at'   => $out['paidAt'],
				'kind' => 'payment',
				'text' => __( 'Payment recorded', 'ga-order-screen' ),
			);
		}
		foreach ( wc_get_order_notes( array( 'order_id' => $order->get_id() ) ) as $note ) {
			$text = self::plain( $note->content );
			if ( '' === $text || ! self::note_visible( $note, $text ) ) {
				continue;
			}
			$events[] = array(
				'at'       => $note->date_created ? gmdate( 'c', $note->date_created->getTimestamp() ) : $out['createdAt'],
				'kind'     => preg_match( '/email/i', $text ) ? 'email' : ( preg_match( '/status/i', $text ) ? 'status' : 'note' ),
				'text'     => mb_substr( $text, 0, 240 ),
				'customer' => (bool) $note->customer_note,
			);
		}
		usort(
			$events,
			static function ( $a, $b ) {
				return strcmp( (string) $a['at'], (string) $b['at'] );
			}
		);
		$out['events']        = $events;
		$by                   = (int) $order->get_meta( '_ga_status_changed_by' );
		$user                 = $by ? get_userdata( $by ) : false;
		$at                   = (int) $order->get_meta( '_ga_status_changed_at' );
		$out['lastChangedBy'] = $user ? $user->display_name : null;
		$out['lastChangedAt'] = $at ? gmdate( 'c', $at ) : null;
		return $out;
	}

	/**
	 * Which order notes staff users see: notes sent to the customer, notes written
	 * by a person (including this screen's attribution notes) and WooCommerce's
	 * status-change notes. Other system notes (payment gateway details, fraud
	 * checks, refund discussions by administrators marked as system) are left out.
	 *
	 * @param object $note Note from wc_get_order_notes().
	 * @param string $text Plain text of the note.
	 * @return bool
	 */
	public static function note_visible( $note, $text ) {
		if ( ! empty( $note->customer_note ) ) {
			return true;
		}
		// Staff users' own notes: WooCommerce records them as "system" because the
		// role has no edit_shop_orders capability, so the plugin marks them.
		if ( ! empty( $note->id ) && get_comment_meta( (int) $note->id, self::NOTE_META, true ) ) {
			return true;
		}
		$by = isset( $note->added_by ) ? (string) $note->added_by : 'system';
		if ( 'system' !== $by && '' !== $by ) {
			return true;
		}
		// WooCommerce's status-change notes, including this screen's attribution text.
		return (bool) preg_match( '/Order status changed from |via the order screen\./', $text );
	}

	/**
	 * Whether moving this order to $to would tell WooCommerce it has been paid
	 * when no payment is recorded (e.g. on-hold → processing for a bank transfer).
	 *
	 * @param WC_Order $order Order.
	 * @param string   $to    Target status.
	 * @return bool
	 */
	public static function marks_paid( $order, $to ) {
		return ! $order->get_date_paid() && ! $order->is_paid() && in_array( $to, wc_get_is_paid_statuses(), true );
	}

	/**
	 * Statuses this order may move to under the allowlist.
	 *
	 * @param WC_Order $order Order.
	 * @return array<int, array{status:string,label:string,marksPaid:bool}>
	 */
	public static function allowed_next( $order ) {
		$map  = GA_OS_Transitions::allowed();
		$from = (string) $order->get_status();
		$out  = array();
		foreach ( isset( $map[ $from ] ) ? $map[ $from ] : array() as $to ) {
			$out[] = array(
				'status'    => $to,
				'label'     => wc_get_order_status_name( $to ),
				'marksPaid' => self::marks_paid( $order, $to ),
			);
		}
		return $out;
	}

	/**
	 * Modified time in UTC ISO 8601.
	 *
	 * @param WC_Order $order Order.
	 * @return string|null
	 */
	public static function modified( $order ) {
		$m = $order->get_date_modified();
		return $m ? gmdate( 'c', $m->getTimestamp() ) : null;
	}

	/**
	 * Customer contact for fulfilment.
	 *
	 * @param WC_Order $order Order.
	 * @return array<string, string|null>
	 */
	private static function customer( $order ) {
		$name = trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() );
		if ( '' === $name ) {
			$name = (string) $order->get_billing_company();
		}
		$address = array_filter(
			array(
				$order->get_shipping_address_1() ? $order->get_shipping_address_1() : $order->get_billing_address_1(),
				$order->get_shipping_address_2() ? $order->get_shipping_address_2() : $order->get_billing_address_2(),
				$order->get_shipping_city() ? $order->get_shipping_city() : $order->get_billing_city(),
				$order->get_shipping_state() ? $order->get_shipping_state() : $order->get_billing_state(),
				$order->get_shipping_country() ? $order->get_shipping_country() : $order->get_billing_country(),
			)
		);
		return array(
			'name'    => '' !== $name ? $name : __( 'Guest customer', 'ga-order-screen' ),
			'email'   => (string) $order->get_billing_email(),
			'phone'   => self::text( $order->get_billing_phone() ),
			'city'    => self::text( $order->get_shipping_city() ? $order->get_shipping_city() : $order->get_billing_city() ),
			'country' => self::text( $order->get_shipping_country() ? $order->get_shipping_country() : $order->get_billing_country() ),
			'address' => $address ? implode( ', ', array_map( 'strval', $address ) ) : null,
		);
	}

	/**
	 * Line items with their visible variation attributes.
	 *
	 * @param WC_Order $order Order.
	 * @return array<int, array<string, mixed>>
	 */
	private static function lines( $order ) {
		$out = array();
		foreach ( $order->get_items( 'line_item' ) as $item ) {
			/** @var WC_Order_Item_Product $item */
			$parts = array();
			foreach ( $item->get_all_formatted_meta_data( '_' ) as $meta ) {
				$key = (string) $meta->key;
				if ( '' === $key || '_' === $key[0] || preg_match( self::HIDDEN_META_PATTERN, $key ) ) {
					continue;
				}
				$parts[] = self::plain( $meta->display_key ) . ': ' . self::plain( $meta->display_value );
			}
			$product = $item->get_product();
			$qty     = (int) $item->get_quantity();
			$total   = (float) $item->get_total();
			$out[]   = array(
				'name'      => self::plain( $item->get_name() ),
				'variation' => $parts ? implode( ', ', $parts ) : null,
				'sku'       => $product ? self::text( $product->get_sku() ) : null,
				'quantity'  => $qty,
				'unitPrice' => $qty > 0 ? round( (float) $item->get_subtotal() / $qty, 2 ) : 0.0,
				'total'     => $total,
			);
		}
		return $out;
	}

	/**
	 * Tag-free single-line text (the UI renders text only, never HTML).
	 *
	 * @param mixed $v Value.
	 * @return string
	 */
	private static function plain( $v ) {
		$s = wp_strip_all_tags( html_entity_decode( (string) $v, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
		return trim( (string) preg_replace( '/\s+/u', ' ', $s ) );
	}

	/**
	 * Trimmed text or null.
	 *
	 * @param mixed $v Value.
	 * @return string|null
	 */
	private static function text( $v ) {
		$s = self::plain( $v );
		return '' === $s ? null : $s;
	}
}
