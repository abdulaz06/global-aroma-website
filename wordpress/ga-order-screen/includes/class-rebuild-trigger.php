<?php
/**
 * Debounced website rebuild after product changes (brief §7.2). Off by default.
 *
 * @package GA_Order_Screen
 */

defined( 'ABSPATH' ) || exit;

/**
 * Schedules one Action Scheduler job about two minutes after the last product
 * change (debounce), then POSTs to the deploy hook address in the GA_DEPLOY_HOOK_URL
 * constant (wp-config.php). The address is a secret: it is never stored in the
 * database, shown, logged or returned. With the constant unset, nothing is
 * scheduled and no request is made.
 *
 * Limits, because stock changes from customer orders also count as product
 * changes and the host's build quota is finite (500 a month on Cloudflare Pages):
 * - MAX_WAIT: a steady stream of changes cannot postpone the rebuild for ever;
 * - MIN_GAP: at most one rebuild every few minutes;
 * - a daily limit (filter ga_order_screen_rebuild_daily_limit).
 */
final class GA_OS_Rebuild_Trigger {

	const ACTION       = 'ga_order_screen_rebuild';
	const GROUP        = 'ga-order-screen';
	const OPTION       = 'ga_order_screen_rebuild_enabled';
	const LAST_OPTION  = 'ga_order_screen_rebuild_last';
	const FIRST_OPTION = 'ga_order_screen_rebuild_first_change';
	const COUNT_OPTION = 'ga_order_screen_rebuild_count';
	const DELAY        = 120;
	const MAX_WAIT     = 600;
	const MIN_GAP      = 300;
	const DAILY_LIMIT  = 15;

	/** Whether this request already (re)scheduled the job. */
	private static $scheduled_this_request = false;

	/**
	 * Hooks.
	 */
	public static function register_hooks() {
		add_action( self::ACTION, array( __CLASS__, 'run' ) );
		foreach ( array(
			'woocommerce_new_product',
			'woocommerce_update_product',
			'woocommerce_new_product_variation',
			'woocommerce_update_product_variation',
			'woocommerce_delete_product',
			'woocommerce_trash_product',
			'woocommerce_delete_product_variation',
			'woocommerce_trash_product_variation',
			'woocommerce_product_set_stock_status',
			'woocommerce_variation_set_stock_status',
			'created_product_cat',
			'edited_product_cat',
			'delete_product_cat',
		) as $hook ) {
			add_action( $hook, array( __CLASS__, 'product_changed' ), 20, 0 );
		}
		// Trash and untrash through the posts screen.
		add_action( 'trashed_post', array( __CLASS__, 'post_changed' ) );
		add_action( 'untrashed_post', array( __CLASS__, 'post_changed' ) );
	}

	/**
	 * Whether the switch on the settings page is on.
	 *
	 * @return bool
	 */
	public static function is_enabled() {
		return 'yes' === get_option( self::OPTION, 'no' );
	}

	/**
	 * Switches the trigger on or off. Switching off cancels a pending rebuild.
	 *
	 * @param bool $on On.
	 */
	public static function set_enabled( $on ) {
		update_option( self::OPTION, $on ? 'yes' : 'no', false );
		if ( ! $on && function_exists( 'as_unschedule_all_actions' ) ) {
			as_unschedule_all_actions( self::ACTION, array(), self::GROUP );
		}
	}

	/**
	 * Whether a usable deploy hook address is configured (HTTPS only).
	 *
	 * @return bool
	 */
	public static function has_hook_url() {
		return null !== self::hook_url();
	}

	/**
	 * The deploy hook address, or null. Private: never expose it.
	 *
	 * @return string|null
	 */
	private static function hook_url() {
		if ( ! defined( 'GA_DEPLOY_HOOK_URL' ) ) {
			return null;
		}
		$url = constant( 'GA_DEPLOY_HOOK_URL' );
		if ( ! is_string( $url ) || 0 !== strpos( $url, 'https://' ) || ! wp_http_validate_url( $url ) ) {
			return null;
		}
		return $url;
	}

