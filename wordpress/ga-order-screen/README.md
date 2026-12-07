# Global Aroma Order Screen

A WordPress plugin for the Global Aroma store (WooCommerce). It gives staff users one simple screen to:

- see new orders quickly;
- find any order;
- change an agreed set of order statuses.

Every change is recorded with the staff user's name.

It runs inside the store's own WordPress admin. There is no new hosting and there are no API keys, and customer data never leaves the store's server.

Specification: brief §8 (`docs/18-implementation-brief.md`).

| | |
|---|---|
| Requires | WordPress 6.4+, WooCommerce 8.2+, PHP 7.4+ |
| Order storage | Works with HPOS (custom order tables) and legacy storage. It uses WooCommerce CRUD functions only, with no SQL. |
| Tested locally | WordPress 7.1.5 and WooCommerce 11.3.1 on PHP 8.3, in WordPress Playground with synthetic data, with HPOS on and off. PHP syntax is also checked on 7.4. |
| Not yet tested | On the store's staging copy. See the test plan below. |

## What staff users see

The page is **Order screen** in the WordPress admin menu. When a staff user signs in, it opens directly; it is the only admin page they can open.

- **Order list.** Status tabs with counts, search (order number, name, email, phone, product), a date range, and 25 orders per page. Phones get a card layout.
- **Order detail.** Shows:
  - customer contact and delivery address;
  - items with variation, SKU, quantity and prices;
  - subtotal, shipping, VAT and total;
  - payment method and transaction reference;
  - the customer's note;
  - the history built from the order notes.
- **Status buttons.** Only the allowed changes are shown (see "Allowed status changes" below). There is a confirmation step and an optional note.
- **Alerts while the screen is open.**
  - The screen checks for new or changed orders every 60 seconds. It pauses while the browser tab is hidden and catches up when the tab comes back.
  - A new order shows a notification, raises the "New" counter, and adds the count to the browser tab title.
  - A short sound is available but **off by default**; the choice is remembered on that device.
  - Desktop alerts work only after the staff user clicks "Allow desktop alerts".
  - When the screen is closed, alerts come from WooCommerce's "New order" email and the WooCommerce mobile app, not from this plugin.

## Allowed status changes

| From | To | Default |
|---|---|---|
| Processing | Completed | On |
| Processing | On hold | On |
| On hold | Processing | On |
| Pending payment | On hold | Off |

- An administrator can switch these on or off under **Order screen → Settings**.
- **Never available:**
  - Refunded, Cancelled, Failed, Trash or Draft as a target status;
  - deleting orders;
  - editing items or amounts.

  Administrators make those changes in WooCommerce as usual. This holds even if code adds them through the `ga_order_screen_allowed_transitions` filter.
- TODO(Q5): Global Aroma confirms the list at kick-off.

**On hold → Processing on an unpaid order.** For bank transfer or cash payments, "On hold" usually means "awaiting payment". Moving such an order to Processing tells WooCommerce it is paid: WooCommerce records a payment date, reduces stock and emails the customer. When no payment is recorded, the screen therefore:
- shows a warning;
- **requires a note** saying how the payment was confirmed (the server refuses the change without one).

Global Aroma should decide at kick-off whether staff users may make this change at all (Q5).

**Recording each change:**
- The plugin uses WooCommerce's own `update_status()`. WooCommerce therefore adds the order note "Status changed by *name* via the order screen." and sends its normal status emails. For example, the customer receives "Order complete".
- The plugin also saves `_ga_status_changed_by` (user ID) and `_ga_status_changed_at` (time) on the order.

**Two staff users on one order:**
- Every change states the status the screen showed (`expected`, required). If someone else changed the order after the screen loaded it, the change is refused (HTTP 409).
- The latest version of the order is then shown, so nobody overwrites another person's change.
- A short per-order lock stops two changes submitted at the same moment from both going through.
- If WooCommerce cannot apply the change, the screen says so (HTTP 500), and no note is added.

## Roles and access

| Who | Order screen | Change status | Settings | Rest of WooCommerce admin |
|---|---|---|---|---|
| **Staff user** (role `ga_order_staff`, created by the plugin) | Yes | Allowed changes only | No | No |
| Shop manager | Yes | Allowed changes only | Yes | Yes (built-in role) |
| Administrator | Yes | Allowed changes only | Yes | Yes |
| Customer, subscriber, signed-out visitors | No (HTTP 403 / 401) | No | No | No |

