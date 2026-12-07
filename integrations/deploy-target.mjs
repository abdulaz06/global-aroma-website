// @ts-check
/**
 * Astro integration that applies PUBLIC_DEPLOY_TARGET to the build output:
 *  - removes demo-only routes from preview and production builds (and 404s
 *    them in `astro dev`, so the dev server matches the build);
 *  - writes Cloudflare Pages `_headers` and `_redirects` and the robots.txt
 *    for the target;
 *  - fails the build if a remaining page links to a removed route that has no
 *    redirect (a broken link would otherwise ship silently);
 *  - warns when a production build still contains concept photographs.
 */
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEMO_ONLY_ROUTES, REMOVED_ROUTE_REDIRECTS, headersFile, isDemoOnlyPath, redirectsFile, robotsFile, targetFlags,
} from './targets.mjs';

/** @param {string} dir @returns {Promise<string[]>} */
async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

/**
 * @param {{ target: import('./targets.mjs').DeployTarget, site: string }} opts
 * @returns {import('astro').AstroIntegration}
 */
export default function deployTarget({ target, site }) {
  const flags = targetFlags(target);
  return {
    name: 'ga-deploy-target',
    hooks: {
      'astro:server:setup': ({ server }) => {
        if (flags.demo) return;
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? '/').split('?')[0];
          if (isDemoOnlyPath(path.replace(/\/$/, '') || '/')) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.end(`Not available in the ${target} build.`);
            return;
          }
          next();
        });
      },

      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const rel = (/** @type {string} */ p) => '/' + relative(root, p).split(sep).join('/');

        if (!flags.demo) {
          for (const route of DEMO_ONLY_ROUTES) {
            const d = join(root, route.slice(1));
            if (existsSync(d)) await rm(d, { recursive: true, force: true });
            if (existsSync(d + '.html')) await rm(d + '.html', { force: true });
          }
        }

        await writeFile(join(root, '_headers'), headersFile(target));
        await writeFile(join(root, '_redirects'), redirectsFile(target));
        // The demo keeps public/robots.txt byte for byte.
        if (!flags.demo) await writeFile(join(root, 'robots.txt'), robotsFile(target, site));

        if (flags.demo) {
          logger.info(`target demo: all routes kept, noindex headers`);
          return;
        }

        // No remaining page may link to a removed route unless it is redirected.
        const redirected = new Set(REMOVED_ROUTE_REDIRECTS.map(([from]) => from.replace(/\/$/, '')));
        const files = await walk(root);
        const problems = [];
        for (const f of files.filter((x) => x.endsWith('.html'))) {
          const html = await readFile(f, 'utf8');
          for (const m of html.matchAll(/\s(?:href|src)="(\/[^"#?]*)/g)) {
            const path = m[1].replace(/\/$/, '') || '/';
            if (isDemoOnlyPath(path) && !redirected.has(path)) problems.push(`${rel(f)} → ${m[1]}`);
          }
        }
        if (problems.length) {
          throw new Error(`[ga-deploy-target] ${target} build links to removed demo-only routes:\n  ${[...new Set(problems)].join('\n  ')}`);
        }

        if (target === 'production') {
          // Brief §5 / §14: the 11 concept photographs must be replaced or approved in writing.
          const conceptDir = fileURLToPath(new URL('../src/assets/concept/', import.meta.url));
          const concept = existsSync(conceptDir) ? (await readdir(conceptDir)).map((n) => n.replace(/\.[a-z]+$/i, '')) : [];
          const shipped = concept.filter((n) => files.some((f) => rel(f).startsWith('/_astro/' + n + '.')));
          if (shipped.length) {
            logger.warn(`production build still contains ${shipped.length} concept photograph(s): ${shipped.join(', ')}. Replace them with approved photos before launch (brief §5).`);
          }
        }
        logger.info(`target ${target}: removed ${DEMO_ONLY_ROUTES.join(', ')}; ${flags.indexable ? 'indexable' : 'noindex'}`);
      },
    },
  };
}
