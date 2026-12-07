/**
 * The one permitted read-only read of the public Store API per session
 * (preparation boundaries): concurrency 2, at most 70 requests, GET only.
 * Every response is cached under .cache/store-api/<run>/ (git-ignored), and a
 * facts report is written beside it. Refuses to run again within 24 hours
 * unless --force is given.
 *
 *   node --import tsx scripts/catalog-audit.ts            # live read
 *   node --import tsx scripts/catalog-audit.ts --replay <dir>   # re-analyse a cached run, no network
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readStore, type ResponseRecord } from '../src/lib/catalog/store-api';
import { normalizeStore, validateCatalog } from '../src/lib/catalog/normalize';
import { cartLinks } from '../src/lib/catalog/cart';
import { snapshotProducts } from '../src/data/catalog/snapshot';
import { recordedFixture } from '../tests/fixtures/store-api/mock-store';

const ORIGIN = (process.env.CATALOG_ORIGIN || 'https://globalaroma.me').replace(/\/+$/, '');
const CACHE = join(process.cwd(), '.cache', 'store-api');
const args = process.argv.slice(2);
const replay = args.includes('--replay') ? args[args.indexOf('--replay') + 1] : null;

type Raw = Record<string, any>;

async function main() {
  let products: Raw[], variations: Map<number, Raw>, records: ResponseRecord[], runDir: string, readAt: string, stats: Raw | null = null;

  if (replay) {
    runDir = replay;
    records = JSON.parse(readFileSync(join(runDir, 'responses.json'), 'utf8'));
    const f = recordedFixture(join(runDir, 'responses.json'));
    products = f.products;
    variations = new Map(f.variations.map((v) => [v.id, v]));
    readAt = JSON.parse(readFileSync(join(runDir, 'summary.json'), 'utf8')).readAt;
  } else {
    mkdirSync(CACHE, { recursive: true });
    const marker = join(CACHE, 'LAST_READ');
    if (existsSync(marker) && !args.includes('--force')) {
      const last = new Date(readFileSync(marker, 'utf8').trim());
      if (Date.now() - +last < 24 * 3600e3) {
        console.error(`A live read already ran at ${last.toISOString()}. Use --replay on the cached run instead (or --force).`);
        process.exit(2);
      }
    }
    writeFileSync(marker, new Date().toISOString());
    runDir = join(CACHE, new Date().toISOString().replace(/[:.]/g, '-'));
    mkdirSync(runDir, { recursive: true });
    records = [];
    const read = await readStore({ origin: ORIGIN, concurrency: 2, timeoutMs: 20_000, retries: 1, maxRequests: 70, onResponse: (r) => records.push(r) });
    products = read.products; variations = read.variations; readAt = read.readAt; stats = read.stats;
    writeFileSync(join(runDir, 'responses.json'), JSON.stringify(records, null, 1));
  }

  const { products: norm, issues } = normalizeStore({ products, variations });
  const validation = validateCatalog({ meta: { source: 'live', readAt, origin: ORIGIN }, products: norm }, { products: snapshotProducts });

  // ---- facts ----
  const variable = products.filter((p) => p.type === 'variable');
  const varEntries = variable.flatMap((p) => (p.variations ?? []).map((v: Raw) => ({ parent: p, v, d: variations.get(v.id) })));
  const attrDefs = new Map<string, { taxonomy: string | null; terms: Set<string>; products: number }>();
  for (const p of products) for (const a of p.attributes ?? []) {
    const k = `${a.name}${a.has_variations ? ' (variations)' : ''}`;
    const e = attrDefs.get(k) ?? { taxonomy: a.taxonomy ?? null, terms: new Set<string>(), products: 0 };
    e.products++;
    for (const t of a.terms ?? []) e.terms.add(`${t.slug}${t.name !== t.slug ? ` = "${t.name}"` : ''}`);
    attrDefs.set(k, e);
  }
  const usedPairs = new Map<string, number>();
  for (const { v } of varEntries) for (const a of v.attributes ?? []) {
    const k = `${a.name}=${a.value === '' || a.value == null ? '(empty)' : a.value}`;
    usedPairs.set(k, (usedPairs.get(k) ?? 0) + 1);
  }
  const purchasableVars = varEntries.filter(({ d }) => d?.is_purchasable && Number(d?.prices?.price) > 0);
  const byVolume = new Map<string, { total: number; purchasable: number }>();
  for (const { v, d } of varEntries) {
    const k = (v.attributes ?? []).map((a: Raw) => a.value || '(empty)').join('/') || '(none)';
    const e = byVolume.get(k) ?? { total: 0, purchasable: 0 };
    e.total++; if (d?.is_purchasable && Number(d?.prices?.price) > 0) e.purchasable++;
    byVolume.set(k, e);
  }
  const timings = records.map((r) => r.ms).sort((a, b) => a - b);
  const pct = (q: number) => timings[Math.min(timings.length - 1, Math.floor(q * timings.length))];
  const interesting = /^(x-wp-|x-ratelimit|ratelimit|retry-after|server|x-powered-by|x-litespeed|x-cache|cf-|x-frame|strict-transport|content-security|x-content-type|referrer-policy|permissions-policy|x-robots|cache-control|link|x-sucuri|x-wf|vary|access-control|alt-svc|x-turbo|platform|panel|x-hcdn)/i;
  const headerSeen = new Map<string, Set<string>>();
  for (const r of records) for (const [k, v] of Object.entries(r.headers)) if (interesting.test(k)) {
    const s = headerSeen.get(k) ?? new Set<string>();
    s.add(k.startsWith('x-wp-total') ? '(varies)' : v.slice(0, 160));
    headerSeen.set(k, s);
  }
  const statuses = records.reduce<Record<number, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});

  // ---- compare with snapshot (27 Nov 2026) ----
  const snap = new Map(snapshotProducts.map((p) => [p.id, p]));
  const live = new Map(norm.map((p) => [p.id, p]));
  const diffs: string[] = [];
  for (const p of norm) {
    const s = snap.get(p.id);
    if (!s) { diffs.push(`New product ${p.id} "${p.name}" (${p.category}, ${p.type}, ${p.price === null ? 'no price' : `AED ${p.price}`})`); continue; }
    if (s.name !== p.name) diffs.push(`${p.id}: name "${s.name}" → "${p.name}"`);
    if (s.slug !== p.slug) diffs.push(`${p.id}: slug ${s.slug} → ${p.slug}`);
    if ((s.sku ?? null) !== (p.sku ?? null)) diffs.push(`${p.id} ${p.slug}: SKU ${s.sku ?? '(none)'} → ${p.sku ?? '(none)'}`);
    if (s.category !== p.category) diffs.push(`${p.id} ${p.slug}: category ${s.category} → ${p.category}`);
    if (s.type !== p.type) diffs.push(`${p.id} ${p.slug}: type ${s.type} → ${p.type}`);
    if (s.price !== p.price) diffs.push(`${p.id} ${p.slug}: price ${s.price ?? 'none'} → ${p.price ?? 'none'}`);
    if (s.purchasable !== p.purchasable) diffs.push(`${p.id} ${p.slug}: purchasable ${s.purchasable} → ${p.purchasable}`);
    if (p.inStock === false) diffs.push(`${p.id} ${p.slug}: now out of stock`);
    if (s.image !== p.image) diffs.push(`${p.id} ${p.slug}: image changed`);
    const sv = s.variations.map((v) => v.id).join(','), lv = p.variations.map((v) => v.id).join(',');
    if (sv !== lv) diffs.push(`${p.id} ${p.slug}: variation ids [${sv}] → [${lv}]`);
    for (const v of p.variations) {
      const o = s.variations.find((x) => x.id === v.id);
      if (!o) continue;
      if (o.price !== v.price || o.purchasable !== v.purchasable) diffs.push(`${p.id} ${p.slug}: variation ${v.id} (${v.volume ?? 'no value'}) ${o.purchasable ? `AED ${o.price}` : 'unpriced'}${o.verified ? '' : ' (inferred)'} → ${v.purchasable ? `AED ${v.price}` : 'unpriced'}`);
      if ((o.volume ?? null) !== (v.volume ?? null)) diffs.push(`${p.id} ${p.slug}: variation ${v.id} value "${o.volume ?? ''}" → "${v.volume ?? ''}"`);
    }
  }
  for (const s of snapshotProducts) if (!live.has(s.id)) diffs.push(`Removed or unpublished: ${s.id} "${s.name}"`);

  const links = norm.flatMap(cartLinks);
  const summary = {
    readAt, origin: ORIGIN, requests: records.length, statuses,
    stats,
    timingsMs: { min: timings[0], median: pct(0.5), p90: pct(0.9), max: timings[timings.length - 1], total: timings.reduce((a, b) => a + b, 0) },
    counts: {
      products: products.length, normalised: norm.length,
      byCategory: Object.fromEntries(['oils', 'diffusers'].map((c) => [c, norm.filter((p) => p.category === c).length])),
      byType: products.reduce<Record<string, number>>((m, p) => ((m[p.type] = (m[p.type] ?? 0) + 1), m), {}),
      purchasableProducts: norm.filter((p) => p.purchasable).length,
      unpriced: norm.filter((p) => !p.purchasable).map((p) => `${p.id} ${p.name}`),
      noDirectCartLink: norm.filter((p) => p.purchasable && !cartLinks(p).length).map((p) => `${p.id} ${p.name}`),
      outOfStock: norm.filter((p) => p.inStock === false).map((p) => `${p.id} ${p.name}`),
      variations: varEntries.length, variationsRead: varEntries.filter((e) => e.d).length, purchasableVariations: purchasableVars.length,
      cartLinks: links.length,
    },
    attributes: Object.fromEntries([...attrDefs].map(([k, v]) => [k, { taxonomy: v.taxonomy, products: v.products, terms: [...v.terms] }])),
    variationAttributeValues: Object.fromEntries([...usedPairs].sort()),
    variationsByValue: Object.fromEntries(byVolume),
    purchasableVariationValues: [...new Set(purchasableVars.map(({ v }) => (v.attributes ?? []).map((a: Raw) => `${a.name}=${a.value}`).join('&')))],
    sampleVariationAddToCart: purchasableVars.slice(0, 3).map(({ d }) => d?.add_to_cart?.url ?? null),
    headers: Object.fromEntries([...headerSeen].map(([k, v]) => [k, [...v]])),
    issues, validation, diffsSinceSnapshot: diffs,
  };
  writeFileSync(join(runDir, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  console.error(`\nCached in ${runDir}`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
