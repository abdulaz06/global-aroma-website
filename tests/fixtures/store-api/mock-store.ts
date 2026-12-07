/**
 * A local stand-in for the public WooCommerce Store API, so tests and CI can
 * build the production target without contacting the client's store.
 *
 * Data: by default generated from the dated snapshot (public catalogue facts
 * already in the repo), in the Store API's response shape. A recorded audit
 * (.cache/store-api/<run>/responses.json) can be replayed instead.
 * Failure modes reproduce what validation must catch.
 */
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { snapshotProducts } from '../../../src/data/catalog/snapshot';

type Raw = Record<string, any>;

export type MockMode =
  | 'ok' | 'empty' | 'http-500' | 'flaky' | 'few' | 'no-price' | 'implausible-price'
  | 'duplicate' | 'foreign-permalink' | 'bad-category' | 'bad-json' | 'notes' | 'local-attribute';

const minor = (aed: number) => String(Math.round(aed * 100));
const prices = (aed: number) => ({ price: minor(aed), regular_price: minor(aed), sale_price: minor(aed), currency_code: 'AED', currency_minor_unit: 2, currency_symbol: 'AED', currency_prefix: 'AED ', currency_suffix: '' });
const VOLUMES = ['100ml', '250ml', '300ml', '500ml'];

/** Snapshot → Store API shape (products and variations). */
export function snapshotFixture(): { products: Raw[]; variations: Raw[] } {
  const products: Raw[] = [];
  const variations: Raw[] = [];
  for (const p of snapshotProducts) {
    const cat = p.category === 'oils' ? { id: 17, name: 'Oils', slug: 'oils' } : { id: 18, name: 'Diffusers', slug: 'diffusers' };
    const base: Raw = {
      id: p.id, name: p.name, slug: p.slug, sku: p.sku ?? '', type: p.type, permalink: p.permalink,
      is_purchasable: p.purchasable, is_in_stock: true, prices: prices(p.price ?? 0), categories: [cat],
      images: p.image ? [{ id: 1, src: p.image, alt: '' }] : [], attributes: [], variations: [],
      add_to_cart: { text: 'Add to cart', url: p.type === 'simple' ? `?add-to-cart=${p.id}` : p.permalink },
    };
    if (p.type === 'variable') {
      const used = [...new Set(p.variations.map((v) => (v.volume ?? '').replace(' ml', 'ml')).filter(Boolean))];
      base.attributes = [{ id: 3, name: 'Volume', taxonomy: 'pa_volume', has_variations: true, terms: VOLUMES.filter((x) => used.includes(x)).map((x, i) => ({ id: 30 + i, name: x, slug: x })) }];
      base.variations = p.variations.map((v) => ({ id: v.id, attributes: [{ name: 'Volume', value: (v.volume ?? '').replace(' ml', 'ml') }] }));
      for (const v of p.variations) {
        variations.push({
          id: v.id, parent: p.id, type: 'variation', name: p.name, permalink: p.permalink,
          is_purchasable: v.purchasable, is_in_stock: true, prices: prices(v.price), categories: [], images: [], attributes: [], variations: [],
        });
      }
    }
    products.push(base);
  }
  return { products, variations };
}

/** Replays a recorded audit: the last list response for each URL path+query. */
export function recordedFixture(file: string): { products: Raw[]; variations: Raw[] } {
  const rec = JSON.parse(readFileSync(file, 'utf8')) as { url: string; status: number; body: string }[];
  const products = new Map<number, Raw>(), variations = new Map<number, Raw>();
  for (const r of rec) {
    if (r.status !== 200) continue;
    const data = JSON.parse(r.body);
    for (const item of Array.isArray(data) ? data : [data]) {
      if (typeof item?.id !== 'number') continue;
      (item.type === 'variation' ? variations : products).set(item.id, item);
    }
  }
  return { products: [...products.values()], variations: [...variations.values()] };
}

