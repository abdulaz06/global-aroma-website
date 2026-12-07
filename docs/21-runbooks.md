# 21 — Runbooks: backup, staging, plugin, rebuilds, deploy, launch

Step-by-step procedures for the commercial phase. The brief (`docs/18-implementation-brief.md`) is the source of truth; this document says *how*, not *what*.

**Rules that apply to every runbook (brief §0):**
- No change to the live store, its hosting, DNS, company email or payment provider without Abdul's explicit approval in the same session.
- Back up first, and use staging first.
- No secrets in the repo, chat, tickets or logs.
- Real customer data stays on the store's server.

**Related documents:**
- Week 1 discovery (inventory, email diagnosis, findings report): brief §11. Do not repeat it here.
- Order-email troubleshooting: `docs/13-notification-troubleshooting.md`, not repeated here.
- Cloudflare Pages settings, domain and rollback detail: `docs/19-cloudflare-pages.md`.
- Order screen plugin install, configuration and staging test plan: `wordpress/ga-order-screen/README.md`.
- `docs/14-migration.md` describes an earlier plan that moved the store to a subdomain. **It is superseded:** the store stays at globalaroma.me and the new site goes on globalaroma.ae (brief §7.6).

Each runbook ends with a record line. Copy it into the project log with the date, who did it, and the result.

---

## 1. Backup and restore drill

**When:** before *any* change to the store, including:
- plugin install or update;
- theme or CSS changes;
- SMTP setup;
- CSV import;
- WooCommerce settings changes.

Also once in week 1 as a drill.

**Back up:**
1. Note what is about to change and why. Keep a single sentence in the log.
2. In Hostinger hPanel, open **Websites → globalaroma.me → Backups** and create a backup, or confirm one from today exists.
   - Download **both** the database and the files (at minimum `wp-content/`).
   - TODO (day 1, brief §11): confirm the exact hPanel menu names and whether on-demand backups are included in the plan (Q3).
3. Name the downloads `globalaroma-me_<YYYY-MM-DD>_<HHMM>_db.sql.gz` and `globalaroma-me_<YYYY-MM-DD>_<HHMM>_wp-content.zip`.
4. Store them in the company's private storage (the shared Drive folder agreed at onboarding). **Never** store them in the repo, on a personal laptop beyond the transfer, or in chat. They contain customer data.
5. Check the size is plausible (not a few KB). Check the archive opens and the SQL file starts with a dump header.
6. Record: `Backup <date time>, db <size>, files <size>, location <folder>, by <name>`.

**Restore drill (once, on staging, never on live):**
1. Create a staging copy (section 2), or use an existing one.
2. Restore the downloaded database and `wp-content/` onto **staging** using Hostinger's restore, or import through phpMyAdmin and upload the files.
3. Check the following:
   - the staging site loads;
   - wp-admin login works;
   - the product count matches;
   - the latest order seen in the backup is present;
   - the permalinks work.
4. Write down how long the restore took. That is the realistic recovery time if a live change goes wrong.
5. Record: `Restore drill <date>, <minutes>, result <ok / issues>`.

