# Global Aroma — Implementation Brief for Claude Code

**Project:** new website, online shop connection, and order management for Global DWC LLC (trading as Global Aroma, Dubai)
**Reference:** quotation GA-Q-2026-01 (dated 1 Dec 2026, accepted 7 Dec 2026)
**Owner of this brief:** Abdul Azeem Asharaf Ali (sole developer). Written 7 Dec 2026.
**Suggested location in the repo:** `docs/18-implementation-brief.md`, linked from `CLAUDE.md`.

> **Read this first.** This brief is the source of truth for the commercial implementation. Where it conflicts with older repo docs (01–17), this brief wins. The client has agreed to proceed, but as of 7 Dec 2026 **no advance payment, access, content or start date has been received**. Until Abdul confirms these, work is limited to preparation that touches no live system.

---

## 0. Ground rules for every session

1. **Never change a live system without Abdul's explicit approval in the current session.** This covers the WooCommerce store, its hosting, the DNS for globalaroma.me or globalaroma.ae, the company email, and the payment provider. Prepare changes, explain them, and wait.
2. **Back up before any change to the store.** A full file and database backup must exist and be dated before the first change and before each risky change.
3. **Staging first.** Plugin installs, theme or CSS changes, SMTP changes and product data imports are tested on a staging copy before production, if a staging copy exists or can be made.
4. **No secrets in the repo, logs, chat or commits.** This includes deploy hook URLs, API keys, SMTP credentials, application passwords and webhook secrets. Use environment variables and the hosting provider's secret storage. `.env*` files stay git-ignored.
5. **No customer or order data outside the store.** Do not copy orders, customers, emails or phone numbers into the repo, test fixtures, screenshots or AI context. Test data is synthetic (see `src/staff` demo rules: `example.com` emails, `+971 50 000 0xxx` phones).
6. **Access is delegated, never shared.** Abdul has his own WordPress user, Hostinger account sharing, and so on. Never ask the client for passwords by WhatsApp, email or a form.
7. **Scope discipline.** Section 3 lists what is in and out of scope. Anything outside it gets flagged to Abdul for a separate quote; never build it silently.
8. **Honest status.** Report what was verified and how. Mark assumptions. The repo's docs already follow this style (for example `docs/08-qa.md`, "Not verified here").
9. **Client-facing language:** clear, simple, formal English. Readers may not be native speakers. Documents use "we" for the provider and "Global Aroma" or "the company" for the client, with no conversational "I" or "you". Staff are "staff users". The price is the "total investment". Product and feature names must be ones the client knows; internally "Staff Workspace" = the client-facing "staff order screen".

---

## 1. Status at a glance (7 Dec 2026)

| Item | Status |
|---|---|
| Demonstration site | Live at https://global-aroma-website.vercel.app/ (static Astro, `noindex`). Review guide at `/review`. |
| Proposal page | https://global-aroma-website.vercel.app/proposal/ (`public/proposal/index.html`). |
| Client decision | **Confirmed** by a principal owner on 7 Dec 2026 (WhatsApp). He will send website requirements and new diffuser photos. |
| Advance payment (AED 925) | Not received. Abdul handles bank details and payment separately. |
| Access (WordPress, Hostinger, DNS) | Not received. |
| Content (logos, text, photos, product data) | Not received. Onboarding PDF and product sheet prepared for sending. |
| Start date (day 1) | The day all required access and materials are received. Not yet set. |
| GitHub write access for Claude | **Not granted.** Pushes from Claude sessions to `abdulaz06/global-aroma-website` are refused until the Claude GitHub App is installed on that repo. Abdul pushes from Windows meanwhile. |
| Vercel | Project `global-aroma-website`, scope `uhbdul`, **not linked to Git**. Deploy with `npx vercel --prod` from the repo folder, unless `npx vercel git connect` has been run. |

---

## 2. People and communication

- **Client:** Global DWC LLC (Global Aroma, Global Hospitality, Global Technology), Dubai. The main contact is a principal owner, introduced through his son, Abdul's friend. Address him as "Uncle" in personal messages, and use the formal document voice in documents.
- **Developer:** Abdul Azeem Asharaf Ali, based in Chicago (America/Chicago, UTC−6). Dubai is UTC+4, 10 hours ahead. The UAE working week is Monday to Friday.
- **Contact on documents:** abdulaz.dev@gmail.com; WhatsApp +1 312 468 1755; UAE phone +971 50 452 5362 (when in the UAE).
- **Planned channels:** a WhatsApp group with the key people (suggested in the onboarding), a shared Google Drive folder owned by the company, and a kick-off video call.
- **Company email:** Google Workspace on `globaldwc.com`. Published addresses include info@globaldwc.com and bdm@globaldwc.com.
- **Published phones (current site):** main +971 4 351 7399, WhatsApp +971 55 582 7212. Two more numbers (+971 50 954 2841, +971 50 631 1538) are unassigned and listed in the product sheet's "Decisions needed" tab.

---

## 3. Commercial agreement (do not change)

| Line | AED |
|---|---|
| Project value: website development, online shop connection, order emails and phone alerts | 2,500.00 |
| One-time discount | −1,000.00 |
| Staff order screen (the order screen from the demonstration) | +350.00 |
| **Total investment** | **1,850.00** (about USD 503.74 at 3.6725) |

