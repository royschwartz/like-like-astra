import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { attributes } from '../astra/resources-body.js';
import { newItem } from '../astra/resources-catalog.js';
import { journalInput, replayInput } from '../astra/save.js';
import { TEXT } from '../src/text.js';

const roomOf = g => g.dungeon.levels[g.depth].rooms[g.room];
const item = (g, name) => g.items.find(it => it.name === name);

function tap(g, x, y) {
  act(g, { type: 'travel', x, y });
  for (let i = 0; g.going && i < 20; i++) act(g, { type: 'continue' });
}

function choice(g, label) {
  const page = view(g).event;
  const index = page?.options.findIndex(o => o.label === label) ?? -1;
  assert.notEqual(index, -1, label + ' missing on ' + page?.id);
  return { type: 'choose', index };
}

const choose = (g, label) => act(g, choice(g, label));
const close = g => { while (g.page) act(g, { type: 'back' }); };

function atBedroomHole(seed = 27, { moths = false, rope = false } = {}) {
  const g = newGame({ seed, opening: false });
  tap(g, 3, 1);
  choose(g, 'pants');
  if (rope) choose(g, 'rope');
  if (moths) {
    choose(g, 'search closet');
    tap(g, 3, 1);
    choose(g, 'gather poor moths');
    tap(g, 5, 2);
    choose(g, 'dagger');
  }
  close(g);
  tap(g, 3, 4);
  return g;
}

test('a hurt landing uses the original injury line and attribute; older queued jumps retain their exact log', () => {
  for (const [seed, old, message, attribute] of [
    [1, 'sprained', TEXT.affliction.gotSprain, TEXT.affliction.sprain],
    [7, 'broken', TEXT.affliction.gotBroken, TEXT.affliction.broken],
  ]) {
    for (const format of [18, 19]) {
      const g = newGame({ seed, opening: false });
      tap(g, 3, 4);
      const action = journalInput(g, choice(g, 'jump down'), view(g).event);
      assert.ok(replayInput(g, action, format));
      assert.equal(g.depth, 1);
      const line = g.log.at(-1);
      assert.deepEqual([line.text, line.kind], format === 18 ? [old, 'plain'] : [message, 'bad']);
      assert.ok(attributes(g).includes(attribute));
    }
  }
});

test('a V50 jump already accepted from the bedroom spends no wear roll; a new jump wears the actual pants', () => {
  const results = [];
  for (const format of [18, 19]) {
    const g = atBedroomHole(27, { moths: true });
    const pants = item(g, 'pants'), moths = item(g, 'poor moths');
    const page = view(g).event;
    const pending = journalInput(g, choice(g, 'jump down'), page);
    assert.ok(replayInput(g, pending, format));
    assert.deepEqual([g.depth, g.room, g.x, g.y], [1, 4, 3, 4]);
    assert.equal(item(g, 'pants'), pants);
    assert.equal(item(g, 'poor moths'), moths);
    assert.equal(moths.slot, 'pocket');
    assert.equal(pants.wear, format === 18 ? 0 : 1);
    assert.equal(!!g.wearRng, format === 19);
    assert.ok(!g.log.some(line => line.text.includes('fair')));
    results.push([g.rng, g.bodyRng, g.turn, g.energy, g.hp, g.injuries]);
  }
  assert.deepEqual(results[0], results[1]);
});

test('one landing roll selects at most one intact worn piece on legs or feet', () => {
  // The original wear stream misses for seed 1, selects the first piece for
  // seed 27 and the second for seed 3. Spare footwear and the waist never enter the draw.
  for (const [seed, pantsWear, footWear] of [[1, 0, 0], [27, 1, 0], [3, 0, 1]]) {
    const g = atBedroomHole(seed);
    const shoes = newItem('sneakers', { slot: 'worn' });
    const belt = newItem('belt + holster', { slot: 'worn' });
    const spare = newItem('sneakers', { slot: 'hand' });
    g.items.push(belt, spare, shoes);
    choose(g, 'jump down');
    assert.deepEqual([item(g, 'pants').wear, shoes.wear, belt.wear, spare.wear], [pantsWear, footWear, 0, 0]);
  }

  const g = atBedroomHole(27);
  item(g, 'pants').wear = 3;
  choose(g, 'jump down');
  assert.equal(g.wearRng, undefined);
});

