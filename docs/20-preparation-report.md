# 20 — Preparation report (Phase 0)

Branch `commercial`, prepared 7 Dec 2026, before day 1. No live system was changed. Sections are added per workstream.

## Repo health

Checked on 7 Dec 2026 on Windows 11, Node 24.22, npm 11.19.

### Dependencies

`npm outdated`: everything is within a patch or minor release of the latest, except TypeScript.

| Package | Current | Latest | Recommendation |
|---|---|---|---|
| astro | 7.4.13 | 7.4.14 | Patch. Take it with the next `npm update` |
| preact | 11.2.0 | 11.3.0 | Minor. Take it with the next `npm update`; re-run the staff tests |
| @astrojs/sitemap, sharp, @playwright/test, fontsource packages | patch behind | — | `npm update` |
| typescript | 6.0.3 | **7.0.2** | **Major. Not applied.** `@astrojs/check` 0.9 pins its own language server; upgrade only when `@astrojs/check` supports TS 7, on a branch, with `npm run check` green |

`npm audit`: 1 advisory (critical) for `cross-spawn` 7.0.6, reached through `execa` as an **optional peer** dependency. It is listed in the lockfile but **not installed** (`npm ls cross-spawn` is empty), and the site never spawns processes at runtime. Not applied, to keep the lockfile unchanged in this phase. `npm audit fix` can be run with the next routine update.

`npm ci` warns that esbuild's install script is not yet in npm's `allowScripts` list. Builds work; review with `npm install-scripts ls` if the warning becomes an error in a future npm.

### Dead or superseded code from Phase B

| Code | State | Action taken |
|---|---|---|
| `src/lib/server/staff-guard.ts`, `woo-orders.ts` | Not imported by any page. Only `tests/unit/staff.test.ts` uses the guard | Marked `@deprecated` (superseded by the WordPress plugin, brief §8). **Not deleted:** still covered by tests. Delete with its test once the plugin runs on staging |
| `/api/staff/orders.json`, `/api/catalog.json` | Already removed in the demonstration | The Playwright test that asserts both return 404 stays |
| Comments in `src/lib/catalog/*` and `src/scripts/shop.ts` that describe the removed Phase B sync (`src/generated/catalog.json`, `/api/catalog.json`) | Stale | Updated in workstream B |
| `src/generated/` in `.gitignore` | No longer written | Left in place (harmless) |

### Production-readiness gaps (before this phase)

| Gap | Where it is handled |
|---|---|
| Demo-only routes, the preview bar, concept labels and `noindex` were unconditional | `PUBLIC_DEPLOY_TARGET` (this phase, workstream A) |
| Headers only in `vercel.json`; the new host is Cloudflare Pages | Generated `_headers` / `_redirects` (workstream A), `docs/19` |
| `@astrojs/sitemap` installed but not configured | Configured for production only (workstream A) |
| Catalogue is a dated snapshot with verified cart links for 2 variations only | Live Store API module with validation and per-variation cart links (workstream B) |
| No staff order screen connected to real orders | WordPress plugin (workstream C) |
| CI ran only on `main` and did not run unit tests | Workflow now runs on `main` and `commercial`, with unit tests and per-target build tests |
| 11 AI-generated concept photographs | **Still open.** Content-dependent (brief §5). The production build prints a warning listing them |
| `/brief` (quote builder) is linked from many calls to action, and the brief removes it from production | Production redirects `/brief` to `/contact/` and hides the "Add to brief" controls. The design phase should replace those calls to action (Q2, Q10) |

## Live catalogue pipeline (workstream B)

### What was built

