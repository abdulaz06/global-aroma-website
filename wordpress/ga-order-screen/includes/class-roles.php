<?php
/**
 * Capabilities and the "Staff user" role (brief §8.3).
 *
 * @package GA_Order_Screen
 */

defined( 'ABSPATH' ) || exit;

/**
 * Roles and capabilities.
 */
final class GA_OS_Roles {

	const CAP_VIEW   = 'ga_view_orders';
	const CAP_UPDATE = 'ga_update_order_status';
	const ROLE       = 'ga_order_staff';
	const VERSION    = '1';
	const OPTION     = 'ga_order_screen_roles_version';

	/** Roles that also receive both capabilities. */
	const GRANTED_ROLES = array( 'administrator', 'shop_manager' );

	/**
	 * Creates the role and grants the capabilities. Idempotent, and keeps any
	 * capabilities an administrator added to the Staff user role.
	 */
	public static function install() {
		$role = get_role( self::ROLE );
		if ( ! $role ) {
			add_role(
				self::ROLE,
				/* translators: Client-facing name of the order staff role. */
				__( 'Staff user', 'ga-order-screen' ),
				array(
					'read'           => true,
					self::CAP_VIEW   => true,
					self::CAP_UPDATE => true,
				)
			);
		} else {
			$role->add_cap( 'read' );
			$role->add_cap( self::CAP_VIEW );
			$role->add_cap( self::CAP_UPDATE );
		}
		foreach ( self::GRANTED_ROLES as $name ) {
			$granted = get_role( $name );
			if ( $granted ) {
				$granted->add_cap( self::CAP_VIEW );
				$granted->add_cap( self::CAP_UPDATE );
			}
		}
		update_option( self::OPTION, self::VERSION, true );
	}

	/**
	 * Re-installs only when the plugin's role version changes, so capabilities an
	 * administrator removed later stay removed. Autoloaded option: no extra query.
	 */
	public static function maybe_upgrade() {
		if ( get_option( self::OPTION ) !== self::VERSION ) {
			self::install();
		}
	}

	/**
	 * Removes the role and capabilities. Never touches orders or notes.
	 */
	public static function uninstall() {
		foreach ( get_users(
			array(
				'role'   => self::ROLE,
				'fields' => 'ID',
			)
		) as $user_id ) {
			$user = new WP_User( (int) $user_id );
			$user->remove_role( self::ROLE );
			if ( empty( $user->roles ) ) {
				$user->add_role( 'subscriber' );
			}
		}
		remove_role( self::ROLE );
		foreach ( wp_roles()->role_objects as $role ) {
			$role->remove_cap( self::CAP_VIEW );
			$role->remove_cap( self::CAP_UPDATE );
		}
		delete_option( self::OPTION );
	}

	/**
	 * Whether the current user is a staff user (the screen is their only admin page).
	 *
	 * @param WP_User|null $user User, or the current user.
	 * @return bool
	 */
	public static function is_staff_only( $user = null ) {
		$user = $user ? $user : wp_get_current_user();
		return $user && $user->exists() && user_can( $user, self::CAP_VIEW ) && ! user_can( $user, 'edit_posts' ) && ! user_can( $user, 'manage_woocommerce' );
	}

	/**
	 * Keeps staff users on the order screen: WooCommerce would otherwise send
	 * them to My Account, and WordPress would show the Dashboard.
	 */
	public static function register_hooks() {
		add_filter(
			'woocommerce_prevent_admin_access',
			static function ( $prevent ) {
				return current_user_can( self::CAP_VIEW ) ? false : $prevent;
			}
		);
		// Staff users sign in with their password only; no API keys (Application Passwords).
		add_filter(
			'wp_is_application_passwords_available_for_user',
			static function ( $available, $user ) {
				return $user instanceof WP_User && self::is_staff_only( $user ) ? false : $available;
			},
			10,
			2
		);
		add_filter(
			'login_redirect',
			static function ( $redirect_to, $requested, $user ) {
				if ( $user instanceof WP_User && self::is_staff_only( $user ) ) {
					return admin_url( 'admin.php?page=' . GA_OS_Admin::SLUG );
				}
				return $redirect_to;
			},
			10,
			3
		);
		add_action(
			'admin_menu',
			static function () {
				if ( self::is_staff_only() ) {
					remove_menu_page( 'index.php' );
				}
			},
			999
		);
		add_action(
			'load-index.php',
			static function () {
				if ( self::is_staff_only() ) {
					wp_safe_redirect( admin_url( 'admin.php?page=' . GA_OS_Admin::SLUG ) );
					exit;
				}
			}
		);
	}
}
