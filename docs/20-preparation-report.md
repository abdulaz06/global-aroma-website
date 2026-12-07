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
