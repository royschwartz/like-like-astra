import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { affect } from '../astra/resources-body.js';
import { survey, surveyReport } from '../astra/plan.js';

function choose(g, label) {
  const options = view(g).event.options;
  const index = options.findIndex(o => o.label === label);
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
  const squares = plan.options.filter(o => Number.isInteger(o.roomIndex));
  assert.deepEqual(squares.map(o => o.roomIndex), Object.values(g.dungeon.levels[2].rooms).map(r => r.id));
  const workshop = squares.find(o => o.current);
  assert.equal(workshop.roomIndex, 5);
  assert.equal(workshop.glyph, '@');
  choose(g, workshop.label);
  assert.ok(view(g).event.lines.some(l => l.text === 'workshop'));
  assert.ok(view(g).event.lines.some(l => l.text === 'closed hatch'));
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
  assert.deepEqual(read().plan.map(l => l.depth), [9, 10, 11]);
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
  const begin = expected => {
    act(g, { type: 'menu', id: 'inv' });
    choose(g, 'pamphlet');
    const index = view(g).event.options.findIndex(o => o.label === 'read act 1 · ' + expected);
    assert.ok(index >= 0);
    act(g, { type: 'choose', index, paced: true });
  };
  begin(100);
  for (let i = 0; i < 17; i++) act(g, { type: 'read' });
  assert.equal(view(g).abilities[0].label, 'stop reading');
  assert.equal(g.turn, 18);
  assert.equal(pamphlet.progress['aware gaze read'], 18);
  act(g, { type: 'stop' });
  assert.deepEqual(g.magic.known, []);
  assert.equal(g.reading, null);
  begin(82);
  for (let i = 0; i < 81; i++) act(g, { type: 'read' });
  assert.equal(g.turn, 100);
  assert.deepEqual(g.magic.known, ['aware gaze']);
  assert.equal(g.reading, null);
});
