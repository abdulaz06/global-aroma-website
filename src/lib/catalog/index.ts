/**
 * The catalogue the site builds from (./source.ts: the snapshot, or the live
 * Store API for production), merged with the editorial overlay and the
 * published scent collection.
 *
 * Notes: fragrance notes from the store's own attributes (brief §7.4) take
 * precedence; without them, the overlay's collection scent supplies them.
 */
import { overlay } from '../../data/catalog/overlay';
import { analyse, scentBySlug, type Scent } from '../library';
import type { Accord } from '../accords';
import { buyAction, cartLinks } from './cart';
import { catalog } from './source';
import type { BuyAction, Product } from './types';

export { catalog };

export interface ShopProduct extends Product {
  title: string;
  scent: Scent | null;
  notesMatch: 'same' | 'different' | null;
  notesSource: 'store-attributes' | 'store-description' | 'collection' | null;
  /** The notes the site shows: store attributes first, else the collection scent */
  shownNotes: { family: string | null; top: string[]; heart: string[]; base: string[]; dominant: Accord[] } | null;
  summary: string | null;
  hvac: boolean;
  flags: string[];
  buy: BuyAction;
  /** Signature image for listings with notes */
  signature: string | null;
}

export function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/\s+-/g, '-')
    .replace(/(^|[\s-])([a-zà-ÿ])/g, (_, p, c) => p + c.toUpperCase())
    .replace(/\b(Ed|Jnt|Af|Tfr|He|Ga|Ov|Ad|Mh)\b/g, (m) => m.toUpperCase());
}

export const shopProducts: ShopProduct[] = catalog.products.map((p) => {
  const o = overlay[p.id] ?? {};
  const scent = o.collection ? scentBySlug[o.collection] ?? null : null;
  const flags = [...(o.flags ?? [])];
  if (p.type === 'variable' && p.variations.some((v) => !v.purchasable)) {
    const off = p.variations.filter((v) => !v.purchasable).length;
    flags.push(`${off} of ${p.variations.length} volume options are listed without a price.`);
  }
  const shownNotes = p.notes
    ? { family: p.notes.family ?? scent?.family ?? null, top: p.notes.top, heart: p.notes.heart, base: p.notes.base, dominant: analyse(p.notes).dominant }
    : scent ? { family: scent.family, top: scent.top, heart: scent.heart, base: scent.base, dominant: scent.dominant } : null;
  return {
    ...p,
    shownNotes,
    title: p.category === 'diffusers' ? p.name.replace(/^REED DIFFUSERS & CANDLES$/, 'Reed Diffusers & Candles') : titleCase(p.name),
    scent,
    notesMatch: p.notes ? null : o.match ?? null,
    notesSource: p.notes ? 'store-attributes' : o.notesSource ?? null,
    summary: o.summary ?? null,
    hvac: !!o.hvac,
    flags,
    buy: buyAction(p),
    signature: scent ? `/sig/${scent.slug}.svg` : null,
  };
});

/** Store listing whose notes are the collection fragrance's own (same name). */
export function storeListingFor(scentSlug: string): ShopProduct | undefined {
  return shopProducts.find((p) => p.scent?.slug === scentSlug && p.notesMatch === 'same' && p.purchasable);
}

/** The compact shape the shop page ships to the browser. */
export function clientProducts() {
  return shopProducts.map((p) => ({
    id: p.id, title: p.title, slug: p.slug, sku: p.sku, category: p.category, price: p.price, purchasable: p.purchasable,
    inStock: p.inStock, image: p.image, permalink: p.permalink, buy: p.buy, summary: p.summary, hvac: p.hvac,
    notes: p.shownNotes ? { family: p.shownNotes.family ?? '', top: p.shownNotes.top, heart: p.shownNotes.heart, base: p.shownNotes.base, accords: p.shownNotes.dominant } : null,
    collectionTitle: p.scent?.title ?? null, notesMatch: p.notesMatch, notesSource: p.notesSource,
    signature: p.signature, flags: p.flags,
    volumes: p.variations.map((v) => ({ volume: v.volume, purchasable: v.purchasable })),
    // Volumes the store's product page offers to buy (only the priced one).
    offered: p.variations.filter((v) => v.purchasable && v.volume).map((v) => v.volume as string),
    // Every purchasable option with its own cart link (live data: all priced variations).
    options: cartLinks(p).map((l) => ({ option: l.option, price: l.price, cartUrl: l.cartUrl })),
  }));
}
export type ClientProduct = ReturnType<typeof clientProducts>[number];
