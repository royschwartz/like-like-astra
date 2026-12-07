import { expandJourney, journeyAction, journeyTokens } from './astra-journeys.js';

// The seed-27 campaign passes the D5 workshop. Take its pot, use the hatch,
// and open the D7 workshop to collect a second one.
const openHatch = '22 31 [pot] back 33 [open hatch] back';
const throughHatch = '33 [climb down] s wait*15 s*2 22 s 14';
const toShaft = openHatch + ' ' + throughHatch;
const toPot = '[climb down] 23 32 n*8 [raise bars] wait*16 n e 54 [pot] back';
const afterSecondPot = '34 23 w*2 42 [climb down] inventory [rope] [drop] firstPotLink [take out] back';
const toFire = [
  toShaft, '[secure the rope and let it down] back 14', toPot, '54 [matches] back inventory [backpack] [put a thing in] [pot] back*2',
  '34 23 w*2 n 41 abilities [take desert herb] 32 23 w*2 [open door] wait w 42 w 21 [candle] back',
  '43 e*2 24 35 s 42 53 e 24 35 s*2 23 w wait*9 14 [climb up] 24 abilities [fill pot · in pack, 1 of 2] abilities [fill pot]',
  '33 wait*12 n*3 44 n 32 n*2 44 53 wait*3 e candleLink [equip] back candleLink [light it] 22 abilities [burn] 23 herbLink',
];
const toPool = [
  ...toFire, '[boil desert herb · in pack, 1 of 2] 34 s*2 42 53 e*2 s candleLink [unequip] back secondPotLink [take out] back',
  (g, format) => {
    // After a slower thorn crossing the stag occupies the direct eastern step.
    // Walk up the bank and onto the shallows, within reach of the otter.
    if (format >= 20) return '13 22 33 secondPotLink [pour water on otter]';
    // The earlier forage change altered which bank the traveller reached.
    return g.y === 3 ? '22 31 secondPotLink [pour water on otter] e' : 'e*2 secondPotLink [pour water on otter] n';
  },
  'firstPotLink [pour out] firstPotLink [drop]',
];

function campaignRoute({ newGame, act, view }, route, format, exposeLeg = false) {
  const g = newGame({ seed: 27 });
  const inputs = [];
  function apply(t) {
    const event = g.page ? view(g).event : null;
    let action;
    if (t.endsWith('Link')) {
      const pots = g.items.filter(i => i.name === 'pot');
      const it = { candleLink: g.items.find(i => i.name === 'candle'), herbLink: g.items.find(i => i.name === 'desert herb'),
        firstPotLink: pots[0], secondPotLink: pots[1] }[t];
      action = { type: 'gained', key: it.gainKey };
    } else action = journeyAction(t, event);
    if (action.type === 'choose' && action.index < 0) throw Error('Missing ' + t + ' at turn ' + g.turn);
    inputs.push(action);
    act(g, action);
  }
  function follow(directions) {
    for (const token of expandJourney([directions])) apply(token);
  }
  function dress(label) {
    follow('inventory [pants] [' + label + ']');
    while (g.page) apply('back');
  }
  let recoveredRope = false;
  for (const t of journeyTokens(27, format)) {
    if (g.depth === 5 && g.room === 5) break;
    if (exposeLeg && t === 's' && g.depth === 5 && g.room === 1 && g.x === 3 && g.y === 4) {
      dress('take off');
      apply(t);
      dress('put on');
      continue;
    }
    // This route also runs against the genuine earlier editions. They let the
    // player keep holding the rope at the flooded passage. In the new edition
    // lifting it uses one turn of the rest before opening the dream house.
    if (g.depth === 2 && t === '[take rope]') {
      if (g.items.some(it => it.name === 'rope')) apply('back');
      else {
        apply(t);
        recoveredRope = true;
      }
    } else if (recoveredRope && t === 'wait') recoveredRope = false;
    else apply(t);
  }
  for (const leg of route) {
    const directions = typeof leg === 'function' ? leg(g, format) : leg;
    follow(directions);
  }
  return { g, inputs };
}

export function reachBlackWater(api, format = 20, { exposeLeg = false } = {}) {
  // The wounded traveller needs to recover stamina before the first descent.
  const approach = exposeLeg ? [openHatch, 'wait*3', throughHatch] : [toShaft];
  return campaignRoute(api, [...approach, toPot, afterSecondPot], format, exposeLeg);
}
export const reachCookingFire = (api, format = 20) => campaignRoute(api, toFire, format);
export const reachPoolOnWater = (api, format = 20) => campaignRoute(api, toPool, format);
