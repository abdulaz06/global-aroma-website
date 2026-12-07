/**
 * Fragrance notes from WooCommerce product attributes (brief §7.4). The store
 * does not have these attributes yet; the names are configurable so the build
 * follows whatever the store admin creates (CATALOG_NOTE_ATTRIBUTES).
 * When none are present the site falls back to the editorial overlay.
 */
import type { Notes, ProductAttribute } from './types';

export interface NoteAttributeNames { top: string; heart: string; base: string; family: string }

export const DEFAULT_NOTE_ATTRIBUTES: NoteAttributeNames = {
  top: 'Top notes', heart: 'Heart notes', base: 'Base notes', family: 'Fragrance family',
};

/** Reads CATALOG_NOTE_ATTRIBUTES (JSON, partial allowed); throws on malformed input. */
export function noteAttributeNames(json: string | undefined): NoteAttributeNames {
  if (!json || !json.trim()) return DEFAULT_NOTE_ATTRIBUTES;
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new Error('CATALOG_NOTE_ATTRIBUTES must be JSON, e.g. {"top":"Top notes"}'); }
  if (!parsed || typeof parsed !== 'object') throw new Error('CATALOG_NOTE_ATTRIBUTES must be a JSON object');
  const out = { ...DEFAULT_NOTE_ATTRIBUTES };
  for (const k of Object.keys(out) as (keyof NoteAttributeNames)[]) {
    const v = (parsed as Record<string, unknown>)[k];
    if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return out;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/^pa_/, '').replace(/[\s_-]+/g, ' ');

/**
 * Splits one attribute's terms into notes. Terms may be one per note, or a
 * single comma-separated text value (a local attribute).
 */
function split(terms: string[]): string[] {
  return terms
    .flatMap((t) => t.split(/[,،;|]/))
    .map((t) => t.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Notes from attributes, or null when the store lists none of the note attributes. */
export function mapNotes(attributes: ProductAttribute[] | undefined, names: NoteAttributeNames = DEFAULT_NOTE_ATTRIBUTES): Notes | null {
  if (!attributes?.length) return null;
  const find = (name: string) => {
    const want = norm(name);
    const a = attributes.find((x) => norm(x.name) === want || (x.taxonomy && norm(x.taxonomy) === want));
    return a ? split(a.terms) : [];
  };
  const top = find(names.top), heart = find(names.heart), base = find(names.base);
  const family = find(names.family)[0] ?? null;
  if (!top.length && !heart.length && !base.length) return null;
  return { top, heart, base, family };
}
