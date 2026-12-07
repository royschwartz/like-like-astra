import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { journeyAction, journeyTokens } from './fixtures/astra-journeys.js';

function play(g, token) {
  const event = token.startsWith('[') ? view(g).event : null;
  const events = act(g, journeyAction(token, event));
  assert.ok(!events.some((e) => e.type === 'death'), 'death after ' + token);
}

function steps(g, sequence) {
  for (const [, token, repetitions] of sequence.matchAll(/(\[[^\]]+\]|[^\s*]+)(?:\*(\d+))?/g))
    for (let i = 0; i < Number(repetitions ?? 1); i++) play(g, token);
}

function reachDomain() {
  const g = newGame({ seed: 27 });
  for (const token of journeyTokens(27)) {
    play(g, token);
    if (g.depth === 11) return g;
  }
  throw Error('the journey never reached the temples');
}

const lines = (g) => view(g).event.lines.map((l) => l.text);

test('The Guide buys a carried rope, sells true directions and names, and remembers a second touch', () => {
  const g = reachDomain(),
    guide = g.lords[1];
  steps(g, '41 wait*12 42');
  assert.ok(lines(g).includes('the goods are laid out'));
  assert.ok(lines(g).includes('answers cost love'));
  const purse = g.love;
  steps(g, '[ask what it wants]');
  assert.ok(lines(g).includes('payment'));
  assert.equal(g.love, purse - 1);
  steps(g, 'back 42 [sell rope · 3 love]');
  assert.equal(g.love, purse + 2);
  assert.equal(guide.bought[0].name, 'rope');
  assert.equal(
    g.items.some((it) => it.name === 'rope'),
    false,
  );
  steps(g, '42 [ask the ways down · 1 love]');
  assert.deepEqual(guide.answer, ['northwest · hole', 'east · tower', 'southeast · hole']);
  steps(g, '42 [ask who rules here · 2 love]');
  assert.deepEqual(
    guide.answer,
    g.lords.map((l) => l.name),
  );
  assert.ok(g.lords.every((l) => l.known));
  steps(g, '42 [accept its touch · 3 love]');
  assert.ok(g.effects.unnoticed.left > 0);
  steps(g, '42 [accept its touch · 3 love]');
  assert.ok(g.effects.poisoned.left > 0);
  assert.equal(g.love, purse - 7);
});

test('The waking Lantern sells a map that can be read again and a real cold flame', () => {
  const g = reachDomain();
  steps(g, '41 wait*12 w n 44 53 e*6 22 31 n*2 33 [wake] 33');
  const purse = g.love;
  assert.ok(lines(g).includes('the light falls on what you carry'));
  steps(g, '[ask for a map · 4 love]');
  const afterMap = g.love;
  assert.ok(afterMap === purse - 4 || afterMap === purse - 5);
  assert.ok(g.log.some((line) => line.text === 'love −4'));
  const mapped = [...g.lordMaps[11]];
  assert.equal(mapped.length, 9);
  assert.ok(mapped.every((r) => lines(g).includes(r)));
  steps(g, 'back 33 [read the map]');
  assert.equal(g.love, afterMap);
  assert.ok(mapped.every((r) => lines(g).includes(r)));
  steps(g, 'back 33 [take cold flame · 3 love]');
  assert.equal(g.items.find((it) => it.name === 'cold flame')?.fuel, 500);
  assert.ok(g.love === afterMap - 3 || g.love === afterMap - 4);
  assert.ok(g.log.some((line) => line.text === 'love −3'));
});

test('The Tree can be declined at its roots; fruit feeds, taints and opens the west passage', () => {
  const g = reachDomain();
  steps(g, 's wait*12 e 22 e*2 53 e n [climb down] e 33 [ask what it wants]');
  assert.ok(lines(g).includes('to feed'));
  steps(g, 'back 13 wait*12 inventory [can of fish] [eat can of fish] w');
  assert.equal(g.page.id, 'roots');
  assert.ok(lines(g).includes('roots stretch across the passage'));
  const purse = g.love,
    turn = g.turn,
    before = g.residue[1];
  steps(g, 'back');
  assert.deepEqual([g.depth, g.room, g.x, g.y, g.turn, g.love], [12, 8, 1, 3, turn, purse]);
  steps(g, 'w [eat its fruit]');
  assert.equal(g.love, purse);
  assert.ok(g.effects.fed.left > 0);
  assert.ok(g.residue[1] >= before + 5);
  assert.ok(g.lords[2].passUntil > g.turn);
  steps(g, 'w');
  assert.deepEqual([g.depth, g.room, g.x, g.y], [12, 7, 5, 3]);
  assert.equal(g.lords[2].hostile, false);
  steps(g, 'wait*50');
  assert.equal(g.love, purse - 1);
  steps(g, 'e e 33 [eat its fruit]');
  assert.ok(g.effects.swallowed.left > 0);
  const square = [g.x, g.y];
  steps(g, 'w');
  assert.deepEqual([g.x, g.y], square);
  assert.equal(g.love, purse - 2);
  for (let turn = 0; turn < 100 && !g.ended; turn++) act(g, { type: 'wait' });
  assert.equal(g.ended, 'lost');
  assert.equal(g.love, 0);
  assert.deepEqual(g.crowns, [false, false, false]);
  assert.ok(lines(g).includes('game over'));
  steps(g, '[restart]');
  assert.equal(g.page.id, 'waking');
});
