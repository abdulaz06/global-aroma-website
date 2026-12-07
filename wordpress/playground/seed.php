<?php
/**
 * Seeds a local WordPress Playground site with SYNTHETIC data only:
 * about 10 products, 30 orders across statuses, and one user per role.
 * Runs once from the blueprint built by scripts/wp/playground.mjs.
 *
 * Every name, email, phone and address here is fictional (example.com,
 * +971 50 000 0xxx). The passwords are local test values for this
 * throwaway site; they are not used anywhere else.
 *
 * @package GA_Order_Screen
 */

require_once '/wordpress/wp-load.php';

// The launcher defines GA_SEED_HPOS as 'on' or 'off' before including this file.
$ga_hpos = defined( 'GA_SEED_HPOS' ) && 'off' === GA_SEED_HPOS ? 'off' : 'on';

// --- Store basics ---------------------------------------------------------
update_option( 'woocommerce_currency', 'AED' );
update_option( 'woocommerce_default_country', 'AE:DU' );
update_option( 'woocommerce_coming_soon', 'no' );
update_option( 'woocommerce_onboarding_profile', array( 'skipped' => true ) );
update_option( 'woocommerce_task_list_hidden', 'yes' );
update_option( 'blogname', 'Global Aroma (local test)' );
update_option( 'timezone_string', 'Asia/Dubai' );
// Never try to send real mail from the throwaway site.
add_filter( 'pre_wp_mail', '__return_true' );

// --- Order storage: HPOS on (default) or legacy posts ---------------------
if ( 'on' === $ga_hpos ) {
	$sync = wc_get_container()->get( \Automattic\WooCommerce\Internal\DataStores\Orders\DataSynchronizer::class );
	if ( ! $sync->check_orders_table_exists() ) {
		$sync->create_database_tables();
	}
	update_option( 'woocommerce_custom_orders_table_data_sync_enabled', 'no' );
	update_option( 'woocommerce_custom_orders_table_enabled', 'yes' );
} else {
	update_option( 'woocommerce_custom_orders_table_data_sync_enabled', 'no' );
	update_option( 'woocommerce_custom_orders_table_enabled', 'no' );
}

// --- Users (local test values only) ---------------------------------------
GA_OS_Roles::install();
$ga_password = 'local-test-only-1';
$ga_users    = array(
	'staff'      => array( 'ga_order_staff', 'Sample Staff' ),
	'manager'    => array( 'shop_manager', 'Sample Manager' ),
	'customer'   => array( 'customer', 'Sample Customer' ),
	'subscriber' => array( 'subscriber', 'Sample Subscriber' ),
);
foreach ( $ga_users as $login => $u ) {
	if ( ! username_exists( $login ) ) {
		wp_insert_user(
			array(
				'user_login'   => $login,
				'user_pass'    => $ga_password,
				'user_email'   => $login . '@example.com',
				'display_name' => $u[1],
				'role'         => $u[0],
			)
		);
	}
}
wp_update_user(
	array(
		'ID'           => 1,
		'display_name' => 'Sample Admin',
	)
);

// --- Products --------------------------------------------------------------
$ga_attr_id = wc_attribute_taxonomy_id_by_name( 'pa_volume' );
if ( ! $ga_attr_id ) {
	$ga_attr_id = wc_create_attribute(
		array(
			'name' => 'Volume',
			'slug' => 'volume',
		)
	);
	register_taxonomy( 'pa_volume', array( 'product' ) );
}
foreach ( array( '500ml', '1L' ) as $term ) {
	if ( ! term_exists( $term, 'pa_volume' ) ) {
		wp_insert_term( $term, 'pa_volume' );
	}
}

