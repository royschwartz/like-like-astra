// Build the static site from this checkout. The original V9 worker still asks
// for its modules at the root, even when a newer release is only partly online.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const v9 = '9052631cf419934c22d152ed8526eaf28230c9c7';
const runtimePaths = ['astra', 'esoteric', 'src', 'style.css'];
const project = fileURLToPath(new URL('../', import.meta.url));
const site = new URL('https://site.invalid/');

async function checkoutFiles(root, paths) {
  const listing = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...paths], { cwd: root });
  const files = new Map();
  for (const name of [...new Set(listing.toString().split('\0').filter(Boolean))].sort()) {
    try {
      files.set(name, await readFile(join(root, name)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return files;
}

function digest(files) {
  const release = createHash('sha256');
  for (const [name, bytes] of files) {
    const hash = createHash('sha256').update(bytes).digest('hex');
    release.update(JSON.stringify([name, hash]) + '\n');
  }
  return release.digest('hex');
}

function releaseShell(html, files, prefix) {
  const imports = {};
  function released(path, relativeTo = site) {
    const url = new URL(path, relativeTo);
    if (url.origin !== site.origin) return null;
    const name = decodeURIComponent(url.pathname.slice(1));
    if (!files.has(name)) throw new Error('Missing release asset: ' + name);
    return prefix + url.pathname.slice(1) + url.search + url.hash;
  }
  function pin(key, value) {
    const target = released(value);
    // Imports from the document and imports from other modules must resolve
    // to one URL, particularly for classes and module-level state.
    imports[key] = target;
    imports[released(key)] = target;
  }

  const mapTag = /(<script\b[^>]*\btype=["']importmap["'][^>]*>)([\s\S]*?)(<\/script>)/i;
  const mapMatch = html.match(mapTag);
  if (!mapMatch) throw new Error('Missing game import map');
  const map = JSON.parse(mapMatch[2]);
  for (const [key, value] of Object.entries(map.imports)) pin(key, value);

  const page = html.replace(/<(?:link|script)\b[^>]*>/gi, (tag) =>
    tag.replace(/\b(src|href)=(["'])(.*?)\2/gi, (attr, name, quote, path) => {
      const target = released(path);
      if (!target) return attr;
      if (path.split('?')[0].endsWith('.js')) pin('./' + new URL(path, site).pathname.slice(1), path);
      return name + '=' + quote + target + quote;
    }),
  );

  // The shipped worker checks import-map values before it switches shells.
  // Include modules without an explicit version, optional imports, native art
  // and the font URLs actually referenced by the stylesheets in that check.
  for (const [name, bytes] of files) {
    const key = './' + name;
    if (name.endsWith('.js') && !Object.hasOwn(imports, key)) pin(key, key);
    if (name.endsWith('.png')) imports[prefix + name] = prefix + name;
    let references;
    if (name.endsWith('.css')) references = bytes.toString().matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g);
    if (name.endsWith('.js')) references = bytes.toString().matchAll(/\b(?:from\s*|import\s*\(?\s*)["']([^"']+\.js\?[^"']+)["']/g);
    for (const [, path] of references ?? []) {
      const target = released(path, new URL(name, site));
      if (target) imports[target] = target;
    }
  }
  return page.replace(mapTag, (_, start, body, end) =>
    start + '\n' + JSON.stringify({ ...map, imports }, null, 2) + '\n' + end,
  );
}

async function writeTree(destination, files) {
  for (const [path, bytes] of files) {
    const file = join(destination, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
}

export async function packagePages(root, destination) {
  await mkdir(destination, { recursive: true });
  if ((await readdir(destination)).length) throw new Error('Use an empty Pages output directory: ' + destination);

  const files = await checkoutFiles(root, runtimePaths);
  const release = digest(files);
  const prefix = './releases/' + release + '/';
  const html = releaseShell(await readFile(join(root, 'index.html'), 'utf8'), files, prefix);
  const archive = execFileSync('git', ['archive', '--format=tar', v9, '--', ...runtimePaths], {
    cwd: root,
    maxBuffer: 16 * 1024 * 1024,
  });
  execFileSync('tar', ['-xf', '-', '-C', destination], { input: archive });

  await writeTree(join(destination, prefix), files);
  await writeTree(destination, await checkoutFiles(root, ['.nojekyll', 'original', 'study', 'sw.js']));
  await writeFile(join(destination, 'index.html'), html);
  return release;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) throw new Error('Usage: node tools/package-pages.mjs <empty-output-directory>');
  const release = await packagePages(project, resolve(process.argv[2]));
  console.log('Packaged releases/' + release + '/');
}
