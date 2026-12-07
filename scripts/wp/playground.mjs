#!/usr/bin/env node
/**
 * Local WordPress + WooCommerce with the order screen plugin, via WordPress
 * Playground (no Docker, no local PHP). Synthetic data only.
 *
 *   npm run wp:dev                     # HPOS on, http://127.0.0.1:9400, logged in as admin
 *   npm run wp:dev -- --hpos=off       # legacy order storage
 *   npm run wp:dev -- --port=9401 --no-login
 *
 * Users (local test values, see wordpress/playground/seed.php): admin / password,
 * staff, manager, customer, subscriber / local-test-only-1.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, dflt) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.split('=')[1] : dflt; };
const hpos = arg('hpos', 'on') === 'off' ? 'off' : 'on';
const port = arg('port', hpos === 'on' ? '9400' : '9401');
const php = arg('php', '8.3');
const login = !process.argv.includes('--no-login');

if (!existsSync(join(ROOT, 'wordpress/ga-order-screen/assets/order-screen.js'))) {
  console.error('Plugin assets missing: run `npm run plugin:build` first.');
  process.exit(1);
}

const cli = join(ROOT, 'node_modules/@wp-playground/cli/wp-playground.js');
const args = [
  cli, 'server',
  `--port=${port}`, `--php=${php}`, '--wp=latest',
  // One worker: with several, early requests could reach a worker that had not
  // yet seen the seeded data (seen as missing orders and 404 routes in tests).
  `--workers=${arg('workers', '1')}`,
  `--blueprint=${join(ROOT, 'wordpress/playground', hpos === 'on' ? 'blueprint.json' : 'blueprint-legacy.json')}`,
  '--mount-dir', join(ROOT, 'wordpress/ga-order-screen'), '/wordpress/wp-content/plugins/ga-order-screen',
  '--mount-dir', join(ROOT, 'wordpress/playground'), '/seed',
  ...(login ? ['--login'] : []),
];
console.log(`Starting WordPress Playground: HPOS ${hpos}, PHP ${php}, http://127.0.0.1:${port}/wp-admin/admin.php?page=ga-order-screen`);
const child = spawn(process.execPath, args, { stdio: 'inherit', cwd: ROOT });
const stop = () => child.kill('SIGTERM');
process.on('SIGINT', stop); process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code ?? 0));
