/**
 * The production build reads the catalogue live and fails closed (brief §7.1,
 * §13 item 3): an invalid or unreachable store stops the build, so the host
 * keeps the previous deployment. The "store" here is a local mock.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { build, read } from './helpers';
import { startMockStore, type MockStore, type MockMode } from '../fixtures/store-api/mock-store';

const stores: MockStore[] = [];
after(async () => { await Promise.all(stores.map((s) => s.close())); });

async function productionWith(mode: MockMode) {
  const s = await startMockStore({ mode });
  stores.push(s);
  const r = await build(`catalog-${mode}`, {
    PUBLIC_DEPLOY_TARGET: 'production', PUBLIC_SITE_URL: 'https://www.example.com',
    CATALOG_SOURCE: 'live', CATALOG_ORIGIN: s.origin, CATALOG_RETRIES: '0',
  });
  return { ...r, store: s };
}

test('an injected failing source (HTTP 500) fails the production build', async () => {
  const r = await productionWith('http-500');
  assert.notEqual(r.status, 0, 'build must fail');
  assert.match(r.out, /Live catalogue read from http:\/\/127\.0\.0\.1:\d+ failed: GET .* returned HTTP 500/);
  assert.match(r.out, /previous deployment stays live/);
});

test('an invalid catalogue (foreign permalink) fails the production build with the reason', async () => {
  const r = await productionWith('foreign-permalink');
  assert.notEqual(r.status, 0);
  assert.match(r.out, /failed validation \(1 problem\)/);
  assert.match(r.out, /permalink https:\/\/shop\.example\.net\/product\/x\/ is not on globalaroma\.me/);
});

test('production never falls back to the snapshot', async () => {
  const r = await build('catalog-snapshot-in-production', { PUBLIC_DEPLOY_TARGET: 'production', PUBLIC_SITE_URL: 'https://www.example.com', CATALOG_SOURCE: 'snapshot' });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /production requires CATALOG_SOURCE=live/);
});

test('a good live read renders cart links for every purchasable variation, and store notes', async () => {
  const r = await productionWith('notes');
  assert.equal(r.status, 0, r.out);
  const shop = read(r.dir, 'shop/index.html');
  // Built from the data read in this build: the read time is today, not the snapshot date.
  assert.doesNotMatch(shop, /data-read-at="2026-11-27/);
  const carts = [...shop.matchAll(/href="(https:\/\/globalaroma\.me\/product\/[^"]+add-to-cart=[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  // Snapshot facts: 16 simple products (13 priced) plus 46 variable oils with one priced 500 ml variation each.
  assert.ok(carts.length >= 59, `expected a cart link for each of the 59 purchasable products, got ${carts.length}`);
  assert.ok(carts.some((u) => /\?attribute_pa_volume=500ml&variation_id=\d+&add-to-cart=5235$/.test(u)), 'variable oils beyond the two verified in the snapshot now get direct links');
  assert.match(shop, /Citrus/, 'notes from store attributes reach the page');
  const reqs = r.store.requests;
  assert.ok(reqs.length > 0 && reqs.every((q) => q.startsWith('GET /wp-json/wc/store/v1/products')), 'build only read the products route');
});
