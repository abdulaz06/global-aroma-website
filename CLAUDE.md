# Global Aroma: project rules

Website, shop connection and staff order screen for Global DWC LLC (Global Aroma, Dubai).
**Source of truth: [`docs/18-implementation-brief.md`](docs/18-implementation-brief.md).** Where docs 01–17 conflict with it, the brief wins.

## Ground rules (brief §0, short form)

1. **Never change a live system** (the store at globalaroma.me, its hosting, DNS for globalaroma.me / globalaroma.ae, company email, payment provider) without Abdul's explicit approval in the current session. Prepare, explain, wait.
2. **Back up before any store change** (files + database, dated).
3. **Staging first** for plugins, theme/CSS, SMTP and product imports.
4. **No secrets** in the repo, logs, chat or commits (deploy hook URLs, API keys, SMTP credentials, application passwords). Use env vars / provider secret storage; `.env*` stays git-ignored; document names in `.env.example`.
5. **No customer or order data outside the store.** Test data is synthetic: `example.com` emails, `+971 50 000 0xxx` phones, names like "Sample Customer".
6. **Access is delegated, never shared.** Never ask for passwords.
7. **Scope discipline** (brief §3). Out-of-scope work is flagged for a quote, never built silently.
8. **Honest status.** Say what was verified and how; mark assumptions and "not verified".
9. **Client-facing language:** clear, formal, simple English; "we" for the provider, "Global Aroma" / "the company" for the client; "staff users"; "total investment"; "staff order screen".

Also: the only allowed contact with the store from development is read-only `GET` on the public Store API (`/wp-json/wc/store/v1/products…`). Never cart, checkout, `?add-to-cart`, `wp-admin`, `wp-login`. No deployments without Abdul. No Claude/AI attribution in commits, PRs or code.

## Layout

| Path | What |
|---|---|
| `src/pages/` | Astro pages. Demo-only routes are pruned from production builds (see below) |
| `src/lib/deploy-target.ts`, `integrations/deploy-target.mjs` | `PUBLIC_DEPLOY_TARGET=demo\|preview\|production`: route pruning, `_headers`, `_redirects`, robots, sitemap |
| `src/lib/catalog/` | Catalogue: Store API client (`store-api.ts`), normalisation, validation, cart links, notes mapping, `source.ts` (the module pages import) |
| `src/data/catalog/` | Dated snapshot (dev/tests only) and the editorial overlay |
| `src/staff/`, `src/components/staff/StaffApp.tsx` | Staff order screen model and UI (demo source + REST adapter) |
| `wordpress/ga-order-screen/` | WordPress plugin: REST API, role, status allowlist, admin page, rebuild trigger |
| `wordpress/playground/` | WordPress Playground blueprint for local WP (`npm run wp:dev`) |
| `tests/` | Playwright (`tests/site.spec.ts`), unit (`tests/unit`), build-target tests (`tests/build`) |

## Commands

```
npm run dev | build | preview | check
npm run test:unit        # node:test unit tests
npm test                 # Playwright against the demo build
npm run test:build       # builds demo/preview/production into dist-<target> and checks routes + headers
PUBLIC_DEPLOY_TARGET=production CATALOG_SOURCE=live PUBLIC_SITE_URL=… npm run build   # production target
npm run catalog:audit    # the ONE permitted live Store API read (cached to .cache/, git-ignored)
npm run wp:dev           # local WordPress + WooCommerce via Playground
npm run plugin:build | plugin:zip | plugin:lint | test:plugin-unit | test:wp   # plugin (php-wasm + Playground, no local PHP)
```

## Environment variables

See `.env.example`. Never `PUBLIC_*` for anything secret: Astro exposes those to the browser.

## Docs

- `docs/18` brief · `docs/19` Cloudflare Pages · `docs/20` preparation report · `docs/21` runbooks
- Reference: `docs/11` catalogue audit, `docs/12` staff integration (Option B superseded by the plugin), `docs/13` notification troubleshooting, `docs/04` decisions.
