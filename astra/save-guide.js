// V8 saved choice numbers. Rebuild the rows that could be selected on its
// encounter and abilities pages before looking up their present-day indices.
import { localActions } from './game.js';
import { abilityRow, menuPage } from './menu.js';
import { legacyGroundAction } from './save-fixtures.js';

function oldHeldSale(g, directSale) {
  const held = g.items.find((item) => item.slot === 'hand');
  if (!held || held.name === 'golden key' || held.contents?.length || held.specimen || held.stone) return null;
  const valuable = held.element || ['large', 'extra large'].includes(held.size);
  const price = held.wear >= 3 ? 1 : valuable ? 3 : 2;
  return {
    label: 'sell ' + held.name + ' · ' + price + ' love',
    // A repressed player or a holder of liquid no longer has a direct sale.
    // Reserve its V8 position without spending the next row's price.
    currentLabel: directSale?.label ?? null,
  };
}

function oldActions(g, actions) {
  const guide = actions.some((o) => o.label === 'sell a point');
  const direct = guide && actions.find((o) => o.label.startsWith('sell ') && o.label.endsWith(' love'));
  const sale = guide && oldHeldSale(g, direct);
  return actions.flatMap((o) => {
    if (o.label === 'search the remains' || !legacyGroundAction(g, o)) return [];
    if (o.label === 'sell a point') return sale ? [sale] : [];
    if (guide && (o === direct || o.label === 'sell a thing' ||
        (o.label.startsWith('offer ') && o.label.endsWith(' with contents')))) return [];
    return [o];
  });
}

const currentLabel = (old) => Object.hasOwn(old, 'currentLabel') ? old.currentLabel : old.label;

export function legacyMapAbility(g) {
  const actions = localActions(g);
  const first = abilityRow(oldActions(g, actions), g.row)[0];
  if (!first) return undefined;
  const label = currentLabel(first);
  return abilityRow(actions, g.row).some((o) => o?.label === label) ? label : null;
}

export function legacyGuideChoices(g, options) {
  let historical;
  if (g.page?.id === 'abilities') {
    // The star puts the two remembered map actions first. Filtering an
    // already drawn V9 star can move an old third action into the wrong slot.
    const actions = oldActions(g, localActions(g));
    historical = menuPage(g, { actions, row: abilityRow(actions, g.row), throwItems: true }).event.options;
  } else if (g.page?.id === 'entity' && options.some((o) => o.label === 'sell a point')) {
    historical = oldActions(g, options);
  } else return null;

  const used = new Set();
  return historical.map((old) => {
    const label = currentLabel(old);
    const index = options.findIndex((o, i) => !used.has(i) && o.label === label);
    if (index >= 0) used.add(index);
    return index;
  });
}
