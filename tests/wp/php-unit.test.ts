/**
 * Runs the plugin's PHP unit tests (tests/wp/php/tests.php) on PHP 7.4 and 8.3
 * through php-wasm, so no local PHP install is needed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { PHP } from '@php-wasm/universal';
import { loadNodeRuntime } from '@php-wasm/node';

const ROOT = join(import.meta.dirname, '../..');
const PLUGIN = join(ROOT, 'wordpress/ga-order-screen');
const HERE = join(import.meta.dirname, 'php');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

for (const version of ['7.4', '8.3'] as const) {
  for (const mode of ['no-hook', 'http-hook', 'hook']) {
    test(`plugin PHP unit tests on PHP ${version} (${mode})`, async () => {
      const php = new PHP(await loadNodeRuntime(version, { emscriptenOptions: { processId: 1 } }));
      php.mkdir('/plugin/includes'); php.mkdir('/tests');
      for (const f of walk(PLUGIN).filter((p) => p.endsWith('.php'))) php.writeFile('/plugin/' + relative(PLUGIN, f).split(sep).join('/'), readFileSync(f));
      for (const f of ['bootstrap.php', 'tests.php']) php.writeFile('/tests/' + f, readFileSync(join(HERE, f)));
      const r = await php.run({ code: `<?php $GA_MODE = '${mode}'; error_reporting(E_ALL); ini_set('display_errors', '1'); require '/tests/tests.php';` });
      php.exit();
      const out = r.text;
      const summary = /# pass (\d+) fail (\d+)/.exec(out);
      assert.ok(summary && Number(summary[1]) > 0, 'no assertions ran:\n' + out);
      console.log(`PHP ${version} ${mode}: ${summary[1]} assertions passed`);
      const failures = out.split('\n').filter((l) => l.startsWith('not ok') || /Fatal|Warning|Notice|Deprecated/.test(l));
      assert.match(out, /# pass \d+ fail 0/, out);
      assert.deepEqual(failures, [], out);
    });
  }
}
