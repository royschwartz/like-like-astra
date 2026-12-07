import { CONFIG } from '../src/config.js';
import { worthSensing } from './perception.js';
import { TEXT } from '../src/text.js';
import { attributes, baseStat, effectiveWill, mirrorReadings, revivalCost, status } from './resources-body.js';

export const waitColor = CONFIG.abilityColors.wait;

export function menuSettings(look, outlines) {
  return {
    look: look === 'paper' ? 'paper' : 'dark',
    outlines:
      Number.isInteger(outlines) && outlines >= 0 && outlines <= CONFIG.outlines.levels
        ? outlines
        : CONFIG.outlines.start,
  };
}

export function hudStats(g) {
  return {
    bar: ['love', 'hp'],
    hp: status(g, 'repressed') ? null : g.hp,
    maxHp: g.maxHp,
    love: g.turn < g.selfUntil ? g.love : null,
  };
}

export function senseControl(g) {
  return g.page || !worthSensing(g)
    ? null
    : { id: 'sense', label: TEXT.context.sense, color: CONFIG.abilityColors.sense };
}

export function abilityColor(action) {
  const verb = action.label.split(' ')[0];
  const color = CONFIG.abilityColors[verb] ?? action.color;
  if (color) return color.replaceAll(' ', '-');
  if (/^(strike|cut|break)$/.test(verb)) return 'red';
  if (/^(take|wear|carry)$/.test(verb)) return 'light-yellow';
  return 'light-blue';
}

// Keep a still-available action in its place. A new push prefers the right-hand place.
export function abilityRow(allActions, previous = []) {
  const actions = allActions.filter(a => !a.starOnly);
  const row = [0, 1].map((i) => actions.find((a) => a.label === previous[i]) ?? null);
  for (const a of actions) {
    if (row.some((o) => o?.label === a.label)) continue;
    const place = (a.label.split(' ')[0] === 'push' ? [1, 0] : [0, 1]).find((i) => !row[i]);
    if (place === undefined) break;
    row[place] = a;
  }
  return row;
}

function option(label, run, extra = {}) {
  return { label, kind: 'action', run, ...extra };
}

function page(g, id, passages, options) {
  return {
    event: {
      id,
      now: 0,
      cursor: g.page.cursor ?? 0,
      options,
      lines: passages.flatMap((lines, passage) => lines.map((text) => ({ text, passage }))),
    },
    options,
  };
}

export function menuPage(g, { actions = [], row = [], sense, wait, close, back, open, throwItems }) {
  const { id } = g.page;
  const ret = option(TEXT.menu.back, back, { kind: 'back', assumed: true });
  if (id === 'options') {
    const options = [option(TEXT.menu.restart, () => ({ restart: true }))];
    if (g.fullscreen !== null) {
      options.push(
        option(g.fullscreen ? TEXT.menu.leaveFullScreen : TEXT.menu.fullScreen, () => ({
          screen: !g.fullscreen,
        })),
      );
    }
    options.push(
      option(g.look === 'paper' ? TEXT.menu.lookDark : TEXT.menu.lookPaper, () => {
        g.look = g.look === 'paper' ? 'dark' : 'paper';
        return { effect: { type: 'look', look: g.look } };
      }),
      option(TEXT.menu.outlines(g.outlines ?? 0), () => {
        g.outlines = ((g.outlines ?? 0) + 1) % (CONFIG.outlines.levels + 1);
        return { effect: { type: 'outlines', outlines: g.outlines } };
      }),
      option(TEXT.menu.return, close, { kind: 'back' }),
    );
    return page(g, 'options', [[TEXT.button.sys]], options);
  }
  if (id === 'abilities') {
    const options = [];
    if (worthSensing(g)) options.push(option(TEXT.context.sense, sense));
    const placed = row.filter(Boolean);
    options.push(...placed, ...actions.filter((a) => !placed.some((o) => a.label === o.label)));
    if (throwItems && g.items.some((it) => it.slot !== 'worn'))
      options.push(option(TEXT.item.throw, throwItems));
    options.push(option(TEXT.button.waitName, wait));
    return page(
      g,
      'abilities',
      [[TEXT.button.abilities]],
      [...options.map((a) => ({ ...a, color: abilityColor(a) })), ret],
    );
  }
  if (id === 'attributes' || id === 'stats') {
    const { love, hp, maxHp } = hudStats(g);
    const words = attributes(g, false);
    const detail = mirrorReadings(g);
    const overview = id === 'attributes';
    // Leave room for the more link and back on the short phone screen.
    // The first lines always cover tiredness, state of mind and immediate danger.
    const shown = overview ? words.slice(0, 6) : words;
    const stats = [
      ...(!overview && love !== null
        ? [TEXT.stat.str + ' ' + baseStat(g, 'strength'), TEXT.stat.will + ' ' + effectiveWill(g)]
        : []),
      `${TEXT.stat.love} ${love ?? TEXT.stat.unknown}`,
      ...(love === null ? [] : ['waking ' + revivalCost(g)]),
      TEXT.stat.hp + ' ' + (hp === null ? TEXT.stat.unknown : hp + '/' + maxHp),
      ...shown,
    ];
    const options = [];
    if (overview && (shown.length < words.length || detail.length || love !== null))
      options.push(option(TEXT.menu.more, () => open({ id: 'stats' }), { part: 1 }));
    return page(
      g,
      id === 'attributes' ? 'psyche' : 'stats',
      [[TEXT.button.psyche], stats, ...(id === 'stats' ? [detail] : [])],
      [...options, ret],
    );
  }
  return null;
}
