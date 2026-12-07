import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { resourceActions } from '../astra/resources.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { roomOf } from '../astra/travel.js';
import { journeyAction } from './fixtures/astra-journeys.js';
import { returnGestures } from './fixtures/astra-return.js';

function play(g, inputs) {
  for (const token of returnGestures(inputs)) {
    act(g, journeyAction(token, g.page && view(g).event));
    while (g.going) act(g, { type: 'continue' });
  }
}

function twoJars() {
  const g = newGame({ seed: 382, opening: false });
  play(g, '31 [pants] back 52 [dagger] back 34 [jump down] 63 42 [jar] back inventory [jar] [pierce lid]');
  const pierced = g.items.find(it => it.name === 'jar');
  play(g, '33 [jump down] 41 [jar] back');
  const intact = g.items.find(it => it.name === 'jar' && it !== pierced);
  // Drop the first jar by the workshop chest, the second immediately south of the player.
  play(g, 'inventory [jar] [drop] 32 inventory [jar] [drop] 31');
  assert.deepEqual([g.depth, g.room, g.x, g.y], [2, 5, 3, 1]);
  assert.equal(pierced.vented, true);
  assert.ok(!intact.vented);
  return { g, pierced, intact };
}

const choices = (g, label) => view(g).event.options.filter(o => o.ground?.label === label);
const onFloor = (g, it) => roomOf(g).features.find(f => f.item === it);

test('the two workshop jars have separate choices and the nearer jar gets the HUD shortcut', () => {
  for (const from of ['map', 'star']) {
    const { g, intact, pierced } = twoJars();
    const hud = view(g).abilities.filter(a => a.ground?.label === 'take jar');
    assert.deepEqual(hud.map(a => a.label), ['take jar · south']);
    assert.deepEqual(hud[0].ground, { x: 3, y: 2, key: intact.gainKey, label: 'take jar' });
    play(g, 'abilities');
    const rows = choices(g, 'take jar');
    assert.deepEqual(rows.map(a => [a.label, a.ground.key, a.color]), [
      ['take jar · south', intact.gainKey, 'light-yellow'],
      ['take jar · southeast', pierced.gainKey, 'light-yellow'],
    ]);
    if (from === 'map') {
      play(g, 'back');
      act(g, { type: 'ability', id: hud[0].id });
    } else play(g, '[take jar · southeast]');
    const [selected, other] = from === 'map' ? [intact, pierced] : [pierced, intact];
    assert.ok(g.items.includes(selected) && !onFloor(g, selected));
    assert.ok(onFloor(g, other) && !g.items.includes(other));
    play(g, 'abilities');
    assert.deepEqual(choices(g, 'take jar').map(a => a.label), ['take jar']);
  }
});

test('the old star still takes the first jar, and walking onto a jar collects only that square', () => {
  const { g, pierced, intact } = twoJars();
  withLegacyRules(g, 5, () => {
    play(g, 'abilities');
    assert.deepEqual(choices(g, 'take jar').map(a => [a.label, a.ground.key]), [['take jar', pierced.gainKey]]);
    play(g, '[take jar]');
  });
  assert.ok(g.items.includes(pierced));
  assert.ok(onFloor(g, intact));
  play(g, '32');
  assert.ok(g.items.includes(intact));
  assert.ok(!onFloor(g, intact));
});

test('two pairs of pants dropped at the same square keep both take and wear choices', () => {
  for (const verb of ['wear', 'take']) {
    const g = newGame({ seed: 382, opening: false });
    play(g, '31 [pants] back 34 [jump down] 63 42 [pants] back inventory');
    const worn = g.items.find(it => it.slot === 'worn');
    const held = g.items.find(it => it.slot === 'hand');
    const index = view(g).event.options.findIndex(o => o.place === 'in hand' && o.label === 'pants');
    act(g, { type: 'choose', index });
    play(g, '[drop] inventory [pants] [drop] abilities');
    const rows = choices(g, verb + ' pants');
    assert.deepEqual(rows.map(o => [o.label, o.ground.key]), [
      [verb + ' pants · 1 of 2', held.gainKey], [verb + ' pants · 2 of 2', worn.gainKey],
    ]);
    play(g, '[' + verb + ' pants · 2 of 2]');
    assert.ok(g.items.includes(worn) && !onFloor(g, worn));
    assert.ok(onFloor(g, held));
  }
});

test('a pile of unclaimed jars retains both physical identities when another item leaves the pile', () => {
  const g = newGame({ seed: 382, opening: false });
  const room = roomOf(g);
  const jars = [newItem('jar', { vented: true }), newItem('jar')];
  const target = { x: g.x, y: g.y };
  const features = jars.map(item => ({ kind: 'item', name: item.name, item, ...target }));
  room.features.push(...features);
  const options = () => resourceActions(g, target).filter(o => o.ground?.label === 'take jar');
  const pair = options();
  assert.deepEqual(pair.map(o => o.label), ['take jar · lid with holes', 'take jar · screw lid']);
  const keys = pair.map(o => o.ground.key);
  assert.notEqual(keys[0], keys[1]);
  assert.ok(!jars.some(i => i.gainKey));
  room.features.reverse();
  assert.deepEqual(options().map(o => o.ground.key), keys.toReversed());
  pair[1].run();
  assert.equal(g.items[0], jars[1]);
  assert.deepEqual(options().map(o => [o.label, o.ground.key]), [['take jar', keys[0]]]);
  play(g, 'inventory [jar] [drop]');
  const dropped = onFloor(g, jars[1]);
  assert.ok(dropped);
  const again = resourceActions(g, dropped).find(o => o.at === dropped && o.ground?.label === 'take jar');
  assert.equal(again.ground.key, keys[1]);
});
