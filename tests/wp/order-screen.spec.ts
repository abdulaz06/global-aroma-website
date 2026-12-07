/**
 * Order screen plugin: smoke tests against local WordPress Playground sites
 * seeded with synthetic data (wordpress/playground/seed.php). Each project
 * runs once with HPOS on and once with legacy order storage.
 *
 * The passwords are local test values from the seed file, used only on these
 * throwaway localhost sites.
 */
import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

const PASSWORD = 'local-test-only-1';
const USERS = { admin: 'password', staff: PASSWORD, manager: PASSWORD, customer: PASSWORD, subscriber: PASSWORD } as const;
type Who = keyof typeof USERS;

async function login(page: Page, who: Who) {
  await page.context().clearCookies();
  await page.goto('/wp-login.php');
  await page.fill('#user_login', who);
  await page.fill('#user_pass', USERS[who]);
  await Promise.all([page.waitForURL((u) => !u.pathname.endsWith('wp-login.php')), page.click('#wp-submit')]);
}

/** REST nonce for the logged-in user (core's rest-nonce AJAX action). */
async function nonce(page: Page) {
  const r = await page.request.get('/wp-admin/admin-ajax.php?action=rest-nonce');
  expect(r.status()).toBe(200);
  return (await r.text()).trim();
}

async function api(req: APIRequestContext, n: string, path: string, init: { method?: 'GET' | 'POST'; data?: unknown } = {}) {
  const url = '/wp-json/ga-orders/v1/' + path;
  const headers = { 'X-WP-Nonce': n };
  return init.method === 'POST' ? req.post(url, { headers, data: init.data }) : req.get(url, { headers });
}

async function firstWithStatus(page: Page, n: string, status: string) {
  const r = await api(page.request, n, `orders?status=${status}&per_page=1`);
  expect(r.status()).toBe(200);
  const body = await r.json();
  expect(body.orders.length, `a seeded ${status} order`).toBeGreaterThan(0);
  return body.orders[0] as { id: number; number: string; status: string };
}

test.describe.configure({ mode: 'serial' });

test('logged-out requests are refused (401)', async ({ request }) => {
  for (const path of ['orders', 'orders/1', 'orders/changes?since=2026-01-01T00:00:00Z']) {
    expect((await request.get('/wp-json/ga-orders/v1/' + path)).status(), path).toBe(401);
  }
  expect((await request.post('/wp-json/ga-orders/v1/orders/1/status', { data: { status: 'completed', expected: 'processing' } })).status()).toBe(401);
});

test('storage mode matches the project', async ({ page }, info) => {
  await login(page, 'admin');
  await page.goto('/wp-admin/admin.php?page=ga-order-screen');
  const cfg = await page.evaluate(() => (window as any).gaOrderScreen);
  expect(cfg.canUpdate).toBe(true);
  expect(cfg.isAdmin).toBe(true);
  expect(cfg.wcOrderUrl).toContain(info.project.metadata.hpos === 'on' ? 'page=wc-orders' : 'post.php?post=');
});

test('staff user sees the order screen and nothing else in admin', async ({ page }) => {
  await login(page, 'staff');
  await expect(page).toHaveURL(/page=ga-order-screen/);
  await expect(page.getByTestId('orders-table')).toBeVisible();
  await expect(page.getByTestId('result-count')).toHaveText(/30 orders/);
  const cfg = await page.evaluate(() => (window as any).gaOrderScreen);
  expect(cfg).toMatchObject({ canUpdate: true, isAdmin: false, wcOrderUrl: '', pollSeconds: 60 });

  // Search by a synthetic customer email.
  await page.getByTestId('search').fill('sample.customer02@example.com');
  await expect(page.getByTestId('result-count')).toHaveText('1 order');
  await page.getByTestId('search').fill('');
  await page.locator('[data-tab="on-hold"]').click();
  await expect(page.getByTestId('result-count')).toHaveText(/^\d+ orders?$/);

  // No access to WooCommerce, products or the dashboard.
  for (const path of ['/wp-admin/edit.php?post_type=product', '/wp-admin/admin.php?page=wc-orders', '/wp-admin/edit.php?post_type=shop_order', '/wp-admin/admin.php?page=ga-order-screen-settings']) {
    const res = await page.goto(path);
    await expect(page.locator('body'), path).not.toContainText('Sample Customer 1');
    // WordPress shows "Sorry, you are not allowed…"; WooCommerce's HPOS orders page
    // refuses with an empty error page instead. Either way: refused, no data.
    const refused = (res?.status() ?? 200) >= 400 || /not allowed|Sorry|do not have/i.test(await page.locator('body').innerText());
    expect(refused, path).toBe(true);
  }
  await page.goto('/wp-admin/');
  await expect(page).toHaveURL(/page=ga-order-screen/);
});

