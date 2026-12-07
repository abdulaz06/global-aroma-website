/**
 * Live catalogue pipeline (brief §7.1–7.4): Store API reading, validation,
 * cart links and notes mapping. Uses a local mock Store API; never the store.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readStore, mapLimit } from '../../src/lib/catalog/store-api';
import { normalizeStore, normalizeProduct, validateCatalog, sanitizeTitle } from '../../src/lib/catalog/normalize';
import { buyAction, cartLinks } from '../../src/lib/catalog/cart';
import { mapNotes, noteAttributeNames } from '../../src/lib/catalog/notes';
import { loadCatalog, catalogSource, CatalogBuildError } from '../../src/lib/catalog/load';
import { snapshotProducts, snapshotMeta } from '../../src/data/catalog/snapshot';
import { startMockStore, snapshotFixture, type MockStore } from '../fixtures/store-api/mock-store';

const stores: MockStore[] = [];
after(async () => { await Promise.all(stores.map((s) => s.close())); });
async function mock(mode: Parameters<typeof startMockStore>[0] extends infer O ? O extends { mode?: infer M } ? M : never : never = 'ok') {
  const s = await startMockStore({ mode });
  stores.push(s);
  return s;
}
const fast = { backoffMs: () => 1 };

// ---------- reading ----------

test('reads every page using X-WP-TotalPages, and lists variations instead of fetching each', async () => {
  const s = await mock();
  const r = await readStore({ origin: s.origin, perPage: 20, ...fast });
  assert.equal(r.products.length, 62);
  assert.equal(r.stats.productPages, 4, '62 products at 20 per page');
  const expectedVariations = snapshotProducts.reduce((n, p) => n + p.variations.length, 0);
  assert.equal(r.variations.size, expectedVariations);
  assert.equal(r.stats.variationSingles, 0);
  assert.ok(s.requests.every((q) => q.startsWith('GET /wp-json/wc/store/v1/products')), 'only GET on the products route');
  assert.ok(!s.requests.some((q) => /cart|checkout|add-to-cart|wp-admin|wp-login/.test(q)));
});

test('fetches individually only the variations the listing missed', async () => {
  const fx = snapshotFixture();
  const missing = fx.variations.splice(0, 3).map((v) => v.id);
  const s = await startMockStore({ fixture: fx });
  stores.push(s);
  // The mock's single-item route still knows nothing about the removed ones,
  // so put them back for /products/{id} only.
  const r = await readStore({
    origin: s.origin, ...fast,
    fetch: async (url, init) => {
      const m = String(url).match(/\/products\/(\d+)$/);
      if (m && missing.includes(Number(m[1]))) return new Response(JSON.stringify({ id: Number(m[1]), type: 'variation', is_purchasable: false, prices: { price: '0', currency_minor_unit: 2 } }), { status: 200 });
      return fetch(url, init);
    },
  });
  assert.equal(r.stats.variationSingles, 3);
  for (const id of missing) assert.ok(r.variations.has(id));
});

test('retries 5xx and then succeeds; fails after the retry budget', async () => {
  const flaky = await mock('flaky');
  const ok = await readStore({ origin: flaky.origin, retries: 2, ...fast });
  assert.equal(ok.products.length, 62);
  const down = await mock('http-500');
  await assert.rejects(readStore({ origin: down.origin, retries: 1, ...fast }), /HTTP 500/);
  assert.equal(down.requests.length, 2, 'one attempt plus one retry');
});

test('times out a hung request', async () => {
  const never: typeof fetch = (_u, init) => new Promise((_, rej) => (init?.signal as AbortSignal).addEventListener('abort', () => rej(new Error('aborted'))));
  await assert.rejects(readStore({ origin: 'https://store.invalid', fetch: never, timeoutMs: 30, retries: 0 }), /timed out after 30 ms/);
});

test('rejects invalid JSON, non-list pages and a runaway read', async () => {
  const bad = await mock('bad-json');
  await assert.rejects(readStore({ origin: bad.origin, ...fast }), /invalid JSON/);
  const s = await mock();
  await assert.rejects(readStore({ origin: s.origin, perPage: 10, maxRequests: 3, ...fast }), /request budget of 3 exhausted/);
  await assert.rejects(readStore({ origin: 'globalaroma.me' }), /must be an origin/);
});

test('bounded concurrency never exceeds the limit', async () => {
  let live = 0, peak = 0;
  await mapLimit(Array.from({ length: 20 }, (_, i) => i), 2, async () => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 2)); live--; });
  assert.equal(peak, 2);
});

// ---------- normalisation and validation ----------

async function liveFrom(mode: Parameters<typeof mock>[0]) {
  const s = await mock(mode);
  return loadCatalog({ CATALOG_SOURCE: 'live', CATALOG_ORIGIN: s.origin }, fast);
}

test('a good live read validates and matches the snapshot facts', async () => {
  const c = await liveFrom('ok');
  assert.equal(c.meta.source, 'live');
  assert.equal(c.products.length, 62);
  const coffee = c.products.find((p) => p.id === 5390)!;
  assert.equal(coffee.price, 280);
  assert.deepEqual(coffee.variations.find((v) => v.id === 5394)!.attributes, [{ name: 'Volume', param: 'attribute_pa_volume', value: '500ml', label: '500 ml' }]);
  assert.equal(c.products.filter((p) => !p.purchasable).length, 3);
});

const failures: [Parameters<typeof mock>[0], RegExp][] = [
  ['empty', /no products/],
  ['few', /only 20 products \(was 62/],
  ['no-price', /purchasable on the store but has no price/],
  ['implausible-price', /implausible price 250000/],
  ['duplicate', /duplicate product ids: 5234/],
  ['foreign-permalink', /permalink https:\/\/shop\.example\.net\/product\/x\/ is not on globalaroma\.me/],
  ['bad-category', /unexpected category electronics; expected oils or diffusers/],
  ['http-500', /Live catalogue read from .* failed: GET .* returned HTTP 500/],
];
for (const [mode, msg] of failures) {
  test(`live read fails the build: ${mode}`, async () => {
    await assert.rejects(liveFrom(mode), (e: unknown) => e instanceof CatalogBuildError && msg.test(e.message) && /previous deployment stays live/.test(e.message));
  });
}

test('validation thresholds: exactly 60% passes, below fails; prices bounded per variation', () => {
  const prev = { products: { length: 10 } };
  const mk = (n: number) => ({ meta: snapshotMeta, products: snapshotProducts.slice(0, n) });
  assert.deepEqual(validateCatalog(mk(6), prev), []);
  assert.match(validateCatalog(mk(5), prev).join(), /only 5 products/);
  const p = structuredClone(snapshotProducts.find((x) => x.id === 5390)!);
  p.variations[3].price = 0.5;
  assert.match(validateCatalog({ meta: snapshotMeta, products: [p] }).join(), /variation 5394 implausible price 0.5/);
  p.variations[3].price = 0; p.variations[3].purchasable = true;
  assert.match(validateCatalog({ meta: snapshotMeta, products: [p] }).join(), /variation 5394 purchasable without price/);
});

test('source rules: snapshot by default, live required for production, no fallback', async () => {
  assert.equal(catalogSource({}), 'snapshot');
  assert.equal(catalogSource({ PUBLIC_DEPLOY_TARGET: 'preview' }), 'snapshot');
  assert.equal(catalogSource({ PUBLIC_DEPLOY_TARGET: 'production' }), 'live');
  assert.throws(() => catalogSource({ PUBLIC_DEPLOY_TARGET: 'production', CATALOG_SOURCE: 'snapshot' }), /production requires CATALOG_SOURCE=live/);
  assert.throws(() => catalogSource({ CATALOG_SOURCE: 'cache' }), /must be "live" or "snapshot"/);
  await assert.rejects(loadCatalog({ PUBLIC_DEPLOY_TARGET: 'production', CATALOG_ORIGIN: 'http://127.0.0.1:9' }, { ...fast, fetch: async () => { throw new Error('ECONNREFUSED'); } }), /failed: GET .* ECONNREFUSED/);
  await assert.rejects(loadCatalog({ CATALOG_SOURCE: 'live', CATALOG_CONCURRENCY: '99' }), /CATALOG_CONCURRENCY must be an integer from 1 to 8/, 'bad tuning is rejected before any request');
});

// ---------- cart links ----------

const parent = {
  id: 7001, name: 'SAMPLE OIL', slug: 'sample-oil', type: 'variable', permalink: 'https://globalaroma.me/product/sample-oil/',
  is_purchasable: true, is_in_stock: true, prices: { price: '20000', currency_minor_unit: 2 }, categories: [{ slug: 'oils' }],
  attributes: [
    { id: 3, name: 'Volume', taxonomy: 'pa_volume', has_variations: true, terms: [{ id: 1, name: '100 ML', slug: '100ml' }, { id: 2, name: '500 ML', slug: '500ml' }] },
    { id: 0, name: 'Bottle Finish', taxonomy: null, has_variations: true, terms: [] },
  ],
  variations: [
    { id: 7002, attributes: [{ name: 'Volume', value: '100ml' }, { name: 'Bottle Finish', value: 'Matte' }] },
    { id: 7003, attributes: [{ name: 'Volume', value: '500ml' }, { name: 'Bottle Finish', value: 'Gloss' }] },
    { id: 7004, attributes: [{ name: 'Volume', value: '' }, { name: 'Bottle Finish', value: 'Gloss' }] },
    { id: 7005, attributes: [{ name: 'Colour', value: 'red' }] },
  ],
};
const detail = (price: number, purchasable = true) => ({ is_purchasable: purchasable, is_in_stock: true, prices: { price: String(price * 100), currency_minor_unit: 2 } });

test('cart links come from each variation\'s own attributes (taxonomy and local), never assumed', () => {
  const details = new Map<number, any>([[7002, detail(150)], [7003, detail(200)], [7004, detail(180)], [7005, detail(190)]]);
  const p = normalizeProduct(parent, details)!;
  const links = cartLinks(p);
  assert.deepEqual(links.map((l) => l.cartUrl), [
    'https://globalaroma.me/product/sample-oil/?attribute_pa_volume=100ml&attribute_bottle-finish=Matte&variation_id=7002&add-to-cart=7001',
    'https://globalaroma.me/product/sample-oil/?attribute_pa_volume=500ml&attribute_bottle-finish=Gloss&variation_id=7003&add-to-cart=7001',
  ], '7004 has an "any" value and 7005 an attribute the parent does not define: no link');
  assert.equal(links[0].option, '100 ml · Matte');
  assert.equal(p.price, 150, 'lowest purchasable variation');
  assert.equal(buyAction(p).cartUrl, links[0].cartUrl, 'the card offers the option at the listed price');
});

test('unpriced or unpurchasable variations and products never get a cart link', () => {
  const details = new Map<number, any>([[7002, detail(0, false)], [7003, detail(200, false)], [7004, detail(0, false)], [7005, detail(0, false)]]);
  const p = normalizeProduct(parent, details)!;
  assert.equal(p.purchasable, false);
  assert.deepEqual(cartLinks(p), []);
  assert.equal(buyAction(p).cartUrl, null);
  const unpriced = snapshotProducts.find((x) => x.id === 5426)!;
  assert.equal(buyAction(unpriced).cartUrl, null);
});

test('simple products link with add-to-cart only; local attribute names are sanitised like WordPress', () => {
  const simple = snapshotProducts.find((x) => x.id === 5373)!;
  assert.equal(buyAction(simple).cartUrl, 'https://globalaroma.me/product/ga-m-h3000/?add-to-cart=5373');
  assert.equal(sanitizeTitle('Bottle Size (ml)'), 'bottle-size-ml');
  assert.equal(sanitizeTitle('Côté  Fleur'), 'cote-fleur');
});

test('every purchasable variation in a good live read gets a link with its own attributes', async () => {
  const c = await liveFrom('ok');
  const links = c.products.flatMap(cartLinks);
  const priced = c.products.flatMap((p): unknown[] => (p.type === 'variable' ? p.variations.filter((v) => v.purchasable && v.attributes.every((a) => a.value)) : p.purchasable ? [p] : []));
  assert.equal(links.length, priced.length);
  for (const l of links) assert.match(l.cartUrl, /^https:\/\/globalaroma\.me\/product\/[a-z0-9-]+\/\?(attribute_[a-z0-9_-]+=[^&]+&)*(variation_id=\d+&)?add-to-cart=\d+$/);
});

test('a local (non-taxonomy) variation attribute from the API is used as-is', async () => {
  const c = await liveFrom('local-attribute');
  const p = c.products.find((x) => x.id === 5234)!;
  assert.match(buyAction(p).cartUrl!, /\?attribute_bottle-size=500ml&variation_id=5292&add-to-cart=5234$/);
});

// ---------- notes ----------

test('notes map from configurable attribute names, splitting comma lists', () => {
  const attrs = [
    { name: 'Top notes', taxonomy: null, terms: ['bergamot, lemon'] },
    { name: 'Heart Notes', taxonomy: null, terms: ['jasmine', 'rose'] },
    { name: 'Base notes', taxonomy: 'pa_base-notes', terms: ['musk'] },
    { name: 'Fragrance family', taxonomy: null, terms: ['Citrus'] },
  ];
  assert.deepEqual(mapNotes(attrs), { top: ['bergamot', 'lemon'], heart: ['jasmine', 'rose'], base: ['musk'], family: 'Citrus' });
  const names = noteAttributeNames('{"top":"Opening","family":"Family"}');
  assert.deepEqual(mapNotes([{ name: 'Opening', taxonomy: null, terms: ['mint'] }, { name: 'Family', taxonomy: null, terms: ['Fresh'] }], names), { top: ['mint'], heart: [], base: [], family: 'Fresh' });
  assert.equal(mapNotes([{ name: 'Fragrance family', taxonomy: null, terms: ['Woody'] }]), null, 'a family alone is not notes');
  assert.equal(mapNotes(undefined), null);
  assert.throws(() => noteAttributeNames('{bad'), /must be JSON/);
});

test('store notes reach the product; without them the overlay still applies', async () => {
  const c = await liveFrom('notes');
  const withNotes = c.products.find((p) => p.notes);
  assert.ok(withNotes);
  assert.deepEqual(withNotes!.notes, { top: ['bergamot', 'lemon'], heart: ['jasmine'], base: ['musk', 'amber'], family: 'Citrus' });
  assert.equal(c.products.filter((p) => p.notes).length, 1);
  const { products } = normalizeStore({ products: snapshotFixture().products, variations: new Map() });
  assert.ok(products.every((p) => p.notes === null), 'snapshot-shaped data has no note attributes');
});

test('store names are decoded: numeric entities and non-breaking spaces (seen on the live store)', async () => {
  const { decode } = await import('../../src/lib/catalog/normalize');
  assert.equal(decode('REED DIFFUSERS &#038; CANDLES'), 'REED DIFFUSERS & CANDLES');
  assert.equal(decode('F Air'), 'F Air');
  assert.equal(decode('<b>Rose</b> &amp; Oud &#x27;Noir&#x27;'), "Rose & Oud 'Noir'");
});

test('a variation with an attribute whose value is null (MAINSAIL on the live store) gets no cart link', () => {
  const p = normalizeProduct({
    id: 5400, name: 'MAINSAIL', slug: 'mainsail', type: 'variable', permalink: 'https://globalaroma.me/product/mainsail/',
    is_purchasable: true, is_in_stock: true, prices: { price: '24000', currency_minor_unit: 2 }, categories: [{ slug: 'oils' }],
    attributes: [
      { id: 4, name: 'Volume', taxonomy: 'pa_volume', has_variations: true, terms: [{ id: 171, name: '500ml', slug: '500ml' }] },
      { id: 0, name: 'Volume', taxonomy: null, has_variations: true, terms: [{ id: 0, name: '300', slug: '300' }] },
    ],
    variations: [{ id: 5404, attributes: [{ name: 'Volume', value: '500ml' }, { name: 'Volume', value: null }] }],
  }, new Map([[5404, detail(240)]]))!;
  assert.equal(p.purchasable, true);
  assert.deepEqual(cartLinks(p), []);
  assert.deepEqual(buyAction(p), { productUrl: 'https://globalaroma.me/product/mainsail/', cartUrl: null, option: null });
});
