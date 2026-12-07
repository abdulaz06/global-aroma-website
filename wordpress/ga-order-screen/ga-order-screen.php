<?php
/**
 * Plugin Name:       Global Aroma Order Screen
 * Description:       A simple order screen for Global Aroma staff users: see new orders quickly, find any order and update an agreed set of statuses. Every change is recorded with the staff user's name.
 * Version:           0.1.0
 * Requires at least: 6.4
 * Requires PHP:      7.4
 * Requires Plugins:  woocommerce
 * Author:            Abdul Azeem Asharaf Ali
 * License:           GPL-2.0-or-later
 * Text Domain:       ga-order-screen
 * WC requires at least: 8.2
 *
 * @package GA_Order_Screen
 */

defined( 'ABSPATH' ) || exit;

define( 'GA_OS_VERSION', '0.1.0' );
define( 'GA_OS_FILE', __FILE__ );
define( 'GA_OS_DIR', plugin_dir_path( __FILE__ ) );
define( 'GA_OS_URL', plugin_dir_url( __FILE__ ) );

require_once GA_OS_DIR . 'includes/class-roles.php';
require_once GA_OS_DIR . 'includes/class-transitions.php';
require_once GA_OS_DIR . 'includes/class-order-mapper.php';
require_once GA_OS_DIR . 'includes/class-rest.php';
require_once GA_OS_DIR . 'includes/class-admin.php';
require_once GA_OS_DIR . 'includes/class-rebuild-trigger.php';

// HPOS (custom order tables) compatibility: the plugin uses WooCommerce CRUD only.
add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', GA_OS_FILE, true );
		}
	}
);

register_activation_hook( __FILE__, array( 'GA_OS_Roles', 'install' ) );

add_action( 'init', array( 'GA_OS_Roles', 'maybe_upgrade' ) );
// WooCommerce creates shop_manager on its own install; grant the capabilities then too.
add_action( 'woocommerce_installed', array( 'GA_OS_Roles', 'install' ) );

add_action(
	'plugins_loaded',
	static function () {
		if ( ! class_exists( 'WooCommerce' ) ) {
			add_action(
				'admin_notices',
				static function () {
					if ( current_user_can( 'activate_plugins' ) ) {
						echo '<div class="notice notice-error"><p>' . esc_html__( 'Global Aroma Order Screen needs WooCommerce to be active.', 'ga-order-screen' ) . '</p></div>';
					}
				}
			);
			return;
		}
		GA_OS_Roles::register_hooks();
		GA_OS_Rest::register_hooks();
		GA_OS_Admin::register_hooks();
		GA_OS_Rebuild_Trigger::register_hooks();
	}
);
