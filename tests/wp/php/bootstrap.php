<?php
/**
 * Minimal WordPress/WooCommerce stand-ins so the plugin's pure logic can be
 * tested without a database. Only what the tested classes call is stubbed.
 */
define( 'ABSPATH', '/tmp/' );
define( 'DAY_IN_SECONDS', 86400 );

$GLOBALS['ga_t'] = array( 'options' => array(), 'filters' => array(), 'http' => array(), 'scheduled' => array(), 'unscheduled' => 0, 'fail' => 0, 'pass' => 0 );

function __( $s ) { return $s; }
function get_option( $k, $d = false ) { return array_key_exists( $k, $GLOBALS['ga_t']['options'] ) ? $GLOBALS['ga_t']['options'][ $k ] : $d; }
function update_option( $k, $v ) { $GLOBALS['ga_t']['options'][ $k ] = $v; return true; }
function delete_option( $k ) { unset( $GLOBALS['ga_t']['options'][ $k ] ); return true; }
function add_filter( $h, $cb ) { $GLOBALS['ga_t']['filters'][ $h ][] = $cb; return true; }
function add_action( $h, $cb ) { return add_filter( $h, $cb ); }
function has_filter( $h ) { return ! empty( $GLOBALS['ga_t']['filters'][ $h ] ); }
function remove_all_filters( $h ) { unset( $GLOBALS['ga_t']['filters'][ $h ] ); }
function apply_filters( $h, $v ) {
	$args = array_slice( func_get_args(), 1 );
	foreach ( isset( $GLOBALS['ga_t']['filters'][ $h ] ) ? $GLOBALS['ga_t']['filters'][ $h ] : array() as $cb ) {
		$args[0] = call_user_func_array( $cb, $args );
	}
	return $args[0];
}
function sanitize_key( $k ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $k ) ); }
function wp_http_validate_url( $u ) { return filter_var( $u, FILTER_VALIDATE_URL ) ? $u : false; }
function is_wp_error( $x ) { return $x instanceof WP_Error; }
class WP_Error { private $c; public function __construct( $c = '', $m = '' ) { $this->c = $c; } public function get_error_code() { return $this->c; } }
function wp_safe_remote_post( $url, $args ) {
	$GLOBALS['ga_t']['http'][] = array( $url, $args );
	return isset( $GLOBALS['ga_t']['http_response'] ) ? $GLOBALS['ga_t']['http_response'] : array( 'response' => array( 'code' => 200 ) );
}
function wp_remote_retrieve_response_code( $r ) { return isset( $r['response']['code'] ) ? $r['response']['code'] : 0; }
function as_schedule_single_action( $t, $hook, $args, $group, $unique = false ) { $GLOBALS['ga_t']['scheduled'][] = array( $t, $hook, $group ); return 1; }
function as_unschedule_all_actions( $hook, $args, $group ) { $GLOBALS['ga_t']['unscheduled']++; $GLOBALS['ga_t']['scheduled'] = array(); }
function as_next_scheduled_action( $hook ) { return $GLOBALS['ga_t']['scheduled'] ? $GLOBALS['ga_t']['scheduled'][0][0] : false; }
function get_post_type( $id ) { return 7 === $id ? 'product' : 'post'; }

// WooCommerce stand-ins for the mapper.
function wc_get_order_status_name( $s ) { $n = array( 'processing' => 'Processing', 'completed' => 'Completed', 'on-hold' => 'On hold', 'pending' => 'Pending payment' ); return isset( $n[ $s ] ) ? $n[ $s ] : $s; }
function wp_strip_all_tags( $s ) { return trim( strip_tags( preg_replace( '@<(script|style)[^>]*?>.*?</\\1>@si', '', $s ) ) ); }
function wc_get_order_notes( $a ) { return isset( $GLOBALS['ga_t']['notes'] ) ? $GLOBALS['ga_t']['notes'] : array(); }
function get_comment_meta( $id, $k, $single ) { return 9 === $id ? '5' : ''; }
function wc_get_is_paid_statuses() { return array( 'processing', 'completed' ); }
function get_userdata( $id ) { return 5 === $id ? (object) array( 'display_name' => 'Sample Staff' ) : false; }