| Piece | File | Notes |
|---|---|---|
| Store API reader | `src/lib/catalog/store-api.ts` | GET only. Paginates by `X-WP-TotalPages`; lists variations with `?type=variation` (2 requests for all 182) and fetches individually only those the listing misses. Bounded concurrency (default 6), 12 s timeout, 2 retries on 5xx/429/network errors, hard request budget (default 400) |
| Normalisation and validation | `src/lib/catalog/normalize.ts` | Minor units; each variation's own price, purchasability, stock and attributes; HTML entities and non-breaking spaces decoded. **Fails** (no longer drops silently) on a foreign permalink, an unexpected category or product type, a store-purchasable item with no price, implausible prices (AED 1–100,000, products and variations), duplicate product or variation IDs, fewer than 60% of the previous count (62), or a variation that could not be read |
| Source selection | `src/lib/catalog/load.ts`, `source.ts` | `CATALOG_SOURCE=snapshot` (default outside production) or `live`. Production accepts only `live`, and any failure throws with a readable list of problems. Pages import `source.ts` directly (top-level await, one read per build); nothing is read from a generated file |
| Cart links | `src/lib/catalog/cart.ts` | From each variation's own attributes: `attribute_<taxonomy>` for global attributes, `attribute_<sanitised name>` for local ones. No link when a value is empty or null ("any"), when the parent does not define the attribute, or when the item is unpriced or unpurchasable |
| Notes from attributes | `src/lib/catalog/notes.ts` | Default names `Top notes`, `Heart notes`, `Base notes`, `Fragrance family`; override with `CATALOG_NOTE_ATTRIBUTES` (JSON). Store notes take precedence over the overlay; without them the overlay applies as before |
| Mock Store API | `tests/fixtures/store-api/mock-store.ts` | Serves the snapshot's public facts in the Store API shape, or replays a cached audit. Used by unit tests, build tests and CI, so they never contact the store |
| Audit | `scripts/catalog-audit.ts` (`npm run catalog:audit`) | The one permitted read: concurrency 2, budget 70, responses cached in `.cache/store-api/` (git-ignored), refuses a second read within 24 h; `--replay <dir>` re-analyses offline |

