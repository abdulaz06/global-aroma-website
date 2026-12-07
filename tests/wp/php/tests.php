<?php
/**
 * Plugin unit tests. Run by tests/wp/php-unit.test.ts on PHP 7.4 and 8.3.
 * $GA_MODE: "no-hook" (GA_DEPLOY_HOOK_URL undefined), "http-hook", "hook".
 */
require __DIR__ . '/bootstrap.php';

if ( 'hook' === $GA_MODE ) {
	define( 'GA_DEPLOY_HOOK_URL', 'https://deploy-hook.example.com/synthetic-test-hook' );
} elseif ( 'http-hook' === $GA_MODE ) {
	define( 'GA_DEPLOY_HOOK_URL', 'http://deploy-hook.example.com/insecure' );
}

if ( 'no-hook' === $GA_MODE ) {
	// --- Allowlist (brief §8.5) ---
	ga_reset();
	$m = GA_OS_Transitions::allowed();
	ga_assert( $m === array( 'processing' => array( 'completed', 'on-hold' ), 'on-hold' => array( 'processing' ) ), 'default allowlist is the brief §8.5 default' );
	ga_assert( GA_OS_Transitions::is_allowed( 'processing', 'completed' ), 'processing → completed allowed' );
	ga_assert( ! GA_OS_Transitions::is_allowed( 'pending', 'on-hold' ), 'pending → on-hold off by default' );
	ga_assert( ! GA_OS_Transitions::is_allowed( 'completed', 'processing' ), 'completed → processing not allowed' );
	ga_assert( ! GA_OS_Transitions::is_allowed( 'processing', 'refunded' ), 'refunded never allowed' );
	ga_assert( ! GA_OS_Transitions::is_allowed( 'processing', 'cancelled' ), 'cancelled never allowed' );

	update_option( GA_OS_Transitions::OPTION, array( 'pending_to_on-hold', 'bogus', 'processing_to_completed' ) );
	ga_assert( GA_OS_Transitions::allowed() === array( 'processing' => array( 'completed' ), 'pending' => array( 'on-hold' ) ), 'saved option selects transitions; unknown keys ignored' );
	update_option( GA_OS_Transitions::OPTION, array() );
	ga_assert( GA_OS_Transitions::allowed() === array(), 'empty option allows nothing' );

	ga_reset();
	add_filter( 'ga_order_screen_allowed_transitions', function ( $map ) {
		$map['processing'][] = 'refunded';
		$map['processing'][] = 'cancelled';
		$map['processing'][] = 'trash';
		$map['processing'][] = 'processing';
		$map['on-hold'][]    = 'completed';
		$map['<b>x</b>']     = 'not-an-array';
		return $map;
	} );
	$m = GA_OS_Transitions::allowed();
	ga_assert( ! in_array( 'refunded', $m['processing'], true ) && ! in_array( 'cancelled', $m['processing'], true ) && ! in_array( 'trash', $m['processing'], true ), 'filter cannot add refunded, cancelled or trash' );
	ga_assert( ! in_array( 'processing', $m['processing'], true ), 'filter cannot add a self-transition' );
	ga_assert( GA_OS_Transitions::is_allowed( 'on-hold', 'completed' ), 'filter can add a safe transition' );
	ga_assert( count( $m ) === 2, 'malformed filter entries dropped' );
	ga_assert( GA_OS_Transitions::sanitize_map( 'nope' ) === array(), 'non-array map → empty' );

	// --- Mapper (brief §8.4: no payment secrets) ---
	ga_reset();
	$GLOBALS['ga_t']['notes'] = array(
		(object) array( 'content' => 'Order status changed from Pending payment to Processing.', 'date_created' => new GA_Test_Date( 1765000060 ), 'customer_note' => false, 'added_by' => 'system' ),
		(object) array( 'content' => '<script>alert(1)</script>Thanks <a href="#">for</a> your order', 'date_created' => new GA_Test_Date( 1765000070 ), 'customer_note' => true, 'added_by' => 'system' ),
		(object) array( 'content' => 'Gateway charge ch_SYNTHETIC approved, risk score 12.', 'date_created' => new GA_Test_Date( 1765000065 ), 'customer_note' => false, 'added_by' => 'system' ),
		(object) array( 'content' => 'Status changed by Sample Staff via the order screen. Order status changed from Processing to On hold.', 'date_created' => new GA_Test_Date( 1765000080 ), 'customer_note' => false, 'added_by' => 'system' ),
		(object) array( 'id' => 9, 'content' => 'Note from Sample Staff: checked stock', 'date_created' => new GA_Test_Date( 1765000081 ), 'customer_note' => false, 'added_by' => 'system' ),
		(object) array( 'id' => 8, 'content' => 'Note from Someone: forged by an unmarked system note', 'date_created' => new GA_Test_Date( 1765000082 ), 'customer_note' => false, 'added_by' => 'system' ),
	);
	$o = new GA_Test_Order();
	$o->meta['_ga_status_changed_by'] = 5;
	$o->meta['_ga_status_changed_at'] = 1765000090;
	$d    = GA_OS_Order_Mapper::detail( $o );
	$json = json_encode( $d );
	ga_assert( '1049' === $d['number'] && 101 === $d['id'], 'number and id mapped' );
	ga_assert( 'Sample Customer' === $d['customer']['name'] && 'sample.customer@example.com' === $d['customer']['email'], 'customer mapped' );
	ga_assert( '1 Sample Street, Dubai, AE' === $d['customer']['address'], 'billing address used when no shipping address' );
	ga_assert( 'Volume: 500ml' === $d['lines'][0]['variation'], 'variation shows visible attributes only' );
	ga_assert( 'Sample Oil & Co' === $d['lines'][0]['name'], 'item names are decoded plain text' );
	ga_assert( 150.0 === $d['lines'][0]['unitPrice'], 'unit price = subtotal / qty' );
	ga_assert( false === strpos( $json, '4242' ) && false === strpos( $json, 'tok_x' ) && false === strpos( $json, 'pi_x' ), 'card, token and gateway meta never returned' );
	ga_assert( false === strpos( $json, '203.0.113.9' ), 'customer IP never returned' );
	ga_assert( 'Leave at door' === $d['customerNote'], 'customer note is plain text' );
	ga_assert( false === strpos( $json, '<' ), 'no HTML anywhere in the payload' );
	ga_assert( false === strpos( $json, 'alert(1)' ), 'script content in notes is dropped' );
	ga_assert( 'Sample Staff' === $d['lastChangedBy'], 'attribution: last change by user name' );
	ga_assert( 'status' === $d['events'][2]['kind'] && true === $d['events'][3]['customer'], 'notes become history events' );
	ga_assert( false === strpos( $json, 'ch_SYNTHETIC' ), 'gateway system notes are not shown to staff' );
	ga_assert( false !== strpos( $json, 'Status changed by Sample Staff' ), 'attribution notes are shown (WooCommerce stores them as system notes)' );
	ga_assert( false !== strpos( $json, 'checked stock' ), "staff users' notes are shown (marked with comment meta)" );
	ga_assert( false === strpos( $json, 'forged' ), 'unmarked system notes stay hidden' );
	ga_assert( 6 === count( $d['events'] ), 'history has created, payment and four visible notes' );
	ga_assert( array( array( 'status' => 'completed', 'label' => 'Completed', 'marksPaid' => false ), array( 'status' => 'on-hold', 'label' => 'On hold', 'marksPaid' => false ) ) === $d['allowedNext'], 'allowed next statuses follow the allowlist' );
	$u         = new GA_Test_Order();
	$u->status = 'on-hold';
	$u->paid   = false;
	ga_assert( GA_OS_Order_Mapper::marks_paid( $u, 'processing' ), 'unpaid on-hold → processing is flagged as marking paid' );
	$u->paid = true;
	ga_assert( ! GA_OS_Order_Mapper::marks_paid( $u, 'processing' ), 'on-hold with a recorded payment → processing is not flagged' );
	ga_assert( ! GA_OS_Order_Mapper::marks_paid( $o, 'on-hold' ), 'moving to on-hold never marks paid' );
	ga_assert( '2025-12-06T05:46:40+00:00' === $d['createdAt'], 'dates are UTC ISO 8601' );

	// --- Rebuild trigger without the constant: never schedules, never requests ---
	ga_reset();
	update_option( GA_OS_Rebuild_Trigger::OPTION, 'yes' );
	ga_assert( ! GA_OS_Rebuild_Trigger::has_hook_url(), 'no constant → no hook URL' );
	ga_assert( false === GA_OS_Rebuild_Trigger::product_changed(), 'no constant → product change schedules nothing' );
	ga_assert( array() === $GLOBALS['ga_t']['scheduled'], 'no constant → no job' );
	$r = GA_OS_Rebuild_Trigger::run();
	ga_assert( array() === $GLOBALS['ga_t']['http'], 'no constant → run() makes no HTTP request' );
	ga_assert( 'skipped: not configured' === $r, 'no constant → run() records a skip' );
}

