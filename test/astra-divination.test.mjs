import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { affect } from '../astra/resources-body.js';
import { applyDose } from '../astra/resources-matter.js';
import { newItem } from '../astra/resources-catalog.js';
import { survey, surveyReport } from '../astra/plan.js';

function choose(g, label) {
  const options = view(g).event.options;
  const index = options.findIndex((o) => o.label === label);
  assert.notEqual(index, -1, label);
  act(g, { type: 'choose', index });
}

test('the magical ground plan places rooms on their actual squares and opens each readout for free', () => {
  const g = newGame({ seed: 3, opening: false });
  Object.assign(g, { depth: 2, room: 5, x: 3, y: 3 });
  affect(g, 'plan of the ground', 300);
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'plan · the plan of the ground');
  const plan = view(g).event;
  assert.equal(plan.id, 'astra-plan');
  const squares = plan.options.filter((o) => Number.isInteger(o.roomIndex));
  assert.deepEqual(
    squares.map((o) => o.roomIndex),
    Object.values(g.dungeon.levels[2].rooms).map((r) => r.id),
  );
  const workshop = squares.find((o) => o.current);
  assert.equal(workshop.roomIndex, 5);
  assert.equal(workshop.glyph, '@');
  choose(g, workshop.label);
  assert.ok(view(g).event.lines.some((l) => l.text === 'workshop'));
  assert.ok(view(g).event.lines.some((l) => l.text === 'closed hatch'));
  choose(g, 'back');
  assert.equal(view(g).event.id, 'astra-plan');
  choose(g, 'back');
  assert.equal(g.page.id, 'abilities');
  assert.equal(g.turn, 0);
});

test('vertical gaze takes a snapshot of both neighbouring floors and marks an approaching lord', () => {
  const g = newGame({ seed: 3, opening: false });
  Object.assign(g, { depth: 10, room: 2 });
  g.magic.verticalPlan = survey(g, 'vertical gaze');
  const read = () => surveyReport(g, 'vertical gaze');
  assert.deepEqual(
    read().plan.map((l) => l.depth),
    [9, 10, 11],
  );
  const before = structuredClone(read().plan);
  const lord = g.lords[0];
  lord.state = 'roused';
  lord.jump = { depth: 10, room: 2, left: 3 };
  assert.deepEqual(read().plan, before);
  assert.deepEqual(read().warnings, [2]);
  g.magic.verticalClouded = true;
  assert.deepEqual(read().warnings, []);
});

test('a vertical gaze cast before the spatial plan was added retains its observed words', () => {
  const g = newGame({ seed: 3, opening: false });
  g.magic.vertical = ['11·7 stranger · awake · neutral'];
  assert.deepEqual(surveyReport(g, 'vertical gaze').lines, g.magic.vertical);
});

test('a tap stops reading, and the same book takes up where the reader stopped', async () => {
  const { book } = await import('../astra/resources-magic.js');
  const { takeItem } = await import('../astra/resources.js');
  const g = newGame({ seed: 3, opening: false });
  const pamphlet = book('divination', 0);
  takeItem(g, pamphlet);
  const begin = (expected) => {
    act(g, { type: 'menu', id: 'inv' });
    choose(g, 'pamphlet');
    const index = view(g).event.options.findIndex((o) => o.label === 'read act 1 · ' + expected);
    assert.ok(index >= 0);
    act(g, { type: 'choose', index, paced: true });
  };
  begin(100);
  for (let i = 0; i < 17; i++) act(g, { type: 'work' });
  assert.equal(view(g).abilities[0].label, 'stop reading');
  assert.equal(g.turn, 18);
  assert.equal(pamphlet.progress['aware gaze read'], 18);
  act(g, { type: 'stop' });
  assert.deepEqual(g.magic.known, []);
  assert.equal(g.activity, null);
  begin(82);
  for (let i = 0; i < 81; i++) act(g, { type: 'work' });
  assert.equal(g.turn, 100);
  assert.deepEqual(g.magic.known, ['aware gaze']);
  assert.equal(g.activity, null);
});

function learn(g, name, clarity = 'clear') {
  g.magic.known.push(name);
  g.magic.learned[name] = clarity;
}

function beginAct(g, label) {
  act(g, { type: 'menu', id: 'act' });
  const index = view(g).event.options.findIndex((o) => o.label === label);
  assert.notEqual(index, -1, label);
  act(g, { type: 'choose', index, paced: true });
}

test('long acts charge only on the final turn and a press, new fear or displacement breaks them off', () => {
  const g = newGame({ seed: 37, opening: false });
  learn(g, 'plan of the ground');
  const originalLove = g.love,
    label = 'the plan of the ground · 2 love';
  beginAct(g, label);
  for (let i = 0; i < 5; i++) act(g, { type: 'work' });
  assert.equal(g.activity.left, 24);
  act(g, { type: 'stop' });
  assert.equal(g.love, originalLove);
  assert.equal(g.effects['plan of the ground'], undefined);
  for (const interrupt of [() => affect(g, 'afraid', 4), () => g.x++]) {
    beginAct(g, label);
    interrupt();
    act(g, { type: 'work' });
    assert.equal(g.activity, null);
    assert.equal(g.love, originalLove);
    delete g.effects.afraid;
  }
  beginAct(g, label);
  while (g.activity) act(g, { type: 'work' });
  assert.equal(g.love, originalLove - 2);
  assert.equal(g.magic.planMode, 'plan of the ground');
});

