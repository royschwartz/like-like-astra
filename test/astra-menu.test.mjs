import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, act, view } from '../astra/game.js';
import { CONFIG } from '../src/config.js';
import { affect, wound } from '../astra/resources-body.js';
import { infect } from '../astra/resources-conditions.js';
import { abilityRow } from '../astra/menu.js';

const start = (options) => newGame({ seed: 17, opening: false, fullscreen: true, ...options });
const open = (g, id) => act(g, { type: 'menu', id });
const labels = (g) => view(g).event.options.map((o) => o.label);
const choose = (g, label) => {
  const index = labels(g).indexOf(label);
  assert.notEqual(index, -1, 'missing ' + label);
  return act(g, { type: 'choose', index });
};

test('display settings take effect, survive a restart and reflect the browser fullscreen state', () => {
  const g = start();
  open(g, 'options');
  assert.deepEqual(labels(g), ['restart', 'full screen', 'paper', 'outlines off', 'return']);
  assert.deepEqual(choose(g, 'full screen'), [{ type: 'fullscreen', on: true }]);
  act(g, { type: 'fullscreen', on: true });
  assert.deepEqual(choose(g, 'leave full screen'), [{ type: 'fullscreen', on: false }]);
  assert.deepEqual(choose(g, 'paper'), [{ type: 'look', look: 'paper' }]);
  for (let i = 0; i <= CONFIG.outlines.levels; i++) {
    const next = (i + 1) % (CONFIG.outlines.levels + 1);
    assert.deepEqual(choose(g, i ? 'outlines ' + i : 'outlines off'), [{ type: 'outlines', outlines: next }]);
    assert.equal(view(g).outlines, next);
  }
  choose(g, 'outlines off');
  choose(g, 'return');
  assert.equal(view(g).event, null);
  open(g, 'options');
  choose(g, 'restart');
  assert.equal(view(g).event.id, 'waking');
  assert.equal(view(g).look, 'paper');
  assert.equal(view(g).outlines, 1);
  assert.equal(g.fullscreen, true);
  const noFullscreen = start({ fullscreen: false });
  open(noFullscreen, 'options');
  assert.equal(labels(noFullscreen).includes('full screen'), false);
});

test('the star offers the same sense and wait as the map, and attributes reveal the observed love', () => {
  const g = start();
  const initial = view(g);
  assert.equal(initial.sense.color, CONFIG.abilityColors.sense);
  open(g, 'act');
  assert.equal(view(g).event.id, 'abilities');
  assert.equal(view(g).event.options.find((o) => o.label === 'wait').color, initial.waitColor);
  choose(g, 'wait');
  assert.equal(g.turn, 1);
  assert.equal(g.page, null);
  open(g, 'act');
  choose(g, 'sense');
  assert.equal(g.page.id, 'sense');
  act(g, { type: 'back' });
  assert.equal(view(g).sense, null);
  open(g, 'act');
  assert.equal(labels(g).includes('sense'), false);
  choose(g, 'back');
  open(g, 'psy');
  assert.equal(view(g).event.id, 'psyche');
  assert.ok(view(g).event.lines.some((l) => l.text === 'love ??'));
  assert.ok(view(g).event.lines.some((l) => l.text === 'hp 10/10'));
  assert.equal(labels(g).includes('more'), false);
  choose(g, 'back');
  act(g, { type: 'observe', x: g.x, y: g.y });
  open(g, 'psy');
  assert.ok(view(g).event.lines.some((l) => l.text === 'love ' + g.love));
  assert.ok(view(g).event.lines.some((l) => l.text === 'waking 1'));
  choose(g, 'more');
  const stats = view(g).event.lines.map((l) => l.text);
  assert.deepEqual(stats.slice(1, 6), ['str 10', 'will 11', 'love 10', 'waking 1', 'hp 10/10']);
  choose(g, 'back');
  assert.equal(view(g).event.id, 'psyche');
  choose(g, 'back');
  while (g.turn < g.selfUntil) act(g, { type: 'wait' });
  open(g, 'psy');
  assert.ok(view(g).event.lines.some((l) => l.text === 'love ??'));
  assert.equal(labels(g).includes('more'), false);
});