	/**
	 * Next scheduled run (Unix time) or null.
	 *
	 * @return int|null
	 */
	public static function next_run() {
		if ( ! function_exists( 'as_next_scheduled_action' ) ) {
			return null;
		}
		$t = as_next_scheduled_action( self::ACTION, array(), self::GROUP );
		return is_int( $t ) ? $t : null;
	}

	/**
	 * A product post was trashed or restored.
	 *
	 * @param int $post_id Post ID.
	 */
	public static function post_changed( $post_id ) {
		$type = get_post_type( $post_id );
		if ( 'product' === $type || 'product_variation' === $type ) {
			self::product_changed();
		}
	}

	/**
	 * Pushes the rebuild back to DELAY seconds from now (debounce).
	 *
	 * @return bool Whether a job is now scheduled.
	 */
	public static function product_changed() {
		if ( ! self::is_enabled() || ! self::has_hook_url() || ! function_exists( 'as_schedule_single_action' ) ) {
			return false;
		}
		if ( self::$scheduled_this_request ) {
			return true; // A bulk edit in one request schedules once.
		}
		self::$scheduled_this_request = true;
		$now   = time();
		$next  = self::next_run();
		$first = (int) get_option( self::FIRST_OPTION, 0 );
		if ( $next && $first && $now - $first >= self::MAX_WAIT ) {
			return true; // Changes kept arriving: let the pending rebuild run.
		}
		$last = get_option( self::LAST_OPTION );
		$when = max( $now + self::DELAY, ( is_array( $last ) && ! empty( $last['at'] ) ? (int) $last['at'] : 0 ) + self::MIN_GAP );
		as_unschedule_all_actions( self::ACTION, array(), self::GROUP );
		as_schedule_single_action( $when, self::ACTION, array(), self::GROUP, true );
		if ( ! $next || ! $first ) {
			update_option( self::FIRST_OPTION, $now, false );
		}
		return true;
	}

	/**
	 * Resets the per-request guard (tests only).
	 */
	public static function reset_request_state() {
		self::$scheduled_this_request = false;
	}

	/**
	 * The scheduled job: one POST to the deploy hook.
	 *
	 * @return string Result recorded (never contains the address).
	 */
	public static function run() {
		delete_option( self::FIRST_OPTION );
		$url = self::hook_url();
		if ( ! self::is_enabled() || null === $url ) {
			return self::record( 'skipped: not configured' );
		}
		$today = gmdate( 'Y-m-d' );
		$count = get_option( self::COUNT_OPTION );
		$count = is_array( $count ) && isset( $count['day'], $count['n'] ) && $today === $count['day'] ? (int) $count['n'] : 0;
		$limit = (int) apply_filters( 'ga_order_screen_rebuild_daily_limit', self::DAILY_LIMIT );
		if ( $count >= $limit ) {
			return self::record( 'skipped: daily limit reached' );
		}
		update_option(
			self::COUNT_OPTION,
			array(
				'day' => $today,
				'n'   => $count + 1,
			),
			false
		);
		$response = wp_safe_remote_post(
			$url,
			array(
				'timeout'     => 15,
				'redirection' => 0,
				'headers'     => array( 'Content-Type' => 'application/json' ),
				'body'        => '{}',
			)
		);
		if ( is_wp_error( $response ) ) {
			// The error message may contain the address; record the code only.
			return self::record( 'error: ' . sanitize_key( $response->get_error_code() ) );
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		return self::record( ( $code >= 200 && $code < 300 ? 'ok: HTTP ' : 'failed: HTTP ' ) . $code );
	}

	/**
	 * Stores the last result for the settings page.
	 *
	 * @param string $result Result.
	 * @return string
	 */
	private static function record( $result ) {
		update_option(
			self::LAST_OPTION,
			array(
				'at'     => time(),
				'result' => $result,
			),
			false
		);
		return $result;
	}
}
