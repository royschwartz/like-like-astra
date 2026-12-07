import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { journalInput, replayInput } from '../astra/save.js';
import { reachBlackWater, reachCookingFire, reachPoolOnWater } from './fixtures/astra-water-pots.js';

const kit = () => reachBlackWater({ newGame, act, view }).g;
function choose(g, label) {
  const i = view(g).event.options.findIndex(o => o.label === label);
  assert.ok(i >= 0, label);
  act(g, { type: 'choose', index: i });
}
const pots = g => g.items.filter(i => i.name === 'pot');

test('both authored pots can be filled separately, and washing draws from the chosen pot', () => {
  const { g } = reachBlackWater({ newGame, act, view }, 20, { exposeLeg: true });
  const [held, pack] = pots(g);
  assert.deepEqual([g.depth, g.room, g.x, g.y, g.turn], [8, 1, 4, 2, 245]);
  assert.deepEqual([held.slot, pack.slot], ['hand', 'pack']);
  act(g, { type: 'menu', id: 'act' });
  const fills = view(g).event.options.filter(o => o.water);
  assert.deepEqual(fills.map(o => [o.label, o.water.key]), [
    ['fill pot · in hand', held.gainKey], ['fill pot · in pack', pack.gainKey],
  ]);
  choose(g, 'fill pot · in pack');
  assert.equal(pack.water && pack.foul, true);
  assert.ok(!held.water);
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'fill pot');
  assert.equal(held.water && held.foul, true);
  act(g, { type: 'gained', key: pack.gainKey });
  choose(g, 'wash scratched leg');
  assert.equal(g.turn, 252);
  assert.equal(pack.water, false);
  assert.equal(held.water, true);
  assert.equal(g.injuries.find(w => w.name === 'scratched leg').festering, true);
});

test('pots sharing one carrying location use visible ordinals', () => {
  const g = kit();
  const [first, second] = pots(g);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'backpack');
  choose(g, 'put a thing in');
  choose(g, 'pot');
  while (g.page) act(g, { type: 'back' });
  assert.equal(second.slot, first.slot);
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'fill pot · in pack, 2 of 2');
  assert.equal(second.water, true);
  assert.ok(!first.water);
});

test('newly queued fills need the original pot and water and survive a change of label', () => {
  for (const surface of ['star', 'HUD']) {
    for (const change of ['other filled', 'pot replaced', 'water changed']) {
      const g = kit();
      if (surface === 'star') act(g, { type: 'menu', id: 'act' });
      const v = view(g);
      const choices = v.event?.options ?? v.abilities;
      const selected = choices.find(o => o.water);
      const action = v.event ? { type: 'choose', index: choices.indexOf(selected) } : { type: 'ability', id: selected.id };
      const input = journalInput(g, action, v.event, v.abilities);
      const [first, second] = pots(g);
      assert.equal((input.choice ?? input).water.key, first.gainKey);
      if (change === 'other filled') second.water = true;
      if (change === 'pot replaced') g.items.splice(g.items.indexOf(first), 1, { ...first, gainKey: 'different pot' });
      if (change === 'water changed') g.dungeon.levels[g.depth].rooms[g.room].tiles[g.y * 7 + g.x] = 'shallow water';
      const turn = g.turn;
      const accepted = change === 'other filled';
      assert.equal(replayInput(g, input, 9), accepted);
      assert.equal(g.turn, turn + Number(accepted));
      assert.equal(!!first.water, accepted);
    }
  }
});

test('two wet pots at a fire can each receive the herb, with one 20-turn boil', () => {
  for (const index of [0, 1]) {
    const { g } = reachCookingFire({ newGame, act, view });
    const [first, second] = pots(g);
    const rows = view(g).event.options.filter(o => o.water?.kind === 'boil');
    assert.deepEqual(rows.map(o => o.water.key), [first.gainKey, second.gainKey]);
    assert.equal(g.turn, 302);
    const selected = [first, second][index];
    choose(g, 'boil desert herb · in pack, ' + (index + 1) + ' of 2');
    assert.equal(g.turn, 322);
    assert.ok(!g.items.some(i => i.name === 'desert herb'));
    for (const pot of [first, second])
      assert.deepEqual(pot.doses.map(d => d.color), pot === selected ? ['light yellow'] : []);
  }
});