- **Payments:** AED 925 on day 1, when the project is confirmed. AED 925 around day 24, after the client approves the finished website and before it goes live.
- **Included:** two consolidated rounds of changes (design, then the finished site). Each round is one combined list from one decision-maker, sent within 3 working days of the preview.
- **Support:** 30 days of free bug fixes after launch, for defects in delivered functionality.
- **Third-party costs** are paid by the company directly to the provider: the globalaroma.ae domain (about AED 125–145 a year from a UAE registrar) and any paid services.
- **Validity** until 31 Dec 2026 (now accepted).
- **Abdul's answer on post-launch availability** (to be sent): a plain "yes". Terms are discussed later (section 15).

### In scope
1. **Website development:** a new professional site for all three companies, based on the demonstration design, completed with official logo, photos and text. Pages: Home; Scent marketing for businesses; Global Aroma; Fragrances; a page per product; Diffusers; Shop; Global Hospitality; Global Technology; Clients and projects (only with approved content); About and contact; Policies. The site is responsive, set up for SEO and fast on phones.
2. **Online shop connection:** catalogue data (products, prices, stock, images) read automatically from the existing WooCommerce store, with no second product list. Direct add-to-cart into the store's cart. Checkout stays on the existing store, restyled to match. The update target is "normally within a few minutes" of a store change.
3. **Order management and notifications:** diagnosis of the order email problem, and standard WooCommerce email configuration using the company email. Personal staff user logins with the right permissions. New-order alerts on phones through the official WooCommerce app, plus a short training session.
4. **Staff order screen (add-on, AED 350):** the demonstration's order screen as a WordPress plugin inside the store, using real orders.
5. **Domain and hosting:** globalaroma.ae registered in the name of Global DWC LLC (subject to availability) and hosted on a company-owned account. HTTPS, the link to the store, and redirects for old information pages only.
6. **Reference websites:** the four sites the client shared (Air Aroma, ScentAir, Aroma 24/7, ISCENT) are inspiration for structure and quality. **Their features are not copied.**

### Explicitly out of scope (separate quote, written approval first)
Moving the store to globalaroma.ae; an Arabic version; professional photography; writing new text (light editing only); extra pages beyond the list; social media design or management; repairs to problems found in the current store; changing the payment provider or email system; extra staff features (refunds, reports, editing orders); ongoing maintenance after 30 days.

**Boundary rule for the email fix:** ordinary WooCommerce email settings, an SMTP plugin and DNS authentication records are **included**. Larger repairs to the store, payment system, hosting or email system need a written quotation first.

---

## 4. Timeline (estimated, 25 working days)

Working days are Monday to Friday. Weekends and the fixed UAE holidays (1 Jan, 2–3 Dec) are skipped. Day 1 is the day the advance, access and the minimum materials are all in.

| Day | Activity | Deliverable |
|---|---|---|
| 1 | Project start: confirmation, first payment, access | |
| 1–3 | Review the current store and order email setup | Short findings report |
| 1–5 | Client provides logo, photos, text and product details | |
| 5 | Order email review done, standard setup applied, staff logins and phone alerts set up | Order email setup completed |
| 7 | Design of the main pages ready | Design preview link |
| by 10 | Client sends round 1 changes (3 working days) | |
| 11–17 | Full build, shop connection, staff order screen | |
| 17 | Finished website ready | Full preview link |
| by 20 | Client sends round 2 changes (3 working days) | |
| 21–24 | Final changes and testing; second payment after approval | |
| 25 | Launch on globalaroma.ae and staff training | Live website |
| +30 days | Free bug fixes | |

**Conditions:** access, content and approvals arrive in week 1; each round of changes arrives within 3 working days; no larger store or email repairs are needed. Any delay shifts later dates by the same number of days. **Never promise a fixed launch date before the day 3 findings report.**

---

## 5. Repositories, environments and commands

### Repos
- **`abdulaz06/global-aroma-website`** (GitHub, branch `main`): the deployed demonstration plus `public/proposal/`. Abdul's Windows checkout is `C:\Users\abdul\Developer\global-aroma-website`. History: the `phase-b` branch was merged as PR #1 (`4157eb8`), then `daa0faa` added the proposal page and `a74a0b2` updated it.
- `abdulaz06/global-aroma-claude`: the earlier name and remote of the same codebase. Treat `global-aroma-website` as canonical.
- **Planned new repo:** `ga-order-screen` (WordPress plugin). This could also be a `/wordpress-plugin` folder in the main repo; decide at the start of phase 4. A separate repo keeps PHP tooling out of the Astro project.

### Stack (website)
- Astro 7 (`output: 'static'`), Preact (only for `**/staff/**`), TypeScript, Playwright tests, `tsx` unit tests.
- Fonts: `@fontsource-variable/newsreader`, `@fontsource-variable/schibsted-grotesk`, `@fontsource/jetbrains-mono`.
- `sharp` for images. `@astrojs/sitemap` is in the dependencies, so check whether it is configured.
- Scripts: `npm run dev | build | preview | check | test | test:unit | social | reel | proposal`.

