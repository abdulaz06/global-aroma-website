// Global Aroma website. A static Astro site. PUBLIC_DEPLOY_TARGET selects
// demo (default, the owner demonstration), preview or production; see
// integrations/targets.mjs and docs/19-cloudflare-pages.md.
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import deployTarget from './integrations/deploy-target.mjs';
import { isDemoOnlyPath, parseTarget, targetFlags } from './integrations/targets.mjs';

const TARGET = parseTarget(process.env.PUBLIC_DEPLOY_TARGET);
const DEMO_SITE = 'https://global-aroma-website.vercel.app';

// Production canonical URLs and the sitemap must be on the real domain
// (brief §13 item 11). TODO(Q7): globalaroma.ae once registered.
if (TARGET === 'production' && !process.env.PUBLIC_SITE_URL) {
  throw new Error('PUBLIC_DEPLOY_TARGET=production needs PUBLIC_SITE_URL (the production origin, e.g. https://globalaroma.ae).');
}
const SITE = process.env.PUBLIC_SITE_URL || DEMO_SITE;

export default defineConfig({
  site: SITE,
  output: 'static',
  // Per-target output folders let the build tests compare targets side by side.
  outDir: process.env.ASTRO_OUT_DIR || 'dist',
  integrations: [
    preact({ include: ['**/staff/**'] }),
    ...(targetFlags(TARGET).indexable
      ? [sitemap({ filter: (page) => !isDemoOnlyPath(new URL(page).pathname.replace(/\/$/, '') || '/') })]
      : []),
    deployTarget({ target: TARGET, site: SITE }),
  ],
  trailingSlash: 'ignore',
  build: { format: 'directory', inlineStylesheets: 'auto' },
  compressHTML: true,
  image: { responsiveStyles: false },
  devToolbar: { enabled: false },
});
