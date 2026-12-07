<?php
/**
 * Uninstall: removes the role, the capabilities and the plugin's own settings.
 * Orders, order notes and order meta are never touched.
 *
 * @package GA_Order_Screen
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

require_once __DIR__ . '/includes/class-roles.php';

GA_OS_Roles::uninstall();

delete_option( 'ga_order_screen_transitions' );
delete_option( 'ga_order_screen_rebuild_enabled' );
delete_option( 'ga_order_screen_rebuild_last' );
delete_option( 'ga_order_screen_rebuild_first_change' );
delete_option( 'ga_order_screen_rebuild_count' );

if ( function_exists( 'as_unschedule_all_actions' ) ) {
	as_unschedule_all_actions( 'ga_order_screen_rebuild', array(), 'ga-order-screen' );
}