$ga_products = array();
$ga_oils     = array( 'Sample Oil Cedar', 'Sample Oil Citrus', 'Sample Oil Amber', 'Sample Oil Rose', 'Sample Oil Musk', 'Sample Oil Vetiver' );
foreach ( $ga_oils as $i => $name ) {
	$p = new WC_Product_Variable();
	$p->set_name( $name );
	$p->set_status( 'publish' );
	$a = new WC_Product_Attribute();
	$a->set_id( $ga_attr_id );
	$a->set_name( 'pa_volume' );
	$a->set_options( array( '500ml', '1L' ) );
	$a->set_visible( true );
	$a->set_variation( true );
	$p->set_attributes( array( $a ) );
	$pid = $p->save();
	foreach ( array( '500ml' => 150 + 10 * $i, '1L' => 260 + 15 * $i ) as $vol => $price ) {
		$v = new WC_Product_Variation();
		$v->set_parent_id( $pid );
		$v->set_attributes( array( 'pa_volume' => sanitize_title( $vol ) ) );
		$v->set_regular_price( (string) $price );
		$v->set_sku( sprintf( 'SAMPLE-OIL-%02d-%s', $i + 1, strtoupper( $vol ) ) );
		$v->set_stock_status( 'instock' );
		$ga_products[] = $v->save();
	}
}
foreach ( array( 'Sample Diffuser Small' => 450, 'Sample Diffuser Medium' => 900, 'Sample Diffuser Large' => 1800, 'Sample Diffuser Wall' => 650 ) as $name => $price ) {
	$p = new WC_Product_Simple();
	$p->set_name( $name );
	$p->set_status( 'publish' );
	$p->set_regular_price( (string) $price );
	$p->set_sku( 'SAMPLE-' . strtoupper( str_replace( ' ', '-', substr( $name, 7 ) ) ) );
	$ga_products[] = $p->save();
}

// --- Orders ----------------------------------------------------------------
$ga_first    = array( 'Sample', 'Test', 'Example', 'Demo', 'Placeholder' );
$ga_last     = array( 'Customer', 'Buyer', 'Client', 'Shopper', 'Person', 'Guest' );
$ga_cities   = array( 'Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman' );
$ga_statuses = array_merge(
	array_fill( 0, 8, 'processing' ),
	array_fill( 0, 5, 'pending' ),
	array_fill( 0, 4, 'on-hold' ),
	array_fill( 0, 8, 'completed' ),
	array_fill( 0, 2, 'cancelled' ),
	array( 'refunded', 'failed', 'processing' )
);
mt_srand( 20261207 );
$ga_now = time();
foreach ( $ga_statuses as $n => $status ) {
	$order = wc_create_order( array( 'created_via' => 'checkout' ) );
	$first = $ga_first[ $n % count( $ga_first ) ];
	$last  = $ga_last[ $n % count( $ga_last ) ];
	$city  = $ga_cities[ $n % count( $ga_cities ) ];
	$lines = 1 + ( $n % 3 );
	for ( $l = 0; $l < $lines; $l++ ) {
		$product = wc_get_product( $ga_products[ ( $n * 3 + $l ) % count( $ga_products ) ] );
		$order->add_product( $product, 1 + ( ( $n + $l ) % 2 ) );
	}
	$address = array(
		'first_name' => $first,
		'last_name'  => $last . ' ' . ( $n + 1 ),
		'email'      => sprintf( 'sample.customer%02d@example.com', $n + 1 ),
		'phone'      => sprintf( '+971 50 000 0%03d', $n + 1 ),
		'address_1'  => sprintf( '%d Sample Street', 10 + $n ),
		'city'       => $city,
		'country'    => 'AE',
	);
	$order->set_address( $address, 'billing' );
	$order->set_address( $address, 'shipping' );
	$order->set_payment_method( 'sample' );
	$order->set_payment_method_title( 'Card (test)' );
	if ( 0 === $n % 4 ) {
		$order->set_customer_note( 'Please call before delivery. (sample note)' );
	}
	$order->calculate_totals( false );
	// Spread over the last 30 days; the first few are from today.
	$created = $n < 4 ? $ga_now - ( $n + 1 ) * 1800 : $ga_now - ( $n * 22 * HOUR_IN_SECONDS ) - mt_rand( 0, 3600 );
	$order->set_date_created( $created );
	if ( in_array( $status, array( 'processing', 'completed', 'refunded' ), true ) ) {
		$order->set_date_paid( $created + 120 );
		$order->set_transaction_id( sprintf( 'txn_sample_%04d', $n + 1 ) );
	}
	$order->set_status( $status );
	$order->save();
}

echo 'Seeded: HPOS ' . $ga_hpos . ', ' . count( $ga_products ) . ' product SKUs, ' . count( $ga_statuses ) . ' orders, users: admin, ' . implode( ', ', array_keys( $ga_users ) ) . PHP_EOL;