test('staff user makes an allowed change; it is attributed by name', async ({ page }) => {
  await login(page, 'staff');
  const n = await nonce(page);
  const o = await firstWithStatus(page, n, 'processing');
  await page.goto('/wp-admin/admin.php?page=ga-order-screen');
  await page.locator(`tr[data-order="${o.number}"] .sw-row-btn`).click();
  const drawer = page.getByTestId('order-detail');
  await expect(drawer).toBeVisible();
  const actions = page.getByTestId('status-actions');
  await expect(actions.locator('[data-status]')).toHaveCount(2);
  await expect(actions.locator('[data-status="completed"]')).toBeVisible();
  await expect(actions.locator('[data-status="on-hold"]')).toBeVisible();
  await expect(actions.locator('[data-status="refunded"], [data-status="cancelled"]')).toHaveCount(0);

  await actions.locator('[data-status="on-hold"]').click();
  await page.getByTestId('status-note').fill('Waiting for stock check (synthetic test).');
  await page.getByTestId('confirm-status').click();
  await expect(page.getByTestId('notice')).toContainText('Status changed to On hold');
  await expect(page.getByTestId('history')).toContainText('Status changed by Sample Staff via the order screen.');
  await expect(page.getByTestId('history')).toContainText('Note from Sample Staff: Waiting for stock check');
  await expect(page.getByTestId('last-changed')).toContainText('Sample Staff');

  const d = await (await api(page.request, n, `orders/${o.id}`)).json();
  expect(d.status).toBe('on-hold');
  expect(d.lastChangedBy).toBe('Sample Staff');
});

test('staff user cannot make changes outside the allowlist', async ({ page }) => {
  await login(page, 'staff');
  const n = await nonce(page);
  const done = await firstWithStatus(page, n, 'completed');
  const proc = await firstWithStatus(page, n, 'processing');
  for (const [o, to] of [[done, 'processing'], [proc, 'refunded'], [proc, 'cancelled'], [proc, 'trash'], [proc, 'pending']] as const) {
    const r = await api(page.request, n, `orders/${o.id}/status`, { method: 'POST', data: { status: to, expected: o.status } });
    expect(r.status(), `${o.status} → ${to}`).toBe(403);
  }
  // `expected` is required, so a client cannot skip the conflict check.
  expect((await api(page.request, n, `orders/${proc.id}/status`, { method: 'POST', data: { status: 'completed' } })).status()).toBe(400);
  // An unpaid on-hold order moved to processing needs a note saying how payment was confirmed.
  const holds = (await (await api(page.request, n, 'orders?status=on-hold&per_page=50')).json()).orders as { id: number; paidAt: string | null }[];
  const hold = holds.find((o) => !o.paidAt);
  if (!hold) throw new Error('seed has no unpaid on-hold order');
  const noNote = await api(page.request, n, `orders/${hold.id}/status`, { method: 'POST', data: { status: 'processing', expected: 'on-hold' } });
  expect(noNote.status()).toBe(400);
  expect((await noNote.json()).code).toBe('ga_orders_note_required');
  const detail = await (await api(page.request, n, `orders/${hold.id}`)).json();
  expect(detail.allowedNext.find((x: { status: string }) => x.status === 'processing')?.marksPaid).toBe(true);
  // A stale screen (another user already changed the order) gets 409, not an overwrite.
  const stale = await api(page.request, n, `orders/${proc.id}/status`, { method: 'POST', data: { status: 'completed', expected: 'on-hold' } });
  expect(stale.status()).toBe(409);
  const still = await (await api(page.request, n, `orders/${proc.id}`)).json();
  expect(still.status).toBe('processing');
  // Missing and non-numeric IDs.
  expect((await api(page.request, n, 'orders/999999')).status()).toBe(404);
  expect((await api(page.request, n, 'orders?per_page=500')).status()).toBe(400);
  expect((await api(page.request, n, 'orders?status=bogus')).status()).toBe(400);
  expect((await api(page.request, n, 'orders?search=' + 'x'.repeat(101))).status()).toBe(400);
});