**Restoring live (only if a live change failed, and only with Abdul's approval):**
1. Use the backup taken immediately before the change.
2. Prefer restoring only what changed. For example, deactivate a plugin or re-upload the previous plugin zip, rather than restoring the whole database.
3. **A full database restore loses orders placed since the backup.** Export those orders first (WooCommerce → Orders, filtered by date), or avoid a full restore.

---

## 2. Staging workflow

**When:** every plugin, theme/CSS, SMTP and product import change goes to staging first (brief §0 rule 3).

1. **Create:** Hostinger hPanel → **Staging** (if the plan includes it) → create a staging copy of globalaroma.me.
   - TODO (day 1): confirm staging is available on the plan (Q3). If it is not, agree an alternative with Abdul before any change, such as a temporary subdomain copy. Do not guess.
2. **Protect it immediately.** A staging copy contains real customer data and live gateway settings.
   - **Settings → Reading → Discourage search engines**, and HTTP authentication if Hostinger offers it.
   - **Stop real emails to customers.** Disable outgoing mail on staging (an SMTP plugin's "disable email" option, or a mail-catching plugin), with Abdul's approval. Otherwise a status change on staging can email a real customer.
   - **Payment gateway in test mode**, or disabled, on staging. Never take a real payment on staging.
   - Disable the order screen's rebuild trigger on staging unless you are testing it (it is off by default).
3. **Test data:** create only synthetic test orders and customers:
   - `example.com` emails;
   - `+971 50 000 0xxx` phones;
   - "Sample Customer" names.

   Do not copy real orders out of staging.
4. **Make the change** on staging. Run the relevant test plan (for example the plugin README test plan, or a checkout test).
5. **Record** what was tested, with screenshots that contain no customer data.
6. **Promote to live** only after:
   - Abdul's approval;
   - a fresh backup (section 1);
   - repeating the same steps on live in a quiet hour (Dubai time, outside the client's busy period).
7. **Afterwards:** delete the staging copy when it is no longer needed, or refresh it before the next round. Old copies hold stale customer data.

---

## 3. Order screen plugin: install and update

Full details, configuration and the 15-step manual test plan: `wordpress/ga-order-screen/README.md`. Short form:

1. Build the zip on a clean checkout: `npm ci && npm run plugin:lint && npm run test:plugin-unit && npm run plugin:zip`. Output: `wordpress/dist/ga-order-screen-<version>.zip`. CI also builds it as an artefact.
2. **Staging:** Plugins → Add New → Upload → Activate. Create staff users with the **Staff user** role. Run the README test plan, including HPOS on and off if staging allows.
3. **Decisions needed first:**
   - Q5: Staff user or Shop manager, and which status changes are allowed;
   - Q6: who the staff users are.
4. **Live:** backup (section 1), Abdul's approval, upload, activate, create the agreed staff users (each person their own account; they set their own passwords from the WordPress email). Then check:
   - one synthetic order view, or a real recent order by a store admin;
   - the staff user can see the screen and nothing else.
5. **Update:** upload the new zip and choose "Replace current with uploaded". Settings and users are kept. Re-run README steps 2, 4 and 6 on staging first.
6. **Remove:** deactivate and delete. The role is removed; orders and notes are untouched.
7. Record: `Plugin <version> on <staging/live>, <date>, tests <n/15 passed>, by <name>`.

---

## 4. Catalogue rebuild flow

How a change in WooCommerce reaches globalaroma.ae (brief §7):

```
Product edited in WooCommerce
  → order screen plugin schedules ONE job ~2 min after the last product change (debounce)
  → job POSTs to the Cloudflare Pages deploy hook (GA_DEPLOY_HOOK_URL in wp-config.php)
  → Cloudflare builds: reads the public Store API (read-only), validates, renders
      ├─ valid   → new deployment goes live
      └─ invalid → build FAILS, the previous deployment stays live (fail closed)
Daily scheduled rebuild as a safety net (GitHub Actions or a Cloudflare cron Worker)
```

**Set up (once, phase 4):**
1. Create the deploy hook in Cloudflare (docs/19 §4). The URL is a secret.
2. The store admin adds `define( 'GA_DEPLOY_HOOK_URL', '…' );` to `wp-config.php` on **staging** first, then live. Either the admin does it themselves or does it on a screen-share; the URL is never sent in chat.
3. Order screen → Settings → switch on "Rebuild the website after product changes".
4. Test: edit two products within a minute. Expect:
   - one scheduled action under **Tools → Scheduled Actions**, group `ga-order-screen`;
   - one Cloudflare build about 2 minutes later;
   - "Last rebuild request: … ok: HTTP 200" in Settings.
5. Daily rebuild: a scheduled workflow or Worker that POSTs to the same hook, with the URL stored as a secret. Not built yet: it needs the hook first (docs/19 §4).

**Manual rebuild:** Cloudflare Pages → the project → Deployments → **Retry deployment** on the latest production deployment. Or save any product in WooCommerce (this needs the trigger switched on).

**When a build fails:**
1. Open the failed deployment's build log. The catalogue step prints a readable list ending with "The previous deployment stays live". For example:
   - "no products";
   - "fewer than 60% of the previous count";
   - "purchasable without a price";
   - "permalink outside globalaroma.me";
   - "unexpected category";
   - HTTP errors from the Store API.
2. **If it is a data issue in the store** (for example a new purchasable product with no price, or a new category): tell the client in simple language what to fix in WooCommerce. The next product save rebuilds.
   - A new category is a deliberate guard. Adding it to `CATALOG_CATEGORIES` is a code change, made only after the client confirms.
3. **Store unreachable or rate-limited** (5xx, 429, timeouts):
   - check the store is up;
   - check for a security plugin or WAF blocking Cloudflare's build servers (brief §14);
   - retry later.

   The live site is unaffected meanwhile.
4. **If the count dropped on purpose** (the client unpublished many products), set `CATALOG_PREVIOUS_COUNT` in Cloudflare to the new expected count for one build. Record why.

**Budget:** 500 builds a month on the free plan. Check **Deployments** weekly during heavy editing. The debounce keeps a bulk edit to one build.

---

## 5. Cloudflare Pages: deploy and rollback

Settings, variables, domain and rollback detail: `docs/19-cloudflare-pages.md`. This section is the order of operations.

**First deploy (phase 4, after Q8: company Cloudflare account, Abdul invited):**
1. Create the Pages project from the GitHub repo. Use production branch `main`, build command `npm run build`, and output `dist` (docs/19 §1).
2. Set variables (docs/19 §2):
   - Production: `PUBLIC_DEPLOY_TARGET=production`, `CATALOG_SOURCE=live`, `PUBLIC_SITE_URL=https://globalaroma.ae`.
   - Preview: `PUBLIC_DEPLOY_TARGET=preview`.
3. Push `commercial` (or a preview branch) and check the **preview** deployment:
   - the catalogue reads live;
   - `noindex` is present on the preview;
   - demo-only routes are absent;
   - add-to-cart links point at globalaroma.me.
4. Merge to `main` **only with Abdul's approval**. The production deployment goes to `<project>.pages.dev` until the domain is attached at launch (section 6).

**Normal changes:** pull request → preview deployment → review → merge to `main` → production deployment.

**Rollback (instant, no build):** Pages project → Deployments → the last good production deployment → **Rollback to this deployment**. Then fix forward through Git (revert the bad commit). See docs/19 §6.

Record: `Deploy <commit> <preview/production> <date>, checks <ok>, by <name>`.

---

## 6. Launch-day checklist (day 25)

**Preconditions (all must be true the day before):**
- [ ] Client approval in writing; second payment received (brief §12 phase 6).
- [ ] Acceptance tests brief §13 items 1–12 pass on the production deployment at `<project>.pages.dev`.
- [ ] `globalaroma.ae` registered in the company's name (Q7) and its DNS on Cloudflare: nameservers changed at least 24 h earlier (docs/19 §5 steps 1–3).
- [ ] Concept photographs replaced or approved in writing. The production build prints a warning while any remain.
- [ ] Backup of the store taken the same morning (section 1).
- [ ] Redirect map for information pages agreed (below).
- [ ] The client knows the launch window and who to call.

**A. Point globalaroma.ae at the site** (docs/19 §5 steps 4–7)
1. Add `globalaroma.ae` and `www.globalaroma.ae` as custom domains. Add the `www` → apex 301 redirect rule.
2. SSL/TLS: Full, Always Use HTTPS on. HSTS max-age is short at first (1 day).
3. Check:
   - `https://globalaroma.ae/` loads;
   - `https://www.globalaroma.ae/shop/` redirects to the apex;
   - the certificate is valid.

   **Rollback:** remove the custom domain from the project. The store is unaffected.

**B. Indexing on** (production target)
1. `curl -sI https://globalaroma.ae/` → no `x-robots-tag: noindex`. The page source has no `<meta name="robots" content="noindex">`.
2. `https://globalaroma.ae/robots.txt` allows crawling and lists the sitemap. `https://globalaroma.ae/sitemap-index.xml` loads with `.ae` URLs.
3. Demo-only pages return 404: `/review/`, `/staff-demo/`, `/studio/`, `/proposal/`. `/brief/` redirects to `/contact/`. `npm run test:build` checks this, and it is worth checking live once.
4. Optional: submit the sitemap in Search Console if the client provides access (C15).

**C. WordPress information-page redirects (on globalaroma.me, with Abdul's approval)**
1. Build the map from the day-1 inventory of the store's actual information pages:

   | Old URL on globalaroma.me | New URL on globalaroma.ae |
   |---|---|
   | TODO(Q3): About page | `/` for now: the site has no separate About page; confirm with the client |
   | TODO(Q3): Contact page | `/contact/` |
   | TODO(Q3): scent collection page(s) | `/aroma/` or the matching page |

   Only pages the client agrees to move. Each is a 301, set on the WordPress side with a redirect plugin or rules, on **staging first**.
2. **Never redirect:**
   - `/shop`;
   - `/product/*`;
   - `/product-category/*` (until agreed);
   - `/cart`;
   - `/checkout`;
   - `/my-account`;
   - `/wp-admin`;
   - `/wp-login.php`;
   - `/wp-json/*`;
   - any URL with `?add-to-cart`;
   - payment gateway callback URLs (check the gateway's settings for its return and webhook paths on day 1).
3. After applying, test each mapped URL, then smoke-test the never-redirect list:
   - a product page loads;
   - an add-to-cart link from globalaroma.ae lands in the cart with the right size;
   - `/checkout/` and `/my-account/` load;
   - `/wp-admin/` loads;
   - `/wp-json/wc/store/v1/products?per_page=1` responds.

   **Rollback:** disable the redirect rules.

**D. Final checks and handover**
1. Place the agreed test order (Q11) from globalaroma.ae through to checkout. Check:
   - it appears in WooCommerce and on the order screen;
   - the "New order" email reaches every recipient;
   - the app alert arrives.
2. Training session (record it if the client agrees). Hand over the notes.
3. Record: `Launch <date time>, domain live, redirects <n> applied, test order <id>, by <name>`.

---

## 7. Post-launch checks

**Launch day (evening) and day 1:**
- [ ] The latest Cloudflare build succeeded. Check five products: price and stock state on globalaroma.ae match the store (acceptance test 1).
- [ ] Edit one product price (agreed with the client, or a harmless field) and confirm the site updates within the target time (acceptance test 2).
- [ ] Order emails and the order screen work for real orders (`docs/13` step 7 "keep it working").
- [ ] No unexpected 404s: check the Cloudflare analytics top paths and fix any important missing redirect.

**Week 1:**
- [ ] Build count against the 500-a-month budget. Daily rebuild running.
- [ ] Raise HSTS max-age step by step (for example 1 day → 1 week → 6 months) once nothing has broken (docs/19 §3).
- [ ] Search Console (if provided): sitemap read, no indexing errors on `.ae`.
- [ ] Lighthouse mobile on the home, shop and one product view. Record the numbers (acceptance test 10).

**Within the 30-day support period (brief §12 phase 8):**
- [ ] Defects fixed and recorded. Anything new is quoted separately (brief §3).
- [ ] Written confirmation that every account is company-owned: Cloudflare, domain, Google, Hostinger.
- [ ] Abdul's temporary access removed or reduced as agreed. The `GA_DEPLOY_HOOK_URL` is rotated if it was ever exposed: create a new hook, update `wp-config.php`, delete the old hook.
- [ ] Staging copies deleted or refreshed (section 2 step 7).