### Key paths
| Path | What |
|---|---|
| `src/pages/` | `index`, `aroma`, `hospitality`, `technology`, `shop`, `contact`, `review` (owner review guide), `brief`, `studio/*` (Content Maker), `sig/*`, `staff-demo`, `404` |
| `src/data/catalog/snapshot.ts` | Dated snapshot of 62 products (48 oils, 14 diffusers) read from the public Store API on 27 Nov 2026 |
| `src/data/catalog/overlay.ts` | Editorial overlay keyed by WooCommerce product ID (scent-collection mapping, diffuser summaries, HVAC flags, mismatch flags) |
| `src/data/scents.ts` | 67-scent published collection (name, family, top, heart and base notes, mood) |
| `src/lib/catalog/` | `types`, `normalize`, `source`, `index`: normalisation and validation logic from Phase B |
| `src/components/staff/StaffApp.tsx` | The staff order screen UI (Preact) used in `/staff-demo` with synthetic data |
| `src/staff/woocommerce.ts`, `types.ts`, `demo-source.ts` | Mapping from the WooCommerce REST v3 order shape to the staff `Order` type; synthetic data generator |
| `src/lib/server/staff-guard.ts`, `woo-orders.ts` | Fail-closed server connector stubs from Phase B. **Superseded** by the plugin approach (section 8) |
| `src/lib/safe-json.ts` | Escaping for data embedded in pages |
| `tests/site.spec.ts`, `tests/unit/*.test.ts`, `tests/fixtures/woo-order.json` | Tests (12 unit and 53 browser tests passed on 28 Nov) |
| `public/proposal/index.html` | Client proposal page (self-contained). Do not ship it on the production domain |
| `vercel.json` | Static output `dist`; sitewide `X-Robots-Tag: noindex, nofollow, noarchive` |
| `docs/01–17` | Research, design system, decisions, commerce, catalogue audit, staff integration, notification troubleshooting, migration, commercial, onboarding, deploy |

### Superseded older docs
- `docs/14-migration.md` recommends moving the store to `shop.globalaroma.me`. **Superseded:** the new site goes on **globalaroma.ae**, and the store stays on **globalaroma.me**.
- `docs/12-staff-integration.md` Option B (a server connector in the Astro site using WooCommerce REST keys). **Superseded** by the WordPress plugin (section 8). Its data-minimisation rules and UI requirements still apply.
- `docs/15-commercial.md` packages. **Superseded** by section 3.
- `docs/11-catalogue.md` §4 (Phase B sync, removed for the demonstration). The new design is in section 7. Re-use its validation ideas, but note the earlier bug: the build read a generated file path and could render stale data.

### Demonstration-only content to remove or gate before production
`/review`, the "Proposal preview" bar, `/staff-demo`, `/studio/*` (Content Maker; the client said social and the Content Maker are not priorities), `/brief`, `/sig/*` if not used, `/proposal/`, the sitewide `noindex` header, and the "concept" labels.

**Concept photography:** the 11 photographs are AI-generated concept images from the prototype. Replace them with the client's photos or get written approval. Diffuser photos currently load from the store as low-resolution screenshots; the client is sending new ones.

---

## 6. External systems (what we know, from public checks on 30 Nov 2026)

| System | Facts | Unknown, to discover |
|---|---|---|
| Store | WordPress + WooCommerce at https://globalaroma.me (A record 185.164.109.53, **Hostinger**). Public Store API at `/wp-json/wc/store/v1/products`. 62 published products. | WP/WC/PHP versions, theme, page builder, plugins, caching or security plugins (LiteSpeed Cache? Wordfence?), HPOS status, payment gateway, email settings, cron, staging availability, backups |
| DNS for globalaroma.me | Nameservers ns2/ns3.wixdns.net (**Wix**). No MX, no SPF, no DMARC. Only a `zoho-verification` TXT record. | Who owns the Wix account; whether Zoho mail was ever used; DKIM options |
| Company email | Google Workspace on `globaldwc.com` | Who is the admin; whether external sharing or SMTP relay is allowed |
| globalaroma.ae | Unregistered (NXDOMAIN) on 30 Nov. Plain .ae needs no documents. | Registrar choice; availability at purchase time |
| New site hosting | Planned: a **company-owned Cloudflare Pages** account (free plan, 500 builds a month) | Account creation by the company; whether the .ae zone is on Cloudflare DNS (needed for an apex custom domain on Pages) |
| Payment provider | Unknown (the store checkout is the source of truth) | Provider, test mode availability, webhook-driven status updates, "pending payment" behaviour |
| Store app | Official WooCommerce mobile app planned for new-order push alerts | Current requirements for push notifications (historically a Jetpack or WordPress.com connection); confirm at setup |

**Likely cause of the notification problem (unconfirmed):** WooCommerce sends from an `@globalaroma.me` address through Hostinger's PHP mail, with no SPF, DKIM or DMARC on the sending domain. The store's own contact addresses also cannot receive mail (no MX). Recipients may be wrong or missing. Confirm with the steps in `docs/13-notification-troubleshooting.md` and section 11 before changing anything.

---

## 7. Target architecture: website and shop ("A+")

```
WooCommerce (globalaroma.me, Hostinger)  ── public Store API (read-only) ──►  Astro build (Cloudflare Pages)
        │  product created/updated/deleted                                    │ validates; fails closed
        └── debounced hook ──► Cloudflare Pages deploy hook ──► rebuild ──────┘
Customer: globalaroma.ae (static) ── add-to-cart link ──► globalaroma.me cart and checkout (store's own)
Daily scheduled rebuild as a safety net.
```

