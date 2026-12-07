import { TEXT } from '../src/text.js';
import { aimActions } from './missiles.js';
import {
  canPutBack,
  dropAction,
  fromContainer,
  intoContainer,
  itemName,
  readyActions,
} from './resources-carry.js';
import { brokenWord, describeItem, inventoryActions } from './resources.js';

const location = (it) => TEXT.menu.at[it.slot] ?? (it.slot === 'strap' ? 'on strap' : '');
const state = (it) => [location(it), brokenWord(it)].filter(Boolean).join(', ');
export function gainedItem(g, key) {
  return key && g.items.find((it) => it.gainKey === key);
}
function entry(it, action, place = state(it)) {
  return { ...action, label: itemName(it), kind: 'item', place };
}
export function inventoryPage(g, p, to) {
  if (p.id === 'throw') {
    return {
      title: TEXT.item.throw,
      lines: [],
      options: g.items
        .filter((it) => it.slot !== 'worn')
        .map((it) =>
          entry(
            it,
            aimActions(g, it).find((o) => o.label === TEXT.item.throw),
          ),
        ),
    };
  }
  if (p.id === 'inventory') {
    return {
      title: TEXT.button.inventory,
      lines: [],
      options: g.items.map((it) => entry(it, to(itemName(it), { id: 'item', item: it }))),
    };
  }
  const it = p.item;
  if (!it || !g.items.includes(it)) return { title: TEXT.button.inventory, lines: [], options: [] };
  const lines = location(it) ? [{ text: location(it), bracket: true }] : [];
  lines.push(...describeItem(g, it));
  const options = [];
  if (it.name === 'stained shirt') {
    if (p.stains) {
      lines.push(TEXT.detail.stains.says);
    } else {
      options.push({
        label: TEXT.detail.stains.ask,
        run: () => {
          p.stains = true;
          return 0;
        },
      });
    }
  }
  options.push(...readyActions(g, it));
  for (const action of inventoryActions(g, it, false)) {
    options.push(action.label === 'cut rope' ? { ...action, label: TEXT.item.cut } : action);
  }
  options.push(...aimActions(g, it), dropAction(g, it));
  return { title: itemName(it), lines, options };
}
export function storagePage(g, p, fixture, to) {
  const title = fixture?.name ?? fixture?.kind ?? '';
  if (!fixture || !Array.isArray(fixture.items)) return { title, lines: [], options: [] };
  if (p.id === 'putBack') {
    return {
      title,
      lines: [TEXT.menu.putWhich],
      options: canPutBack(g, fixture)
        ? g.items.map((it) => entry(it, { run: () => intoContainer(g, fixture, it) }))
        : [],
    };
  }
  const options = fixture.items.map((it) =>
    entry(it, { run: () => fromContainer(g, fixture, it) }, brokenWord(it)),
  );
  if (g.items.length && canPutBack(g, fixture))
    options.push(to(TEXT.menu.putBack, { id: 'putBack', target: p.target }));
  return { title, lines: [], options };
}
