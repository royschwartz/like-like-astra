import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packagePages } from '../tools/package-pages.mjs';

const v9 = '9052631cf419934c22d152ed8526eaf28230c9c7';
const repo = fileURLToPath(new URL('../', import.meta.url));

test('Pages retains the V9 runtime byte for byte and publishes a complete current game under one immutable path', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'astra-pages-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const checkout = join(temp, 'checkout');
  const out = join(temp, 'site');
  execFileSync('git', ['clone', '--quiet', '--shared', '--no-checkout', repo, checkout]);
  execFileSync('git', ['checkout', '--quiet', '--detach', v9], { cwd: checkout });

  // Include a changed module, an untracked relative import and a changed root worker.
  await appendFile(join(checkout, 'astra/map.js'), "\nimport './new-sign.js';\n");
  await writeFile(join(checkout, 'astra/new-sign.js'), 'export const sign = 2;\n');
  await appendFile(join(checkout, 'sw.js'), '\n// new worker\n');
  const release = await packagePages(checkout, out);
  assert.match(release, /^[0-9a-f]{64}$/);
  assert.deepEqual(await readdir(join(out, 'releases')), [release]);
  const history = execFileSync('git', ['ls-tree', '-r', v9, '--', 'src', 'astra', 'esoteric', 'style.css'], { cwd: checkout, encoding: 'utf8' });
  for (const entry of history.trimEnd().split('\n')) {
    const [, hash, path] = entry.match(/^\d+ blob (\w+)\t(.+)$/);
    const old = await readFile(join(out, path));
    assert.equal(createHash('sha1').update('blob ' + old.length + '\0').update(old).digest('hex'), hash, path);
    assert.deepEqual(await readFile(join(out, 'releases', release, path)), await readFile(join(checkout, path)), path);
  }
  for (const path of ['.nojekyll', 'sw.js', 'original/index.html', 'study/water/index.html']) {
    assert.deepEqual(await readFile(join(out, path)), await readFile(join(checkout, path)), path);
  }

  const base = new URL('https://example.org/like-like-astra/');
  const prefix = './releases/' + release + '/';
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /navigator\.serviceWorker\.register\('sw\.js'\)/);
  assert.doesNotMatch(html, /<base\b/i);
  const { imports } = JSON.parse(html.match(/<script type="importmap">([\s\S]+?)<\/script>/)[1]);
  const files = new Set(Object.values(imports));
  const main = html.match(/<script type="module" src="([^"]*\/src\/main\.js[^"]*)"/)[1];
  assert.equal(main, imports['./src/main.js']);
  const sourceMap = JSON.parse((await readFile(join(checkout, 'index.html'), 'utf8')).match(/<script type="importmap">([\s\S]+?)<\/script>/)[1]);
  for (const [source, name] of Object.entries(sourceMap.imports)) {
    const bundled = source.replace('./', prefix);
    assert.equal(imports[source], imports[bundled], source);
    assert.equal(imports[source], name.replace('./', prefix), source);
  }
  for (const tag of html.match(/<(?:script|link)\b[^>]*(?:src|href)="[^"]+"[^>]*>/gi)) {
    const [, path] = tag.match(/(?:src|href)="([^"]+)"/);
    if (!path.startsWith('data:')) files.add(path);
  }
  for (const path of files) {
    const url = new URL(path, base);
    assert.ok(url.href.startsWith(new URL(prefix, base).href), path);
    await readFile(join(out, decodeURIComponent(url.pathname.slice(base.pathname.length))));
  }
  assert.equal(imports[prefix + 'astra/new-sign.js'], prefix + 'astra/new-sign.js');
  for (const asset of ['astra/art/water.png', 'esoteric/font/menu-serif.woff2?v=1', 'esoteric/waves.js?v=5']) {
    assert.ok(files.has(prefix + asset), asset + ' available before the new shell is served');
  }
  const stored = await readFile(join(out, 'index.html'));
  await assert.rejects(packagePages(checkout, out), /empty Pages output/);
  assert.deepEqual(await readFile(join(out, 'index.html')), stored);

  // The fingerprint comes from the delivered paths and bytes, independent of
  // mtimes, nonsite files, output location or what a developer has staged.
  await appendFile(join(checkout, 'README.md'), '\nUpdated instructions.\n');
  assert.equal(await packagePages(checkout, join(temp, 'again')), release);
  await writeFile(join(checkout, 'astra/new-sign.js'), 'export const sign = 3;\n');
  assert.notEqual(await packagePages(checkout, join(temp, 'next')), release);
});
