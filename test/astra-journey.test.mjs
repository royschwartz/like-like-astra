import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';

// A recorded phone/arrow-key playthrough. Each row ends when the named action
// succeeds. Two digits tap (x,y); brackets select the displayed option by name.
const trail = [
  'next*4 [rise from your bed] [rise!] e 31 [wear pants] 31 [wear belt + holster] 31 [take rope]',
  's 34 [climb down]',
  '43 e*2 24 35 s*2 43 [climb down]',
  '32 n wait*12 n w 14 n w 44 w*2 13 w*2 34 s*2 [open door] wait*13 s 42 [wear coat] 42 [take can of beans] 42 [take can of fish] 42 [take crackers]',
  'n wait*15 inventory [can of beans] [eat can of beans] 44 [climb down]',
  'n*3 [wear backpack]',
  '53 e [raise bars] wait*16 e*3 44 [take jaw trap]',
  'n*3 44 53 e n abilities [descend]',
  's wait*12 w s 45 [climb down]',
  '34 43 [wear steel shield] 43 [wear gas mask]',
  'n 42 wait*12 e*2 abilities [take deep green staff]',
  'w 33 s*5 23 [climb down]',
  'w wait*60 w*2 32 abilities [climb down \u00b7 chimney]',
  '43 e*2 [open door] wait e 24 [climb down]',
  'n 32 e abilities [take flesh mace]',
  's wait*12 34 s*2 22 [climb down \u00b7 slope]',
  'e*2 53 e*3 44 [take light yellow sword]',
  'w wait*12 w*2 s*2 abilities [climb down]',
  'wait*6 inventory [can of fish] [eat can of fish] inventory [deep green staff] [hold deep green staff] w 34 23 w*2 n abilities [climb down]',
  's e 22 wait*12 31 n e 54 n e 22 31 n*3 [strike] n',
  'inventory [deep green staff] [put down deep green staff] wait*20 inventory [flesh mace] [hold flesh mace] s*2 22 13 w*2 34 s*2 22 13 w*3 [set jaw trap] w*2 wait*3 w',
  'e wait*15 e 22 31 n 44 53 e 24 [descend]',
  'inventory [light yellow sword] [hold light yellow sword] wait*5 e*2 35 s*3 [strike] s*3',
  '23 wait*60 w*2 42 31 n*5 [use computer]',
];
function replay(g, token) {
  const match = token.match(/^(.*?)(?:\*(\d+))?$/);
  const [, press, count] = match;
  for (let i = 0; i < Number(count || 1); i++) {
    let action;
    if (press.startsWith('[')) {
      const name = press.slice(1, -1);
      const page = view(g).event;
      const index = page?.options.findIndex((o) => o.label === name) ?? -1;
      assert.ok(index >= 0, 'Expected ' + name + ' on turn ' + g.turn);
      action = { type: 'choose', index };
    } else if (/^\d{2}$/.test(press)) {
      action = { type: 'travel', x: Number(press[0]), y: Number(press[1]) };
    } else if (/^[nesw]$/.test(press)) {
      action = { type: 'move', dir: press };
    } else if (press === 'abilities' || press === 'inventory') {
      action = { type: 'menu', id: press === 'abilities' ? 'act' : 'inv' };
    } else action = { type: press };
    const events = act(g, action);
    assert.ok(!events.some((e) => e.type === 'death'), 'Died on turn ' + g.turn);
  }
}

for (const seed of [27, 137])
  test('Astra can be won from bed using player actions alone, seed ' + seed, () => {
    const g = newGame({ seed });
    for (const segment of trail) {
      for (const token of segment.match(/(?:\[[^\]]+\]|[^\s*]+)(?:\*\d+)?/g)) replay(g, token);
    }
    assert.equal(g.ended, 'won');
    assert.deepEqual(g.crowns, [true, true, true]);
    assert.deepEqual(
      g.lords.map((l) => l.state),
      ['dead', 'dead', 'dead'],
    );
    assert.equal(g.depth, 12);
    assert.equal(g.room, 4);
  });
