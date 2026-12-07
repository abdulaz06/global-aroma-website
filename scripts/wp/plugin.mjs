#!/usr/bin/env node
/**
 * Global Aroma Order Screen: build, lint and package.
 *
 *   node scripts/wp/plugin.mjs build   # bundle ui/ into assets/ with esbuild
 *   node scripts/wp/plugin.mjs lint    # PHP syntax on 7.4 and 8.3 (php-wasm, no local PHP needed) + UI type check
 *   node scripts/wp/plugin.mjs zip     # build, then wordpress/dist/ga-order-screen-<version>.zip
 */
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PLUGIN = join(ROOT, 'wordpress/ga-order-screen');
const ASSETS = join(PLUGIN, 'assets');
const DIST = join(ROOT, 'wordpress/dist');

/** Files that make up the installable plugin (sources for the UI stay in the repo). */
const SHIP = (rel) => /^(ga-order-screen\.php|uninstall\.php|readme\.txt|README\.md|includes\/.+\.php|assets\/.+\.(js|css|woff2?|svg|txt))$/.test(rel) && !rel.endsWith('.map');

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const rel = (p) => relative(PLUGIN, p).split(sep).join('/');

async function buildAssets({ dev = false } = {}) {
  rmSync(ASSETS, { recursive: true, force: true });
  mkdirSync(ASSETS, { recursive: true });
  await build({
    entryPoints: { 'order-screen': join(PLUGIN, 'ui/main.tsx') },
    outdir: ASSETS,
    bundle: true,
    format: 'iife',
    target: ['es2020', 'safari15'],
    jsx: 'automatic',
    jsxImportSource: 'preact',
    minify: !dev,
    sourcemap: dev,
    legalComments: 'none',
    define: { 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
    logLevel: 'warning',
  });
  await build({
    entryPoints: { 'order-screen': join(PLUGIN, 'ui/order-screen.css') },
    outdir: ASSETS,
    bundle: true,
    minify: !dev,
    loader: { '.woff2': 'file', '.woff': 'file', '.svg': 'file' },
    assetNames: 'fonts/[name]-[hash]',
    // staff.css points at the site's favicon; the plugin overrides it with its own copy.
    external: ['/favicon.svg'],
    logLevel: 'warning',
  });
  // The fonts are under the SIL Open Font License, which travels with them.
  copyFileSync(join(ROOT, 'node_modules/@fontsource-variable/schibsted-grotesk/LICENSE'), join(ASSETS, 'fonts/LICENSE-schibsted-grotesk.txt'));
  copyFileSync(join(ROOT, 'node_modules/@fontsource/jetbrains-mono/LICENSE'), join(ASSETS, 'fonts/LICENSE-jetbrains-mono.txt'));
  console.log(`built ${walk(ASSETS).length} asset files`);
}

async function phpLint() {
  const { PHP } = await import('@php-wasm/universal');
  const { loadNodeRuntime } = await import('@php-wasm/node');
  const files = walk(PLUGIN).filter((p) => p.endsWith('.php') && !rel(p).startsWith('vendor/'));
  let failed = 0;
  for (const version of ['7.4', '8.3']) {
    const php = new PHP(await loadNodeRuntime(version, { emscriptenOptions: { processId: 1 } }));
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      // Compile without running: a file that returns at once still has to parse.
      php.writeFile('/tmp/lint.php', src.replace(/^<\?php/, '<?php return;'));
      const r = await php.run({ code: `<?php try { include '/tmp/lint.php'; echo 'OK'; } catch (\\ParseError $e) { echo 'ParseError: ', $e->getMessage(), ' on line ', $e->getLine(); } catch (\\Throwable $e) { echo 'Error: ', $e->getMessage(); }` });
      const out = r.text.trim();
      if (out !== 'OK') { failed++; console.error(`PHP ${version}  ${rel(f)}: ${out || r.errors}`); }
    }
    console.log(`PHP ${version}: ${files.length} files checked`);
    php.exit();
  }
  return failed;
}

function uiTypeCheck() {
  const r = spawnSync(process.execPath, [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', join(PLUGIN, 'ui/tsconfig.json')], { stdio: 'inherit' });
  console.log(r.status === 0 ? 'UI types: ok' : 'UI types: errors');
  return r.status === 0 ? 0 : 1;
}

/** Minimal ZIP writer (deflate), so packaging works the same on Windows, macOS and Linux. */
function zip(entries, out) {
  const parts = []; const central = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = deflateRawSync(data, { level: 9 });
    const crc = crc32(data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10); local.writeUInt16LE(0x21, 12); // fixed 1980-01-01 timestamp: reproducible zips
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
    parts.push(local, nameBuf, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  writeFileSync(out, Buffer.concat([...parts, cd, end]));
}

async function packageZip() {
  await buildAssets();
  const version = /Version:\s*([\d.]+)/.exec(readFileSync(join(PLUGIN, 'ga-order-screen.php'), 'utf8'))?.[1] ?? '0.0.0';
  const files = walk(PLUGIN).map(rel).filter(SHIP).sort();
  for (const f of files) {
    const text = /\.(php|js|css|md|txt)$/.test(f) ? readFileSync(join(PLUGIN, f), 'utf8') : '';
    if (/hooks\.cloudflare\.com|api\.cloudflare\.com\/client\/v4\/pages\/webhooks/i.test(text)) throw new Error(`${f} appears to contain a deploy hook address`);
  }
  mkdirSync(DIST, { recursive: true });
  const out = join(DIST, `ga-order-screen-${version}.zip`);
  zip(files.map((f) => ({ name: `ga-order-screen/${f}`, data: readFileSync(join(PLUGIN, f)) })), out);
  console.log(`${relative(ROOT, out)}  (${files.length} files, ${(statSync(out).size / 1024).toFixed(0)} KB)`);
}

const cmd = process.argv[2];
if (cmd === 'build') await buildAssets({ dev: process.argv.includes('--dev') });
else if (cmd === 'zip') await packageZip();
else if (cmd === 'lint') {
  const n = (await phpLint()) + uiTypeCheck();
  process.exit(n ? 1 : 0);
} else {
  console.error('usage: node scripts/wp/plugin.mjs build [--dev] | lint | zip');
  process.exit(2);
}
