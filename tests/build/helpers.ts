/**
 * Helpers for build tests: run `astro build` for a deploy target into
 * dist-<name>/ and inspect the output.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

export interface BuildResult { status: number | null; out: string; dir: string }

/** Builds once per (name) per process. */
const cache = new Map<string, Promise<BuildResult>>();
export function build(name: string, env: Record<string, string | undefined>): Promise<BuildResult> {
  const hit = cache.get(name);
  if (hit) return hit;
  const dir = join(ROOT, `dist-${name}`);
  const run = new Promise<BuildResult>((resolve) => {
    const childEnv: Record<string, string> = {};
    const merged = { ...process.env, CATALOG_SOURCE: undefined, CATALOG_ORIGIN: undefined, PUBLIC_SITE_URL: undefined, PUBLIC_DEPLOY_TARGET: undefined, ...env, ASTRO_OUT_DIR: dir, ASTRO_TELEMETRY_DISABLED: '1' };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined) childEnv[k] = v;
    const child = spawn(process.execPath, [join(ROOT, 'node_modules/astro/bin/astro.mjs'), 'build'], { cwd: ROOT, env: childEnv });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => child.kill(), 300_000);
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out, dir }); });
  });
  cache.set(name, run);
  return run;
}

export function files(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p); else out.push('/' + relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

export const read = (dir: string, path: string) => readFileSync(join(dir, path), 'utf8');

/** Routes served as pages (index.html → its directory URL). */
export function pageRoutes(dir: string): string[] {
  return files(dir).filter((f) => f.endsWith('.html')).map((f) => f.replace(/index\.html$/, '')).sort();
}

/** Parses Cloudflare `_headers` into { pattern: { header: value } }. */
export function parseHeaders(text: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  let cur: string | null = null;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = line.trim(); out[cur] = {}; continue; }
    const [k, ...v] = line.trim().split(':');
    if (cur) out[cur][k.trim().toLowerCase()] = v.join(':').trim();
  }
  return out;
}

/** Every root-relative href/src in the built HTML must exist or be redirected. */
export function brokenInternalLinks(dir: string): string[] {
  const redirects = existsSync(join(dir, '_redirects'))
    ? read(dir, '_redirects').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/)[0])
    : [];
  const all = new Set(files(dir));
  const bad = new Set<string>();
  for (const f of [...all].filter((x) => x.endsWith('.html'))) {
    for (const m of read(dir, f).matchAll(/\s(?:href|src)="(\/[^"#?]*)/g)) {
      const p = decodeURI(m[1]);
      const ok = all.has(p) || all.has(p.replace(/\/?$/, '/index.html')) || all.has(p + '.html') || redirects.includes(p) || redirects.includes(p.replace(/\/$/, ''));
      if (!ok) bad.add(`${f} → ${p}`);
    }
  }
  return [...bad];
}