### 7.1 Build-time catalogue
- **Data module, not a generated file.** Fetch inside a module imported by the pages at build time (or an Astro content loader), so the built HTML always reflects the data just read. This fixes the Phase B bug where the build read `src/generated/catalog.json` by path and could render an older snapshot.
- **Source:** `GET https://globalaroma.me/wp-json/wc/store/v1/products?per_page=100&page=n&orderby=id&order=asc`. Paginate using `X-WP-TotalPages`, and read money as minor units (`currency_minor_unit: 2`, AED). For variable products, read every variation (`/products/{variationId}`) for its own price, purchasability, stock and attributes. Use bounded concurrency (about 6) and a timeout (about 12 s), with retry on 5xx.
- **Validation (fail closed):** no products; fewer than 60% of the previous count; a purchasable item without a price; implausible prices; duplicate IDs; a permalink outside `globalaroma.me`; a category other than oils or diffusers (until the client adds more categories). **On failure, the build fails**, so Cloudflare keeps serving the last good deployment. Do not silently fall back to an old snapshot in production. The snapshot stays only for local development and tests (`CATALOG_SOURCE=snapshot`).
- **Environment variables:** `CATALOG_ORIGIN` (allows a staging store), `CATALOG_SOURCE`, `PUBLIC_SITE_URL`.
- **Images:** product images from WooCommerce media URLs. Consider build-time download and optimisation through `sharp` (faster, but more build time). Measure the build time against the 500-builds-a-month budget.

### 7.2 Rebuild triggers
- **Debounced, not a raw webhook.** A WooCommerce webhook on `product.updated` fires once per product. A bulk edit of 48 oils could trigger 48 builds and eat into the 500-a-month quota. Use a tiny must-use plugin or a section of the order screen plugin that schedules a single Action Scheduler job about 2 minutes after the last product change, then POSTs to the Cloudflare Pages **deploy hook URL**. Store that URL as a WordPress option or a `wp-config.php` constant; it is a secret.
- **A daily scheduled rebuild** as a safety net, through a Cloudflare cron Worker or a GitHub Action calling the deploy hook.
- **Target:** prices and stock update "normally within a few minutes". It is a target, not a guarantee.

### 7.3 Add-to-cart for every purchasable product
- Simple product: `https://globalaroma.me/product/<slug>/?add-to-cart=<id>`.
- Variation: `…/product/<slug>/?attribute_pa_volume=<value>&variation_id=<vid>&add-to-cart=<parentId>`. Build the attribute parameters **from the variation's own attributes in the API response**, never by assuming `pa_volume`.
- Only purchasable variations with a price get a button. Today only the 500 ml variation is priced (section 9, D8).
- **Verify on staging or with a removable test cart** that each link type lands in the cart with the right item. Watch for caching plugins serving cached pages for `?add-to-cart` URLs (LiteSpeed has exclusions for this).
- Cross-domain: the link is a top-level navigation to globalaroma.me, so the store sets its own session cookie. No CORS is needed. **Do not** attempt Store API cart calls from globalaroma.ae: that is cross-site, and Cart-Token and nonce handling adds risk.

### 7.4 Fragrance notes as WooCommerce attributes
- Add global (or custom) product attributes on the store: `Top notes`, `Heart notes`, `Base notes`, `Fragrance family` (and optionally `Mood`). They are not used for variations and are visible on the product page if the client wants.
- The Store API returns attributes, and the build maps them into the site's scent model, so staff edit notes in WooCommerce like any other product field.
- **Data entry:** from the client's completed product sheet, using WooCommerce's CSV importer matched by **ID**, on staging first, after a backup, with the client's approval of the data. The 22 notes pre-filled from the published collection still need client confirmation.
- Keep `overlay.ts` only for editorial extras (summaries, HVAC badges) that have no store field. Remove the collection mismatch flags once the client resolves D1–D2.

### 7.5 Checkout restyle (store side)
- Scope: colours, fonts, logo, a header and footer linking back to globalaroma.ae, and a "Continue shopping" link to globalaroma.ae/shop. Achieve this with the theme's customiser or a child theme with an additional stylesheet. **No changes to checkout logic, payment gateway settings or templates' functional markup.**
- Test the full checkout on staging, then a single real test order on production with the client's approval (who pays and who refunds is agreed, onboarding item C10).

### 7.6 Hosting and domain
- **Cloudflare Pages** in a company-owned account (created with a company email such as web@ or info@globaldwc.com; Abdul invited as a member). Connect it to the GitHub repo, or deploy with `wrangler pages deploy`.
- Convert `vercel.json` headers to a Pages `_headers` file. Production must **not** send `noindex`; previews should.
- **globalaroma.ae:** registered by the company through a UAE registrar, in the name of Global DWC LLC. Put DNS on Cloudflare (nameserver change), which is needed for an apex custom domain on Pages. Add `www` → apex redirect, HTTPS and HSTS (start with a short max-age).
- **Redirects from globalaroma.me:** only information pages such as About, Contact and scent collection, to their .ae equivalents, with 301 redirects done on the WordPress side (a redirect plugin or rules), after mapping the actual URLs. **Never redirect** `/shop`, `/product/*`, `/cart`, `/checkout`, `/my-account`, `/wp-admin`, `/wp-login.php`, `/wp-json/*` or `?add-to-cart` requests.
- Sitemap and canonical URLs on .ae. Submit to Search Console if the client provides access (optional item C15).

---

## 8. Staff order screen: WordPress plugin spec

### 8.1 Goals
Staff users see incoming orders quickly and clearly, find any order, and update an agreed set of statuses. Every change is attributed. It lives **inside the store's WordPress admin**, so there is no new hosting, no API keys, and customer data never leaves the server.

