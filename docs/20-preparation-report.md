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
