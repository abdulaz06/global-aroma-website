/**
 * Read-only client for the public WooCommerce Store API (brief §7.1).
 *
 *   GET {origin}/wp-json/wc/store/v1/products?per_page=100&page=n&orderby=id&order=asc
 *   GET {origin}/wp-json/wc/store/v1/products?type=variation&per_page=100&page=n&orderby=id&order=asc
 *   GET {origin}/wp-json/wc/store/v1/products/{variationId}   (only for variations the listing missed)
 *
 * Pages are counted from X-WP-TotalPages. Requests run with bounded
 * concurrency, a per-request timeout and retries on 5xx / network errors.
 * A hard request budget stops a runaway read. Only GET; no cookies, no
 * cart, no nonce: nothing that creates a session or state on the store.
 */

type Raw = Record<string, any>;

export interface ResponseRecord {
  url: string;
  status: number;
  ms: number;
  attempt: number;
  headers: Record<string, string>;
  body: string;
}

export interface StoreReadOptions {
  origin: string;
  fetch?: typeof fetch;
  /** Parallel requests (brief: about 6) */
  concurrency?: number;
  /** Per-request timeout (brief: about 12 s) */
  timeoutMs?: number;
  /** Retries after the first attempt, for 5xx, 429 and network errors */
  retries?: number;
  perPage?: number;
  /** Abort the read when it would exceed this many requests */
  maxRequests?: number;
  /** Called for every response (used by the audit to cache raw responses) */
  onResponse?: (r: ResponseRecord) => void;
  /** Delay between retries (overridable in tests) */
  backoffMs?: (attempt: number) => number;
}

export interface StoreRead {
  origin: string;
  readAt: string;
  products: Raw[];
  /** Variation details keyed by variation id */
  variations: Map<number, Raw>;
  stats: {
    requests: number;
    productPages: number;
    variationPages: number;
    variationSingles: number;
    timingsMs: number[];
  };
}

export class StoreApiError extends Error {
  constructor(message: string, readonly url?: string, readonly status?: number) {
    super(message);
    this.name = 'StoreApiError';
  }
}

const API = '/wp-json/wc/store/v1/products';

/** Runs tasks with at most `limit` in flight; preserves order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function readStore(opts: StoreReadOptions): Promise<StoreRead> {
  const origin = opts.origin.replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+$/.test(origin)) throw new StoreApiError(`CATALOG_ORIGIN must be an origin like https://globalaroma.me (got "${opts.origin}")`);
  const doFetch = opts.fetch ?? fetch;
  const concurrency = Math.max(1, opts.concurrency ?? 6);
  const timeoutMs = opts.timeoutMs ?? 12_000;
  const retries = Math.max(0, opts.retries ?? 2);
  const perPage = Math.min(100, Math.max(1, opts.perPage ?? 100));
  const maxRequests = opts.maxRequests ?? 400;
  const backoff = opts.backoffMs ?? ((a: number) => 500 * 2 ** (a - 1));
  const stats: StoreRead['stats'] = { requests: 0, productPages: 0, variationPages: 0, variationSingles: 0, timingsMs: [] };

  async function get(path: string): Promise<{ json: any; headers: Headers }> {
    const url = origin + path;
    for (let attempt = 1; ; attempt++) {
      if (stats.requests >= maxRequests) throw new StoreApiError(`request budget of ${maxRequests} exhausted before ${path}`, url);
      stats.requests++;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const t0 = performance.now();
      let res: Response;
      try {
        res = await doFetch(url, { method: 'GET', headers: { Accept: 'application/json' }, signal: ctrl.signal, redirect: 'follow', credentials: 'omit' } as RequestInit);
      } catch (e) {
        clearTimeout(timer);
        const why = ctrl.signal.aborted ? `timed out after ${timeoutMs} ms` : (e as Error).message;
        if (attempt <= retries) { await sleep(backoff(attempt)); continue; }
        throw new StoreApiError(`GET ${path} failed: ${why}`, url);
      }
      let body: string;
      try { body = await res.text(); } finally { clearTimeout(timer); }
      const ms = Math.round(performance.now() - t0);
      stats.timingsMs.push(ms);
      opts.onResponse?.({ url, status: res.status, ms, attempt, headers: Object.fromEntries(res.headers.entries()), body });
      if ((res.status >= 500 || res.status === 429) && attempt <= retries) { await sleep(backoff(attempt)); continue; }
      if (!res.ok) throw new StoreApiError(`GET ${path} returned HTTP ${res.status}`, url, res.status);
      try {
        return { json: JSON.parse(body), headers: res.headers };
      } catch {
        throw new StoreApiError(`GET ${path} returned invalid JSON`, url, res.status);
      }
    }
  }

  async function paged(filter: string, counter: 'productPages' | 'variationPages'): Promise<Raw[]> {
    const query = filter ? filter + '&' : '';
    const first = await get(`${API}?${query}per_page=${perPage}&page=1&orderby=id&order=asc`);
    stats[counter]++;
    if (!Array.isArray(first.json)) throw new StoreApiError(`${API}?${query}page=1 did not return a list`);
    const total = Number(first.headers.get('x-wp-totalpages') ?? '1');
    if (!Number.isInteger(total) || total < 1 || total > 50) throw new StoreApiError(`unexpected X-WP-TotalPages "${first.headers.get('x-wp-totalpages')}"`);
    const pages = Array.from({ length: total - 1 }, (_, i) => i + 2);
    const rest = await mapLimit(pages, concurrency, async (n) => {
      const r = await get(`${API}?${query}per_page=${perPage}&page=${n}&orderby=id&order=asc`);
      stats[counter]++;
      if (!Array.isArray(r.json)) throw new StoreApiError(`${API}?${query}page=${n} did not return a list`);
      return r.json as Raw[];
    });
    return [first.json as Raw[], ...rest].flat();
  }

  const readAt = new Date().toISOString();
  // Without a `type` filter the Store API lists products, not variations.
  const products = (await paged('', 'productPages')).filter((p) => p?.type !== 'variation');

  const wanted = new Set<number>();
  for (const p of products) if (p?.type === 'variable') for (const v of p.variations ?? []) if (typeof v?.id === 'number') wanted.add(v.id);

  const variations = new Map<number, Raw>();
  if (wanted.size) {
    for (const v of await paged('type=variation', 'variationPages')) if (typeof v?.id === 'number' && wanted.has(v.id)) variations.set(v.id, v);
    const missing = [...wanted].filter((id) => !variations.has(id));
    await mapLimit(missing, concurrency, async (id) => {
      const r = await get(`${API}/${id}`);
      stats.variationSingles++;
      if (r.json && typeof r.json.id === 'number') variations.set(id, r.json);
    });
  }
  return { origin, readAt, products, variations, stats };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
