/**
 * The catalogue the pages build from. Pages import this module directly, so
 * the HTML always reflects the data read during this build: there is no
 * generated file read by path (the Phase B stale-data bug, brief §5/§7.1).
 *
 * Top-level await: the module is evaluated once per build, so one store read
 * serves every page. Source rules are in ./load.ts (snapshot by default,
 * live required for production, no silent fallback).
 */
import { overlay } from '../../data/catalog/overlay';
import { buyAction } from './cart';
import { loadCatalog } from './load';
import type { Catalog } from './types';

export const catalog: Catalog = await loadCatalog(process.env);

/** Collection slug → its own store listing (same name and notes, purchasable). */
export const storeByCollection: Record<string, { id: number; url: string; cartUrl: string | null; price: number; option: string | null }> = {};
for (const p of catalog.products) {
  const o = overlay[p.id];
  if (!o?.collection || o.match !== 'same' || !p.purchasable || p.price == null) continue;
  if (storeByCollection[o.collection]) continue;
  const b = buyAction(p);
  storeByCollection[o.collection] = { id: p.id, url: b.productUrl, cartUrl: b.cartUrl, price: p.price, option: b.option };
}
