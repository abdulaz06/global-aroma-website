/**
 * Store API → normalised catalogue, and the checks that decide whether a read
 * may be published (brief §7.1). Pure functions: no I/O.
 *
 * Fail closed: in a live read, anything unexpected (a foreign permalink, an
 * unknown category or product type, a purchasable item without a price,
 * implausible prices, duplicate ids, a sudden drop in product count) is an
 * error, and the build stops. Nothing is guessed or silently dropped.
 */
import { buyAction } from './cart';
import { mapNotes, DEFAULT_NOTE_ATTRIBUTES, type NoteAttributeNames } from './notes';
import type { Catalog, Product, ProductAttribute, Variation, VariationAttribute } from './types';
import type { StoreRead } from './store-api';

export { buyAction };

type Raw = Record<string, any>;

const money = (minor: unknown, unit: unknown): number | null => {
  if (minor === null || minor === undefined || minor === '') return null;
  const n = Number(minor), u = Number(unit ?? 2);
  if (!Number.isFinite(n) || !Number.isFinite(u)) return null;
  return Math.round(n) / 10 ** u;
};

/** WordPress sanitize_title() for attribute names, enough for query keys. */
export function sanitizeTitle(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9\s_-]/g, '').replace(/[\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

const volumeLabel = (s: string) => s.replace(/\s*ml$/i, ' ml');
const NAMED: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘' };
/** Store API names arrive HTML-encoded (e.g. "&#038;"); returns plain text with ordinary spaces. */
export const decode = (s: string) => s
  .replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
  .replace(/[\u00a0\u2007\u202f]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export interface NormalizeOptions {
  /** Category slugs the site sells (brief: oils and diffusers until the client adds more) */
  categories?: string[];
  /** Host names permalinks may use, besides globalaroma.me and its subdomains */
  extraHosts?: string[];
  noteAttributes?: NoteAttributeNames;
}

export interface NormalizeResult { products: Product[]; issues: string[] }

const DEFAULT_CATEGORIES = ['oils', 'diffusers'];

function permalinkOk(url: string, extraHosts: string[]): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  const host = u.hostname.toLowerCase();
  const store = host === 'globalaroma.me' || host.endsWith('.globalaroma.me');
  if (store) return u.protocol === 'https:';
  return extraHosts.includes(host);
}

function variationAttributes(parent: Raw, v: Raw): VariationAttribute[] {
  const defs: Raw[] = Array.isArray(parent.attributes) ? parent.attributes : [];
  return (Array.isArray(v.attributes) ? v.attributes : []).map((a: Raw): VariationAttribute => {
    const name = typeof a?.name === 'string' ? decode(a.name) : '';
    const value = a?.value === null || a?.value === undefined ? '' : String(a.value);
    const def = defs.find((d) => typeof d?.name === 'string' && decode(d.name).toLowerCase() === name.toLowerCase())
      ?? defs.find((d) => typeof d?.taxonomy === 'string' && d.taxonomy && sanitizeTitle(d.taxonomy.replace(/^pa_/, '')) === sanitizeTitle(name));
    const param = def
      ? (typeof def.taxonomy === 'string' && def.taxonomy ? `attribute_${def.taxonomy}` : `attribute_${sanitizeTitle(decode(def.name))}`)
      : '';
    const term = def && Array.isArray(def.terms) ? def.terms.find((t: Raw) => t?.slug === value || t?.name === value) : null;
    return { name, param, value, label: volumeLabel(decode(term?.name ?? value)) };
  });
}

function descriptiveAttributes(p: Raw): ProductAttribute[] {
  return (Array.isArray(p.attributes) ? p.attributes : [])
    .filter((a: Raw) => a && !a.has_variations && typeof a.name === 'string')
    .map((a: Raw) => ({
      name: decode(a.name),
      taxonomy: typeof a.taxonomy === 'string' && a.taxonomy ? a.taxonomy : null,
      terms: (Array.isArray(a.terms) ? a.terms : []).map((t: Raw) => decode(String(t?.name ?? ''))).filter(Boolean),
    }));
}

/**
 * One Store API product. Returns null (with reasons pushed to `issues`) when
 * the item cannot be published as it is.
 */
export function normalizeProduct(p: Raw, variationDetails: Map<number, Raw> = new Map(), opts: NormalizeOptions = {}, issues: string[] = []): Product | null {
  const label = `product ${p?.id ?? '?'}${p?.slug ? ` (${p.slug})` : ''}`;
  if (!p || typeof p.id !== 'number' || typeof p.name !== 'string' || typeof p.permalink !== 'string') {
    issues.push(`${label}: missing id, name or permalink`);
    return null;
  }
  if (!permalinkOk(p.permalink, (opts.extraHosts ?? []).map((h) => h.toLowerCase()))) {
    issues.push(`${label}: permalink ${p.permalink} is not on globalaroma.me`);
    return null;
  }
  const allowed = opts.categories ?? DEFAULT_CATEGORIES;
  const slugs: string[] = (p.categories ?? []).map((c: Raw) => String(c?.slug ?? ''));
  const unknown = slugs.filter((s) => !allowed.includes(s));
  const cat = slugs.find((s) => allowed.includes(s)) as Product['category'] | undefined;
  if (!cat || unknown.length) {
    issues.push(`${label}: unexpected categor${unknown.length > 1 ? 'ies' : 'y'} ${unknown.length ? unknown.join(', ') : '(none)'}; expected ${allowed.join(' or ')}`);
    return null;
  }
  if (p.type !== 'simple' && p.type !== 'variable') {
    issues.push(`${label}: unsupported product type "${p.type}"`);
    return null;
  }
  const type: Product['type'] = p.type;
  const unit = p.prices?.currency_minor_unit;
  const parentPrice = money(p.prices?.price, unit);

  const variations: Variation[] = type === 'variable'
    ? (p.variations ?? []).filter((v: Raw) => typeof v?.id === 'number').map((v: Raw): Variation => {
        const d = variationDetails.get(v.id);
        const attributes = variationAttributes(p, v);
        const first = attributes[0];
        const vp = d ? money(d.prices?.price, d.prices?.currency_minor_unit) : null;
        if (d?.is_purchasable && !((vp ?? 0) > 0)) issues.push(`${label}: variation ${v.id} is purchasable on the store but has no price`);
        return {
          id: v.id,
          volume: first?.label ? first.label : null,
          price: vp ?? 0,
          purchasable: d ? !!d.is_purchasable && (vp ?? 0) > 0 : false,
          verified: !!d,
          attributes,
          inStock: d && typeof d.is_in_stock === 'boolean' ? d.is_in_stock : null,
        };
      })
    : [];

  let purchasable: boolean;
  let price: number | null;
  if (type === 'variable' && variationDetails.size) {
    const priced = variations.filter((v) => v.purchasable);
    purchasable = priced.length > 0;
    price = purchasable ? Math.min(...priced.map((v) => v.price)) : null;
  } else {
    if (type === 'simple' && p.is_purchasable && !((parentPrice ?? 0) > 0)) {
      issues.push(`${label}: purchasable on the store but has no price`);
    }
    purchasable = !!p.is_purchasable && (parentPrice ?? 0) > 0;
    price = purchasable ? parentPrice : null;
  }
  const attributes = descriptiveAttributes(p);
  return {
    id: p.id,
    name: decode(p.name),
    slug: String(p.slug ?? ''),
    sku: p.sku ? String(p.sku) : null,
    category: cat,
    type,
    price,
    currency: 'AED',
    purchasable,
    inStock: typeof p.is_in_stock === 'boolean' ? p.is_in_stock : null,
    image: p.images?.[0]?.src && /^https:\/\//.test(p.images[0].src) ? p.images[0].src : null,
    permalink: p.permalink,
    variations,
    attributes,
    notes: mapNotes(attributes, opts.noteAttributes ?? DEFAULT_NOTE_ATTRIBUTES),
  };
}

/** A whole Store API read. Issues are errors for a live build. */
export function normalizeStore(read: Pick<StoreRead, 'products' | 'variations'>, opts: NormalizeOptions = {}): NormalizeResult {
  const issues: string[] = [];
  const products: Product[] = [];
  for (const raw of read.products) {
    const p = normalizeProduct(raw, read.variations, opts, issues);
    if (p) products.push(p);
  }
  for (const p of products) {
    if (p.type !== 'variable') continue;
    const missing = p.variations.filter((v) => !v.verified).map((v) => v.id);
    if (missing.length) issues.push(`product ${p.id} (${p.slug}): variation${missing.length > 1 ? 's' : ''} ${missing.join(', ')} could not be read`);
  }
  return { products, issues };
}

export const PRICE_MIN = 1;
export const PRICE_MAX = 100_000;

/**
 * Checks before a read may be published. `previous` is the last known good
 * catalogue (the snapshot): a read with fewer than 60% of its products is
 * refused as a probable outage or misconfiguration.
 */
export function validateCatalog(c: Catalog, previous?: Catalog | { products: { length: number } }): string[] {
  const errors: string[] = [];
  if (!c.products.length) errors.push('no products');
  if (previous && c.products.length < previous.products.length * 0.6) errors.push(`only ${c.products.length} products (was ${previous.products.length}; at least 60% expected)`);
  const implausible = (n: number) => !(n >= PRICE_MIN && n <= PRICE_MAX);
  const varIds = new Set<number>();
  for (const p of c.products) {
    const who = `${p.slug || p.id}`;
    if (p.purchasable && !(typeof p.price === 'number' && p.price > 0)) errors.push(`${who}: purchasable without price`);
    if (p.price !== null && implausible(p.price)) errors.push(`${who}: implausible price ${p.price}`);
    for (const v of p.variations) {
      if (varIds.has(v.id)) errors.push(`${who}: duplicate variation id ${v.id}`);
      varIds.add(v.id);
      if (v.purchasable && !(v.price > 0)) errors.push(`${who}: variation ${v.id} purchasable without price`);
      if (v.price > 0 && implausible(v.price)) errors.push(`${who}: variation ${v.id} implausible price ${v.price}`);
    }
  }
  const ids = c.products.map((p) => p.id);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dup.length) errors.push(`duplicate product ids: ${[...new Set(dup)].join(', ')}`);
  return errors;
}