class GA_Test_Date { private $t; public function __construct( $t ) { $this->t = $t; } public function getTimestamp() { return $this->t; } }
class GA_Test_Product { public function get_sku() { return 'GA-OIL-500'; } }
class GA_Test_Item {
	private $meta;
	public function __construct( $meta ) { $this->meta = $meta; }
	public function get_all_formatted_meta_data( $hide = '_' ) {
		$out = array();
		foreach ( $this->meta as $k => $v ) {
			if ( $hide && 0 === strpos( $k, $hide ) ) { continue; }
			$out[] = (object) array( 'key' => $k, 'display_key' => $k, 'display_value' => '<p>' . $v . '</p>' );
		}
		return $out;
	}
	public function get_product() { return new GA_Test_Product(); }
	public function get_name() { return 'Sample Oil &amp; Co'; }
	public function get_quantity() { return 2; }
	public function get_total() { return '300.00'; }
	public function get_subtotal() { return '300.00'; }
}
class GA_Test_Order {
	public $status = 'processing';
	public $meta   = array();
	public function __call( $name, $args ) {
		$map = array(
			'get_id' => 101, 'get_order_number' => '1049', 'get_subtotal' => '300', 'get_shipping_total' => '0', 'get_total_tax' => '15', 'get_total' => '315',
			'get_currency' => 'AED', 'get_payment_method_title' => 'Card', 'get_payment_method' => 'sample_gateway', 'get_transaction_id' => 'txn_sample_1',
			'get_customer_note' => '<b>Leave at door</b>', 'get_billing_first_name' => 'Sample', 'get_billing_last_name' => 'Customer',
			'get_billing_company' => '', 'get_billing_email' => 'sample.customer@example.com', 'get_billing_phone' => '+971 50 000 0001',
			'get_billing_address_1' => '1 Sample Street', 'get_billing_address_2' => '', 'get_billing_city' => 'Dubai', 'get_billing_state' => '',
			'get_billing_country' => 'AE', 'get_shipping_address_1' => '', 'get_shipping_address_2' => '', 'get_shipping_city' => '',
			'get_shipping_state' => '', 'get_shipping_country' => '', 'get_customer_ip_address' => '203.0.113.9', 'get_customer_user_agent' => 'UA',
		);
		if ( array_key_exists( $name, $map ) ) { return $map[ $name ]; }
		throw new Exception( 'Unexpected call ' . $name );
	}
	public $paid = true;
	public function get_status() { return $this->status; }
	public function is_paid() { return in_array( $this->status, wc_get_is_paid_statuses(), true ); }
	public function get_date_created() { return new GA_Test_Date( 1765000000 ); }
	public function get_date_modified() { return new GA_Test_Date( 1765000100 ); }
	public function get_date_paid() { return $this->paid ? new GA_Test_Date( 1765000050 ) : null; }
	public function get_meta( $k ) { return isset( $this->meta[ $k ] ) ? $this->meta[ $k ] : ''; }
	public function get_items( $type ) {
		return array( new GA_Test_Item( array( 'Volume' => '500ml', '_reduced_stock' => '2', 'card_last4' => '4242', 'payment_token' => 'tok_x', '_wcpay_intent' => 'pi_x' ) ) );
	}
}

function ga_assert( $cond, $label ) {
	if ( $cond ) { $GLOBALS['ga_t']['pass']++; echo "ok - $label\n"; }
	else { $GLOBALS['ga_t']['fail']++; echo "not ok - $label\n"; }
}
function ga_reset() {
	foreach ( array( 'options', 'filters', 'http', 'scheduled' ) as $k ) { $GLOBALS['ga_t'][ $k ] = array(); }
	$GLOBALS['ga_t']['unscheduled'] = 0;
	unset( $GLOBALS['ga_t']['http_response'], $GLOBALS['ga_t']['notes'] );
	if ( class_exists( 'GA_OS_Rebuild_Trigger' ) ) { GA_OS_Rebuild_Trigger::reset_request_state(); }
}

require '/plugin/includes/class-transitions.php';
require '/plugin/includes/class-order-mapper.php';
require '/plugin/includes/class-rebuild-trigger.php';
