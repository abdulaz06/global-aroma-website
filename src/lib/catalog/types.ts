/** Normalised catalogue types: one shape for the snapshot and the live Store API read. */

/** One attribute of a variation, as the store's add-to-cart form submits it. */
export interface VariationAttribute {
  /** Attribute name as the store shows it, e.g. "Volume" */
  name: string;
  /** Query parameter WooCommerce expects, e.g. "attribute_pa_volume" (taxonomy) or "attribute_size" (local) */
  param: string;
  /** Value WooCommerce expects (term slug for taxonomy attributes), e.g. "500ml"; "" when the variation accepts any value */
  value: string;
  /** Human label, e.g. "500 ml" */
  label: string;
}

export interface Variation {
  id: number;
  /** e.g. "500 ml"; null when the store lists the variation with no value */
  volume: string | null;
  price: number;
  purchasable: boolean;
  /** true when this variation's price was read individually (not inferred) */
  verified: boolean;
  /**
   * The variation's own attributes from the store response. Empty when not
   * known (snapshot variations that were never read individually). A cart
   * link is only built when every attribute has a param and a value.
   */
  attributes: VariationAttribute[];
  inStock?: boolean | null;
}

/** A non-variation product attribute (e.g. "Top notes"), used for fragrance notes. */
export interface ProductAttribute {
  name: string;
  taxonomy: string | null;
  terms: string[];
}

export interface Notes {
  top: string[];
  heart: string[];
  base: string[];
  family: string | null;
}

export interface Product {
  id: number;
  name: string;
  slug: string;
  sku: string | null;
  category: 'oils' | 'diffusers';
  type: 'simple' | 'variable';
  /** Purchasable price in AED; null when the store lists no price */
  price: number | null;
  currency: 'AED';
  purchasable: boolean;
  inStock: boolean | null;
  image: string | null;
  permalink: string;
  variations: Variation[];
  /** Descriptive (non-variation) attributes from the store, when read live */
  attributes?: ProductAttribute[];
  /** Fragrance notes from store attributes (brief §7.4); null when the store has none */
  notes?: Notes | null;
}

export interface CatalogMeta {
  source: 'snapshot' | 'build-sync' | 'live';
  /** ISO time the data was read from the store */
  readAt: string;
  origin: string;
  note?: string;
}

export interface Catalog {
  meta: CatalogMeta;
  products: Product[];
}

/** The purchase hand-off for a product, built only from URLs the store itself uses. */
export interface BuyAction {
  /** Product page (with the purchasable option preselected, where relevant) */
  productUrl: string;
  /** WooCommerce add-to-cart link; null when not purchasable or not safely buildable */
  cartUrl: string | null;
  /** e.g. "500 ml" */
  option: string | null;
}
