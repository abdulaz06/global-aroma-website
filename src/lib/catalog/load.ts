/**
 * Chooses and loads the catalogue for a build (brief §7.1).
 *
 *   CATALOG_SOURCE=snapshot  the dated snapshot (default for demo, preview, dev and tests)
 *   CATALOG_SOURCE=live      the public Store API at CATALOG_ORIGIN (default https://globalaroma.me)
 *
 * The production target accepts only `live`, and a live read that fails or
 * does not validate throws: the build fails and the host keeps serving the
 * previous deployment. There is no fallback to the snapshot in production.
 */
import { snapshotMeta, snapshotProducts } from '../../data/catalog/snapshot';
import { normalizeStore, validateCatalog } from './normalize';
import { noteAttributeNames } from './notes';
import { readStore, StoreApiError, type StoreReadOptions } from './store-api';
import type { Catalog } from './types';

export const DEFAULT_ORIGIN = 'https://globalaroma.me';

export type Env = Record<string, string | undefined>;

export class CatalogBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogBuildError';
  }
}

export function catalogSource(env: Env): 'snapshot' | 'live' {
  const target = (env.PUBLIC_DEPLOY_TARGET ?? '').trim().toLowerCase() || 'demo';
  const raw = (env.CATALOG_SOURCE ?? '').trim().toLowerCase();
  const source = raw || (target === 'production' ? 'live' : 'snapshot');
  if (source !== 'snapshot' && source !== 'live') throw new CatalogBuildError(`CATALOG_SOURCE must be "live" or "snapshot" (got "${env.CATALOG_SOURCE}")`);
  if (target === 'production' && source !== 'live') {
    throw new CatalogBuildError('PUBLIC_DEPLOY_TARGET=production requires CATALOG_SOURCE=live: production never builds from the snapshot.');
  }
  return source;
}

const int = (v: string | undefined, name: string, min: number, max: number): number | undefined => {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new CatalogBuildError(`${name} must be an integer from ${min} to ${max} (got "${v}")`);
  return n;
};

export async function loadCatalog(env: Env, deps: Pick<StoreReadOptions, 'fetch' | 'onResponse' | 'backoffMs'> = {}): Promise<Catalog> {
  const source = catalogSource(env);
  if (source === 'snapshot') return { meta: snapshotMeta, products: snapshotProducts };

  const origin = (env.CATALOG_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');
  let read;
  try {
    read = await readStore({
      origin,
      concurrency: int(env.CATALOG_CONCURRENCY, 'CATALOG_CONCURRENCY', 1, 8),
      timeoutMs: int(env.CATALOG_TIMEOUT_MS, 'CATALOG_TIMEOUT_MS', 1000, 60_000),
      retries: int(env.CATALOG_RETRIES, 'CATALOG_RETRIES', 0, 5),
      maxRequests: int(env.CATALOG_MAX_REQUESTS, 'CATALOG_MAX_REQUESTS', 1, 2000),
      ...deps,
    });
  } catch (e) {
    const why = e instanceof StoreApiError ? e.message : (e as Error).message;
    throw new CatalogBuildError(`Live catalogue read from ${origin} failed: ${why}. The build stops so the previous deployment stays live.`);
  }

  const originHost = new URL(origin).hostname.toLowerCase();
  const { products, issues } = normalizeStore(read, {
    categories: env.CATALOG_CATEGORIES ? env.CATALOG_CATEGORIES.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
    extraHosts: originHost === 'globalaroma.me' || originHost.endsWith('.globalaroma.me') ? [] : [originHost],
    noteAttributes: noteAttributeNames(env.CATALOG_NOTE_ATTRIBUTES),
  });
  const catalog: Catalog = {
    meta: { source: 'live', readAt: read.readAt, origin: `${origin}/wp-json/wc/store/v1/products` },
    products,
  };
  const previous = int(env.CATALOG_PREVIOUS_COUNT, 'CATALOG_PREVIOUS_COUNT', 1, 100_000) ?? snapshotProducts.length;
  const errors = [...issues, ...validateCatalog(catalog, { products: { length: previous } })];
  if (errors.length) {
    const shown = errors.slice(0, 25).map((e) => `  - ${e}`).join('\n');
    throw new CatalogBuildError(
      `Live catalogue from ${origin} failed validation (${errors.length} problem${errors.length > 1 ? 's' : ''}):\n${shown}${errors.length > 25 ? `\n  … and ${errors.length - 25} more` : ''}\n` +
      'Fix the store data (or the build settings) and rebuild. The previous deployment stays live.',
    );
  }
  return catalog;
}