- The capabilities are `ga_view_orders` and `ga_update_order_status`.
- **Staff user or Shop manager?** The built-in Shop manager role can see and change everything in WooCommerce: products, prices, refunds, settings and customers. The Staff user role can see orders only and make only the allowed status changes.
- We recommend the Staff user role for day-to-day order handling. Decide at kick-off (TODO(Q5), onboarding C8).
- Staff users can open wp-admin (needed for the screen), but only pages that ask for no more than the basic `read` capability: the order screen and their own profile. Application Passwords (API keys) are switched off for them.
- Administrators can remove a capability from a role with a role editor; the plugin does not add it back (it re-grants only when its role version changes on an update).
- **Order history shown to staff users:**
  - notes sent to the customer;
  - notes written by a person, and the notes staff users add on this screen;
  - WooCommerce's "Order status changed from …" notes, including the attribution "Status changed by … via the order screen."

  Other system notes, such as payment gateway details or fraud checks, are not shown. On a store whose WordPress language is not English, the status-change notes are translated and are therefore hidden too. Check this on staging.

## Install (staging first)

1. Build the zip from the repository: `npm ci && npm run plugin:zip`. This writes `wordpress/dist/ga-order-screen-<version>.zip`.
2. On the **staging copy** of the store: **Plugins → Add New → Upload Plugin**. Choose the zip, then **Activate**.
3. Activation creates the Staff user role and adds the capabilities to Administrator and Shop manager. Orders are not touched.
4. **Users → Add New**: create each staff user with the role **Staff user**.
   - Each person gets their own account; accounts are never shared.
   - Staff users choose their own passwords through the WordPress email link.
5. Optionally, review **Order screen → Settings**.
6. Run the manual test plan below on staging.
7. Only then, **with Abdul's approval and after a dated backup of files and database**, repeat steps 2–5 on the live store. See `docs/21-runbooks.md`.

**Updating:** upload the new zip, and WordPress offers to replace the installed version. Settings and the role are kept.

**Uninstalling** (Plugins → Deactivate → Delete):
- Removes the Staff user role, the two capabilities and the plugin's own settings. Staff user accounts become Subscribers.
- **Orders, order notes and order meta are never deleted.**

## Website rebuild after product changes (optional, off by default)

The website is built from the store's catalogue (brief §7). When this is switched on, the plugin schedules **one** Action Scheduler job about **2 minutes after the last product change**. That job POSTs once to the Cloudflare Pages deploy hook. A bulk edit of 48 products therefore causes one rebuild, not 48.

Stock changes caused by customer orders also count as product changes. To protect the build quota (500 a month on the free Cloudflare plan), the plugin applies three limits:
- a stream of changes cannot postpone a rebuild by more than 10 minutes;
- rebuilds are at least 5 minutes apart;
- there are at most 15 rebuilds a day (filter `ga_order_screen_rebuild_daily_limit`). The daily safety-net rebuild (brief §7.2) covers anything after the limit.

The deploy hook address is a secret. It goes in `wp-config.php` on the server, never in the database, the repository or the settings page:

```php
// wp-config.php (above "That's all, stop editing!")
define( 'GA_DEPLOY_HOOK_URL', 'https://…' ); // from Cloudflare Pages → Settings → Builds → Deploy hooks
```

- Then switch it on under **Order screen → Settings**. The settings page shows only whether the address is configured, the next scheduled rebuild, and the last result (for example "ok: HTTP 200").
- With the constant missing or not HTTPS, the switch is disabled, nothing is scheduled and no request is ever made. Unit tests cover this case.
- Redirects are not followed, and errors are recorded by code only so the address can never appear in the database.
- What counts as a product change:
  - products and variations created, updated, trashed, restored or deleted;
  - stock status changes;
  - product categories created, edited or deleted.

## REST API (namespace `ga-orders/v1`)

All routes need a signed-in user and the `wp_rest` nonce: WordPress's cookie authentication, which the screen sets up itself.

| Method | Route | Capability | Notes |
|---|---|---|---|
| GET | `/orders` | `ga_view_orders` | `status` (`all`, `attention` or a comma list), `search` (≤ 100 characters), `after`, `before` (ISO 8601), `page` (≤ 200), `per_page` (≤ 50), `order` (`asc`/`desc`). Returns orders, total, pages, per-status counts, server time. |
| GET | `/orders/{id}` | `ga_view_orders` | Full detail with history and last change on this screen. Trashed and draft orders return 404. |
| GET | `/orders/changes?since=<ISO>` | `ga_view_orders` | Orders created or changed since the time (looks back at most 7 days, at most 50 orders). |
| POST | `/orders/{id}/status` | `ga_update_order_status` | Body `{ status, expected, note? }`. Allowlist only (403 otherwise). 409 if `expected` no longer matches or another change is in progress. 400 if the change marks an unpaid order as paid without a note. |

**Never returned:**
- payment tokens, card data or gateway meta;
- the customer's IP address or browser;
- private (underscore) item meta, or any item meta whose key looks payment-related;
- HTML. All text is plain, and the screen renders it as text only.

