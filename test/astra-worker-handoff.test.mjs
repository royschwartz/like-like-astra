import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const repo = new URL('../', import.meta.url);
const worker = await readFile(new URL('sw.js', repo), 'utf8');
const current = await readFile(new URL('index.html', repo), 'utf8');
const v9 = execFileSync('git', ['show', '9052631cf419934c22d152ed8526eaf28230c9c7:index.html'], { cwd: repo, encoding: 'utf8' });

for (const [name, later, publishes] of [
  ['same document', current, true],
  ['actual V9 document', v9, false],
  ['changed document with identical imports', current + '\n', false],
]) {
  test('an in-flight manifest finishes after a second navigation to the ' + name, async () => {
    const scope = 'https://example.org/game/';
    const lateAsset = scope + 'late-picture.png';
    const listeners = {};
    let served = current;
    let canonical = v9;
    let reachedAsset, releaseAsset;
    const requested = new Promise(resolve => { reachedAsset = resolve; });
    const waiting = new Promise(resolve => { releaseAsset = resolve; });
    const cache = {
      async match(url) {
        if (url === scope) return new Response(canonical);
        return url === lateAsset ? undefined : new Response('downloaded');
      },
      async put(url, response) {
        if (url === scope) canonical = await response.text();
      },
    };
    const requiredFiles = runInNewContext(worker + '\nrequiredFiles', {
      URL, Request, Response, TextDecoder, Uint8Array,
      self: { registration: { scope }, addEventListener: (type, listen) => { listeners[type] = listen; } },
      caches: { open: async () => cache },
      fetch: async request => {
        if (request === lateAsset) {
          reachedAsset();
          await waiting;
          return new Response('picture');
        }
        return new Response(served);
      },
    });
    function navigate() {
      let response;
      listeners.fetch({ request: new Request(scope), respondWith: work => { response = work; } });
      return response.then(r => r.text());
    }
    assert.equal(await navigate(), current);
    let complete, acknowledgement;
    listeners.message({
      data: { type: 'remember-game', urls: [...requiredFiles(current), lateAsset] },
      ports: [{ postMessage: word => { acknowledgement = word; } }],
      waitUntil: work => { complete = work; },
    });
    await requested;
    served = later;
    assert.equal(await navigate(), later);
    releaseAsset();
    await complete;
    assert.equal(canonical, publishes ? current : v9);
    assert.equal(acknowledgement, publishes ? 'ready' : undefined);
  });
}