function apply(mode: MockMode, f: { products: Raw[]; variations: Raw[] }) {
  const products = structuredClone(f.products), variations = structuredClone(f.variations);
  const find = (pred: (p: Raw) => boolean, what: string): Raw => {
    const hit = products.find(pred);
    if (!hit) throw new Error(`mock store: fixture has no ${what}`);
    return hit;
  };
  const firstSimple = find((p) => p.type === 'simple' && p.is_purchasable, 'purchasable simple product');
  const firstOil = find((p) => p.categories?.[0]?.slug === 'oils' && p.type === 'variable', 'variable oil');
  switch (mode) {
    case 'empty': return { products: [], variations: [] };
    case 'few': return { products: products.slice(0, 20), variations };
    case 'no-price': firstSimple.prices.price = ''; firstSimple.is_purchasable = true; break;
    case 'implausible-price': firstSimple.prices.price = minor(250_000); break;
    case 'duplicate': products.push(structuredClone(products[0])); break;
    case 'foreign-permalink': firstSimple.permalink = 'https://shop.example.net/product/x/'; break;
    case 'bad-category': firstSimple.categories = [{ id: 99, name: 'Electronics', slug: 'electronics' }]; break;
    case 'notes':
      firstOil.attributes.push(
        { id: 0, name: 'Top notes', taxonomy: null, has_variations: false, terms: [{ id: 0, name: 'bergamot, lemon', slug: 'bergamot-lemon' }] },
        { id: 0, name: 'Heart notes', taxonomy: null, has_variations: false, terms: [{ id: 0, name: 'jasmine', slug: 'jasmine' }] },
        { id: 0, name: 'Base notes', taxonomy: null, has_variations: false, terms: [{ id: 0, name: 'musk, amber', slug: 'musk-amber' }] },
        { id: 0, name: 'Fragrance family', taxonomy: null, has_variations: false, terms: [{ id: 0, name: 'Citrus', slug: 'citrus' }] },
      );
      break;
    case 'local-attribute':
      firstOil.attributes = [{ id: 0, name: 'Bottle Size', taxonomy: null, has_variations: true, terms: [] }];
      firstOil.variations = firstOil.variations.map((v: Raw) => ({ id: v.id, attributes: [{ name: 'Bottle Size', value: v.attributes[0].value }] }));
      break;
  }
  return { products, variations };
}

export interface MockStore { origin: string; requests: string[]; close: () => Promise<void> }

/** Starts the mock on a free port. `perPage` is honoured, so pagination is exercised. */
export async function startMockStore(opts: { mode?: MockMode; fixture?: { products: Raw[]; variations: Raw[] } } = {}): Promise<MockStore> {
  const mode = opts.mode ?? 'ok';
  const data = apply(mode, opts.fixture ?? snapshotFixture());
  const requests: string[] = [];
  let flaky = 0;
  const server: Server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const u = new URL(req.url ?? '/', 'http://x');
    const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=UTF-8', ...headers });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    if (req.method !== 'GET') return send(405, { code: 'method_not_allowed' });
    if (mode === 'http-500') return send(500, { code: 'internal_server_error' });
    if (mode === 'flaky' && flaky++ % 2 === 0) return send(503, { code: 'unavailable' });
    if (mode === 'bad-json') return send(200, '<html>maintenance</html>', { 'X-WP-TotalPages': '1' });
    const m = u.pathname.match(/^\/wp-json\/wc\/store\/v1\/products(?:\/(\d+))?\/?$/);
    if (!m) return send(404, { code: 'rest_no_route' });
    if (m[1]) {
      const id = Number(m[1]);
      const item = [...data.products, ...data.variations].find((x) => x.id === id);
      return item ? send(200, item) : send(404, { code: 'woocommerce_rest_product_invalid_id' });
    }
    const list = u.searchParams.get('type') === 'variation' ? data.variations : data.products;
    const per = Math.min(100, Number(u.searchParams.get('per_page') ?? 10));
    const page = Number(u.searchParams.get('page') ?? 1);
    const sorted = [...list].sort((a, b) => a.id - b.id);
    const pages = Math.max(1, Math.ceil(sorted.length / per));
    send(200, sorted.slice((page - 1) * per, page * per), { 'X-WP-Total': String(sorted.length), 'X-WP-TotalPages': String(pages) });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { origin: `http://127.0.0.1:${port}`, requests, close: () => new Promise((r) => server.close(() => r())) };
}