test('a single wet pot keeps its original boil action and a queued choice refuses a missing pot', () => {
  const { g } = reachCookingFire({ newGame, act, view });
  const herb = g.page.item;
  const [, packed] = pots(g);
  const event = view(g).event;
  const index = event.options.findIndex(o => o.water?.key === packed.gainKey);
  const input = journalInput(g, { type: 'choose', index }, event);
  act(g, { type: 'back' });
  act(g, { type: 'gained', key: packed.gainKey });
  choose(g, 'drop');
  act(g, { type: 'gained', key: herb.gainKey });
  const turn = g.turn;
  assert.equal(replayInput(g, input, 9), false);
  assert.equal(g.turn, turn);
  assert.ok(g.items.includes(herb));
  assert.deepEqual(view(g).event.options.filter(o => o.water).map(o => o.label), ['boil desert herb']);
});

test('one pot on shallow water beside essence can take either liquid', () => {
  for (const source of ['shallow water', 'light yellow essence']) {
    const { g } = reachPoolOnWater({ newGame, act, view });
    const [pot] = pots(g);
    const room = g.dungeon.levels[g.depth].rooms[g.room];
    const turn = g.turn;
    assert.deepEqual([g.depth, g.room, g.x, g.y, turn], [5, 4, 3, 3, 337]);
    assert.deepEqual([pot.gainKey, pot.slot], ['item-49', 'hand']);
    const dropped = room.features.find(f => f.kind === 'item' && f.x === g.x && f.y === g.y);
    assert.equal(dropped.item.gainKey, 'item-38');
    const pool = room.features.find(f => f.kind === 'pool' && f.x === g.x && f.y === g.y);
    act(g, { type: 'menu', id: 'act' });
    const options = view(g).event.options.filter(o => o.label.startsWith('fill pot'));
    assert.deepEqual(options.map(o => o.pool?.key ?? o.water?.key), [pot.gainKey, pot.gainKey]);
    choose(g, 'fill pot · ' + source);
    assert.equal(g.turn, turn + 1);
    assert.equal(room.features.includes(pool), source === 'shallow water');
    assert.equal(!!pot.water, source === 'shallow water');
    assert.deepEqual(pot.doses.map(d => d.color), source === 'shallow water' ? [] : ['light yellow']);
  }
});

test('the earlier forage, clothing and thorn rules preserve the original two-pot checkpoints', () => {
  for (const format of [17, 18, 19]) {
    const rules = {};
    const api = {
      newGame: options => withLegacyRules(rules, format, () => newGame(options, rules)),
      view: g => withLegacyRules(g, format, () => view(g)),
      act: (g, input) => withLegacyRules(g, format, () => act(g, input)),
    };
    const blackWater = reachBlackWater(api, format).g;
    assert.equal(blackWater.turn, 228);
    const [, packed] = pots(blackWater);
    api.act(blackWater, { type: 'menu', id: 'act' });
    withLegacyRules(blackWater, format, () => choose(blackWater, 'fill pot · in pack'));
    api.act(blackWater, { type: 'gained', key: packed.gainKey });
    withLegacyRules(blackWater, format, () => choose(blackWater, 'wash scratch'));
    assert.equal(packed.water, false);
    assert.ok(blackWater.injuries.find(w => w.name === 'scratch').festering);
    assert.equal(reachCookingFire(api, format).g.turn, 299);
    const { g } = reachPoolOnWater(api, format);
    const square = format < 18 ? [3, 3] : [4, 1];
    assert.deepEqual([g.depth, g.room, g.x, g.y, g.turn], [5, 4, ...square, 334]);
    const [pot] = pots(g);
    assert.deepEqual([pot.gainKey, pot.slot], ['item-50', 'hand']);
    api.act(g, { type: 'menu', id: 'act' });
    withLegacyRules(g, format, () => choose(g, 'fill pot · light yellow essence'));
    assert.equal(g.turn, 335);
    assert.deepEqual(pot.doses.map(d => d.color), ['light yellow']);
  }
});
