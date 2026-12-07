/**
 * PUBLIC_DEPLOY_TARGET: builds demo, preview and production and checks the
 * routes, headers, robots and markup of each (brief §5, §7.6, §13 item 11).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brokenInternalLinks, build, files, pageRoutes, parseHeaders, read, ROOT } from './helpers';
import { after, before } from 'node:test';
import { startMockStore, type MockStore } from '../fixtures/store-api/mock-store';

const DEMO_ONLY = ['/review/', '/staff-demo/', '/studio/', '/studio/make/', '/studio/reel/', '/brief/', '/proposal/'];
const NOINDEX = 'noindex, nofollow, noarchive';

// Production builds read the catalogue live; here "live" is a local mock
// Store API serving the snapshot's public facts. The real store is never called.
let store: MockStore;
before(async () => { store = await startMockStore(); });
after(async () => { await store.close(); });
const productionBuildEnv = () => ({ CATALOG_SOURCE: 'live', CATALOG_ORIGIN: store.origin });

test('demo (default) produces exactly the routes and files of the current demonstration', async () => {
  const r = await build('demo', {});
  assert.equal(r.status, 0, r.out);
  const expected = readFileSync(`${ROOT}tests/build/demo-files.txt`, 'utf8').trim().split(/\r?\n/);
  const actual = files(r.dir).filter((f) => !f.startsWith('/_astro/') && f !== '/_headers' && f !== '/_redirects');
  assert.deepEqual(actual, expected);
  for (const p of DEMO_ONLY) assert.ok(pageRoutes(r.dir).includes(p), `demo keeps ${p}`);
  const h = parseHeaders(read(r.dir, '_headers'));
  assert.equal(h['/*']['x-robots-tag'], NOINDEX);
  assert.equal(read(r.dir, 'robots.txt'), readFileSync(`${ROOT}public/robots.txt`, 'utf8'));
  const home = read(r.dir, 'index.html');
  assert.match(home, /<meta name="robots" content="noindex/);
  assert.match(home, /Proposal preview/);
  assert.match(home, /Concept image/);
});

test('preview removes demo-only routes but stays noindex', async () => {
  const r = await build('preview', { PUBLIC_DEPLOY_TARGET: 'preview' });
  assert.equal(r.status, 0, r.out);
  const routes = pageRoutes(r.dir);
  for (const p of DEMO_ONLY) assert.ok(!routes.includes(p), `preview must not contain ${p}`);
  assert.deepEqual(routes, ['/', '/404.html', '/aroma/', '/contact/', '/hospitality/', '/shop/', '/technology/'].sort());
  assert.equal(parseHeaders(read(r.dir, '_headers'))['/*']['x-robots-tag'], NOINDEX);
  assert.match(read(r.dir, 'robots.txt'), /Disallow: \//);
  const home = read(r.dir, 'index.html');
  assert.match(home, /<meta name="robots" content="noindex/);
  assert.doesNotMatch(home, /Proposal preview|href="\/review/);
  assert.deepEqual(brokenInternalLinks(r.dir), []);
});

test('production removes demo-only routes, the preview bar and concept labels, and allows indexing', async () => {
  const r = await build('production', { ...productionBuildEnv(), PUBLIC_DEPLOY_TARGET: 'production', PUBLIC_SITE_URL: 'https://www.example.com' });
  assert.equal(r.status, 0, r.out);
  const all = files(r.dir);
  const routes = pageRoutes(r.dir);
  assert.deepEqual(routes, ['/', '/404.html', '/aroma/', '/contact/', '/hospitality/', '/shop/', '/technology/'].sort());
  assert.ok(!all.some((f) => /^\/(review|staff-demo|studio|brief|proposal)(\/|$)/.test(f)), 'no demo-only files');
  assert.ok(all.filter((f) => f.startsWith('/sig/')).length > 0, '/sig/*.svg stays: the Aroma and Shop pages use it');

  const h = parseHeaders(read(r.dir, '_headers'));
  assert.equal(h['/*']['x-robots-tag'], undefined, 'no X-Robots-Tag in production');
  assert.equal(h['/*']['x-content-type-options'], 'nosniff');
  assert.equal(h['/*']['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.equal(h['/_astro/*']['cache-control'], 'public, max-age=31536000, immutable');
  assert.match(read(r.dir, '_redirects'), /^\/brief \/contact\/ 302$/m);
  assert.match(read(r.dir, 'robots.txt'), /Allow: \/\n\nSitemap: https:\/\/www\.example\.com\/sitemap-index\.xml/);
  const sitemap = read(r.dir, 'sitemap-0.xml');
  assert.match(sitemap, /https:\/\/www\.example\.com\/shop\//);
  assert.doesNotMatch(sitemap, /review|staff-demo|studio|brief|proposal/);

  for (const page of all.filter((f) => f.endsWith('.html'))) {
    const html = read(r.dir, page);
    assert.doesNotMatch(html, /name="robots"/, `${page}: no robots meta`);
    assert.doesNotMatch(html, /Proposal preview|Concept image|\(concept\)|Owner review guide/, `${page}: no demo labels`);
    assert.match(html, /<link rel="canonical" href="https:\/\/www\.example\.com\//, `${page}: canonical on the production origin`);
  }
  assert.deepEqual(brokenInternalLinks(r.dir), []);
});

test('production refuses to build without PUBLIC_SITE_URL', async () => {
  const r = await build('production-nosite', { ...productionBuildEnv(), PUBLIC_DEPLOY_TARGET: 'production' });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /needs PUBLIC_SITE_URL/);
});

test('an unknown target is rejected', async () => {
  const r = await build('bogus', { PUBLIC_DEPLOY_TARGET: 'staging' });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /PUBLIC_DEPLOY_TARGET must be one of demo, preview, production/);
});
