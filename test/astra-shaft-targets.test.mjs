import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { enter, roomOf } from '../astra/travel.js';
import { openBlastHole } from '../astra/world.js';
import { journeyAction } from './fixtures/astra-journeys.js';
import { returnGestures } from './fixtures/astra-return.js';

function play(g, inputs) {
  for (const token of returnGestures(inputs)) {
    act(g, journeyAction(token, g.page && view(g).event));
    while (g.going) act(g, { type: 'continue' });
  }
}

function reachWorkshop() {
  const g = newGame({ seed: 382, opening: false });
  play(g, '24 abilities [jump down] 63 42 [wooden ladder] back 23 abilities [jump down]');
  assert.deepEqual([g.depth, g.room, g.x, g.y], [2, 5, 3, 3]);
  play(g, 'abilities [open hatch] back');
  return g;
}

function shaftAt(g, depth, kind, x, y) {
  return g.dungeon.levels[depth].rooms[5].features.find(f => f.kind === kind && f.x === x && f.y === y);
}

test('the workshop star installs the wooden ladder in the selected shaft above or below', () => {
  for (const side of ['above', 'below']) {
    const g = reachWorkshop();
    const ladder = g.items.find(it => it.name === 'wooden ladder');
    const ceiling = shaftAt(g, 2, 'ceiling', 3, 3);
    const hatch = shaftAt(g, 2, 'hole', 2, 4);
    const shortcuts = view(g).abilities.filter(a => a.shaft?.label === 'set up ladder');
    assert.equal(shortcuts.length, 1);
    assert.equal(shortcuts[0].label, 'set up ladder · above');
    assert.ok(view(g).abilities.some(a => a.label === 'jump down'));
    play(g, 'abilities');
    const options = view(g).event.options.filter(o => o.shaft?.label === 'set up ladder');
    assert.deepEqual(options.map(o => [o.label, o.shaft.kind, o.shaft.x, o.shaft.y]), [
      ['set up ladder · above', 'ceiling', 3, 3],
      ['set up ladder · below', 'hole', 2, 4],
    ]);
    play(g, '[set up ladder · ' + side + ']');
    const [used, other] = side === 'below' ? [hatch, ceiling] : [ceiling, hatch];
    assert.equal(used.gear, ladder);
    assert.ok(!other.gear && !g.items.includes(ladder));
    const { depth, x, y } = used.to;
    assert.equal(shaftAt(g, depth, side === 'below' ? 'ceiling' : 'hole', x, y).gear, ladder);
    play(g, side === 'below' ? '[climb down]' : '[climb up]');
    assert.equal(g.depth, depth);
  }
});

test('the workshop hatch page and an unambiguous ladder in the star keep their short labels', () => {
  const g = reachWorkshop();
  play(g, '24');
  assert.ok(view(g).event.options.some(o => o.label === 'set up ladder' && o.shaft?.kind === 'hole'));
  play(g, 'back 14 abilities');
  const choices = view(g).event.options.filter(o => o.shaft?.label === 'set up ladder');
  assert.deepEqual(choices.map(o => o.label), ['set up ladder']);
  play(g, '[set up ladder]');
  assert.equal(shaftAt(g, 2, 'hole', 2, 4).gear.name, 'wooden ladder');
});

test('two adjacent floor shafts offer separate bearings and keep the selected landing', () => {
  for (const [direction, x, y] of [['west', 2, 3], ['southwest', 2, 4]]) {
    const g = reachWorkshop();
    assert.ok(openBlastHole(g.dungeon, { depth: 2, room: 5, x: 2, y: 3 }));
    play(g, 'abilities');
    const options = view(g).event.options;
    assert.deepEqual(options.filter(o => o.shaft?.label === 'jump down').map(o => o.label).sort(), [
      'jump down · southwest', 'jump down · west',
    ]);
    assert.deepEqual(options.filter(o => o.shaft?.label === 'set up ladder').map(o => o.label).sort(), [
      'set up ladder · above', 'set up ladder · below, southwest', 'set up ladder · below, west',
    ]);
    play(g, '[jump down · ' + direction + ']');
    assert.deepEqual([g.depth, g.room, g.x, g.y], [3, 5, x, y]);
  }
});

test('the wide abyss distinguishes reachable openings on the same bearing', () => {
  const g = newGame({ seed: 19, opening: false });
  enter(g, { depth: 10, room: 2, x: 1, y: 3 }, false);
  play(g, 'abilities');
  const options = view(g).event.options.filter(o => o.shaft?.label === 'jump down');
  assert.deepEqual(options.map(o => [o.label, o.shaft.x, o.shaft.y]), [
    ['jump down · 1 east', 2, 3],
    ['jump down · southeast', 2, 4],
    ['jump down · northeast', 2, 2],
    ['jump down · 2 east', 3, 3],
  ]);
  const old = withLegacyRules(g, 4, () => view(g).event.options.filter(o => o.label === 'jump down'));
  assert.deepEqual(old.map(o => [o.shaft.x, o.shaft.y]), [[2, 3]]);
});

test('a saved V12/V13 workshop shortcut still puts the ladder in the original ceiling', () => {
  const g = reachWorkshop();
  const current = view(g).abilities.find(a => a.shaft?.label === 'set up ladder');
  assert.equal(current.label, 'set up ladder · above');
  withLegacyRules(g, 4, () => {
    const old = view(g).abilities.find(a => a.label === 'set up ladder');
    assert.equal(old.shaft.kind, 'ceiling');
    act(g, { type: 'ability', id: old.id });
  });
  assert.equal(roomOf(g).features.find(f => f.kind === 'ceiling').gear.name, 'wooden ladder');
  assert.ok(!roomOf(g).features.find(f => f.kind === 'hole').gear);
});
