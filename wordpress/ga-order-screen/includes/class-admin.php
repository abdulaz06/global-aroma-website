<?php
/**
 * Admin page (the order screen) and the settings page.
 *
 * @package GA_Order_Screen
 */

defined( 'ABSPATH' ) || exit;

/**
 * Menu, assets and settings.
 */
final class GA_OS_Admin {

	const SLUG          = 'ga-order-screen';
	const SETTINGS_SLUG = 'ga-order-screen-settings';
	const HANDLE        = 'ga-order-screen';

	/**
	 * Hooks.
	 */
	public static function register_hooks() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
		add_action( 'admin_post_ga_os_save_settings', array( __CLASS__, 'save_settings' ) );
	}

	/**
	 * Top-level "Order screen" for anyone with ga_view_orders; settings for store managers.
	 */
	public static function menu() {
		add_menu_page(
			__( 'Order screen', 'ga-order-screen' ),
			__( 'Order screen', 'ga-order-screen' ),
			GA_OS_Roles::CAP_VIEW,
			self::SLUG,
			array( __CLASS__, 'render_screen' ),
			'dashicons-clipboard',
			3
		);
		add_submenu_page(
			self::SLUG,
			__( 'Order screen', 'ga-order-screen' ),
			__( 'Orders', 'ga-order-screen' ),
			GA_OS_Roles::CAP_VIEW,
			self::SLUG,
			array( __CLASS__, 'render_screen' )
		);
		add_submenu_page(
			self::SLUG,
			__( 'Order screen settings', 'ga-order-screen' ),
			__( 'Settings', 'ga-order-screen' ),
			'manage_woocommerce',
			self::SETTINGS_SLUG,
			array( __CLASS__, 'render_settings' )
		);
	}

	/**
	 * Scripts and styles, on the order screen only.
	 *
	 * @param string $hook Admin page hook.
	 */
	public static function enqueue( $hook ) {
		if ( 'toplevel_page_' . self::SLUG !== $hook ) {
			return;
		}
		$js  = GA_OS_DIR . 'assets/order-screen.js';
		$css = GA_OS_DIR . 'assets/order-screen.css';
		if ( ! file_exists( $js ) ) {
			return;
		}
		wp_enqueue_style( self::HANDLE, GA_OS_URL . 'assets/order-screen.css', array(), (string) filemtime( $css ) );
		wp_enqueue_script( self::HANDLE, GA_OS_URL . 'assets/order-screen.js', array(), (string) filemtime( $js ), true );
		$user   = wp_get_current_user();
		$config = array(
			'root'        => esc_url_raw( rest_url( GA_OS_Rest::NS . '/' ) ),
			'nonce'       => wp_create_nonce( 'wp_rest' ),
			'user'        => $user->display_name,
			'canUpdate'   => current_user_can( GA_OS_Roles::CAP_UPDATE ),
			'isAdmin'     => current_user_can( 'manage_woocommerce' ),
			'wcOrderUrl'  => current_user_can( 'edit_shop_orders' ) ? self::wc_order_url_template() : '',
			'timezone'    => wp_timezone_string(),
			'pollSeconds' => (int) apply_filters( 'ga_order_screen_poll_seconds', 60 ),
			'storeName'   => get_bloginfo( 'name' ),
			'version'     => GA_OS_VERSION,
		);
		// Typed JSON (wp_localize_script would turn booleans and numbers into strings).
		wp_add_inline_script( self::HANDLE, 'window.gaOrderScreen = ' . wp_json_encode( $config, JSON_HEX_TAG | JSON_HEX_AMP ) . ';', 'before' );
	}

	/**
	 * Link to the full WooCommerce order editor, for administrators and shop managers.
	 *
	 * @return string URL with "{id}" as a placeholder.
	 */
	private static function wc_order_url_template() {
		$hpos = class_exists( '\Automattic\WooCommerce\Utilities\OrderUtil' ) && \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled();
		return $hpos
			? admin_url( 'admin.php?page=wc-orders&action=edit&id={id}' )
			: admin_url( 'post.php?post={id}&action=edit' );
	}

	/**
	 * The app mounts here. Text in the noscript fallback only.
	 */
	public static function render_screen() {
		if ( ! current_user_can( GA_OS_Roles::CAP_VIEW ) ) {
			wp_die( esc_html__( 'You do not have access to the order screen.', 'ga-order-screen' ), 403 );
		}
		echo '<div class="wrap ga-os-wrap"><h1 class="screen-reader-text">' . esc_html__( 'Order screen', 'ga-order-screen' ) . '</h1>';
		if ( ! file_exists( GA_OS_DIR . 'assets/order-screen.js' ) ) {
			echo '<div class="notice notice-error"><p>' . esc_html__( 'The order screen files are missing. Reinstall the plugin from its release zip.', 'ga-order-screen' ) . '</p></div></div>';
			return;
		}
		echo '<div id="ga-order-screen-root"><p>' . esc_html__( 'Loading orders…', 'ga-order-screen' ) . '</p></div>';
		echo '<noscript><p>' . esc_html__( 'The order screen needs JavaScript.', 'ga-order-screen' ) . '</p></noscript></div>';
	}

	/**
	 * Settings: allowlist and rebuild trigger.
	 */
	public static function render_settings() {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( esc_html__( 'You do not have access to these settings.', 'ga-order-screen' ), 403 );
		}
		$enabled   = get_option( GA_OS_Transitions::OPTION, null );
		$allowed   = GA_OS_Transitions::allowed();
		$rebuild   = GA_OS_Rebuild_Trigger::is_enabled();
		$has_hook  = GA_OS_Rebuild_Trigger::has_hook_url();
		$last      = get_option( GA_OS_Rebuild_Trigger::LAST_OPTION );
		$next      = GA_OS_Rebuild_Trigger::next_run();
		$filtered  = has_filter( 'ga_order_screen_allowed_transitions' );
		$saved_msg = isset( $_GET['updated'] ) ? sanitize_key( wp_unslash( $_GET['updated'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- display only.
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Order screen settings', 'ga-order-screen' ); ?></h1>
			<?php if ( '1' === $saved_msg ) : ?>
				<div class="notice notice-success is-dismissible"><p><?php esc_html_e( 'Settings saved.', 'ga-order-screen' ); ?></p></div>
			<?php endif; ?>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="ga_os_save_settings" />
				<?php wp_nonce_field( 'ga_os_save_settings' ); ?>

				<h2><?php esc_html_e( 'Status changes staff users may make', 'ga-order-screen' ); ?></h2>
				<p><?php esc_html_e( 'Refunds, cancellations, deleting orders and editing items or amounts are never available on the order screen. Administrators make those in WooCommerce.', 'ga-order-screen' ); ?></p>
				<?php if ( $filtered ) : ?>
					<p><em><?php esc_html_e( 'A code filter (ga_order_screen_allowed_transitions) also changes this list.', 'ga-order-screen' ); ?></em></p>
				<?php endif; ?>
				<fieldset>
					<?php
					foreach ( GA_OS_Transitions::catalogue() as $key => $t ) :
						$checked = is_array( $enabled ) ? in_array( $key, $enabled, true ) : $t[2];
						?>
						<label style="display:block;margin:.4em 0">
							<input type="checkbox" name="transitions[]" value="<?php echo esc_attr( $key ); ?>" <?php checked( $checked ); ?> />
							<?php echo esc_html( wc_get_order_status_name( $t[0] ) . ' → ' . wc_get_order_status_name( $t[1] ) ); ?>
						</label>
					<?php endforeach; ?>
				</fieldset>
				<p class="description">
					<?php
					$parts = array();
					foreach ( $allowed as $from => $tos ) {
						foreach ( $tos as $to ) {
							$parts[] = wc_get_order_status_name( $from ) . ' → ' . wc_get_order_status_name( $to );
						}
					}
					/* translators: %s: list of allowed status changes. */
					echo esc_html( sprintf( __( 'In effect now: %s', 'ga-order-screen' ), $parts ? implode( '; ', $parts ) : __( 'none', 'ga-order-screen' ) ) );
					?>
				</p>

				<h2><?php esc_html_e( 'Website rebuild after product changes', 'ga-order-screen' ); ?></h2>
				<p><?php esc_html_e( 'When switched on, the website is rebuilt about two minutes after the last product change, so prices and stock on the website follow the store. Many changes in a row cause one rebuild.', 'ga-order-screen' ); ?></p>
				<label>
					<input type="checkbox" name="rebuild" value="1" <?php checked( $rebuild ); ?> <?php disabled( ! $has_hook ); ?> />
					<?php esc_html_e( 'Rebuild the website after product changes', 'ga-order-screen' ); ?>
				</label>
				<?php if ( ! $has_hook ) : ?>
					<p class="description"><?php esc_html_e( 'Not available yet: the deploy hook address is not configured. Add the GA_DEPLOY_HOOK_URL constant to wp-config.php (see the plugin README). The address is a secret and is never shown here.', 'ga-order-screen' ); ?></p>
				<?php else : ?>
					<p class="description"><?php esc_html_e( 'Deploy hook address: configured in wp-config.php.', 'ga-order-screen' ); ?></p>
				<?php endif; ?>
				<?php if ( $next ) : ?>
					<p class="description">
						<?php
						/* translators: %s: date and time. */
						echo esc_html( sprintf( __( 'Next rebuild scheduled for %s.', 'ga-order-screen' ), wp_date( 'j M Y, H:i', $next ) ) );
						?>
					</p>
				<?php endif; ?>
				<?php if ( is_array( $last ) && ! empty( $last['at'] ) ) : ?>
					<p class="description">
						<?php
						/* translators: 1: date and time, 2: result. */
						echo esc_html( sprintf( __( 'Last rebuild request: %1$s (%2$s).', 'ga-order-screen' ), wp_date( 'j M Y, H:i', (int) $last['at'] ), (string) $last['result'] ) );
						?>
					</p>
				<?php endif; ?>

				<?php submit_button( __( 'Save settings', 'ga-order-screen' ) ); ?>
			</form>
		</div>
		<?php
	}

	/**
	 * Saves the settings form.
	 */
	public static function save_settings() {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( esc_html__( 'You do not have access to these settings.', 'ga-order-screen' ), 403 );
		}
		check_admin_referer( 'ga_os_save_settings' );
		$keys  = isset( $_POST['transitions'] ) && is_array( $_POST['transitions'] ) ? array_map( 'sanitize_text_field', wp_unslash( $_POST['transitions'] ) ) : array();
		$valid = array_values( array_intersect( array_keys( GA_OS_Transitions::catalogue() ), $keys ) );
		update_option( GA_OS_Transitions::OPTION, $valid, false );
		GA_OS_Rebuild_Trigger::set_enabled( ! empty( $_POST['rebuild'] ) && GA_OS_Rebuild_Trigger::has_hook_url() );
		wp_safe_redirect( add_query_arg( 'updated', '1', admin_url( 'admin.php?page=' . self::SETTINGS_SLUG ) ) );
		exit;
	}
}
