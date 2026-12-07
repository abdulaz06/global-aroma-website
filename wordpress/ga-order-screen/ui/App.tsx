/** @jsxImportSource preact */
/**
 * Global Aroma Order Screen. Ported from the demonstration
 * (src/components/staff/StaffApp.tsx) onto the plugin's REST API.
 * All text is rendered as text nodes; nothing is inserted as HTML.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ApiError, OrderApi, type Config, type ListResult, type NextStatus, type Order } from './api';
import { beep, notify, notificationsAvailable, store } from './alerts';

const fmtMoney = (n: number, cur = 'AED') => `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const itemCount = (o: Pick<Order, 'lines'>) => o.lines.reduce((n, l) => n + l.quantity, 0);
function summary(o: Order) {
  const [first, ...rest] = o.lines;
  if (!first) return '—';
  return `${first.name}${first.quantity > 1 ? ` ×${first.quantity}` : ''}${rest.length ? ` + ${rest.length} more` : ''}`;
}
type Pay = 'paid' | 'awaiting' | 'unpaid' | 'failed' | 'refunded';
const PAY_LABEL: Record<Pay, string> = { paid: 'Paid', awaiting: 'Awaiting payment', unpaid: 'Not paid', failed: 'Payment failed', refunded: 'Refunded' };
function payState(o: Order): Pay {
  if (o.status === 'refunded') return 'refunded';
  if (o.status === 'failed') return 'failed';
  if (o.paidAt || o.status === 'processing' || o.status === 'completed') return 'paid';
  if (o.status === 'cancelled') return 'unpaid';
  return 'awaiting';
}

type Tab = 'all' | 'attention' | 'processing' | 'pending' | 'on-hold' | 'completed' | 'cancelled' | 'refunded';
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'attention', label: 'Needs action' }, { id: 'processing', label: 'Processing' },
  { id: 'pending', label: 'Pending payment' }, { id: 'on-hold', label: 'On hold' }, { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' }, { id: 'refunded', label: 'Refunded' },
];
type Range = 'any' | 'today' | '7' | '30' | 'custom';
const PER_PAGE = 25;

function StatusBadge({ o }: { o: Order }) { return <span class={`sb sb-${o.status}`}>{o.statusLabel}</span>; }
function PayBadge({ o }: { o: Order }) { const p = payState(o); return <span class={`pb pb-${p}`}><i aria-hidden="true" />{PAY_LABEL[p]}</span>; }

interface Toast { id: number; number: string; customer: string; total: number; currency: string; items: number }
interface Activity { at: string; id: number; number: string; text: string; kind: 'created' | 'status' }

export default function App({ cfg }: { cfg: Config }) {
  const api = useMemo(() => new OrderApi(cfg), []);
  const tz = cfg.timezone || 'UTC';
  const fmt = useMemo(() => {
    const safe = (opts: Intl.DateTimeFormatOptions, loc = 'en-GB') => {
      try { return new Intl.DateTimeFormat(loc, { ...opts, timeZone: tz }); } catch { return new Intl.DateTimeFormat(loc, opts); }
    };
    const d = safe({ day: 'numeric', month: 'short' });
    const t = safe({ hour: '2-digit', minute: '2-digit' });
    const f = safe({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const k = safe({ year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA');
    return { date: (iso: string) => d.format(new Date(iso)), time: (iso: string) => t.format(new Date(iso)), full: (iso: string) => f.format(new Date(iso)), day: (x: Date) => k.format(x) };
  }, [tz]);

  const [list, setList] = useState<ListResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [qLive, setQLive] = useState('');
  const [range, setRange] = useState<Range>('any');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [unseen, setUnseen] = useState<number[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [sound, setSound] = useState(() => store.get('ga-os-sound') === '1');
  const [desktop, setDesktop] = useState(() => notificationsAvailable() && Notification.permission === 'granted' && store.get('ga-os-desktop') === '1');
  const [now, setNow] = useState(Date.now());
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Order | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [pending, setPending] = useState<NextStatus | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(null);

  const since = useRef<string | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const reqSeq = useRef(0);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { const t = setTimeout(() => { setQ(qLive.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [qLive]);
  useEffect(() => { document.title = (unseen.length ? `(${unseen.length}) ` : '') + 'Order screen · ' + cfg.storeName; }, [unseen.length]);

  const dates = useMemo(() => {
    const startOfToday = new Date(fmt.day(new Date()) + 'T00:00:00');
    const after = range === 'today' ? startOfToday.toISOString()
      : range === '7' ? new Date(Date.now() - 7 * 864e5).toISOString()
      : range === '30' ? new Date(Date.now() - 30 * 864e5).toISOString()
      : range === 'custom' && from ? new Date(from + 'T00:00:00').toISOString() : undefined;
    const before = range === 'custom' && to ? new Date(to + 'T23:59:59').toISOString() : undefined;
    return { after, before };
  }, [range, from, to, fmt]);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    setLoading(true);
    try {
      const r = await api.list({ status: tab, search: q, page, perPage: PER_PAGE, order, ...dates });
      if (seq !== reqSeq.current) return;
      setList(r); setError(null);
      if (!since.current) since.current = r.serverTime;
      setLastSync(r.serverTime);
    } catch (e) {
      if (seq !== reqSeq.current) return;
      setError(e instanceof Error ? e.message : 'The orders could not be loaded.');
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  }, [api, tab, q, page, order, dates]);
  useEffect(() => { load(); }, [load]);

  // Poll for new and changed orders; pause while the tab is hidden, catch up on return.
  const poll = useCallback(async () => {
    if (!since.current || document.hidden) return;
    try {
      const r = await api.changes(since.current);
      since.current = r.serverTime;
      setLastSync(r.serverTime);
      if (!r.orders.length) return;
      const fresh = r.orders.filter((o) => r.newIds.includes(o.id));
      if (fresh.length) {
        setUnseen((u) => [...new Set([...fresh.map((o) => o.id), ...u])]);
        setToasts((t) => [...fresh.map((o) => ({ id: o.id, number: o.number, customer: o.customer.name, total: o.total, currency: o.currency, items: itemCount(o) })), ...t].slice(0, 3));
        for (const o of fresh) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== o.id)), 12000);
        if (sound) beep();
        if (desktop) for (const o of fresh) notify(`New order #${o.number}`, `${o.customer.name} · ${fmtMoney(o.total, o.currency)}`);
      }
      setActivity((a) => [...r.orders.map((o): Activity => r.newIds.includes(o.id)
        ? { at: o.createdAt, id: o.id, number: o.number, text: `New order from ${o.customer.name}`, kind: 'created' }
        : { at: o.modifiedAt ?? r.serverTime, id: o.id, number: o.number, text: `Now ${o.statusLabel.toLowerCase()}`, kind: 'status' }), ...a].slice(0, 12));
      if (openId && r.orders.some((o) => o.id === openId)) refreshDetail(openId);
      load();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setError(e.message);
    }
  }, [api, sound, desktop, openId, load]);
  useEffect(() => {
    const t = setInterval(poll, Math.max(15, cfg.pollSeconds || 60) * 1000);
    const vis = () => { if (!document.hidden) poll(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [poll]);

  async function refreshDetail(id: number) {
    try { const d = await api.get(id); setDetail(d); setDetailError(null); }
    catch (e) { setDetailError(e instanceof Error ? e.message : 'The order could not be loaded.'); }
  }
  function openOrder(id: number, el?: EventTarget | null) {
    opener.current = (el as HTMLElement) ?? (document.activeElement as HTMLElement);
    setUnseen((u) => u.filter((x) => x !== id));
    setOpenId(id); setDetail(null); setDetailError(null); setPending(null); setNote(''); setNotice(null); setBellOpen(false);
    refreshDetail(id);
  }
  useEffect(() => {
    const d = drawer.current; if (!d) return;
    if (openId && !d.open) d.showModal();
    if (!openId && d.open) d.close();
  }, [openId]);

  async function applyStatus() {
    if (!detail || !pending) return;
    setBusy(true); setNotice(null);
    try {
      const updated = await api.setStatus(detail.id, pending.status, detail.status, note.trim());
      setDetail(updated); setPending(null); setNote('');
      setNotice({ kind: 'ok', text: `Status changed to ${updated.statusLabel}. The change is recorded with your name.` });
      setActivity((a) => [{ at: new Date().toISOString(), id: updated.id, number: updated.number, text: `Now ${updated.statusLabel.toLowerCase()} (by you)`, kind: 'status' as const }, ...a].slice(0, 12));
      load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.data?.order) { setDetail(e.data.order); setPending(null); }
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'The status could not be changed.' });
    } finally { setBusy(false); }
  }

  function toggleSound() { const v = !sound; setSound(v); store.set('ga-os-sound', v ? '1' : '0'); if (v) beep(); }
  async function toggleDesktop() {
    if (desktop) { setDesktop(false); store.set('ga-os-desktop', '0'); return; }
    if (!notificationsAvailable()) return;
    const p = await Notification.requestPermission();
    const on = p === 'granted'; setDesktop(on); store.set('ga-os-desktop', on ? '1' : '0');
  }

  const counts = list?.counts ?? {};
  const allCount = Object.values(counts).reduce((s, n) => s + n, 0);
  const tabCount = (t: Tab) => t === 'all' ? allCount : t === 'attention' ? (counts.processing ?? 0) + (counts.pending ?? 0) + (counts['on-hold'] ?? 0) : counts[t] ?? 0;
  const orders = list?.orders ?? [];
  const unseenOrders = orders.filter((o) => unseen.includes(o.id));
  const ago = (iso: string) => {
    const m = Math.round((now - +new Date(iso)) / 60000);
    if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24); return `${d} day${d > 1 ? 's' : ''} ago`;
  };
  const clearFilters = () => { setTab('all'); setQLive(''); setQ(''); setRange('any'); setPage(1); };

  return (
    <div class="sw" data-testid="order-screen">
      <header class="sw-top">
        <div class="sw-brand"><span class="sw-mark" aria-hidden="true" /><span><b>{cfg.storeName || 'Global Aroma'}</b> <span class="sw-sub">Order screen</span></span></div>
        <div class="sw-top-acts">
          <span class="sw-muted sw-sync" aria-live="off" data-testid="last-sync">{lastSync ? `Updated ${fmt.time(lastSync)}` : ''}</span>
          <div class="sw-bell-wrap">
            <button type="button" class="sw-icon-btn" aria-label={`New orders, ${unseen.length}`} aria-expanded={bellOpen} onClick={() => setBellOpen(!bellOpen)}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
              {unseen.length > 0 && <span class="sw-dot" data-testid="bell-count">{unseen.length}</span>}
            </button>
            {bellOpen && (
              <div class="sw-bell" role="dialog" aria-label="New orders">
                <p class="sw-bell-h">New since you opened this screen</p>
                {unseen.length ? unseen.map((id) => {
                  const o = orders.find((x) => x.id === id);
                  return <button type="button" class="sw-bell-item" onClick={(e) => openOrder(id, e.currentTarget)}><b>#{o?.number ?? id}</b> {o ? `${o.customer.name} · ${fmtMoney(o.total, o.currency)}` : ''}{o && <span>{ago(o.createdAt)}</span>}</button>;
                }) : <p class="sw-muted">No new orders yet. This screen checks every minute.</p>}
              </div>
            )}
          </div>
          <button type="button" class="sw-btn sw-btn-ghost" aria-pressed={sound} onClick={toggleSound} data-testid="sound">{sound ? 'Sound on' : 'Sound off'}</button>
          {notificationsAvailable() && <button type="button" class="sw-btn sw-btn-ghost" aria-pressed={desktop} onClick={toggleDesktop}>{desktop ? 'Desktop alerts on' : 'Allow desktop alerts'}</button>}
          <button type="button" class="sw-btn sw-btn-primary" onClick={() => { poll(); load(); }} data-testid="refresh">Refresh</button>
        </div>
      </header>

      <section class="sw-stats sw-stats-4" aria-label="Overview">
        <div class={`sw-stat${unseen.length ? ' hot' : ''}`}><span class="sw-stat-l">New, not yet opened</span><b data-testid="stat-new">{unseen.length}</b><span class="sw-stat-s">since this screen opened</span></div>
        <button type="button" class="sw-stat" onClick={() => { setTab('processing'); setPage(1); }}><span class="sw-stat-l">To fulfil</span><b data-testid="stat-processing">{counts.processing ?? 0}</b><span class="sw-stat-s">processing</span></button>
        <button type="button" class="sw-stat" onClick={() => { setTab('pending'); setPage(1); }}><span class="sw-stat-l">Awaiting payment</span><b>{counts.pending ?? 0}</b><span class="sw-stat-s">pending payment</span></button>
        <button type="button" class="sw-stat" onClick={() => { setTab('on-hold'); setPage(1); }}><span class="sw-stat-l">On hold</span><b>{counts['on-hold'] ?? 0}</b><span class="sw-stat-s">waiting for a check</span></button>
      </section>

      {error && <div class="sw-alert" role="alert" data-testid="error">{error} <button type="button" class="sw-link" onClick={load}>Try again</button></div>}

      <div class="sw-main">
        <section class="sw-orders" aria-labelledby="sw-orders-h" aria-busy={loading}>
          <div class="sw-orders-head">
            <h2 id="sw-orders-h">Orders</h2>
            <p class="sw-muted" aria-live="polite" data-testid="result-count">{list ? `${list.total} order${list.total === 1 ? '' : 's'}` : 'Loading…'}</p>
          </div>
          <div class="sw-tabs" role="tablist" aria-label="Order status">
            {TABS.map((t) => (
              <button type="button" role="tab" aria-selected={tab === t.id} class="sw-tab" onClick={() => { setTab(t.id); setPage(1); }} data-tab={t.id}>
                {t.label} <span>{tabCount(t.id)}</span>
              </button>
            ))}
          </div>
          <div class="sw-filters">
            <label class="sw-search"><span class="vh">Search orders</span>
              <input type="search" placeholder="Search order no., customer, email, phone or product" value={qLive} onInput={(e) => setQLive((e.target as HTMLInputElement).value)} data-testid="search" />
            </label>
            <label><span class="vh">Date</span>
              <select value={range} onChange={(e) => { setRange((e.target as HTMLSelectElement).value as Range); setPage(1); }} data-testid="range">
                <option value="any">Any date</option><option value="today">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="custom">Custom range…</option>
              </select>
            </label>
            {range === 'custom' && <>
              <label class="sw-date"><span>From</span><input type="date" value={from} onInput={(e) => { setFrom((e.target as HTMLInputElement).value); setPage(1); }} /></label>
              <label class="sw-date"><span>To</span><input type="date" value={to} onInput={(e) => { setTo((e.target as HTMLInputElement).value); setPage(1); }} /></label>
            </>}
            <label><span class="vh">Sort</span>
              <select value={order} onChange={(e) => { setOrder((e.target as HTMLSelectElement).value as 'asc' | 'desc'); setPage(1); }} data-testid="sort">
                <option value="desc">Newest first</option><option value="asc">Oldest first</option>
              </select>
            </label>
          </div>

          {list && orders.length === 0 ? (
            <div class="sw-empty" data-testid="empty">
              <p><b>No orders match.</b></p>
              <p class="sw-muted">Try another search or status, or <button type="button" class="sw-link" onClick={clearFilters}>clear the filters</button>.</p>
            </div>
          ) : (
            <>
              <table class="sw-table" data-testid="orders-table">
                <thead><tr><th scope="col">Order</th><th scope="col">Placed</th><th scope="col">Customer</th><th scope="col">Products</th><th scope="col" class="r">Items</th><th scope="col" class="r">Total</th><th scope="col">Payment</th><th scope="col">Status</th></tr></thead>
                <tbody>
                  {orders.map((o) => {
                    const isNew = unseen.includes(o.id);
                    return (
                      <tr class={isNew ? 'unseen' : ''} onClick={(e) => openOrder(o.id, e.currentTarget)} data-order={o.number}>
                        <td><button type="button" class="sw-row-btn" onClick={(e) => { e.stopPropagation(); openOrder(o.id, e.currentTarget); }}>#{o.number}</button>{isNew && <span class="sw-new">New</span>}</td>
                        <td><span class="sw-nowrap">{fmt.date(o.createdAt)}</span> <span class="sw-muted">{fmt.time(o.createdAt)}</span></td>
                        <td>{o.customer.name}</td>
                        <td class="sw-prod">{summary(o)}</td>
                        <td class="r">{itemCount(o)}</td>
                        <td class="r sw-num">{fmtMoney(o.total, o.currency)}</td>
                        <td><PayBadge o={o} /></td>
                        <td><StatusBadge o={o} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <ul class="sw-cards" data-testid="orders-cards">
                {orders.map((o) => {
                  const isNew = unseen.includes(o.id);
                  return (
                    <li>
                      <button type="button" class={`sw-card${isNew ? ' unseen' : ''}`} onClick={(e) => openOrder(o.id, e.currentTarget)}>
                        <span class="sw-card-top"><b>#{o.number}</b>{isNew && <span class="sw-new">New</span>}<span class="sw-num">{fmtMoney(o.total, o.currency)}</span></span>
                        <span class="sw-card-c">{o.customer.name} · {itemCount(o)} item{itemCount(o) === 1 ? '' : 's'}</span>
                        <span class="sw-card-p">{summary(o)}</span>
                        <span class="sw-card-b"><span class="sw-muted">{fmt.date(o.createdAt)}, {fmt.time(o.createdAt)}</span><PayBadge o={o} /><StatusBadge o={o} /></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {list && list.pages > 1 && (
                <nav class="sw-pager" aria-label="Pages">
                  <button type="button" class="sw-btn sw-btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                  <span class="sw-muted">Page {page} of {list.pages}</span>
                  <button type="button" class="sw-btn sw-btn-sm" disabled={page >= list.pages} onClick={() => setPage(page + 1)} data-testid="next-page">Next</button>
                </nav>
              )}
            </>
          )}
        </section>

        <aside class="sw-side" aria-labelledby="sw-act-h">
          <h2 id="sw-act-h">Recent activity</h2>
          {activity.length ? (
            <ol class="sw-activity">
              {activity.map((e) => (
                <li><span class={`sw-ev sw-ev-${e.kind}`} aria-hidden="true" /><div><button type="button" class="sw-link" onClick={(ev) => openOrder(e.id, ev.currentTarget)}>#{e.number}</button> {e.text}<span class="sw-muted"> · {ago(e.at)}</span></div></li>
              ))}
            </ol>
          ) : <p class="sw-muted">New orders and status changes appear here while this screen is open.</p>}
          <div class="sw-howto">
            <h2>How alerts work</h2>
            <p>This screen checks for new orders every minute while it is open, and shows a notification. When the screen is closed, staff users receive WooCommerce’s “New order” email and alerts in the WooCommerce app.</p>
          </div>
        </aside>
      </div>

      <div class="sw-toasts" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div class="sw-toast" role="status" data-testid="toast">
            <span class="sw-toast-dot" aria-hidden="true" />
            <div><b>New order #{t.number}</b><span>{t.customer} · {t.items} item{t.items === 1 ? '' : 's'} · {fmtMoney(t.total, t.currency)}</span></div>
            <button type="button" class="sw-btn sw-btn-sm" onClick={(e) => { openOrder(t.id, e.currentTarget); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>Open</button>
            <button type="button" class="sw-x" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>×</button>
          </div>
        ))}
      </div>

      <dialog ref={drawer} class="sw-drawer" aria-labelledby="sw-d-title" onClose={() => { setOpenId(null); opener.current?.focus?.(); }} onClick={(e) => { if (e.target === drawer.current) drawer.current?.close(); }}>
        {openId && !detail && <div class="sw-d"><p class="sw-muted">{detailError ?? 'Loading order…'}</p><button type="button" class="sw-btn sw-btn-ghost" onClick={() => drawer.current?.close()}>Close</button></div>}
        {detail && (
          <div class="sw-d" data-testid="order-detail">
            <div class="sw-d-head">
              <div>
                <p class="sw-muted sw-d-k">Order</p>
                <h2 id="sw-d-title">#{detail.number}</h2>
                <p class="sw-d-when">{fmt.full(detail.createdAt)}</p>
              </div>
              <button type="button" class="sw-btn sw-btn-ghost" onClick={() => drawer.current?.close()}>Close</button>
            </div>
            <div class="sw-d-badges"><PayBadge o={detail} /><StatusBadge o={detail} /></div>

            {notice && <p class={`sw-notice sw-notice-${notice.kind}`} role={notice.kind === 'err' ? 'alert' : 'status'} data-testid="notice">{notice.text}</p>}

            {cfg.canUpdate && (
              <section class="sw-d-sec sw-d-actions" data-testid="status-actions">
                <h3>Change status</h3>
                {detail.allowedNext.length === 0 ? (
                  <p class="sw-muted">No status change is available for an order that is {detail.statusLabel.toLowerCase()}. An administrator can make other changes in WooCommerce.</p>
                ) : pending ? (
                  <div class="sw-confirm">
                    <p>Change order #{detail.number} from <b>{detail.statusLabel}</b> to <b>{pending.label}</b>?{pending.status === 'completed' && ' WooCommerce will email the customer that the order is complete.'}</p>
                    {pending.marksPaid && <p class="sw-notice sw-notice-err" data-testid="marks-paid">No payment is recorded for this order. This change tells WooCommerce the order is paid. Continue only if the payment has been received, and say how it was confirmed.</p>}
                    <label class="sw-note-field"><span>{pending.marksPaid ? 'How was the payment confirmed? (required)' : 'Note for the order history (optional)'}</span>
                      <textarea maxLength={500} rows={2} required={!!pending.marksPaid} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} data-testid="status-note" />
                    </label>
                    <div class="sw-confirm-acts">
                      <button type="button" class="sw-btn sw-btn-primary" disabled={busy || (!!pending.marksPaid && !note.trim())} onClick={applyStatus} data-testid="confirm-status">{busy ? 'Saving…' : `Yes, mark as ${pending.label.toLowerCase()}`}</button>
                      <button type="button" class="sw-btn sw-btn-ghost" disabled={busy} onClick={() => setPending(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div class="sw-next">
                    {detail.allowedNext.map((n) => <button type="button" class="sw-btn" onClick={() => { setPending(n); setNotice(null); }} data-status={n.status}>Mark as {n.label.toLowerCase()}</button>)}
                  </div>
                )}
              </section>
            )}

            <section class="sw-d-sec">
              <h3>Customer</h3>
              <p class="sw-d-name">{detail.customer.name}</p>
              <p>{detail.customer.email && <a href={`mailto:${detail.customer.email}`}>{detail.customer.email}</a>}{detail.customer.phone && <> · <a class="sw-nowrap" href={`tel:${detail.customer.phone.replace(/[^\d+]/g, '')}`}>{detail.customer.phone}</a></>}</p>
              {detail.customer.address && <p class="sw-muted">{detail.customer.address}</p>}
              {detail.customerNote && <p class="sw-note">“{detail.customerNote}”</p>}
            </section>

            <section class="sw-d-sec">
              <h3>Items <span class="sw-muted">({itemCount(detail)})</span></h3>
              <table class="sw-items">
                <thead><tr><th scope="col">Product</th><th scope="col" class="r">Qty</th><th scope="col" class="r">Unit</th><th scope="col" class="r">Total</th></tr></thead>
                <tbody>
                  {detail.lines.map((l) => (
                    <tr><td><b>{l.name}</b>{l.variation && <span class="sw-muted"> · {l.variation}</span>}{l.sku && <span class="sw-sku">SKU {l.sku}</span>}</td><td class="r">{l.quantity}</td><td class="r sw-num">{fmtMoney(l.unitPrice, detail.currency)}</td><td class="r sw-num">{fmtMoney(l.total, detail.currency)}</td></tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={3}>Subtotal</td><td class="r sw-num">{fmtMoney(detail.subtotal, detail.currency)}</td></tr>
                  <tr><td colSpan={3}>Shipping</td><td class="r sw-num">{detail.shipping ? fmtMoney(detail.shipping, detail.currency) : 'Free'}</td></tr>
                  <tr><td colSpan={3}>VAT</td><td class="r sw-num">{fmtMoney(detail.tax, detail.currency)}</td></tr>
                  <tr class="sw-total"><td colSpan={3}>Total</td><td class="r sw-num">{fmtMoney(detail.total, detail.currency)}</td></tr>
                </tfoot>
              </table>
            </section>

            <section class="sw-d-sec sw-d-pay">
              <h3>Payment</h3>
              <dl>
                <div><dt>Status</dt><dd>{PAY_LABEL[payState(detail)]}{detail.paidAt && <span class="sw-muted"> · {fmt.full(detail.paidAt)}</span>}</dd></div>
                <div><dt>Method</dt><dd>{detail.paymentMethod ?? '—'}</dd></div>
                <div><dt>Transaction ref.</dt><dd class="sw-mono">{detail.transactionId ?? '—'}</dd></div>
              </dl>
              <p class="sw-muted sw-fine">Card numbers are never shown or stored here. The transaction reference matches the payment provider’s record.</p>
            </section>

            <section class="sw-d-sec">
              <h3>History</h3>
              {detail.lastChangedBy && detail.lastChangedAt && <p class="sw-muted" data-testid="last-changed">Last status change on this screen: {detail.lastChangedBy}, {fmt.full(detail.lastChangedAt)}</p>}
              <ol class="sw-hist" data-testid="history">
                {[...detail.events].reverse().map((e) => <li><span class={`sw-ev sw-ev-${e.kind}`} aria-hidden="true" /><div>{e.text}{e.customer && <span class="sw-sample">Sent to customer</span>}<span class="sw-muted">{fmt.full(e.at)}</span></div></li>)}
              </ol>
            </section>

            <div class="sw-d-foot">
              {cfg.wcOrderUrl && <a class="sw-btn sw-btn-ghost" href={cfg.wcOrderUrl.replace('{id}', String(detail.id))}>Open in WooCommerce</a>}
              <span class="sw-muted sw-fine">Refunds, cancellations and changes to items or amounts are made by an administrator in WooCommerce.</span>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