test('a dim act can test a square and remembers ground that gave no answer', () => {
  const g = newGame({ seed: 12, opening: false });
  learn(g, 'truth of the shadow', 'dim');
  const price = g.love;
  beginAct(g, 'the truth of the shadow · 3 love');
  assert.equal(g.turn, 0);
  assert.equal(g.aiming.kind, 'spell');
  const index = view(g).cells.findIndex((c) => c.state === 'visible' && c.label === 'floor');
  assert.notEqual(index, -1);
  act(g, { type: 'travel', x: index % 7, y: Math.floor(index / 7), paced: true });
  assert.equal(g.aiming, null);
  while (g.activity) act(g, { type: 'work' });
  assert.equal(g.turn, 10);
  assert.equal(g.love, price);
  assert.equal(g.magic.learned['truth of the shadow'], 'dim');
  assert.equal(g.magic.misses['truth of the shadow'].length, 1);
});

test('an aimed working follows the creature chosen and never substitutes its identically named neighbour', () => {
  const g = newGame({ seed: 9, opening: false });
  Object.assign(g, { depth: 1, room: 4, x: 3, y: 3 });
  const level = g.dungeon.levels[1];
  const first = {
    ...level.animals[0],
    x: 4,
    y: 3,
    room: 4,
    depth: 1,
    hp: 9,
    state: 'sleeping',
    name: 'white rabbit',
  };
  const second = { ...first, x: 2 };
  level.animals = [first, second];
  learn(g, 'truth of the shadow');
  beginAct(g, 'the truth of the shadow · 3 love');
  act(g, { type: 'travel', x: 4, y: 3, paced: true });
  assert.equal(g.activity.subject, first);
  first.room = 7;
  const price = g.love;
  while (g.activity) act(g, { type: 'work' });
  assert.equal(g.love, price);
  assert.equal(g.magic.revelation, undefined);
});

test('the act card shows its school seat, breath, will and the actual colour of the working', () => {
  const g = newGame({ seed: 3, opening: false });
  learn(g, 'aware gaze', 'dim');
  act(g, { type: 'menu', id: 'act' });
  assert.equal(view(g).event.options.find((o) => o.spell === 'aware gaze').color, 'light-yellow');
  act(g, { type: 'inspectSpell', name: 'aware gaze' });
  const lines = () => view(g).event.lines.map((l) => l.text);
  const risk = () => lines()[1].split(' · ')[5];
  g.dungeon.levels[0].rooms[0].color = 'black';
  assert.equal(risk(), 'slight');
  g.residue[2] = 4;
  assert.equal(risk(), 'sure');
  g.residue[2] = 8;
  g.will = 7;
  assert.equal(risk(), 'heavy');
  assert.ok(lines().includes('lunatic'));
  assert.ok(lines().includes('low will'));
  g.energy = 2;
  assert.equal(risk(), 'grave');
  assert.ok(lines().includes('winded'));
  applyDose(g, { color: 'light yellow', weight: 1 });
  assert.equal(risk(), 'heavy');
  g.dungeon.levels[0].rooms[0].color = 'light yellow';
  assert.equal(risk(), 'plain');
  g.injuries.push({ name: 'broken leg', grade: 3 }, { name: 'hurt foot', grade: 2 });
  assert.ok(lines().includes('weak'));
  g.blood = 3;
  assert.ok(lines().includes('failing'));
  g.vigourLost = 1;
  assert.ok(!view(g).event.options.some((o) => o.label.startsWith('do it')));
});

test('a prayer can spend one dose from a vial and takes its separate share only on completion', () => {
  const g = newGame({ seed: 11, opening: false });
  learn(g, 'house of return');
  const vial = newItem('vial', {
    slot: 'hand',
    doses: [
      { color: 'violet', weight: 2 },
      { color: 'red', weight: 3 },
    ],
  });
  const stone = { kind: 'stone', name: 'violet stone', color: 'violet', slot: 'pocket', size: 'tiny' };
  g.items.push(vial, stone);
  act(g, { type: 'menu', id: 'act' });
  const prices = view(g).event.options.filter((o) => o.spell === 'house of return');
  assert.ok(prices.some((o) => o.color === 'violet'));
  assert.ok(!prices.some((o) => o.label.includes('+ violet stone')));
  const label = 'the house of return · 1 love + violet dose from vial';
  assert.ok(prices.some((o) => o.label === label));
  const before = g.love;
  act(g, { type: 'back' });
  beginAct(g, label);
  act(g, { type: 'stop' });
  assert.equal(vial.doses.length, 2);
  assert.ok(g.items.includes(stone));
  beginAct(g, label);
  while (g.activity) act(g, { type: 'work' });
  assert.equal(g.love, before - 1);
  assert.ok(g.items.includes(vial));
  assert.deepEqual(vial.doses, [{ color: 'red', weight: 3 }]);
  assert.ok(!g.items.includes(stone));
});