Filters: `ga_order_screen_allowed_transitions`, `ga_order_screen_search_ids` (for example, for a sequential order number plugin), `ga_order_screen_poll_seconds`.

## Development

No local PHP or Docker is needed: PHP runs in WebAssembly (WordPress Playground and php-wasm).

```
npm run wp:dev                # local WordPress + WooCommerce + this plugin, HPOS on, http://127.0.0.1:9400 (admin / password)
npm run wp:dev -- --hpos=off  # legacy order storage (port 9401)
npm run plugin:build          # bundle ui/ (Preact) into assets/ with esbuild
npm run plugin:lint           # PHP syntax on 7.4 and 8.3, plus a TypeScript check of the UI
npm run test:plugin-unit      # PHP unit tests (allowlist, field mapping, rebuild trigger) on 7.4 and 8.3
npm run test:wp               # Playwright smoke tests against Playground, HPOS on and off
npm run plugin:zip            # installable zip in wordpress/dist/
```

- The local site holds **synthetic data only** (`wordpress/playground/seed.php`):
  - about 10 products and 30 orders across statuses;
  - users `staff`, `manager`, `customer` and `subscriber`, whose passwords are local test values in that file.
- Playground's outbound networking is off, so the local site cannot send mail or call any outside service.
- The UI is ported from the website demonstration (`src/components/staff/StaffApp.tsx`) and uses the same stylesheet (`src/styles/staff.css`).
- `assets/` is built, not committed.

**Not verified locally:**
- PHPCS and Plugin Check, because Composer and PHP are not installed on the development machine. Run them on staging, or in CI with PHP:
  ```
  composer global require wp-coding-standards/wpcs dealerdirect/phpcodesniffer-composer-installer
  phpcs --standard=WordPress wordpress/ga-order-screen --ignore=assets,ui
  wp plugin install plugin-check --activate && wp plugin check ga-order-screen
  ```
- Behaviour with the store's real plugins, theme, payment gateway and email setup. The staging test plan covers this.

## Manual test plan (staging)

Use synthetic test orders created on staging only:
- `example.com` emails;
- `+971 50 000 0xxx` phones;
- names like "Sample Customer".

Record the result of each step (pass/fail, screenshot, date).

| # | Step | Expected |
|---|---|---|
| 1 | Activate the plugin. | No errors. "Order screen" appears in the menu. Settings show the default allowlist. |
| 2 | Create staff user A and staff user B (role Staff user). Sign in as A. | Lands on the Order screen. No Dashboard, no WooCommerce, no Products. Opening `wp-admin/edit.php?post_type=product` is refused. |
| 3 | Place a synthetic test order on staging (Q11 test payment method). | Within about a minute the open screen shows a notification, the "New" counter goes up, and the tab title shows "(1)". |
| 4 | Open the order. | Customer, address, items with volume, SKU, quantity, prices, VAT, total, payment method and transaction reference are correct. No card data. |
| 5 | Search by order number, email, phone, product name. | The order is found each time. |
| 6 | Processing → On hold, with a note. | Confirmation shown. History shows "Status changed by A via the order screen." and the note. WooCommerce admin shows the same note. |
| 7 | On hold → Processing, then Processing → Completed. | Allowed. The customer receives WooCommerce's "Order complete" email at the synthetic address (check the mail log). |
| 8 | Try to change a Completed order. | No status buttons are offered. |
| 9 | As A and B, open the same Processing order. A completes it, then B tries On hold. | B sees "This order was changed by someone else" and the current status. Nothing is overwritten. |
| 10 | Sign in as a Customer (test account). Open `wp-admin/admin.php?page=ga-order-screen` and `/wp-json/ga-orders/v1/orders`. | Refused (redirect or 401/403). |
| 11 | Turn the sound on, reload the page, then place another test order. | The setting is remembered and a short tone plays. Turning it off again works. |
| 12 | On a phone. | Cards instead of a table. Buttons are easy to tap. The order detail is readable. |
| 13 | If HPOS can be switched on staging: repeat 3–7 with HPOS on and with it off (WooCommerce → Settings → Advanced → Features). | Same results. |
| 14 | Rebuild trigger (only once the Cloudflare project exists): add `GA_DEPLOY_HOOK_URL` to staging `wp-config.php`, switch it on, edit two products within a minute. | One scheduled action (Tools → Scheduled Actions, group `ga-order-screen`). One build in Cloudflare about 2 minutes after the last edit. Settings show "ok: HTTP 200". |
| 15 | Deactivate and delete the plugin. | Role removed; staff accounts become Subscribers; orders and notes unchanged. |
