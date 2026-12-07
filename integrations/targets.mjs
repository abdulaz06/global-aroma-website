// @ts-check
/**
 * Deploy targets (brief §5 "Demonstration-only content", §7.6).
 *
 *   demo        today's owner demonstration, unchanged (default)
 *   preview     the client preview of the production site: demo-only routes
 *               removed, but still `noindex` and still labelled "Concept image"
 *   production  globalaroma.ae: demo-only routes removed, indexable, no concept
 *               labels, sitemap and robots allow crawling
 *
 * Plain JS so astro.config.mjs, the integration, the build tests and the
 * pages (via src/lib/deploy-target.ts) all share one definition.
 */

/** @typedef {'demo' | 'preview' | 'production'} DeployTarget */

/** @type {readonly DeployTarget[]} */
export const TARGETS = ['demo', 'preview', 'production'];

/**
 * @param {string | undefined} value
 * @returns {DeployTarget}
 */
export function parseTarget(value) {
  const v = (value ?? '').trim().toLowerCase();
  if (!v) return 'demo';
  if (/** @type {readonly string[]} */ (TARGETS).includes(v)) return /** @type {DeployTarget} */ (v);
  throw new Error(`PUBLIC_DEPLOY_TARGET must be one of ${TARGETS.join(', ')} (got "${value}")`);
}

/**
 * Routes that exist only for the owner demonstration. Each is a path prefix
 * of the built output. `/sig/*` is NOT here: the signature SVGs are used by
 * the public Aroma and Shop pages (brief §5 says remove "/sig/* if not used").
 */
export const DEMO_ONLY_ROUTES = /** @type {const} */ (['/review', '/staff-demo', '/studio', '/brief', '/proposal']);

/**
 * Where links to a removed route go instead. `/brief` (the quote builder) is
 * linked from many calls to action; until the design phase replaces those
 * (brief §12 phase 2, open question Q2), they land on Contact.
 */
export const REMOVED_ROUTE_REDIRECTS = /** @type {const} */ ([
  ['/brief', '/contact/', 302],
  ['/brief/', '/contact/', 302],
]);

/** @param {DeployTarget} t */
export function targetFlags(t) {
  return {
    target: t,
    /** demo-only routes, the "Proposal preview" bar and review-guide links */
    demo: t === 'demo',
    /** search engines may index (no robots meta, no X-Robots-Tag, robots.txt allows) */
    indexable: t === 'production',
    /** "Concept image" tags and the "unofficial concept" footer note */
    conceptLabels: t !== 'production',
    /** the brief/quote builder and its "Add to brief" controls */
    brief: t === 'demo',
  };
}

export const NOINDEX = 'noindex, nofollow, noarchive';

/**
 * Cloudflare Pages `_headers`, equivalent to vercel.json, with noindex only
 * outside production.
 * @param {DeployTarget} t
 */
export function headersFile(t) {
  const lines = [
    `# Generated at build time for PUBLIC_DEPLOY_TARGET=${t} (integrations/deploy-target.mjs).`,
    '/*',
    ...(targetFlags(t).indexable ? [] : [`  X-Robots-Tag: ${NOINDEX}`]),
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '',
    '/_astro/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ];
  return lines.join('\n');
}

/** @param {DeployTarget} t */
export function redirectsFile(t) {
  const head = `# Generated at build time for PUBLIC_DEPLOY_TARGET=${t}.`;
  if (targetFlags(t).demo) return head + '\n';
  return [head, ...REMOVED_ROUTE_REDIRECTS.map(([from, to, code]) => `${from} ${to} ${code}`), ''].join('\n');
}

/**
 * @param {DeployTarget} t
 * @param {string} site
 */
export function robotsFile(t, site) {
  if (!targetFlags(t).indexable) {
    return '# Not for indexing (demonstration or preview build).\nUser-agent: *\nDisallow: /\n';
  }
  return `User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap-index.xml', site).href}\n`;
}

/**
 * True when an output path (relative, forward slashes, leading slash) belongs
 * to a demo-only route.
 * @param {string} path
 */
export function isDemoOnlyPath(path) {
  return DEMO_ONLY_ROUTES.some((r) => path === r || path.startsWith(r + '/') || path === r + '.html');
}