if ( 'http-hook' === $GA_MODE ) {
	ga_reset();
	update_option( GA_OS_Rebuild_Trigger::OPTION, 'yes' );
	ga_assert( ! GA_OS_Rebuild_Trigger::has_hook_url(), 'http:// hook address rejected' );
	GA_OS_Rebuild_Trigger::run();
	ga_assert( array() === $GLOBALS['ga_t']['http'], 'http:// hook → no request' );
}

if ( 'hook' === $GA_MODE ) {
	ga_reset();
	ga_assert( GA_OS_Rebuild_Trigger::has_hook_url(), 'https hook address accepted' );
	ga_assert( false === GA_OS_Rebuild_Trigger::product_changed(), 'off by default: nothing scheduled' );
	GA_OS_Rebuild_Trigger::run();
	ga_assert( array() === $GLOBALS['ga_t']['http'], 'off by default: run() makes no request' );

	ga_reset();
	update_option( GA_OS_Rebuild_Trigger::OPTION, 'yes' );
	$before = time();
	for ( $i = 0; $i < 48; $i++ ) {
		GA_OS_Rebuild_Trigger::product_changed();
	}
	ga_assert( 1 === count( $GLOBALS['ga_t']['scheduled'] ), '48 changes in one request → one job' );
	ga_assert( $GLOBALS['ga_t']['scheduled'][0][0] >= $before + 120 && 'ga_order_screen_rebuild' === $GLOBALS['ga_t']['scheduled'][0][1], 'job runs about 2 minutes later' );
	GA_OS_Rebuild_Trigger::reset_request_state();
	GA_OS_Rebuild_Trigger::product_changed();
	ga_assert( 1 === count( $GLOBALS['ga_t']['scheduled'] ) && 2 === $GLOBALS['ga_t']['unscheduled'], 'a later change replaces the pending job (debounce)' );
	GA_OS_Rebuild_Trigger::post_changed( 3 );
	ga_assert( 2 === $GLOBALS['ga_t']['unscheduled'], 'non-product posts ignored' );

	$r = GA_OS_Rebuild_Trigger::run();
	ga_assert( 1 === count( $GLOBALS['ga_t']['http'] ) && 'https://deploy-hook.example.com/synthetic-test-hook' === $GLOBALS['ga_t']['http'][0][0], 'run() POSTs once to the hook' );
	ga_assert( 0 === $GLOBALS['ga_t']['http'][0][1]['redirection'], 'no redirects followed' );
	ga_assert( 'ok: HTTP 200' === $r, 'result recorded' );
	$last = get_option( GA_OS_Rebuild_Trigger::LAST_OPTION );
	ga_assert( false === strpos( json_encode( $last ), 'deploy-hook' ), 'stored result never contains the hook address' );

	$GLOBALS['ga_t']['http_response'] = new WP_Error( 'http_request_failed', 'cURL error for https://deploy-hook.example.com/synthetic-test-hook' );
	$r = GA_OS_Rebuild_Trigger::run();
	ga_assert( 'error: http_request_failed' === $r, 'transport error recorded by code only' );

	GA_OS_Rebuild_Trigger::set_enabled( false );
	ga_assert( array() === $GLOBALS['ga_t']['scheduled'], 'switching off cancels the pending job' );

	// Limits: a steady stream of changes (e.g. stock from orders) cannot postpone or multiply rebuilds.
	ga_reset();
	update_option( GA_OS_Rebuild_Trigger::OPTION, 'yes' );
	GA_OS_Rebuild_Trigger::product_changed();
	update_option( GA_OS_Rebuild_Trigger::FIRST_OPTION, time() - 700 ); // first change 11+ minutes ago
	$pending = $GLOBALS['ga_t']['scheduled'][0][0];
	GA_OS_Rebuild_Trigger::reset_request_state();
	GA_OS_Rebuild_Trigger::product_changed();
	ga_assert( 1 === count( $GLOBALS['ga_t']['scheduled'] ) && $pending === $GLOBALS['ga_t']['scheduled'][0][0], 'after MAX_WAIT the pending rebuild is kept, not pushed back' );

	ga_reset();
	update_option( GA_OS_Rebuild_Trigger::OPTION, 'yes' );
	update_option( GA_OS_Rebuild_Trigger::LAST_OPTION, array( 'at' => time() - 60, 'result' => 'ok: HTTP 200' ) );
	GA_OS_Rebuild_Trigger::product_changed();
	ga_assert( $GLOBALS['ga_t']['scheduled'][0][0] >= time() + 239, 'MIN_GAP: next rebuild at least 5 minutes after the last one' );

	ga_reset();
	update_option( GA_OS_Rebuild_Trigger::OPTION, 'yes' );
	update_option( GA_OS_Rebuild_Trigger::COUNT_OPTION, array( 'day' => gmdate( 'Y-m-d' ), 'n' => 15 ) );
	$r = GA_OS_Rebuild_Trigger::run();
	ga_assert( 'skipped: daily limit reached' === $r && array() === $GLOBALS['ga_t']['http'], 'daily limit: no request after 15 rebuilds in a day' );
	update_option( GA_OS_Rebuild_Trigger::COUNT_OPTION, array( 'day' => '2000-01-01', 'n' => 99 ) );
	GA_OS_Rebuild_Trigger::run();
	ga_assert( 1 === count( $GLOBALS['ga_t']['http'] ), 'daily count resets on a new day' );
}

echo "# pass {$GLOBALS['ga_t']['pass']} fail {$GLOBALS['ga_t']['fail']}\n";