test('the payload carries no payment secrets or HTML', async ({ page }) => {
  await login(page, 'staff');
  const n = await nonce(page);
  const list = await (await api(page.request, n, 'orders?per_page=50')).json();
  const text = JSON.stringify(list);
  expect(text).not.toMatch(/customer_ip|user_agent|_payment_token|card_number|"<|<script/i);
  const changes = await api(page.request, n, 'orders/changes?since=' + encodeURIComponent(new Date(Date.now() - 3600e3).toISOString()));
  expect(changes.status()).toBe(200);
  expect(await changes.json()).toHaveProperty('serverTime');
});

test('administrator and shop manager see everything, including the settings', async ({ page }) => {
  for (const who of ['admin', 'manager'] as const) {
    await login(page, who);
    await page.goto('/wp-admin/admin.php?page=ga-order-screen');
    await expect(page.getByTestId('result-count')).toHaveText(/30 orders/);
    await page.goto('/wp-admin/admin.php?page=ga-order-screen-settings');
    await expect(page.locator('h1')).toHaveText('Order screen settings');
    // No deploy hook constant here: the rebuild switch stays unavailable.
    await expect(page.locator('input[name="rebuild"]')).toBeDisabled();
  }
});

test('customer and subscriber are refused (403)', async ({ page }) => {
  for (const who of ['customer', 'subscriber'] as const) {
    await login(page, who);
    const n = await nonce(page);
    expect((await api(page.request, n, 'orders')).status(), `${who} list`).toBe(403);
    expect((await api(page.request, n, 'orders/1')).status(), `${who} get`).toBe(403);
    expect((await api(page.request, n, 'orders/1/status', { method: 'POST', data: { status: 'completed', expected: 'processing' } })).status(), `${who} update`).toBe(403);
    await page.goto('/wp-admin/admin.php?page=ga-order-screen');
    await expect(page.getByTestId('order-screen')).toHaveCount(0);
  }
});

test('phone layout shows cards and 44 px targets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'staff');
  await page.goto('/wp-admin/admin.php?page=ga-order-screen');
  await expect(page.getByTestId('orders-cards')).toBeVisible();
  await expect(page.getByTestId('orders-table')).toBeHidden();
  const small = await page.locator('.sw button:visible, .sw select:visible, .sw input:visible').evaluateAll((els) =>
    els.filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.height < 44 && !e.classList.contains('sw-link'); }).map((e) => e.outerHTML.slice(0, 80)));
  expect(small).toEqual([]);
});

test('a new order raises a toast and the counter', async ({ page }) => {
  await login(page, 'staff');
  await page.goto('/wp-admin/admin.php?page=ga-order-screen');
  await expect(page.getByTestId('orders-table')).toBeVisible();
  // Create a synthetic order as the administrator in a second session.
  const admin = await page.context().browser()!.newContext({ baseURL: test.info().project.use.baseURL });
  const ap = await admin.newPage();
  await login(ap, 'admin');
  const an = await nonce(ap);
  const made = await ap.request.post('/wp-json/wc/v3/orders', {
    headers: { 'X-WP-Nonce': an },
    data: { status: 'processing', billing: { first_name: 'Toast', last_name: 'Customer', email: 'toast.customer@example.com', phone: '+971 50 000 0999' }, line_items: [] },
  });
  expect(made.status()).toBe(201);
  await admin.close();
  await page.getByTestId('refresh').click();
  await expect(page.getByTestId('toast')).toContainText('Toast Customer');
  await expect(page.getByTestId('bell-count')).toHaveText('1');
});
