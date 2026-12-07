<?php
/**
 * REST API, namespace ga-orders/v1 (brief §8.4).
 *
 * @package GA_Order_Screen
 */

defined( 'ABSPATH' ) || exit;

/**
 * Routes for the order screen. Authentication is the WordPress login cookie
 * plus the `wp_rest` nonce (WordPress core treats a cookie request without a
 * valid nonce as logged out). Every route checks a capability.
 */
final class GA_OS_Rest {

	const NS           = 'ga-orders/v1';
	const MAX_PER_PAGE = 50;
	const NOTE_MAX     = 500;

	/** Statuses the list knows how to count and filter (no "wc-" prefix). */
	const LIST_STATUSES = array( 'pending', 'processing', 'on-hold', 'completed', 'cancelled', 'refunded', 'failed' );

	/**
	 * Hooks.
	 */
	public static function register_hooks() {
		add_action( 'rest_api_init', array( __CLASS__, 'register_routes' ) );
	}

	/**
	 * Route table.
	 */
	public static function register_routes() {
		$id_arg = array(
			'id' => array(
				'type'              => 'integer',
				'minimum'           => 1,
				'required'          => true,
				'sanitize_callback' => 'absint',
				'validate_callback' => 'rest_validate_request_arg',
			),
		);

		register_rest_route(
			self::NS,
			'/orders',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( __CLASS__, 'list_orders' ),
				'permission_callback' => array( __CLASS__, 'can_view' ),
				'args'                => array(
					'status'   => array(
						'type'              => 'string',
						'default'           => 'all',
						'sanitize_callback' => 'sanitize_text_field',
						'validate_callback' => array( __CLASS__, 'validate_status_filter' ),
					),
					'search'   => array(
						'type'              => 'string',
						'default'           => '',
						'maxLength'         => 100,
						'sanitize_callback' => 'sanitize_text_field',
						'validate_callback' => 'rest_validate_request_arg',
					),
					'after'    => array(
						'type'              => 'string',
						'format'            => 'date-time',
						'sanitize_callback' => 'sanitize_text_field',
						'validate_callback' => 'rest_validate_request_arg',
					),
					'before'   => array(
						'type'              => 'string',
						'format'            => 'date-time',
						'sanitize_callback' => 'sanitize_text_field',
						'validate_callback' => 'rest_validate_request_arg',
					),
					'page'     => array(
						'type'              => 'integer',
						'default'           => 1,
						'minimum'           => 1,
						'maximum'           => 200,
						'sanitize_callback' => 'absint',
						'validate_callback' => 'rest_validate_request_arg',
					),
					'per_page' => array(
						'type'              => 'integer',
						'default'           => 25,
						'minimum'           => 1,
						'maximum'           => self::MAX_PER_PAGE,
						'sanitize_callback' => 'absint',
						'validate_callback' => 'rest_validate_request_arg',
					),
					'order'    => array(
						'type'    => 'string',
						'default' => 'desc',
						'enum'    => array( 'asc', 'desc' ),
					),
				),
			)
		);