test('ruined pants remain worn: retained pockets and spilled gear keep their exact contents and identity', () => {
  const g = atBedroomHole(55, { moths: true });
  const pants = item(g, 'pants'), moths = item(g, 'poor moths'), dagger = item(g, 'dagger');
  pants.wear = 2;
  const shirt = newItem('shirt', { slot: 'worn' });
  const dose = { color: 'light green', strength: 1 };
  const jar = newItem('jar', { slot: 'pocket', doses: [dose], gainKey: 'kept-jar' });
  g.items.push(shirt, jar);
  choose(g, 'jump down');
  assert.equal(pants.wear, 3);
  assert.equal(pants.slot, 'worn');
  assert.equal(item(g, 'pants'), pants);
  assert.ok(g.log.some(l => l.text === TEXT.log.breaks('pants', TEXT.condition.ruined)));
  assert.equal(dagger.slot, 'hand');
  assert.equal(moths.slot, 'pocket'); // The intact shirt's single pocket.
  assert.equal(item(g, 'poor moths'), moths);
  assert.ok(!g.items.includes(jar));
  const fallen = roomOf(g).features.filter(f => f.item === jar);
  assert.equal(fallen.length, 1);
  assert.deepEqual([fallen[0].x, fallen[0].y, jar.slot], [g.x, g.y, undefined]);
  assert.equal(jar.doses[0], dose);

  tap(g, g.x, g.y);
  choose(g, 'dagger');
  choose(g, 'drop');
  close(g);
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'take jar');
  assert.equal(item(g, 'jar'), jar);
  assert.equal(jar.gainKey, 'kept-jar');
  assert.equal(jar.slot, 'hand');
  assert.equal(jar.doses[0], dose);
  assert.ok(!roomOf(g).features.some(f => f.item === jar));
});

test('safe climbs and fully cushioned falls leave clothing untouched; soft ordinary ground can still wear it', () => {
  const climb = atBedroomHole(27, { rope: true });
  choose(climb, 'climb down');
  assert.equal(climb.depth, 1);
  assert.equal(item(climb, 'pants').wear, 0);
  assert.equal(climb.wearRng, undefined);

  for (const cushion of ['deep water', 'light', 'open earth', 'straw']) {
    const g = atBedroomHole(27);
    if (cushion === 'deep water' || cushion === 'straw') {
      const landing = g.dungeon.levels[1].rooms[4];
      landing.tiles[4 * 7 + 3] = cushion;
    } else g.effects[cushion] = { left: 40, power: 1 };
    choose(g, 'jump down');
    assert.equal(g.depth, 1);
    assert.equal(item(g, 'pants').wear, cushion === 'straw' ? 1 : 0, cushion);
    assert.equal(!!g.wearRng, cushion === 'straw', cushion);
    if (cushion === 'deep water') {
      assert.ok(g.log.some(l => l.text === 'you land in deep water'));
      assert.deepEqual(g.injuries, []);
    }
  }
});

test('a parted rope is a real fall; equipment can ruin even when the two status lines are already full', () => {
  const g = atBedroomHole(19, { rope: true });
  const rope = item(g, 'rope'), pants = item(g, 'pants');
  rope.uses = 2;
  pants.wear = 2;
  choose(g, 'climb down');
  assert.deepEqual([g.depth, g.room, rope.uses, pants.wear, pants.slot], [1, 4, 0, 3, 'worn']);
  const landing = roomOf(g).features.filter(f => f.item === rope);
  assert.equal(landing.length, 1);
  assert.ok(g.log.some(l => l.text === 'the rope parts. you fall'));
  assert.ok(!g.log.some(l => l.text === TEXT.log.breaks('pants', TEXT.condition.ruined)));
});

test('ruined sneakers no longer protect a shard landing; pending jumps retain their former protection', () => {
  for (const [format, wear] of [[18, 2], [19, 2], [18, 3], [19, 3]]) {
    const g = atBedroomHole(3);
    const shoes = newItem('sneakers', { slot: 'worn', wear });
    g.items.push(shoes);
    g.dungeon.levels[1].rooms[4].tiles[4 * 7 + 3] = 'shards';
    const action = journalInput(g, choice(g, 'jump down'), view(g).event);
    assert.ok(replayInput(g, action, format));
    assert.equal(shoes.wear, format === 19 ? 3 : wear);
    assert.equal(g.log.some(l => l.text === 'the shards cut your feet'), format === 19);
  }
});