Demo behaviour is unchanged: the snapshot keeps direct cart links only for the two variations verified on 27 Nov (the snapshot's other variations carry no attributes, so no links).

### How it was verified

| Command | Result |
|---|---|
| `npm run test:unit` | 38 passed (was 12): pagination, missing-variation fallback, retry and timeout, request budget, concurrency limit, each validation failure, 60% threshold edge, source rules, cart links (taxonomy, local, "any", undefined attribute, unpriced), notes mapping, entity decoding, the Mainsail case |
| `npm run test:build` | 9 passed: demo/preview/production routes and headers; production build fails on an injected HTTP 500 and on an invalid catalogue; production refuses the snapshot; a good live build renders a cart link for every purchasable variation and shows store-attribute notes |
| Production build replaying the real 7 Dec responses (local mock, no network) | Passed validation; 58 direct cart links on `/shop` |
| Cart URLs vs the store's own `add_to_cart.url` | All 45 variation links identical. For simple products the Store API returns a URL relative to the API request (`/wp-json/…&add-to-cart=ID`), so the site uses WooCommerce's product-page form `…/product/<slug>/?add-to-cart=<id>` |

**Not verified:** that each link actually adds the right item to a cart. That needs staging or a removable test cart (brief §7.3) and was deliberately not attempted (no cart or add-to-cart requests to the store).

### Store API read: facts (7 Dec 2026, 13:34 UTC)

One read of `https://globalaroma.me/wp-json/wc/store/v1/products`, GET only, concurrency 2.

| Fact | Value |
|---|---|
| Requests | **3** (1 product page of 100, 2 variation pages), all HTTP 200, no retries |
| Response times | 1,546 / 935 / 817 ms (total 3.3 s) |
| Products | 62: 48 oils, 14 diffusers; 46 variable, 16 simple. `X-WP-Total: 62` |
| Purchasable | 59 products. Unpriced: 5426 GA-OV-5 Pro, 5499 Rad 0, 5500 Reed Diffusers & Candles |
| Stock | All 62 in stock; no low-stock values |
| Variations | 182, all read. **46 purchasable, all `Volume=500ml`.** Every 100/250/300 ml variation and every empty-value variation is unpriced and not purchasable |
| Variation attribute | Global attribute **`Volume`, taxonomy `pa_volume`** (cart parameter `attribute_pa_volume`). Term slugs `100ml`, `250ml`, `300ml`, `500ml` (names equal slugs). 14 variation attribute values are empty |
| Odd case: 5400 MAINSAIL | Has **two** variation attributes named "Volume": the global `pa_volume` and a local "Volume" (single term `300`) whose value is `null` on every variation. This is the "500ml/null" in brief D3. The site gives it no direct cart link (the store would ask for the second value); it links to the product page |
| Other attributes | `pa_volume` = 500ml as a non-variation attribute on the one-size oils 5239 White Beach and 5531 Smoky Frost; `pa_colour` = Black on 5373 and 5374. **No note attributes yet** (expected; brief §7.4) |
| Store's own variation add-to-cart URL | `…/product/french-open/?attribute_pa_volume=500ml&variation_id=5292&add-to-cart=5234` (same pattern the site builds) |
| Name encoding | Names arrive HTML-encoded (`REED DIFFUSERS &#038; CANDLES`); `F Air` contains a non-breaking space. Both now decoded |
| Server headers | `server: LiteSpeed`, `platform: hostinger`, `panel: hpanel`, `x-powered-by: PHP/8.3.37`, `content-security-policy: upgrade-insecure-requests`, `x-content-type-options: nosniff`, `x-robots-tag: noindex`, `alt-svc: h3` |
| Caching hints | **`last-modified: Thu, 08 Oct 2026 07:13:13 GMT`** on the product list. No `cache-control`, no `x-litespeed-cache` header |
| CORS | `access-control-allow-credentials: true`, methods `OPTIONS, GET, POST, PUT, PATCH, DELETE`, `vary: Origin` (WordPress REST defaults) |
| Rate limiting / WAF | None seen: no `retry-after`, `x-ratelimit-*`, challenge page or block for Node's default `fetch` client |

### Differences since the 27 Nov snapshot

**None in the data.** Same 62 IDs, names, slugs, SKUs, categories, types, prices, purchasability, images and variation IDs. All 178 variation prices and purchasability flags the snapshot inferred ("only 500 ml is priced") are now confirmed by direct reads. The only differences were encoding (`&#038;`, a non-breaking space), which the normaliser now decodes.

**Proposal (needs Abdul's approval, not applied):** mark all 182 variations in `snapshot.ts` as verified, with their `pa_volume` attributes, and record 7 Dec 2026 as the snapshot date. That would give the **demo** direct cart links for 45 more oils. Not done, because the snapshot is a reviewed artefact and the prompt says not to change it without approval.

### New risks and facts

1. **Possible REST response caching (LiteSpeed).** All three responses carried the same `Last-Modified: Thu, 08 Oct 2026 07:13:13 GMT`. The benign reading is that it reflects the last product change (the product images are from October 2026 uploads). The risky reading is a cached response. If LiteSpeed Cache (or Hostinger's cache) caches Store API responses, a rebuild could read stale prices and miss the "within a few minutes" target. **Check on day 1:** LiteSpeed Cache → Cache → "Cache REST API", and whether a product save purges it. Then confirm on staging that a price change appears in the next read. Unconfirmed: a header only.
2. **MAINSAIL needs a store fix** (remove the stray local "Volume" attribute) before it can have a direct cart link. Already covered by D3 (Q9).
3. **Build time and quota:** the full catalogue read is 3 requests and about 3 s. It is not a factor for the 500-builds-a-month budget.
4. The read from this machine was not blocked. A read from Cloudflare's build network is still to be tested on day 2 (brief §11), because WAF rules often treat datacentre IP ranges differently.

## Staff order screen plugin (workstream C)

### What was built

`wordpress/ga-order-screen/`: "Global Aroma Order Screen", version 0.1.0, to brief §8. The install guide, configuration and the 15-step staging test plan are in its `README.md`.

| Piece | File | Notes |
|---|---|---|
| Bootstrap | `ga-order-screen.php` | Declares HPOS compatibility. Requires WooCommerce and PHP 7.4. If WooCommerce is missing, it shows an admin notice instead of a fatal error |
| Role and capabilities | `includes/class-roles.php` | Adds the `ga_view_orders` and `ga_update_order_status` capabilities. Creates the role `ga_order_staff`, labelled **"Staff user"**, with `read` plus both capabilities. Also grants both capabilities to administrator and shop_manager. The staff user lands on the screen after login, has no Dashboard, has WooCommerce's admin block bypassed for this role only, and has no Application Passwords |
| Allowlist | `includes/class-transitions.php` | Defaults from brief §8.5: processing→completed, processing→on-hold, on-hold→processing; pending→on-hold is off. Administrators toggle these in Settings, and there is a filter for code. Refunded, cancelled, failed, trash and draft can never be targets, even through the filter |
| REST API `ga-orders/v1` | `includes/class-rest.php` | Routes: `GET /orders`, `GET /orders/{id}`, `GET /orders/changes?since=`, `POST /orders/{id}/status`. Each route has a capability-based `permission_callback` and uses cookie + `wp_rest` nonce authentication. Every argument is validated against a schema. Status changes are attributed with `update_status()` and the brief's note text, plus `_ga_status_changed_by`/`_at` meta. Concurrent changes are refused with a required `expected` status and a per-order lock |
| Field mapping | `includes/class-order-mapper.php` | Returns the same shape as `src/staff/types.ts`. Uses WooCommerce CRUD getters only. Returns no payment tokens, card or gateway meta, IP or user agent, private item meta or HTML |
| Admin page and settings | `includes/class-admin.php` | Adds the top-level "Order screen" menu. Config is passed as typed JSON. Settings (allowlist, rebuild switch) need `manage_woocommerce` and are protected by a nonce |
| Rebuild trigger | `includes/class-rebuild-trigger.php` | Off by default. Schedules one Action Scheduler job about 2 minutes after the last product change, which POSTs to `GA_DEPLOY_HOOK_URL` (a constant in `wp-config.php`; HTTPS only; no redirects; the URL is never stored or shown). Limits: at most 10 minutes of postponement, at least 5 minutes between rebuilds, at most 15 a day. With the constant unset, it never schedules or sends a request |
| Uninstall | `uninstall.php` | Removes the role, the capabilities and the plugin's own settings and scheduled job. Never touches orders, notes or order meta |
| UI | `ui/*.tsx` → `assets/` (esbuild, 37 KB JS) | Ported from `StaffApp.tsx` with the same `staff.css` and brand fonts (Latin subset; OFL licences shipped). Status tabs with counts, search, date range, paging and phone cards. Detail drawer with history and attribution. Confirmation before a status change, with an optional note (required when the change would mark an unpaid order as paid). Polls every 60 s, pausing while the tab is hidden. Toast, counter and tab title for new orders. Optional tone, off by default and remembered. Optional desktop alerts, only after a click. Text nodes only, 44 px targets |
| Local WordPress | `wordpress/playground/`, `scripts/wp/playground.mjs` | WordPress Playground CLI (no Docker, no local PHP). Has blueprints for HPOS on and legacy storage. The seed holds synthetic data only: 10 products, 30 orders across statuses, users `staff`, `manager`, `customer` and `subscriber`. Outbound networking is off |
| Tooling | `scripts/wp/plugin.mjs` | `build`, `lint` (PHP syntax on 7.4 and 8.3 through php-wasm, plus UI `tsc`) and `zip` (reproducible, no source maps, scanned for deploy hook URLs) |

### How it was verified

| Command | Result |
|---|---|
| `npm run plugin:lint` | PHP 7.4 and 8.3: 8 files, no syntax errors. A deliberate negative check confirmed that PHP 8-only syntax fails under 7.4. UI types: ok |
| `npm run test:plugin-unit` | 6 runs (PHP 7.4 and 8.3 × no hook / http hook / https hook), **60 assertions each version**, all pass. Covers: the allowlist and filter hardening; field mapping without payment data, IP or HTML, and with gateway notes hidden; the "marks paid" rule; the rebuild trigger making no request without the constant, the debounce, the limits, the daily reset, the switch-off, and the URL never being stored |
| `npm run test:wp` | 20 Playwright tests (10 × HPOS on, 10 × legacy) against Playground with WordPress 7.1.5, WooCommerce 11.3.1 and PHP 8.3, **all pass**. Covers: 401 when logged out; the storage mode; the staff user sees the screen but not WooCommerce, products or settings; an allowed change recorded with "Status changed by Sample Staff via the order screen." plus the note; refused transitions (403), a missing `expected` (400), a stale `expected` (409) and the "marks paid" note requirement; no secrets or HTML in the payload; admin and shop manager see everything; customer and subscriber get 403; the phone layout with 44 px targets; a new order raising a toast and the counter |
| `npm run plugin:zip` | `wordpress/dist/ga-order-screen-0.1.0.zip`, 17 files (including README and font licences), about 135 KB |

**Security review.** A separate fresh-eyes security review of the plugin found no High findings. All Medium and Low findings were fixed and tested:

| # | Finding | Fix |
|---|---|---|
| M1 | Stock changes from customer orders count as product changes. A stream of orders could exhaust the build quota, or postpone the rebuild indefinitely | Max-wait of 10 minutes, a minimum gap of 5 minutes and 15 rebuilds a day (filterable); unit-tested |
| M2 | On hold → Processing on an unpaid bank-transfer order tells WooCommerce it is paid (sets a payment date, reduces stock, sends the email) | A warning on screen plus a **required note**, enforced by the server (400). Whether to allow the change at all is a client decision (Q5) |
| M3 | Race between two simultaneous changes; `expected` was optional | `expected` is now required, plus a per-order lock (`add_option`) and a fresh read under the lock |
| L4 | The `update_status()` result was not checked | The order is re-read and the call returns 500 without adding a note if the status did not change |
| L5 | All private notes, including gateway and fraud details, were shown to staff | Staff see only customer notes, notes written by people, WooCommerce status-change notes and their own notes from this screen (marked with comment meta, because WooCommerce records a staff user's note as a system note) |
| L6 | Trashed or draft orders could be read by ID | Now 404 |
| L7 | Role "upgrade" ran on every request and re-granted capabilities an administrator had removed | The option is autoloaded, and capabilities are re-granted only when the role version changes. Also re-granted after WooCommerce installs `shop_manager` |
| Info | No Application Passwords for staff users; `search` limited to 100 characters, `page` to 200; Playground downloads WordPress/WooCommerce (development only) | Done or documented |

**Not verified:**
- **PHPCS and Plugin Check.** Composer and PHP are not installed here, and Docker was not used. The commands are in the README, to run on staging or in a PHP CI job. The code follows WordPress conventions (escaping, nonces, prefixed names, i18n), but compliance is **not proven**.
- The **store's real environment**: its theme, other plugins, payment gateway, caching and email. The README staging test plan covers this.
- That the plugin's status emails reach customers. Playground cannot send mail.
- The rebuild POST against a real Cloudflare deploy hook. It was tested with a stubbed HTTP call only.
- The order screen on iOS Safari. Tests ran in Chromium only.
- Polling and alert behaviour over hours of real use. The unit of polling was tested (one change, one toast); the long-running behaviour was not.

## Runbooks (workstream D)

`docs/21-runbooks.md` covers:
- backup with a restore drill;
- the staging workflow, including stopping real customer emails and putting the gateway in test mode on staging;
- plugin install and update;
- the catalogue rebuild flow, with failure handling;
- Cloudflare deploy and rollback;
- the launch-day checklist: .ae domain, indexing, information-page redirects with the never-redirect list, and the test order;
- post-launch checks.

It references brief §11 and docs 13 and 19 instead of repeating them, and marks `docs/14` as superseded by the .ae plan.

## Built and verified: whole branch

Results of the final run on 7 Dec 2026 (Windows 11, Node 24):

| Check | Result |
|---|---|
| `npm run check` | 0 errors, 0 warnings, 5 hints. This first failed on 10 strict type errors in workstream B's test fixtures, which were fixed in commit "Tests: fix strict type errors…" |
| `npm run test:unit` | 38 passed |
| `npm run build` + `npm test` (demo, Playwright desktop + mobile) | 53 passed, 3 skipped by design (desktop-only or mobile-only tests on the other project) |
| `npm run test:build` (demo / preview / production / failure modes) | 9 passed |
| `npm run plugin:lint`, `test:plugin-unit`, `test:wp` | See workstream C |

**Demo unchanged.** The demo build has the same 89 files as `main`, and its HTML is byte-identical except `staff-demo`, which embeds build-time timestamps (`tests/build`). `public/proposal/` was not touched. Nothing was pushed to `main`.

**Live systems.** One read-only Store API read (3 GET requests, workstream B). No other contact with the store, its hosting, DNS, email or payment provider. No deployments, accounts, purchases or domain actions.

## Risks and facts for the commercial phase

New since the brief's §14 list:

1. **Store REST responses may be cached** (`Last-Modified` 8 Oct 2026 on every response; LiteSpeed). Check on day 1 (workstream B, risk 1).
2. **On hold → Processing for unpaid orders.** It is in the brief's default allowlist, but in WooCommerce it means "paid". The plugin now requires a note; the client should decide (Q5).
3. **Customer orders trigger rebuilds through stock changes.** The plugin limits this (15 a day), but the 500-a-month budget should be watched in the first month. The daily safety-net rebuild is still to be set up once the hook exists.
4. **Staff users see some order history.** Gateway and system notes are hidden, but notes written by administrators are shown. Agree this with the client.
5. **Staging copies contain real customer data and live gateway settings.** Disable outgoing customer email and use gateway test mode on staging before any test (runbook 2).
6. **PHPCS / Plugin Check not run.** Run them once on staging or in CI before the live install.
7. **WordPress Playground in CI downloads WordPress and WooCommerce** from wordpress.org on each run. If that is slow or unavailable, `test:wp` fails without any fault in the code. The other checks are independent of it.
8. Workstream A judgements, still open for review:
   - `/brief` redirects to `/contact/` in production, so the design phase must replace the "Add to brief" calls to action;
   - `/sig/*` is kept because live pages use it;
   - the 11 concept photographs still need replacing or written approval.

## Open questions mapped to brief §20

| # | Question | What this phase needs from it | Where it shows in the code or docs |
|---|---|---|---|
| Q1 | Decision-maker and section contacts | Who approves the allowlist, the staff list and the launch | Runbook 6 preconditions |
| Q2 | Client's website requirements | Replacement for the `/brief` calls to action; page content | `integrations/targets.mjs` (redirect), report "Repo health" |
| Q3 | Store setup inventory | Whether staging and on-demand backups exist on the Hostinger plan; HPOS state; caching plugin (REST caching); gateway callback URLs for the never-redirect list; actual information-page URLs for redirects | Runbooks 1, 2 and 6 (TODOs); report B risk 1 |
| Q4 | Cause of the order email problem | Not assumed. Diagnosis only (`docs/13`) | — |
| Q5 | Staff role choice and allowlist | Staff user or Shop manager; keep On hold → Processing?; switch on Pending → On hold? | `class-transitions.php` TODO(Q5); README "Allowed status changes" |
| Q6 | Notification recipients | Which staff users to create | Runbook 3 |
| Q7 | .ae registrar and account email | Domain on Cloudflare DNS before launch | docs/19 §5; runbook 6 |
| Q8 | Cloudflare account owner | Project, deploy hook, daily rebuild | docs/19; runbooks 4 and 5 |
| Q9 | Catalogue decisions D1–D16 | MAINSAIL duplicate attribute (D3); only 500 ml priced (D8); notes data | Report B |
| Q10 | Brand guidelines | Order screen and site styling; currently the demo palette | `ui/order-screen.css` |
| Q11 | Test order arrangement | Staging test plan step 3; launch test order | README test plan; runbook 6D |
| Q12 | Post-launch support terms | 30-day defect window; access removal; hook rotation | Runbook 7 |

## 25-day plan with Phase 0 in place

The calendar below follows brief §4. The client's windows (content, rounds 1 and 2, approvals) set the dates; Phase 0 removes engineering effort, not waiting time.

| Days | Planned work | Now ready from Phase 0 | Still to do |
|---|---|---|---|
| 1 | Access, backup, inventory | Backup and restore runbook; inventory list (brief §11) | Do the backup and restore drill; answer Q3 |
| 2–3 | Email diagnosis, findings report | `docs/13` (unchanged) | Diagnosis; Store API read from a cloud runner; REST cache check |
| 4–5 | Standard email setup, staff logins, app alerts | Plugin zip and staging test plan | Q5/Q6 decisions; plugin on **staging**; SMTP after approval |
| 6–7 | Design preview | Deploy targets; preview build with `noindex` | Content and design work (Q2, Q10) |
| 8–10 | Round 1 window | — | Client feedback |
| 11–17 | Full build, shop connection, staff screen | Live catalogue module with validation, cart links and notes mapping; plugin built and tested; Cloudflare headers/redirects; CI | Remaining pages; notes attributes and CSV import on staging (D-decisions); Cloudflare project (Q8); deploy hook and daily rebuild; checkout restyle on staging; test add-to-cart links on staging; PHPCS/Plugin Check |
| 18–20 | Round 2 window | — | Client feedback |
| 21–24 | Final changes, production plugin install, test order, QA | Runbooks 3 and 4; acceptance-test mapping | Live plugin install after backup and approval; iOS Safari QA; Lighthouse |
| 25 | Launch | Launch-day checklist with rollback per step | Domain, redirects, indexing, training |

**Effort saved:**
- Phase 0 covers most of the engineering for days 11–17: the catalogue connection, the order screen plugin and the hosting configuration, plus the runbooks.
- We estimate **about 5 working days of effort saved out of 25**.
- That time becomes buffer for client-dependent delays and the content work. The launch date itself still depends on the client's windows and the day 3 findings (brief §4: no fixed date before the findings report).
