# 19 — Cloudflare Pages: project settings, domain and rollback

**Status:** prepared, not set up. No Cloudflare account exists for this project yet. The account is **company-owned** (brief §7.6, open question Q8), and Abdul is invited as a member. Nothing in this repo deploys anywhere by itself.

## 1. Project settings

| Setting | Value |
|---|---|
| Account | Global DWC LLC's own Cloudflare account (created with a company address such as `web@` or `info@globaldwc.com`) |
| Source | GitHub `abdulaz06/global-aroma-website` (Git integration), or direct upload with `wrangler pages deploy dist` |
| Production branch | `main` (after the `commercial` work is merged) |
| Framework preset | Astro |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | `/` |
| Node version | `NODE_VERSION=22` (environment variable). The repo needs Node ≥ 20 |

## 2. Environment variables

Set separately for **Production** and **Preview** in *Settings → Environment variables*. None of these is secret.

| Variable | Production | Preview | Purpose |
|---|---|---|---|
| `PUBLIC_DEPLOY_TARGET` | `production` | `preview` | Removes demo-only routes; `noindex` only on preview |
| `PUBLIC_SITE_URL` | `https://globalaroma.ae` | the preview URL, or leave the production value | Canonical URLs and sitemap. Production refuses to build without it |
| `CATALOG_SOURCE` | `live` | `live` | Production refuses any other value. Preview may use `snapshot` while the store is unavailable |
| `CATALOG_ORIGIN` | unset (defaults to `https://globalaroma.me`) | a staging store if one exists | Store API origin |
| `NODE_VERSION` | `22` | `22` | Build image |

What each target does (`integrations/targets.mjs`):

| | demo | preview | production |
|---|---|---|---|
| `/review`, `/staff-demo`, `/studio/*`, `/brief`, `/proposal/` | kept | removed | removed |
| `/brief` links | page | 302 → `/contact/` | 302 → `/contact/` |
| "Proposal preview" bar | shown | hidden | hidden |
| "Concept image" labels, concept footer note | shown | shown | hidden |
| `X-Robots-Tag` / robots meta | `noindex` | `noindex` | none |
| `robots.txt` | Disallow all | Disallow all | Allow, with sitemap |
| Sitemap | no | no | `sitemap-index.xml` |

`/sig/*.svg` (scent signatures) stays in every target: the Aroma and Shop pages use it.

## 3. Headers and redirects

The build writes `dist/_headers` and `dist/_redirects` for the target. They replace `vercel.json`'s `headers` block on Cloudflare:

```
/*
  X-Robots-Tag: noindex, nofollow, noarchive     (preview and demo only)
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/_astro/*
  Cache-Control: public, max-age=31536000, immutable
```

`vercel.json` stays for the existing demonstration on Vercel and is ignored by Cloudflare. The build tests (`npm run test:build`) check the headers and routes for each target.

**HSTS:** set it at the zone level (*SSL/TLS → Edge Certificates → HSTS*), starting with a short max-age (for example 1 day), then raise it after launch week. Not in `_headers`, so a `*.pages.dev` preview never pins the header to the wrong host.

## 4. Deploy hook (rebuild on product change)

1. *Settings → Builds & deployments → Deploy hooks → Add*: name `woocommerce-products`, branch `main`.
2. Cloudflare shows a URL. **It is a secret**: anyone with it can trigger builds. Do not paste it in chat, email, a ticket or this repo.
3. The store admin puts it in `wp-config.php` on the store as `define( 'GA_DEPLOY_HOOK_URL', '…' );` and enables the plugin's rebuild trigger (wordpress/ga-order-screen/README.md). The plugin debounces product changes into one POST about 2 minutes after the last change.
4. Daily safety-net rebuild (brief §7.2): a GitHub Actions schedule or a Cloudflare cron Worker that POSTs to the same hook, with the URL stored as a repository or Worker secret. Not set up yet: needs the hook URL first.
5. Budget: the free plan allows **500 builds a month**. A build takes about 10–30 s plus the catalogue read. Watch *Deployments* during busy editing weeks.

If a build fails (store unreachable, validation error), Cloudflare keeps serving the last successful deployment. That is the intended fail-closed behaviour (brief §7.1).

## 5. Custom domain: apex `globalaroma.ae`

Pages can serve an **apex** domain only when the zone's DNS is on Cloudflare.

1. The company registers `globalaroma.ae` through a UAE registrar, in the name of Global DWC LLC (Q7).
2. *Cloudflare → Add a site → globalaroma.ae* (free plan). Cloudflare gives two nameservers.
3. At the registrar, replace the nameservers with Cloudflare's. Propagation is usually under an hour, and can take up to 24 h.
4. *Pages project → Custom domains → Set up a domain → `globalaroma.ae`*. Cloudflare creates the CNAME-flattened record and the certificate.
5. Add `www.globalaroma.ae` as a second custom domain, then a **Redirect Rule** (*Rules → Redirect rules*): `www.globalaroma.ae/*` → `https://globalaroma.ae/$1`, 301, preserve the query string.
6. *SSL/TLS*: mode **Full**, *Always Use HTTPS* on, HSTS as in §3.
7. Check `https://globalaroma.ae/` and `https://www.globalaroma.ae/shop/` (expect a redirect), and the response headers.

`globalaroma.me` (the store) stays on its current DNS (Wix nameservers) and hosting. Nothing here touches it.

## 6. Rollback

- **Instant:** *Pages project → Deployments →* pick the last good production deployment → *Rollback to this deployment*. This takes effect at once and needs no build.
- **Through Git:** revert the bad commit on `main`; Cloudflare builds and deploys the revert.
- **Catalogue data problem** (a wrong price published by the store): fix it in WooCommerce. The deploy hook rebuilds. If the fix will take time, roll back to the last good deployment.
- **Domain problem:** removing the custom domain from the Pages project takes the site off `globalaroma.ae` without touching the store.

## 7. Before the first production deploy

- [ ] Company Cloudflare account exists; Abdul invited (Q8).
- [ ] `globalaroma.ae` registered and on Cloudflare DNS (Q7).
- [ ] Variables set as in §2; a preview deployment builds with `CATALOG_SOURCE=live`.
- [ ] Concept photographs replaced or approved in writing (the production build warns while any remain).
- [ ] Deploy hook created and handed to the store admin; daily rebuild scheduled.
- [ ] Acceptance tests (brief §13) pass on the preview.