### 8.2 Package
- Plugin slug: `ga-order-screen`. Display name: "Global Aroma Order Screen".
- Requires WooCommerce and PHP ≥ 7.4 (match the store's version).
- **Declare HPOS compatibility:** `\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true )`.
- Use **only** WooCommerce CRUD APIs: `wc_get_orders()`, `wc_get_order()`, `$order->get_*()`, `$order->update_status()`. **No direct SQL against posts or postmeta**, so it works with both HPOS and legacy storage.
- Admin page under the WooCommerce menu (or top-level "Order screen"). It renders a JS app ported from `src/components/staff/StaffApp.tsx`, bundled (esbuild or Vite) into `assets/`. Keep the dependency footprint small.
- `uninstall.php` removes the custom role and capabilities. It **never** deletes orders or notes.

### 8.3 Roles and capabilities
- Custom capabilities `ga_view_orders` and `ga_update_order_status`.
- New role **"Order Staff"** (client-facing name: staff user) with `read` plus both capabilities, and no other admin access. Grant the capabilities to `administrator` and `shop_manager` too.
- If the client prefers staff to use the built-in **Shop manager** role (it can see everything in WooCommerce), document the trade-off. Decide at the kick-off meeting (onboarding C8).

### 8.4 REST API (namespace `ga-orders/v1`)
| Method | Route | Capability | Notes |
|---|---|---|---|
| GET | `/orders` | `ga_view_orders` | Filters: status, search (number, name, email, phone, product), date range, page, per_page (≤ 50). Returns minimal fields. |
| GET | `/orders/{id}` | `ga_view_orders` | Customer name, phone, email, delivery address; items (name, variation, SKU, qty, unit and line totals); subtotal, shipping, VAT, total; payment method and status; created and paid dates; customer note (read-only); status history from order notes. |
| GET | `/orders/changes?since=<ISO>` | `ga_view_orders` | New or updated orders since a timestamp. The open screen polls every ~60 s. |
| POST | `/orders/{id}/status` | `ga_update_order_status` | Body `{ status, note? }`. **Allowlist** of transitions only (8.5). |

- Authentication: WordPress cookie and `wp_rest` nonce passed to the app with `wp_localize_script`. Every route has a real `permission_callback`. Sanitise every input; escape all output in the app (render text with `textContent`, never `innerHTML`).
- **Never** return card or payment secrets; drop any meta whose key looks payment-related (as in `src/staff/woocommerce.ts`).

### 8.5 Status changes and attribution
- **Default allowlist** (confirm with the client):
  - `processing` → `completed`
  - `processing` → `on-hold`
  - `on-hold` → `processing`
  - optionally `pending` → `on-hold`
- **Excluded:** `refunded`, deleting orders, editing items or amounts, and `cancelled` (admins can still do these in WooCommerce).
- Apply changes with `$order->update_status( $new, sprintf( __( 'Status changed by %s via the order screen.', 'ga-order-screen' ), $user->display_name ) )`. WooCommerce then records an order note and fires its normal status emails. Also save `_ga_status_changed_by` (user ID) and a timestamp in order meta through CRUD.
- Show attribution in the history panel.

### 8.6 Alerts while the screen is open
- Poll `/orders/changes` every 60 s. Pause when the tab is hidden and catch up on focus.
- On a new order, show a toast, update the "New" counter and play an optional short sound (off by default, toggle remembered in `localStorage`). Optional browser notifications only after the user clicks to allow them.
- Phone alerts when the screen is closed come from the **WooCommerce app** and email, not from this plugin.

### 8.7 Quality
- Plugin Check and PHPCS (WordPress standard) clean.
- PHP unit tests for the transition allowlist and the field mapping if time allows. At minimum, a scripted manual test plan on staging.
- Playwright smoke test against staging, with a test staff user and synthetic test orders created on staging only.
- Works with HPOS on and off (test both on staging if possible).
- Accessibility: keyboard navigation, focus states, 44 px touch targets, and phone layout (cards instead of a table).

---

## 9. Catalogue issues needing client decisions

These are also in the product sheet's "Decisions needed" tab (20 items). Do not fix any of them without a written answer.

| # | Finding (27 Nov audit) | IDs |
|---|---|---|
| D1 | Two "WHITE BEACH" listings: 5239 (simple, AED 285) and 5254 (variable, AED 204; notes match "Darkness") | 5239, 5254 |
| D2 | Six listings carry another scent's notes: White Tea → Deep Green; Reason To Have → Legendary Black Diamonds; Luxury → Black Tea Accord; White Beach (5254) → Darkness; Intense Interest → Magistic Lotus; Focus → MAF Signature | 5240, 5241, 5249, 5254, 5385, 5395 |
| D3 | Empty variation values: Royal Flower, Luxury, Yellow Amber, Scense He; Mainsail shows "500ml/null" | 5245, 5249, 5405, 5410, 5400 |
| D4 | Three products have no price: GA-OV-5 Pro, Rad 0, Reed Diffusers & Candles | 5426, 5499, 5500 |
| D5 | 20 oils have no published notes | see sheet |
| D6 | The collection lists 67 scents; the store sells 48 oils; 22 names match | collection |
| D7 | Possible misspellings: Magistic Lotus, Vanila Levender, Patchulor, Scense HE; MAREXY ED appears twice | collection |
| D8 | Oils list 100, 250, 300 and 500 ml, but only 500 ml is priced and purchasable | all variable oils |
| D9 | Inconsistent name formats (APPLE -CINNAMON, OV 3, OV-8, GA-OV-10, F Air) | several |
| D10 | Missing SKUs (some oils and all diffusers); a near-duplicate SKU pattern GA-400066-1-x | several |
| D11 | One-size oils: White Beach 5239 and Smoky Frost 5531 | 5239, 5531 |
| D12 | Empty Electronics categories in the store menu | store |
| D13 | `test-sales@` and `test-info@` addresses shown on store pages | store |
| D14 | The scent box "Buy now" is a placeholder | current site |
| D15 | Phone numbers without a department; the Sri Lanka (Kelaniya) showroom on Contact | current site |
| D16 | One note list in the collection named a third-party perfume trademark; shown as "black orchid accord" | collection |

**How the site handles unresolved items:** keep the demonstration's honest behaviour. Show the store's own name. Unpriced items show "Request a quote", never "Add to cart". Oils without notes show "Notes not published". Nothing is invented.

---

## 10. Onboarding package (prepared 7 Dec, for Abdul's review)

| File | Purpose |
|---|---|
| `Global Aroma - Project Onboarding.pdf` (12 pages) | Client-facing. Section A (management and marketing), B (products and operations) and C (IT and access), each forwardable. Priority labels: Before start, Week 1, Before day N, Optional. Includes the Drive folder setup, the design questions on the reference sites and the demonstration, the access safety rules, the kick-off agenda and next steps. |
| `Global Aroma - Product Information Sheet.xlsx` | Pre-filled from the 27 Nov audit (48 oils, 14 diffusers). Tabs: Start here (colour guide and progress counters), Oils, Diffusers, Other products, Decisions needed (20), Delivery and policies (18 questions), Photo guide. Grey = from store; yellow = to fill; green = example row. Drop-downs for Yes/No and category. Works in Google Sheets ("Open with Google Sheets") and Excel. |

**Minimum to begin technical discovery ("Before start"):**
1. The advance payment.
2. A decision-maker.
3. The Drive folder shared with abdulaz.dev@gmail.com.
4. A WordPress Administrator user for abdulaz.dev@gmail.com.
5. Hostinger account sharing.
6. The current developer or IT contact.
7. Permission for a full backup.
8. 2–3 example orders whose email did not arrive.

**Drive folder** (owned by the company): `Global Aroma Website/` → `01 Brand and logos`, `02 Company information`, `03 Photos - products`, `04 Photos - team and projects`, `05 Product sheet`, `06 Policies and documents`, `07 Website requirements`, `08 Feedback and approvals`. If Workspace blocks external sharing, the fallback is a folder shared from Abdul's side with upload access.

**When materials arrive:** log them in a simple intake list (item, date, file location, status). Turn the client's "website requirements" (folder 07) into a change list and compare it against the scope in section 3. Flag anything out of scope before building it.

---

## 11. First-week technical discovery plan (days 1–5)

**Day 1: access and safety (read-only)**
- Confirm each access item works: WP admin, Hostinger, Drive. Enable 2FA on Abdul's own accounts.
- **Full backup:** use Hostinger's backup tools or create a backup, then download a database export and wp-content archive to a secure location outside the repo. Record the date and size.
- Inventory, without changing anything: WordPress, WooCommerce and PHP versions; theme and child theme; page builder; active and inactive plugins (note caching, security, SMTP and payment plugins); HPOS status (WooCommerce → Settings → Advanced → Features); WooCommerce → Status report (save it privately); cron health; email settings (WooCommerce → Settings → Emails: "New order" enabled and recipients; From name and address); payment gateways and their logs; staging availability on the Hostinger plan.

**Day 2: order email diagnosis** (follow `docs/13-notification-troubleshooting.md`)
- Trace the client's example orders: do they exist, with what status and timeline? Did "New order" fire? Pending-payment orders do not send "New order" by default; check whether the gateway's webhook updated the status.
- Check how mail is sent (PHP mail versus SMTP) and the From domain. Check the DNS of the From domain for SPF, DKIM and DMARC. Get approval before installing any temporary email-logging plugin, and remove it afterwards.
- Confirm the Store API is reachable from outside (curl from a cloud runner), and check security plugins for rate limits that could block Cloudflare builds.

**Day 3: findings report** (send to the client in simple language)
- What works, what does not, and the likely cause.
- The recommended standard fix (for example: send through Google Workspace SMTP relay, or Hostinger mail, or a transactional provider; set the From address on a domain with SPF, DKIM and DMARC; correct the recipients).
- Anything that is a **larger repair** (out of scope), with a quote request.
- Confirmed launch estimate. List changes needing approval.

**Day 4: apply the standard setup (after approval)**
- Staging first where possible.
- An SMTP plugin with credentials stored by the client's admin, or the admin on a screen-share. Abdul never receives passwords in chat.
- DNS records via Wix (invite or screen-share).
- Staff user accounts: the Order Staff role, or Shop manager pending the decision.

**Day 5: verify**
- Place, or ask the client to place, a test order according to the agreed arrangement, or use a gateway test mode.
- Confirm the "New order" email reaches **every** recipient (check spam folders).
- Set up the WooCommerce app on staff phones (remote guidance) and confirm the push alert.
- Send the "Order email setup completed" note to the client.

**In parallel during week 1:**
- globalaroma.ae registration (company) and Cloudflare account (company), then invite Abdul.
- Read the client's requirements and photos, and update the design for the day 7 preview.
- Track product sheet progress.

---

## 12. Phased development plan (matches the quotation)

| Phase | Days | Work | Exit criteria |
|---|---|---|---|
| 0. Preparation (before day 1, no live changes) | – | Install the Claude GitHub App or confirm Abdul pushes. Run `vercel git connect` or plan Cloudflare. Branch `commercial`. Remove demo-only pages behind a production flag. Design the build-time catalogue module against the snapshot with tests. Scaffold the plugin repo with tests against a local WordPress (wp-env, Docker or LocalWP). Draft the findings-report template. | `npm run check`, `npm test` and `npm run test:unit` green; the plugin installs on local WordPress |
| 1. Discovery and email | 1–5 | Section 11 | Findings report sent; email setup verified; staff logins and app alerts working |
| 2. Design preview | 6–7 | Apply official logo, colours (if brand guidelines exist), client requirements, real text from A6 notes, and real photos where available. Main pages only. | Preview link sent on day 7 |
| 3. Round 1 changes | 8–10 | Client feedback window | One consolidated list received |
| 4. Build | 11–17 | All pages; live catalogue module against the production Store API (read-only); notes attributes created and data imported on staging, then production after approval; add-to-cart for all purchasable variations; checkout restyle on staging; staff order screen plugin on staging; Cloudflare Pages project; .ae DNS ready (not switched) | Full preview link on day 17; all acceptance tests (section 13) pass on preview or staging |
| 5. Round 2 changes | 18–20 | Client feedback window | One consolidated list received |
| 6. Final changes and testing | 21–24 | Apply round 2; production plugin install; production checkout restyle; final data import; test order; cross-device QA; Lighthouse; second payment after the client's approval | Client approval in writing; second payment received |
| 7. Launch | 25 | Point globalaroma.ae to Pages; WordPress information-page redirects; remove `noindex` in production; sitemap; training session (record it if the client agrees); handover notes | Live site; training done; access-removal plan agreed |
| 8. Support | +30 days | Defect fixes only | Written confirmation that all accounts are company-owned; Abdul's temporary access removed or reduced as agreed |

---

## 13. Acceptance tests before launch

1. Every published, purchasable product on the store appears on the site with the **same price and stock state**.
2. Changing a price on the store updates the site within the target time under normal conditions (debounced rebuild).
3. A store outage or invalid API response **does not** break the live site: the build fails and the previous deployment stays.
4. Every add-to-cart button adds the correct product and size to the store cart. Unpriced items never show add-to-cart.
5. A full checkout works with the agreed test order. The order appears in WooCommerce and on the order screen.
6. Every staff user on the list receives the "New order" email (not in spam) and the app alert.
7. Staff user permissions: an Order Staff user can view orders and change only allowed statuses. Every change is recorded with their name. They cannot reach other admin areas.
8. The order screen works with the store's order storage mode (HPOS or legacy).
9. Redirects: old information-page URLs go to the right .ae pages. Shop, cart, checkout, account, admin and API URLs are untouched.
10. The site works well on phones (iOS Safari and Android Chrome) and desktop. Lighthouse mobile is reasonable (the earlier demonstration scored well; record the numbers).
11. No `noindex` in production. The sitemap and canonical URLs are on .ae. Demo pages are absent.
12. No secrets in the repo. No customer data in logs, tests or screenshots.

---

## 14. Risks and prerequisites to investigate early

| Risk | Why it matters | Early check |
|---|---|---|
| Unknown store setup (versions, theme, plugins, past developer) | Plugin compatibility, checkout restyle and email fix all depend on it | Day 1 inventory; talk to the current developer (C3) |
| Email cause deeper than configuration (for example a blocked port, or a hosting mail limit) | Could become a "larger repair" | Day 2 diagnosis; quote before acting |
| DNS for globalaroma.me on Wix, owner unknown | SPF, DKIM and DMARC changes need it | Identify the account owner in week 1 |
| Payment gateway does not update order status reliably | "Pending payment" orders produce no "New order" email | Gateway logs and webhooks on day 2 |
| Store API blocked or rate-limited by a security plugin or Hostinger WAF for build servers | The build would fail repeatedly | Test from a cloud runner on day 2 |
| Caching plugin interferes with `?add-to-cart` links | Wrong cart contents | Verify exclusions; staging test |
| Cloudflare Pages build quota (500 a month) with frequent edits | Missed updates late in the month | Debounce; monitor; daily rebuild |
| .ae registration delays or the name is taken | Launch date | Register in week 1 |
| Content arrives late (logos, text, product sheet) | Shifts every later date | Clear priorities in onboarding; weekly reminder |
| Concept images shipped by accident | Misleading content | Production checklist item; replace or get approval |
| WooCommerce app push requirements change | Alert promise | Confirm at setup; email plus order screen as fallback |
| HPOS on or off differences | Plugin bugs | Use CRUD only; test both |
| Abdul's availability (university schedule) | Deadlines | Block time per phase; communicate early |
| Scope creep from the client's requirements list | Unpaid work | Compare against section 3; quote extras |

---

## 15. Post-launch support: recommendation (internal, not yet sent)

The client asked whether Abdul will be available for changes after launch. **The reply is a plain "yes", with no terms yet.** Before launch, propose the following:

- **Routine catalogue management** (products, prices, stock, orders and statuses) is done **by the client's staff** in WooCommerce. The training session covers it.
- **Defects in delivered functionality:**
  - **Free for 30 days** after launch (per the quotation).
  - **After that:** fix clear defects in Abdul's own code as goodwill if quick.
  - **Billable:** problems caused by third-party updates (WordPress, WooCommerce, plugins, hosting, payment provider) or by changes made by others.
- **Occasional changes and additions:**
  - **Pay as you go** at a suggested **AED 100 per hour**, billed in 30-minute steps.
  - Each task gets a time estimate first, and starts only after approval.
  - Larger additions (new features, new sections, Arabic) are quoted as projects.
- **Optional care plan:**
  - A suggested **AED 250 per month**, cancellable with 30 days' notice.
  - **Includes:**
    - up to 2 hours of small changes a month (unused time does not carry over);
    - a monthly check of WordPress, WooCommerce and plugin updates, done on staging when available;
    - confirmation that backups exist;
    - a check that order emails still arrive;
    - a reply within 1–2 working days.
  - Extra time at the hourly rate.
- **Never** commit to unlimited changes, emergency 24/7 response, or responsibility for the hosting provider or payment provider.

All rates are suggestions for Abdul to approve. They do not change the AED 1,850 project fee.

---

## 16. Kick-off meeting (internal goals behind the client agenda)

The client agenda is on page 11 of the onboarding PDF (about 45 minutes). Internal goals for each part:
1. **Roles:** name the decision-maker; get contacts for marketing, products and IT; agree to a WhatsApp group.
2. **Requirements:** hear the client's list. Ask the 10 design questions (onboarding page 6). Note scope risks; **do not agree to extras on the call**. Say they will be confirmed in writing.
3. **Products:** walk through the sheet. Get quick answers to D1, D2, D4 and D8 if possible.
4. **Orders:** get the recipients list, the status allowlist (8.5), and whether staff should use Order Staff or Shop manager.
5. **Access and domain:** agree who does each item and when; .ae registrar; Cloudflare account email.
6. **Timeline:** confirm that day 1 is when access and materials are in, and the two 3-day review windows. Share the weekly update rhythm (for example a short status every Thursday).

Afterwards, send a short written summary of the decisions to the client the same day.

---

## 17. Internal readiness checklist (Abdul)

- [ ] Reply sent to the client; onboarding PDF and product sheet attached.
- [ ] Bank details sent in a separate message. Advance received. Simple receipt issued.
- [ ] Any tax or work-authorisation rules that apply to freelance income checked.
- [ ] GitHub: Claude GitHub App installed on `abdulaz06/global-aroma-website` (and the plugin repo), or a manual push routine agreed.
- [ ] Vercel `git connect` done, or the demo frozen. Cloudflare plan ready.
- [ ] Local WordPress for plugin development (LocalWP on Windows, or wp-env with Docker).
- [ ] Password manager ready for Abdul's own credentials. 2FA on GitHub, Google, Hostinger and WordPress.
- [ ] Private, encrypted location for backups (never in the repo).
- [ ] Intake list for materials, decision log and change log (`docs/04-decisions.md` can continue).
- [ ] Calendar: review windows, UAE weekend, university commitments.
- [ ] Findings-report template and weekly-update template ready.

---

## 18. Templates

**Findings report (day 3), client-facing, simple English:**
> Subject: Global Aroma: store review and next steps
> 1. What we checked. 2. What is working. 3. What is not working, and the likely cause. 4. What we will change (needs your approval). 5. Anything outside the agreed scope (with a price). 6. Confirmed timeline.

**Weekly update (WhatsApp):**
> This week: … · Next week: … · Needed from Global Aroma: … · Timeline: on track / moved by N days because …

**Change request reply:**
> Thank you. This is a new request outside the agreed scope. The estimated cost is AED … and it would take about … days. Please confirm if you would like to proceed.

---

## 19. Reference: the four reference websites

The client shared Air Aroma, ScentAir, Aroma 24/7 and ISCENT as references (reviewed 30 Nov; the full analysis is in the internal planning doc https://claude.ai/artifact/KmhZwxxwdiiL3B9QHVpgkT). In short:
- The **scent-marketing companies** (Air Aroma, ScentAir) lead with business outcomes, industries and consultation requests.
- **Aroma 24/7** combines a UAE retail shop for machines and oils with business services.
- **ISCENT** pairs a consumer shop with a fragrance-finder quiz.

Use them for structure and quality cues only. **Do not copy features, text or design.** Wait for the client's answers to the design questions before changing direction.

---

## 20. Open questions log (fill in as answers arrive)

| # | Question | Owner | Answer | Date |
|---|---|---|---|---|
| Q1 | Decision-maker and section contacts | Client | | |
| Q2 | Client's website requirements (folder 07) | Client | | |
| Q3 | Store setup inventory (versions, theme, plugins, HPOS, gateway) | Abdul (day 1) | | |
| Q4 | Cause of the order email problem | Abdul (day 2) | | |
| Q5 | Staff role choice (Order Staff or Shop manager) and status allowlist | Client | | |
| Q6 | Notification recipients | Client | | |
| Q7 | .ae registrar and account email | Client | | |
| Q8 | Cloudflare account owner email | Client | | |
| Q9 | Catalogue decisions D1–D16 | Client | | |
| Q10 | Brand guidelines exist? Keep the demo palette? | Client | | |
| Q11 | Test order arrangement (who pays and refunds) | Client | | |
| Q12 | Post-launch support terms | Abdul (before launch) | | |
