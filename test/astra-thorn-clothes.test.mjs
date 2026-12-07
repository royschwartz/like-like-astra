import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { thornExposure, takeItem } from '../astra/resources-carry.js';
import { describeItem } from '../astra/resources.js';
import { environmentAt } from '../astra/world-environment.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';

function tap(g, x, y) {
  act(g, { type: 'travel', x, y });
  for (let n = 0; n < 20 && g.going; n++) act(g, { type: 'continue' });
}

function take(g, label) {
  const i = view(g).event.options.findIndex(o => o.label === label);
  assert.notEqual(i, -1);
  act(g, { type: 'choose', index: i });
}

function atThorns() {
  const rules = {};
  const g = withLegacyRules(rules, 19, () => newGame({ seed: 25, opening: false }, rules));
  withLegacyRules(g, 19, () => {
    tap(g, 3, 1);
    take(g, 'pants');
    take(g, 'rope');
    act(g, { type: 'back' });
    tap(g, 3, 4);
    take(g, 'climb down');
    tap(g, 3, 6);
    tap(g, 1, 4);
    take(g, 'boots');
    act(g, { type: 'back' });
    tap(g, 2, 2);
  });
  assert.deepEqual([g.depth, g.room, g.x, g.y, g.turn, g.hp], [1, 7, 2, 2, 10, 10]);
  return g;
}

test('on the Painful Path an accepted old step scratches; the new step wears the actual boots', () => {
  for (const format of [19, 20]) {
    const g = atThorns();
    const pants = g.items.find(it => it.name === 'pants');
    const boots = g.items.find(it => it.name === 'boots');
    const action = journalInput(g, { type: 'travel', x: 1, y: 3 }, view(g).event);
    assert.ok(replayInput(g, action, format));
    assert.deepEqual([g.x, g.y, pants.slot, boots.slot], [1, 3, 'worn', 'worn']);
    assert.deepEqual([g.turn, g.hp, pants.wear, boots.wear], format === 19 ? [11, 9, 0, 0] : [12, 10, 0, 1]);
    assert.deepEqual(g.injuries.map(w => w.name), format === 19 ? ['scratch'] : []);
    if (format === 20) {
      const before = structuredClone(g.thornWearRng);
      act(g, { type: 'wait' });
      assert.deepEqual(g.thornWearRng, before);
    }
  }
});

test('leg and arm coverage follow the exposed body part and only intact worn gear guards it', () => {
  const g = atThorns();
  const pants = g.items.find(it => it.name === 'pants');
  const boots = g.items.find(it => it.name === 'boots');
  assert.equal(thornExposure(g, false), 'arm');
  boots.wear = 3;
  pants.slot = 'hand';
  g.items.push(newItem('sneakers', { slot: 'worn' }));
  assert.equal(thornExposure(g, true), 'leg');
  g.items.push(newItem('shirt', { slot: 'worn' }));
  assert.equal(thornExposure(g, false), 'leg');
  pants.slot = 'worn';
  assert.equal(thornExposure(g, false), null);
  pants.wear = 3;
  g.items.push(newItem('rubber boots', { slot: 'worn' }));
  assert.equal(thornExposure(g, true), null);
});

test('a bridge keeps clothing out of the thorns, and diagonal thorns reach an adjacent ground square', () => {
  const g = atThorns();
  const room = g.dungeon.levels[1].rooms[7];
  room.features.push({ kind: 'bridge', x: 1, y: 3 });
  tap(g, 1, 3);
  take(g, 'step here');
  assert.deepEqual([g.turn, g.hp, g.thornWearRng], [11, 10, undefined]);
  for (let i = 0; i < room.tiles.length; i++) room.tiles[i] = 'dirt';
  room.tiles[1 * 7 + 1] = 'thorns';
  assert.equal(environmentAt(room, 2, 2).thorns, 0.25);
  assert.equal(environmentAt(room, 2, 2, false).thorns, 0);
});

test('the lantern-room spare describes its thick cloth; an old deal keeps its original pants', () => {
  for (const format of [19, 20]) {
    const rules = {};
    const g = withLegacyRules(rules, format, () => newGame({ seed: 25, opening: false }, rules));
    const pants = g.dungeon.levels[1].rooms[5].features.find(f => f.kind === 'chest').items.find(it => it.name === 'pants');
    assert.equal(!!pants.thick, format === 20);
    assert.equal(describeItem(g, pants).includes('thick cloth'), format === 20);
  }
});

test('poor pants protect on the step that ruins them and spill their actual pocket contents at the landing', () => {
  const g = atThorns();
  const pants = g.items.find(it => it.name === 'pants');
  const boots = g.items.find(it => it.name === 'boots');
  boots.wear = 3;
  pants.wear = 2;
  const key = newItem('golden key', { gainKey: 'thorn-test-key' });
  assert.ok(takeItem(g, key));
  assert.equal(key.slot, 'pocket');
  tap(g, 1, 3);
  assert.deepEqual([g.hp, g.injuries.length, pants.slot, pants.wear], [10, 0, 'worn', 3]);
  const floor = g.dungeon.levels[1].rooms[7].features.filter(f => f.item === key);
  assert.deepEqual(floor.map(f => [f.x, f.y]), [[1, 3]]);
  assert.equal(g.items.includes(key), false);
  assert.equal(thornExposure(g, true), 'leg');
});
