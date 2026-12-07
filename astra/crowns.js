// A slot is the room's plain tile as Roy drew it. Once a crown arrives,
// show only the upper half of its lord's original one-bit sign.
import { tileGrid } from '../esoteric/terrain.js';
import { stamp, inkMask } from '../esoteric/ink.js';

const tile = tileGrid({ turned: false, a: 0 });
const side = Math.max(tile.length, tile[0].length);
const rows = tile.map(row => row.map(ink => ink ? '#' : '.').join('')).join('\n');
const socket = inkMask(side, stamp((side - tile[0].length) / 2, (side - tile.length) / 2, rows));

export function crownSlots(g, won = false) {
  return g.lords.map((lord, index) => {
    const filled = Boolean(g.crowns[index]);
    const name = lord.known ? lord.name : lord.met ? lord.seenAs : 'crown ' + (index + 1);
    return {
      text: won ? lord.name : name + ' · ' + (filled ? 'crowned' : 'empty'),
      passage: 1,
      crown: {
        filled,
        color: filled ? lord.color.replaceAll(' ', '-') : 'white',
        mask: filled ? 'url("' + new URL('./art/lord-' + lord.id + '.png', import.meta.url).href + '")' : socket,
      },
    };
  });
}
