import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, copyFile, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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

test('the last distinct first-parent release still serves its native art while a new edition is incomplete', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'astra-prior-release-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const checkout = join(temp, 'checkout');
  execFileSync('git', ['clone', '--quiet', '--shared', '--no-checkout', repo, checkout]);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Release Test', '-c', 'user.email=test@localhost',
    '-c', 'commit.gpgsign=false', ...args], { cwd: checkout });
  git('checkout', '--quiet', '-b', 'published', v9);
  const commit = (message) => { git('add', '-A'); git('commit', '--quiet', '-m', message); };
  const picture = 'astra/art/lord-9.png';
  await copyFile(join(checkout, 'astra/art/lord-8.png'), join(checkout, picture));
  await writeFile(join(checkout, 'astra/old-sign.js'), 'export const oldSign = 1;\n');
  commit('First packaged game');
  const firstSite = join(temp, 'first');
  const first = await packagePages(checkout, firstSite);
  assert.deepEqual(await readdir(join(firstSite, 'releases')), [first]);
  const prefix = 'releases/' + first + '/';
  const previousPicture = await readFile(join(firstSite, prefix, picture));
  assert.notDeepEqual(previousPicture, await readFile(join(firstSite, picture)));
  await appendFile(join(checkout, 'README.md'), '\nPublished instructions.\n');
  commit('Instructions only');

  // A merged side branch had a different runtime, but was never the public first parent.
  git('checkout', '--quiet', '-b', 'unpublished');
  await appendFile(join(checkout, 'astra/map.js'), '\n// unpublished art lookup\n');
  commit('Unpublished experiment');
  git('checkout', '--quiet', 'published');

  await rm(join(checkout, 'astra/old-sign.js'));
  await copyFile(join(checkout, 'astra/art/lord-7.png'), join(checkout, picture));
  await appendFile(join(checkout, 'astra/map.js'), '\n// new art lookup\n');
  const dirtySite = join(temp, 'dirty');
  const second = await packagePages(checkout, dirtySite);
  assert.notEqual(second, first);
  const pair = [first, second].sort();
  assert.deepEqual((await readdir(join(dirtySite, 'releases'))).sort(), pair);

  commit('Second packaged game');
  git('merge', '--quiet', '--no-ff', '-s', 'ours', '-m', 'Keep the published game', 'unpublished');
  for (const note of ['Controls', 'Credits']) {
    await appendFile(join(checkout, 'README.md'), '\n' + note + '\n');
    commit(note);
  }
  const cleanSite = join(temp, 'clean');
  assert.equal(await packagePages(checkout, cleanSite), second);
  assert.deepEqual((await readdir(join(cleanSite, 'releases'))).sort(), pair);
  assert.deepEqual(await readFile(join(cleanSite, 'index.html')), await readFile(join(dirtySite, 'index.html')));
  assert.deepEqual(await readFile(join(cleanSite, prefix, 'astra/old-sign.js')), await readFile(join(firstSite, prefix, 'astra/old-sign.js')));
  await assert.rejects(readFile(join(cleanSite, 'releases', second, 'astra/old-sign.js')), { code: 'ENOENT' });

  // The new entry is online but its changed module is unavailable. A client still on the
  // previous entry must fetch the picture at exactly the URL it originally received.
  const oldEntry = await readFile(join(firstSite, 'index.html'), 'utf8');
  const oldPictureURL = './' + prefix + picture;
  assert.ok(oldEntry.includes(JSON.stringify(oldPictureURL)));
  await rm(join(cleanSite, 'releases', second, 'astra/map.js'));
  assert.deepEqual(await readFile(join(cleanSite, oldPictureURL)), previousPicture);
  assert.notDeepEqual(await readFile(join(cleanSite, 'releases', second, picture)), previousPicture);

  await appendFile(join(checkout, 'astra/map.js'), '\n// next development build\n');
  const nextSite = join(temp, 'next');
  const next = await packagePages(checkout, nextSite);
  assert.deepEqual((await readdir(join(nextSite, 'releases'))).sort(), [second, next].sort());
});
