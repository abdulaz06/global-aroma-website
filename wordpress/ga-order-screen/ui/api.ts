/**
 * REST adapter for ga-orders/v1. Same-origin cookie authentication with the
 * `wp_rest` nonce from wp_localize_script; nothing else is stored or sent.
 */
import type { Order as BaseOrder, OrderEvent } from '../../../src/staff/types';

export interface Config {
  root: string;
  nonce: string;
  user: string;
  canUpdate: boolean;
  isAdmin: boolean;
  wcOrderUrl: string;
  timezone: string;
  pollSeconds: number;
  storeName: string;
  version: string;
}

/** marksPaid: the change tells WooCommerce an unpaid order is paid; a note is required. */
export interface NextStatus { status: string; label: string; marksPaid?: boolean }

/** The order as the plugin returns it: the demo shape plus server fields. */
export interface Order extends Omit<BaseOrder, 'status' | 'events' | 'createdAt'> {
  status: string;
  statusLabel: string;
  createdAt: string;
  modifiedAt: string | null;
  allowedNext: NextStatus[];
  events: (OrderEvent & { customer?: boolean })[];
  lastChangedBy?: string | null;
  lastChangedAt?: string | null;
}

export interface ListQuery {
  status: string;
  search: string;
  after?: string;
  before?: string;
  page: number;
  perPage: number;
  order: 'asc' | 'desc';
}

export interface ListResult {
  orders: Order[];
  total: number;
  pages: number;
  page: number;
  counts: Record<string, number>;
  serverTime: string;
}

export interface ChangesResult { orders: Order[]; newIds: number[]; truncated: boolean; serverTime: string }

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public data?: any) { super(message); }
}

export function readConfig(): Config {
  const c = (window as any).gaOrderScreen;
  if (!c || typeof c.root !== 'string' || typeof c.nonce !== 'string') throw new Error('Order screen settings are missing.');
  return c as Config;
}

export class OrderApi {
  constructor(private cfg: Config) {}

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(this.cfg.root + path, {
      ...init,
      credentials: 'same-origin',
      headers: { 'X-WP-Nonce': this.cfg.nonce, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    // A newer nonce is sent back on every authenticated response.
    const fresh = res.headers.get('X-WP-Nonce');
    if (fresh) this.cfg.nonce = fresh;
    let body: any = null;
    try { body = await res.json(); } catch { /* empty or not JSON */ }
    if (!res.ok) {
      const code = typeof body?.code === 'string' ? body.code : 'http_' + res.status;
      const message = code === 'rest_cookie_invalid_nonce' || res.status === 401
        ? 'Your session has ended. Reload the page and sign in again.'
        : typeof body?.message === 'string' ? body.message : `The request failed (HTTP ${res.status}).`;
      throw new ApiError(res.status, code, message, body?.data);
    }
    return body as T;
  }

  list(q: ListQuery) {
    const p = new URLSearchParams({ status: q.status, search: q.search, page: String(q.page), per_page: String(q.perPage), order: q.order });
    if (q.after) p.set('after', q.after);
    if (q.before) p.set('before', q.before);
    return this.call<ListResult>('orders?' + p.toString());
  }

  get(id: number) { return this.call<Order>(`orders/${encodeURIComponent(String(id))}`); }

  changes(since: string) { return this.call<ChangesResult>('orders/changes?since=' + encodeURIComponent(since)); }

  setStatus(id: number, status: string, expected: string, note: string) {
    return this.call<Order>(`orders/${encodeURIComponent(String(id))}/status`, { method: 'POST', body: JSON.stringify({ status, expected, note }) });
  }
}
