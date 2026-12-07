import { expandJourney, journeyAction, journeyTokens } from './astra-journeys.js';

// The seed-27 campaign passes the D5 workshop. Take its pot, use the hatch,
// and open the D7 workshop to collect a second one.
const toShaft = '22 31 [pot] back 33 [open hatch] back 33 [climb down] s wait*15 s*2 22 s 14';
const toPot = '[climb down] 23 32 n*8 [raise bars] wait*16 n e 54 [pot] back';
const pack = 'inventory [backpack] [put a thing in] [second pot] back*2';
const toBlackWater = [toShaft, toPot, pack, '34 23 w*2 42 [climb down]'];
const toFire = [
  toShaft, '[secure the rope and let it down] back 14', toPot, '54 [matches] back', pack,
  '34 23 w*2 n 41 abilities [take desert herb] 32 23 w*2 [open door] wait w 42 w 21 [candle] back',
  '43 e*2 24 35 s 42 53 e 24 35 s*2 23 w wait*9 14 [climb up] 24 abilities [pocket water] abilities [fill pot]',
  '33 wait*12 n*3 44 n 32 n*2 44 53 wait*3 e candleLink [equip] back candleLink [light it] 22 abilities [burn] 23 herbLink',
];
const toPool = [
  ...toFire, '[pocket boil] 34 s*2 42 53 e*2 s secondPotLink [take out] back e*2 secondPotLink',
  '[pour water on otter] n firstPotLink [pour out] firstPotLink [drop]',
];

function campaignRoute({ newGame, act, view }, route) {
  const g = newGame({ seed: 27 });
  const inputs = [];
  function apply(t) {
    const event = g.page ? view(g).event : null;
    let action;
    if (t === '[second pot]') action = { type: 'choose', index: event.options.findLastIndex(o => o.label === 'pot') };
    else if (t === '[pocket water]' || t === '[pocket boil]') {
      const label = t === '[pocket water]' ? 'fill pot' : 'boil desert herb';
      action = { type: 'choose', index: event.options.findIndex(o => o.label === label || o.label === label + ' · in pocket') };
    } else if (t.endsWith('Link')) {
      const pots = g.items.filter(i => i.name === 'pot');
      const it = { candleLink: g.items.find(i => i.name === 'candle'), herbLink: g.items.find(i => i.name === 'desert herb'),
        firstPotLink: pots[0], secondPotLink: pots[1] }[t];
      action = { type: 'gained', key: it.gainKey };
    } else action = journeyAction(t, event);
    if (action.type === 'choose' && action.index < 0) throw Error('Missing ' + t + ' at turn ' + g.turn);
    inputs.push(action);
    act(g, action);
  }
  for (const t of journeyTokens(27)) {
    if (g.depth === 5 && g.room === 5) break;
    apply(t);
  }
  for (const t of expandJourney(route)) apply(t);
  return { g, inputs };
}

export const reachBlackWater = api => campaignRoute(api, toBlackWater);
export const reachCookingFire = api => campaignRoute(api, toFire);
export const reachPoolOnWater = api => campaignRoute(api, toPool);
