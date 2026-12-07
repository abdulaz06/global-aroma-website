/**
 * Add-to-cart links (brief §7.3), built only from WooCommerce's own URL
 * patterns and from each variation's own attributes in the store response:
 *
 *   simple     <permalink>?add-to-cart=<id>
 *   variation  <permalink>?attribute_<x>=<value>[&…]&variation_id=<vid>&add-to-cart=<parentId>
 *
 * Never assumes `pa_volume`. No link when the item is unpurchasable, has no
 * price, or any attribute is unresolved (an empty value means "any", which the
 * store would reject without a choice).
 */
import type { BuyAction, Product, Variation } from './types';

export interface CartLink {
  variationId: number | null;
  option: string | null;
  price: number;
  productUrl: string;
  cartUrl: string;
}

const withQuery = (base: string, pairs: [string, string][]) => {
  if (!pairs.length) return base;
  const q = pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return base + (base.includes('?') ? '&' : '?') + q;
};

/** The attribute query pairs for a variation, or null when they cannot be built safely. */
export function variationParams(v: Variation): [string, string][] | null {
  if (!v.attributes.length) return null;
  const pairs: [string, string][] = [];
  for (const a of v.attributes) {
    if (!/^attribute_[a-z0-9_-]+$/.test(a.param) || !a.value) return null;
    pairs.push([a.param, a.value]);
  }
  return pairs;
}

export const variationLabel = (v: Variation) =>
  v.attributes.length ? v.attributes.map((a) => a.label || a.value).join(' · ') : v.volume;

/** Every purchasable, priced item of a product with its cart link. */
export function cartLinks(p: Product): CartLink[] {
  if (p.type === 'simple') {
    if (!p.purchasable || !(typeof p.price === 'number' && p.price > 0)) return [];
    return [{ variationId: null, option: null, price: p.price, productUrl: p.permalink, cartUrl: withQuery(p.permalink, [['add-to-cart', String(p.id)]]) }];
  }
  const out: CartLink[] = [];
  for (const v of p.variations) {
    if (!v.purchasable || !(v.price > 0)) continue;
    const pairs = variationParams(v);
    if (!pairs) continue;
    out.push({
      variationId: v.id,
      option: variationLabel(v),
      price: v.price,
      productUrl: withQuery(p.permalink, pairs),
      cartUrl: withQuery(p.permalink, [...pairs, ['variation_id', String(v.id)], ['add-to-cart', String(p.id)]]),
    });
  }
  return out;
}

/**
 * The single hand-off a product card shows: the option at the product's
 * listed price (the store's own "from" price), else the cheapest. Variable
 * products without a buildable link go to the product page, where the store
 * handles the choice.
 */
export function buyAction(p: Product): BuyAction {
  const links = p.purchasable ? cartLinks(p) : [];
  if (!links.length) return { productUrl: p.permalink, cartUrl: null, option: null };
  const pick = links.find((l) => l.price === p.price) ?? [...links].sort((a, b) => a.price - b.price)[0];
  return { productUrl: pick.productUrl, cartUrl: pick.cartUrl, option: pick.option };
}
