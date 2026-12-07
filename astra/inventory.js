import { TEXT } from '../src/text.js';
import { aimActions } from './missiles.js';
import {
  canPutBack,
  canStore,
  holderContents,
  isHolder,
  retrieveCarried,
  storeCarried,
  dropAction,
  fromContainer,
  intoContainer,
  itemName,
  readyActions,
} from './resources-carry.js';
import {
  brokenWord,
  describeItem,
  inventoryActions,
  hopperItems,
  spoutVessels,
  squeezeCost,
  squeeze,
} from './resources.js';

const location = (it) => TEXT.menu.at[it.slot] ?? (it.slot === 'strap' ? 'on a strap' : '');
const state = (it) =>
  [location(it), brokenWord(it), it.kind === 'light' && it.lit ? 'lit' : ''].filter(Boolean).join(', ');
export function gainedItem(g, key) {
  if (!key) return null;
  const contains = (it, matches) =>
    matches(it) ||
    it.contents?.some((entry) => contains(entry.item, matches)) ||
    (it.specimen && matches(it.specimen)) ||
    (it.stone && matches(it.stone));
  const find = (matches) => g.items.find(matches) ?? g.items.find((it) => contains(it, matches));
  const original = find((it) => it.gainKey === key);
  if (original) return original;
  // The original log links a replacement of the same kind after the first is lost.
  const kind = g.log.find((line) => line.item === key)?.itemKind ?? key;
  return find((it) => it.name === kind || it.key === kind);
}
function entry(it, action, place = state(it)) {
  const color =
    it.kind === 'weapon' || it.kind === 'book' ? it.color : it.doses?.length ? it.doses[0].color : null;
  return {
    ...action,
    label: itemName(it),
    kind: 'item',
    ...(it.gainKey && { itemKey: it.gainKey }),
    ...(place && { place }),
    ...(color && { color: color.replaceAll(' ', '-') }),
  };
}
export function inventoryPage(g, p, to, back) {
  if (p.id === 'putIn') {
    const holder = p.holder;
    return {
      title: itemName(holder),
      lines: ['put which in'],
      options: g.items
        .filter((it) => canStore(g, holder, it))
        .map((it) =>
          entry(it, {
            run: () => {
              const turns = storeCarried(g, holder, it);
              back();
              return turns;
            },
          }),
        ),
    };
  }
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
  if (isHolder(it)) {
    const worn = it.kind === 'pack' && it.slot === 'worn';
    for (const child of holderContents(g, it)) {
      const action = worn
        ? to(itemName(child), { id: 'item', item: child })
        : {
            keepPage: true,
            run: () => {
              const result = retrieveCarried(g, it, child);
              if (it.contents?.some((entry) => entry.item === child)) p.feedback = TEXT.log.handsFull;
              else delete p.feedback;
              return result;
            },
          };
      options.push(entry(child, action));
    }
    if (g.items.some((child) => canStore(g, it, child)))
      options.push(to('put a thing in', { id: 'putIn', holder: it }));
  }
  if (p.feedback) lines.push(p.feedback);
  for (const action of readyActions(g, it))
    options.push({
      ...action,
      run: () => {
        const before = it.slot;
        const result = action.run();
        if (!g.items.includes(it)) {
          back();
          return result;
        }
        if (it.slot === before) p.feedback = TEXT.log.handsFull;
        else delete p.feedback;
        return result;
      },
    });

  for (const action of inventoryActions(g, it, false)) {
    const { refusal, ...choice } = action;
    if (refusal) {
      options.push({
        ...choice,
        run: () => {
          const result = action.run();
          if (!result) p.feedback = refusal;
          else delete p.feedback;
          return result;
        },
      });
    } else options.push(action.label === 'cut rope' ? { ...action, label: TEXT.item.cut } : action);
  }
  options.push(...aimActions(g, it), dropAction(g, it));
  return { title: itemName(it), lines, options };
}
export function squeezerPage(g, p, to) {
  const machine = p.machine;
  const charges = machine?.battery?.charges ?? 0;
  const input = p.input;
  if (p.id === 'hopper')
    return {
      title: 'hopper',
      lines: ['put which in'],
      options: hopperItems(g).map((it) => entry(it, to(itemName(it), { id: 'squeeze', machine, input: it }))),
    };
  if (!input || !hopperItems(g).includes(input)) return { title: 'hopper', lines: ['empty'], options: [] };
  if (p.id === 'squeeze')
    return {
      title: 'squeezer',
      lines: [itemName(input), '■'.repeat(charges) + '□'.repeat(8 - charges)],
      options: [false, true].map((gas) => {
        const cost = squeezeCost(gas);
        const label = gas ? 'squeeze to gas' : 'squeeze to liquid';
        return {
          ...to(label, { id: 'spout', machine, input, gas }),
          place: cost + ' ' + (cost === 1 ? 'charge' : 'charges'),
          disabled: charges < cost,
        };
      }),
    };
  const vessels = spoutVessels(g, input, p.gas);
  const run = (v) => () => squeeze(g, machine, input, p.gas, v);
  return {
    title: 'spout',
    lines: [itemName(input) + ' · ' + (p.gas ? 'gas' : 'liquid')],
    options: [
      ...vessels.map((v) =>
        entry(
          v,
          { run: run(v) },
          [location(v), v.doses?.map((d) => d.color).join(' + ')].filter(Boolean).join(', '),
        ),
      ),
      { label: p.gas ? 'into the room' : 'onto the floor', run: run(null) },
    ],
  };
}
export function storagePage(g, p, fixture, to) {
  const title = fixture?.name ?? fixture?.kind ?? '';
  if (!fixture || !Array.isArray(fixture.items)) return { title, lines: [], options: [] };
  const hasRoom = canPutBack(g, fixture);
  const full = 'the ' + title + ' is full';
  if (p.id === 'putBack') {
    return {
      title,
      lines: [hasRoom ? TEXT.menu.putWhich : full],
      options: hasRoom
        ? g.items.map((it) => entry(it, { run: () => intoContainer(g, fixture, it) }))
        : [],
    };
  }
  const options = fixture.items.map((it) =>
    entry(it, { run: () => fromContainer(g, fixture, it) }, brokenWord(it)),
  );
  if (fixture.kind === 'lordRemains')
    return {
      title: 'remains of ' + title.toLowerCase(),
      lines: options.length ? [] : ['nothing left'],
      options,
    };
  if (g.items.length && hasRoom)
    options.push(to(TEXT.menu.putBack, { id: 'putBack', target: p.target }));
  return { title, lines: hasRoom ? [] : [full], options };
}
