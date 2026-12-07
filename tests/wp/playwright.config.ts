import { defineConfig, devices } from '@playwright/test';

/**
 * Order screen plugin smoke tests against two local WordPress Playground sites
 * with synthetic data: HPOS on (port 9400) and legacy order storage (9401).
 * Run with `npm run test:wp` (builds the plugin first).
 */
const executablePath = process.env.CHROME_PATH || undefined;
const chromium = { ...devices['Desktop Chrome'], launchOptions: { executablePath } };
const BOOT = 600_000; // first boot downloads WordPress and WooCommerce

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure', ...chromium, viewport: { width: 1366, height: 900 } },
  webServer: [
    { command: 'node scripts/wp/playground.mjs --hpos=on --port=9400 --no-login', cwd: '../..', url: 'http://127.0.0.1:9400/wp-login.php', reuseExistingServer: !process.env.CI, timeout: BOOT },
    { command: 'node scripts/wp/playground.mjs --hpos=off --port=9401 --no-login', cwd: '../..', url: 'http://127.0.0.1:9401/wp-login.php', reuseExistingServer: !process.env.CI, timeout: BOOT },
  ],
  projects: [
    { name: 'hpos-on', use: { baseURL: 'http://127.0.0.1:9400' }, metadata: { hpos: 'on' } },
    { name: 'hpos-off', use: { baseURL: 'http://127.0.0.1:9401' }, metadata: { hpos: 'off' } },
  ],
});