test('the attributes overview leads to all conditions during a difficult run', () => {
  const g = start();
  for (const name of ['wet', 'dry', 'resolute', 'afraid', 'aware', 'warded', 'healing']) affect(g, name, 100);
  open(g, 'psy');
  const shown = view(g).event.lines.map(l => l.text);
  assert.equal(shown.includes('waking 1'), false);
  choose(g, 'more');
  const full = view(g).event.lines.map(l => l.text);
  assert.ok(full.length > shown.length);
  assert.ok(full.includes('healing'));
  choose(g, 'back');
  assert.equal(view(g).event.id, 'psyche');
});

test('the mirror adds a more link to the body’s exact readings only while the spell lasts', () => {
  const g = start();
  affect(g, 'mirror of the self', 2);
  open(g, 'psy');
  assert.deepEqual(labels(g), ['more', 'back']);
  assert.equal(
    view(g).event.lines.some((l) => l.text.startsWith('energy ')),
    false,
  );
  choose(g, 'more');
  assert.equal(view(g).event.id, 'stats');
  assert.ok(view(g).event.lines.some((l) => l.text === 'energy 8.0'));
  choose(g, 'back');
  assert.equal(view(g).event.id, 'psyche');
  choose(g, 'back');
  act(g, { type: 'wait' });
  act(g, { type: 'wait' });
  open(g, 'psy');
  assert.equal(labels(g).includes('more'), false);
});

test('the mirror names luck, residues, healing time and a coming illness without lifting repression', () => {
  const g = start();
  g.residue = [1, 2, 3];
  wound(g, 'cut arm', 1);
  wound(g, 'lost finger', 4);
  infect(g, 'ague');
  affect(g, 'repressed', 200);
  affect(g, 'luck', 200, 2);
  open(g, 'psy');
  assert.ok(!view(g).event.lines.some((l) => l.text.includes('ague')));
  assert.ok(view(g).event.lines.some((l) => l.text === 'hp ??'));
  choose(g, 'back');
  g.magic.known.push('mirror of the self');
  g.magic.learned['mirror of the self'] = 'clear';
  open(g, 'act');
  choose(g, 'the mirror of the self · 1 love');
  assert.equal(g.turn, 10);
  assert.ok(g.mood >= 0.19);
  open(g, 'psy');
  choose(g, 'more');
  const full = view(g).event.lines.map((l) => l.text);
  const arm = g.injuries.find((w) => w.name === 'cut arm');
  for (const line of [
    'hp ??', 'love ??', 'luck 2',
    'belly residue 1.0', 'heart residue 2.0', 'head residue 3.0',
    'cut arm · ' + Math.ceil(arm.remaining) + ' turns of healing',
    'lost finger · lasting', 'ague · coming',
  ]) assert.ok(full.includes(line), line);
  assert.equal(full.includes('ague'), false);
});

test('a slipped mirror shows stable false counts, and a clear cast restores the real readings', () => {
  const g = start({ seed: 3 }), name = 'mirror of the self';
  g.magic.known.push(name);
  g.magic.learned[name] = 'dim';
  for (const clouded of [true, false]) {
    open(g, 'act');
    choose(g, 'the mirror of the self · 1 love');
    const count = g.awake, breath = g.energy, rng = structuredClone(g.bodyRng);
    assert.equal(!!g.effects[name].clouded, clouded);
    open(g, 'psy');
    choose(g, 'more');
    const lines = () => view(g).event.lines.map((l) => l.text);
    for (const word of ['awake ' + count, 'energy ' + breath.toFixed(1), 'luck 0'])
      assert.equal(lines().includes(word), !clouded, word);
    const first = lines();
    choose(g, 'back');
    choose(g, 'more');
    assert.deepEqual(lines(), first);
    assert.equal(g.energy, breath);
    assert.equal(g.awake, count);
    assert.deepEqual(g.bodyRng, rng);
    choose(g, 'back');
    choose(g, 'back');
  }
});

test('shortcuts preserve a previous position when a third option appears', () => {
  const push = { label: 'push' },
    pull = { label: 'pull' },
    dig = { label: 'dig for worms' };
  assert.deepEqual(abilityRow([push]), [null, push]);
  assert.deepEqual(abilityRow([push, pull], [null, 'push']), [pull, push]);
  assert.deepEqual(abilityRow([dig, push, pull], ['pull', 'push']), [pull, push]);
});