		register_rest_route(
			self::NS,
			'/orders/changes',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( __CLASS__, 'changes' ),
				'permission_callback' => array( __CLASS__, 'can_view' ),
				'args'                => array(
					'since' => array(
						'type'              => 'string',
						'format'            => 'date-time',
						'required'          => true,
						'sanitize_callback' => 'sanitize_text_field',
						'validate_callback' => 'rest_validate_request_arg',
					),
				),
			)
		);

		register_rest_route(
			self::NS,
			'/orders/(?P<id>\d+)',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( __CLASS__, 'get_order' ),
				'permission_callback' => array( __CLASS__, 'can_view' ),
				'args'                => $id_arg,
			)
		);

		register_rest_route(
			self::NS,
			'/orders/(?P<id>\d+)/status',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( __CLASS__, 'update_status' ),
				'permission_callback' => array( __CLASS__, 'can_update' ),
				'args'                => array_merge(
					$id_arg,
					array(
						'status'   => array(
							'type'              => 'string',
							'required'          => true,
							'sanitize_callback' => 'sanitize_key',
							'validate_callback' => 'rest_validate_request_arg',
						),
						'expected' => array(
							'description'       => 'The status the screen showed; a mismatch returns 409 so two staff users cannot overwrite each other.',
							'type'              => 'string',
							'required'          => true,
							'sanitize_callback' => 'sanitize_key',
							'validate_callback' => 'rest_validate_request_arg',
						),
						'note'     => array(
							'type'              => 'string',
							'default'           => '',
							'maxLength'         => self::NOTE_MAX,
							'sanitize_callback' => 'sanitize_textarea_field',
							'validate_callback' => 'rest_validate_request_arg',
						),
					)
				),
			)
		);
	}

	/**
	 * Permission: view.
	 *
	 * @return true|WP_Error
	 */
	public static function can_view() {
		return current_user_can( GA_OS_Roles::CAP_VIEW ) ? true : self::forbidden();
	}

	/**
	 * Permission: update status (also requires view).
	 *
	 * @return true|WP_Error
	 */
	public static function can_update() {
		return current_user_can( GA_OS_Roles::CAP_VIEW ) && current_user_can( GA_OS_Roles::CAP_UPDATE ) ? true : self::forbidden();
	}

	/**
	 * 401 when logged out, 403 when logged in without the capability.
	 *
	 * @return WP_Error
	 */
	private static function forbidden() {
		return new WP_Error(
			'ga_orders_forbidden',
			__( 'You do not have access to the order screen.', 'ga-order-screen' ),
			array( 'status' => rest_authorization_required_code() )
		);
	}

	/**
	 * Accepts "all", "attention" or a comma list of known statuses.
	 *
	 * @param string $value Raw value.
	 * @return bool
	 */
	public static function validate_status_filter( $value ) {
		return null !== self::status_filter( (string) $value );
	}

	/**
	 * Status filter → list of "wc-" statuses, or null when invalid.
	 *
	 * @param string $value Filter.
	 * @return string[]|null
	 */
	private static function status_filter( $value ) {
		$value = strtolower( trim( $value ) );
		if ( '' === $value || 'all' === $value ) {
			return array_keys( wc_get_order_statuses() );
		}
		if ( 'attention' === $value ) {
			return array( 'wc-processing', 'wc-on-hold', 'wc-pending' );
		}
		$known = array_keys( wc_get_order_statuses() );
		$out   = array();
		foreach ( explode( ',', $value ) as $s ) {
			$s = 'wc-' . sanitize_key( preg_replace( '/^wc-/', '', trim( $s ) ) );
			if ( ! in_array( $s, $known, true ) ) {
				return null;
			}
			$out[] = $s;
		}
		return $out;
	}

	/**
	 * ISO 8601 → Unix time, or null.
	 *
	 * @param mixed $iso Date string.
	 * @return int|null
	 */
	private static function ts( $iso ) {
		if ( ! is_string( $iso ) || '' === $iso ) {
			return null;
		}
		$t = strtotime( $iso );
		return false === $t ? null : $t;
	}

	/**
	 * GET /orders
	 *
	 * @param WP_REST_Request $req Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function list_orders( WP_REST_Request $req ) {
		$per_page = min( self::MAX_PER_PAGE, max( 1, (int) $req['per_page'] ) );
		$args     = array(
			'type'     => 'shop_order',
			'status'   => self::status_filter( (string) $req['status'] ),
			'limit'    => $per_page,
			'page'     => max( 1, (int) $req['page'] ),
			'paginate' => true,
			'orderby'  => 'date',
			'order'    => 'asc' === $req['order'] ? 'ASC' : 'DESC',
		);
		$after    = self::ts( $req['after'] );
		$before   = self::ts( $req['before'] );
		if ( null !== $after && null !== $before ) {
			$args['date_created'] = $after . '...' . $before;
		} elseif ( null !== $after ) {
			$args['date_created'] = '>=' . $after;
		} elseif ( null !== $before ) {
			$args['date_created'] = '<=' . $before;
		}

		$search = trim( (string) $req['search'] );
		if ( '' !== $search ) {
			$ids = self::search_ids( $search );
			if ( ! $ids ) {
				return self::list_response( array(), 0, 0, $req );
			}
			$args['post__in'] = $ids;
		}

		$result = wc_get_orders( $args );
		$orders = array();
		foreach ( $result->orders as $order ) {
			if ( $order instanceof WC_Order ) {
				$orders[] = GA_OS_Order_Mapper::summary( $order );
			}
		}
		return self::list_response( $orders, (int) $result->total, (int) $result->max_num_pages, $req );
	}

	/**
	 * Order IDs matching a search: order number, name, email, phone, address, product name.
	 * Uses WooCommerce's own search so it works on HPOS and legacy storage.
	 *
	 * @param string $term Search term.
	 * @return int[]
	 */
	private static function search_ids( $term ) {
		$term = ltrim( $term, '#' );
		$ids  = array_map( 'intval', (array) wc_order_search( $term ) );
		if ( ctype_digit( $term ) ) {
			$ids[] = (int) $term;
		}
		/**
		 * Filters the order IDs found for a search on the order screen (e.g. for a
		 * sequential order number plugin).
		 *
		 * @param int[]  $ids  Order IDs.
		 * @param string $term Search term.
		 */
		$ids = (array) apply_filters( 'ga_order_screen_search_ids', $ids, $term );
		return array_values( array_unique( array_filter( array_map( 'intval', $ids ) ) ) );
	}

	/**
	 * List payload with counts for the status tabs.
	 *
	 * @param array<int, array<string, mixed>> $orders Orders.
	 * @param int                              $total  Total matches.
	 * @param int                              $pages  Pages.
	 * @param WP_REST_Request                  $req    Request.
	 * @return WP_REST_Response
	 */
	private static function list_response( $orders, $total, $pages, $req ) {
		$counts = array();
		foreach ( self::LIST_STATUSES as $s ) {
			$counts[ $s ] = (int) wc_orders_count( $s );
		}
		$res = rest_ensure_response(
			array(
				'orders'     => $orders,
				'total'      => $total,
				'pages'      => $pages,
				'page'       => (int) $req['page'],
				'counts'     => $counts,
				'serverTime' => gmdate( 'c' ),
			)
		);
		$res->header( 'X-WP-Total', (string) $total );
		$res->header( 'X-WP-TotalPages', (string) $pages );
		return $res;
	}

	/**
	 * GET /orders/changes?since=
	 *
	 * @param WP_REST_Request $req Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function changes( WP_REST_Request $req ) {
		$since = self::ts( $req['since'] );
		if ( null === $since ) {
			return new WP_Error( 'ga_orders_bad_since', __( 'Invalid "since" time.', 'ga-order-screen' ), array( 'status' => 400 ) );
		}
		// Never look back more than 7 days: a stale tab reloads the list instead.
		$since  = max( $since, time() - 7 * DAY_IN_SECONDS );
		$now    = time();
		$orders = wc_get_orders(
			array(
				'type'          => 'shop_order',
				'status'        => array_keys( wc_get_order_statuses() ),
				'date_modified' => '>' . $since,
				'limit'         => self::MAX_PER_PAGE,
				'orderby'       => 'modified',
				'order'         => 'DESC',
			)
		);
		$out    = array();
		$new    = array();
		foreach ( $orders as $order ) {
			if ( ! $order instanceof WC_Order ) {
				continue;
			}
			$s     = GA_OS_Order_Mapper::summary( $order );
			$out[] = $s;
			$c     = $order->get_date_created();
			if ( $c && $c->getTimestamp() > $since ) {
				$new[] = $s['id'];
			}
		}
		return rest_ensure_response(
			array(
				'orders'     => $out,
				'newIds'     => $new,
				'truncated'  => count( $out ) >= self::MAX_PER_PAGE,
				'serverTime' => gmdate( 'c', $now ),
			)
		);
	}

	/**
	 * Loads a real order (never a refund or another order type).
	 *
	 * @param int $id Order ID.
	 * @return WC_Order|WP_Error
	 */
	private static function load( $id ) {
		$order = wc_get_order( (int) $id );
		if ( ! $order instanceof WC_Order || 'shop_order' !== $order->get_type() || in_array( $order->get_status(), array( 'trash', 'checkout-draft' ), true ) ) {
			return new WP_Error( 'ga_orders_not_found', __( 'Order not found.', 'ga-order-screen' ), array( 'status' => 404 ) );
		}
		return $order;
	}

	/**
	 * GET /orders/{id}
	 *
	 * @param WP_REST_Request $req Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function get_order( WP_REST_Request $req ) {
		$order = self::load( $req['id'] );
		if ( is_wp_error( $order ) ) {
			return $order;
		}
		return rest_ensure_response( GA_OS_Order_Mapper::detail( $order ) );
	}

	/**
	 * POST /orders/{id}/status  { status, expected, note? }
	 *
	 * @param WP_REST_Request $req Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function update_status( WP_REST_Request $req ) {
		$id = (int) $req['id'];
		// One change per order at a time: add_option() fails if another request holds the lock.
		$lock = 'ga_os_lock_' . $id;
		if ( ! add_option( $lock, time(), '', false ) ) {
			if ( (int) get_option( $lock ) < time() - 30 ) {
				delete_option( $lock ); // A crashed request must not block the order for ever.
			}
			return new WP_Error( 'ga_orders_busy', __( 'Someone else is changing this order right now. Try again in a moment.', 'ga-order-screen' ), array( 'status' => 409 ) );
		}
		try {
			return self::apply_status_change( $id, $req );
		} finally {
			delete_option( $lock );
		}
	}

	/**
	 * The status change itself, under the per-order lock.
	 *
	 * @param int             $id  Order ID.
	 * @param WP_REST_Request $req Request.
	 * @return WP_REST_Response|WP_Error
	 */
	private static function apply_status_change( $id, WP_REST_Request $req ) {
		// Read fresh, not from a cached copy, now that the lock is held.
		wp_cache_delete( $id, 'orders' );
		wp_cache_delete( 'order-' . $id, 'orders' );
		$order = self::load( $id );
		if ( is_wp_error( $order ) ) {
			return $order;
		}
		$to       = preg_replace( '/^wc-/', '', (string) $req['status'] );
		$from     = (string) $order->get_status();
		$expected = preg_replace( '/^wc-/', '', (string) $req['expected'] );

		if ( $expected !== $from ) {
			return new WP_Error(
				'ga_orders_conflict',
				__( 'This order was changed by someone else. The latest version is shown.', 'ga-order-screen' ),
				array(
					'status' => 409,
					'order'  => GA_OS_Order_Mapper::detail( $order ),
				)
			);
		}
		if ( ! GA_OS_Transitions::is_allowed( $from, $to ) ) {
			return new WP_Error(
				'ga_orders_transition_not_allowed',
				__( 'This status change is not available on the order screen. An administrator can make it in WooCommerce.', 'ga-order-screen' ),
				array( 'status' => 403 )
			);
		}
		$note = trim( (string) $req['note'] );
		// Moving an unpaid order to a paid status (e.g. on-hold → processing for a bank
		// transfer) tells WooCommerce the payment arrived. Ask the staff user to say so.
		if ( GA_OS_Order_Mapper::marks_paid( $order, $to ) && '' === $note ) {
			return new WP_Error(
				'ga_orders_note_required',
				__( 'This order has no recorded payment. Add a note saying how the payment was confirmed.', 'ga-order-screen' ),
				array( 'status' => 400 )
			);
		}

		$user = wp_get_current_user();
		/* translators: %s: the staff user's display name. */
		$message = sprintf( __( 'Status changed by %s via the order screen.', 'ga-order-screen' ), $user->display_name );

		$order->update_meta_data( '_ga_status_changed_by', (int) $user->ID );
		$order->update_meta_data( '_ga_status_changed_at', time() );
		// update_status() saves the order, adds the note and fires WooCommerce's normal status emails.
		$ok    = $order->update_status( $to, $message, true );
		$fresh = wc_get_order( $order->get_id() );
		if ( ! $ok || ! $fresh instanceof WC_Order || $fresh->get_status() !== $to ) {
			return new WP_Error(
				'ga_orders_update_failed',
				__( 'WooCommerce could not change the status. Nothing was changed; ask an administrator to check the order.', 'ga-order-screen' ),
				array( 'status' => 500 )
			);
		}

		if ( '' !== $note ) {
			/* translators: 1: staff user's display name, 2: their note. */
			$note_id = $fresh->add_order_note( sprintf( __( 'Note from %1$s: %2$s', 'ga-order-screen' ), $user->display_name, mb_substr( $note, 0, self::NOTE_MAX ) ), 0, true );
			if ( $note_id ) {
				add_comment_meta( (int) $note_id, GA_OS_Order_Mapper::NOTE_META, (int) $user->ID, true );
			}
		}
		return rest_ensure_response( GA_OS_Order_Mapper::detail( $fresh ) );
	}
}
