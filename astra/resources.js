import { TEXT } from '../src/text.js';
import { directionFrom } from '../src/grid.js';
import { CONFIG } from '../src/config.js';
import { chance } from '../src/rng.js';
import { goods, isGlassContainer, isGlassGear, newItem } from './resources-catalog.js';
import {
  actionItemKey,
  ageCarriedBags,
  carryActions,
  canPutBack,
  intoContainer,
  fromContainer,
  canWear,
  hand,
  here,
  isSoftHolder,
  itemLocation,
  itemName,
  pickupSlot,
  loose,
  layDown,
  removeItem,
  reportHolderCondition,
  brokenWord,
  resettle,
  storeCarried,
  takeItem,
  vesselLocation,
  wornOrTake,
  weaponInHand,
} from './resources-carry.js';
import { affect, eat, stateOfMind, status, tickPhysiology, tread as treadFeet } from './resources-body.js';
import { addDose, applyDose, doseAnimal, materials, squeezeable, takeFromStock } from './resources-matter.js';
import { readingRefusal, readingActions, spellActions } from './resources-magic.js';
import { canWork, cicadaSong, countDanceStep, infect } from './resources-conditions.js';
import { visibleHostile } from './perception.js';
import { gearUnderWater, setGearImmersion, usableMatches, waterPosition } from './resources-water.js';
import { fixtureBlocks } from './map.js';
import { usesOldClimbingRules, usesPreFormat6Rules, usesPreFormat8Rules, usesPreFormat10Rules, usesPreFormat11Rules, usesPreFormat14Rules, usesPreFormat16Rules, usesPreFormat20Rules } from './save-legacy.js';
import { bodies, distance, occupies } from './life-space.js';
import { douseLantern, receiveLordDose, touches } from './life-domain.js';

export { populateResources } from './resources-deal.js';
export { takeItem, weaponInHand };
export {
  initBody,
  attributes,
  effectiveWill,
  revivalCost,
  stepTime,
  wound,
  status,
  playerLight,
  reportBreath,
  incomingDamage,
  outgoingDamage,
} from './resources-body.js';
export { applyDose };
export { brokenWord };
export { filtersAir } from './resources-conditions.js';
export { danceStep, mustDance } from './resources-conditions.js';
const action = (label, run, at) => ({ label, run, at });
const duration = (turns, effort, complete) => ({ turns, effort, complete });
const quietDuration = (turns, effort, complete) => ({ ...duration(turns, effort, complete), quiet: true });
const same = (p, q) => p.x === q.x && p.y === q.y;
function washActions(g, foul, at, useWater) {
  if (visibleHostile(g)) return [];
  return g.injuries
    .filter((w) => !w.washed && (w.festering || /cut|scratch|torn|burn|singed|charred|bleeding/.test(w.name)))
    .map((w) =>
      action(
        'wash ' + w.name,
        () =>
          quietDuration(5, 'tend', () => {
            useWater?.();
            if (foul) {
              w.festering = true;
              infect(g, 'wound-fever');
              g.logLine?.(w.name + ' [festering]', 'bad');
              return;
            }
            w.washed = true;
            w.festering = false;
            w.remaining /= 2;
            if (g.illnesses['wound-fever'] && !g.injuries.some((other) => other.festering))
              g.illnesses['wound-fever'].washed = 1;
            g.logLine?.(w.name + ' [washed]', 'good');
          }),
        at,
      ),
    );
}
function finishUse(g, it) {
  if (it.uses != null && --it.uses <= 0) removeItem(g, it);
}
// Loose finds that have never been carried have no pickup-log key. Stamp them in
// room order, even if this request shows just one tile, so restoring an old room
// reconstructs the same identities. Looking at the ground never creates a log entry.
function identifyLooseFinds(g, room) {
  for (const f of room.features) {
    if (f.kind === 'item' && f.item) actionItemKey(g, f.item);
  }
}

function vesselContentsLabel(g, item) {
  if (!item.doses) return '';
  if (item.specimen) return item.specimen.name;
  if (item.name === 'jar' && item.contents?.length && !usesPreFormat14Rules(g))
    return item.contents.map(({ item: child }) => itemName(child)).join(', ');
  return item.doses.map(d => d.color).join(' + ') || 'empty';
}
function pileDetails(g, pile) {
  const marks = pile.map(({ at: { item } }) => [
    item.wear != null ? brokenWord(item) || wearWords[item.wear] : '',
    item.kind === 'light' ? (item.lit ? 'lit' : 'unlit') : '',
    vesselContentsLabel(g, item),
    item.name === 'jar' ? (item.vented ? 'lid with holes' : 'screw lid') : '',
    item.color,
  ]);
  // Show only conditions that distinguish pieces in this pile.
  return marks.map(row => row.filter((word, col) => word && marks.some(other => other[col] !== word)).join(', '));
}

function nameLooseChoices(g, choices, target) {
  const groups = new Map();
  for (const choice of choices) {
    if (!choice.ground) continue;
    if (!groups.has(choice.label)) groups.set(choice.label, []);
    groups.get(choice.label).push(choice);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const places = group.map(o => directionFrom(g, o.at));
    const distances = group.map(o => (o.at.x - g.x) ** 2 + (o.at.y - g.y) ** 2);
    const nearest = distances.indexOf(Math.min(...distances));
    const sameSquare = places.every(place => place === places[0]);
    group.forEach((choice, i) => {
      const pile = group.filter(o => same(o.at, choice.at));
      const parts = sameSquare ? [] : [places[i]];
      if (pile.length > 1) {
        const details = pileDetails(g, pile);
        const index = pile.indexOf(choice);
        const detail = details[index];
        if (detail) parts.push(detail);
        const alike = pile.filter((o, j) => details[j] === detail);
        if (alike.length > 1) parts.push((alike.indexOf(choice) + 1) + ' of ' + alike.length);
        else if (!detail) parts.push((index + 1) + ' of ' + pile.length);
      }
      choice.label += ' · ' + parts.join(', ');
      if (!target && i !== nearest) choice.starOnly = true;
    });
  }
}

function getItemActions(g, at, it, remove, position) {
  const collect = (worn) => {
    if (!wornOrTake(g, it, worn)) {
      g.logLine?.('hands full');
      return 0;
    }
    remove();
    return 1;
  };
  const dive = position === 'on the bottom';
  const recover = () => {
    if (!dive) return collect(false);
    if (!pickupSlot(g, it)) {
      g.logLine(TEXT.log.handsFull);
      return 0;
    }
    return {
      turns: 1,
      effort: 'idle',
      diving: true,
      complete() {
        if (here(g).features.includes(at)) collect(false);
      },
    };
  };
  const choices = [action((dive ? 'dive for ' : 'take ') + it.name, recover, at)];
  if (dive) choices[0].color = 'deep blue';
  if (!dive && canWear(g, it)) choices.push(action('wear ' + it.name, () => collect(true), at));
  for (const choice of choices)
    choice.ground = { x: at.x, y: at.y, key: actionItemKey(g, it), label: choice.label };
  return choices;
}
function helpingFrom(stock) {
  return {
    ...materials[stock.name],
    meals: stock.meals,
    weight: stock.weight,
    ...(stock.edible === false && { edible: false }),
  };
}
function materialAt(g, s) {
  const m = helpingFrom(s);
  if (!takeItem(g, m)) {
    g.logLine?.('hands full');
    return 0;
  }
  takeFromStock(g, here(g), s);
  return duration(1, s.kind === 'small' ? 'work' : 'move');
}
function sweepNet(g, net, stock) {
  if (chance(g.bodyRng, 0.6)) {
    const caught = helpingFrom(stock);
    if (stock.count === stock.capacity && stock.regrow) stock.growAt = (here(g).localTurn ?? 0) + stock.regrow;
    stock.count--;
    stock.found = true;
    if (!takeItem(g, caught)) {
      loose(g, caught);
      g.logLine?.(TEXT.log.handsFull);
      g.logLine?.(stock.name + ' at your feet');
    }
  } else g.logLine?.('the net comes up empty');
  if (chance(g.bodyRng, 0.02) && ++net.wear === 3) g.logLine?.('the mesh tears');
  return 1;
}
function poolAt(room, at, doses) {
  if (!doses.length) return;
  let pool = room.features.find((f) => f.kind === 'pool' && same(f, at));
  if (pool) {
    pool.doses ??= [pool.dose];
    pool.doses.push(...doses);
  } else {
    pool = { kind: 'pool', x: at.x, y: at.y, doses, dose: doses[0], name: doses[0].color + ' essence' };
    room.features.push(pool);
  }
  pool.expires = (room.localTurn ?? 0) + 100;
  return pool;
}
function drawFromPool(room, pool) {
  const dose = pool.doses ? pool.doses.shift() : pool.dose;
  if (pool.doses?.length) {
    pool.dose = pool.doses[0];
    pool.name = pool.dose.color + ' essence';
  } else room.features.splice(room.features.indexOf(pool), 1);
  return dose;
}
export function tread(g) {
  countDanceStep(g);
  const cut = treadFeet(g);
  const room = here(g);
  const pool = room.features.find((f) => f.kind === 'pool' && same(f, g));
  if (pool && !room.features.some((f) => f.kind === 'bridge' && same(f, g))) {
    room.features.splice(room.features.indexOf(pool), 1);
    for (const dose of pool.doses ?? [pool.dose]) applyDose(g, dose);
  }
  return cut;
}
export function hopperItems(g) {
  return g.items.filter(
    (it) =>
      it.slot !== 'worn' &&
      it.kind !== 'pack' &&
      !it.bag &&
      ['tiny', 'small', 'medium'].includes(it.size ?? 'small'),
  );
}
export function spoutVessels(g, input, gas) {
  return g.items.filter(
    (v) =>
      v !== input &&
      v.kind === 'vessel' &&
      !(v.wear >= 3) &&
      !v.contents?.length &&
      !v.specimen &&
      !v.water &&
      v.gas === gas &&
      v.doses.length < v.capacity,
  );
}
export const squeezeCost = (gas) => (gas ? 3 : 1);
export function squeeze(g, machine, input, gas, vessel) {
  const battery = machine.battery;
  const cost = squeezeCost(gas);
  if (
    !battery ||
    battery.charges < cost ||
    !canWork(g) ||
    !hopperItems(g).includes(input) ||
    (vessel && !spoutVessels(g, input, gas).includes(vessel))
  )
    return 0;
  battery.charges -= cost;
  machine.charges = battery.charges;
  return duration(Math.ceil((gas ? 15 : 5) * (g.mood >= 0.25 ? 1.5 : 1)), 'tend', () => {
    if (!g.items.includes(input) || !squeezeable(input)) {
      g.logLine?.('empty');
      return;
    }
    let weight = input.weight ?? 1;
    if (input.kind !== 'small' && input.keeps && input.age >= input.keeps)
      weight = weight === 1 ? 0 : weight === 3 ? 1 : 3;
    removeItem(g, input);
    loose(g, newItem('pulp'), g.x, g.y);
    if (!weight) return;
    const dose = { source: input.name, color: gas ? (input.vapour ?? input.color) : input.color, weight };
    if (vessel && spoutVessels(g, input, gas).includes(vessel)) {
      addDose(vessel, dose);
      g.logLine?.('the ' + vessel.name + ' fills with ' + dose.color + (gas ? ' gas' : ' essence'));
    } else if (gas) {
      here(g).essenceGas = { ...dose, left: 60 };
      g.logLine?.(dose.color + ' gas fills the room');
    } else {
      poolAt(here(g), machine, [dose]);
      g.logLine?.(dose.color + ' essence pools under the spout');
    }
  });
}
function machineActions(g, f, compactMachines) {
  const a = [],
    b = f.battery;
  if (b)
    a.push(
      action(
        'take battery · ' + b.charges + '/8',
        () => {
          if (!takeItem(g, b)) {
            g.logLine?.('hands full');
            return 0;
          }
          f.battery = null;
          f.charges = 0;
          return 1;
        },
        f,
      ),
    );
  else {
    const batteries = g.items.filter(it => it.kind === 'battery');
    for (const battery of batteries) {
      const label = 'insert battery · ' + battery.charges + '/8';
      const peers = batteries.filter(other => other.charges === battery.charges);
      const place = usesPreFormat16Rules(g) ? '' : choiceLocation(battery, peers, itemLocation);
      a.push({
        ...action([label, place].filter(Boolean).join(' · '), () => {
          removeItem(g, battery);
          f.battery = battery;
          f.charges = battery.charges;
          return 1;
        }, f),
        battery: { x: f.x, y: f.y, kind: f.kind, key: actionItemKey(g, battery), label },
      });
    }
  }
  if (!b) return a;
  if (
    f.kind === 'healingMachine' &&
    b.charges >= 3 &&
    (g.hp < g.maxHp || g.injuries.some((i) => i.grade < 4) || g.bleeding)
  ) {
    const choices = g.injuries.filter((i) => i.grade < 4);
    if (!choices.length) choices.push(null);
    for (const w of choices)
      a.push(
        action(
          'treat' + (w ? ' ' + w.name : '') + ' · 3 charges',
          () => {
            b.charges -= 3;
            f.charges = b.charges;
            if (g.bleeding) {
              g.bleeding = 0;
              g.logLine?.('[the bleeding stops]', 'good');
            }
            return duration(50, 'tend', () => {
              g.hp = g.maxHp;
              g.bleeding = 0;
              g.blood = Math.max(0, g.blood - 1);
              if (w) {
                g.injuries = g.injuries.filter((x) => x !== w);
                if (w.festering && !g.injuries.some((other) => other.festering))
                  delete g.illnesses['wound-fever'];
              }
              g.logLine?.(w ? TEXT.affliction.heals(w.name) : '[the treatment ends]', 'good');
            });
          },
          f,
        ),
      );
  }
  if (f.kind === 'squeezer' && b.charges > 0 && canWork(g)) {
    const inputs = hopperItems(g);
    if (compactMachines) {
      if (inputs.length) a.push(action('put in hopper', () => ({ page: { id: 'hopper', machine: f } }), f));
    } else {
      for (const it of inputs)
        for (const gas of [false, true]) {
          if (b.charges < squeezeCost(gas)) continue;
          for (const vessel of [...spoutVessels(g, it, gas), null])
            a.push(
              action(
                ['squeeze ' + it.name, gas ? 'gas' : 'liquid', vessel?.name ?? 'floor'].join(' · '),
                () => squeeze(g, f, it, gas, vessel),
                f,
              ),
            );
        }
    }
  }
  return a;
}
export function machineStatus(g, fixture) {
  if (fixture?.kind === 'squeezer') {
    if (!fixture.battery) return ['empty battery socket'];
    if (!fixture.battery.charges) return ['spent battery'];
    if (!canWork(g)) return ['you cannot work the squeezer now'];
    if (!hopperItems(g).length) return ['the hopper is empty'];
    return [];
  }
  if (fixture?.kind !== 'healingMachine') return [];
  const treatable = g.hp < g.maxHp || g.bleeding || g.injuries.some((w) => w.grade < 4);
  if (!treatable) return ['no wound to treat'];
  if (!fixture.battery) return ['empty battery socket', 'a treatment takes 3 charges'];
  if (fixture.battery.charges < 3) return ['a treatment takes 3 charges'];
  return [];
}
function containerActions(g, f) {
  const out = [];
  for (const it of f.items) {
    out.push(action('take ' + it.name, () => fromContainer(g, f, it), f));
    if (canWear(g, it)) out.push(action('wear ' + it.name, () => fromContainer(g, f, it, true), f));
  }
  for (const it of g.items)
    if (canPutBack(g, f, it)) out.push(action('put in ' + it.name, () => intoContainer(g, f, it), f));
  return out;
}
function bedActions(g, f) {
  if (
    g.awake < 300 ||
    g.illnesses.dance ||
    ['enraged', 'crisis'].includes(stateOfMind(g)) ||
    visibleHostile(g)
  )
    return [];
  return [
    action(
      'sleep',
      () =>
        quietDuration(g.residue[1] >= 8 ? 150 : 100, 'sleep', () => {
          g.bed = { depth: g.depth, room: g.room, x: g.x, y: g.y };
          g.awake = 0;
          g.mood = 0;
          g.blood = Math.max(0, g.blood - 1);
          if (f.fleas && !g.items.some((i) => i.name === 'tedorixe')) infect(g, 'fleas');
          if (g.illnesses.fleas) f.fleas = true;
          g.hp = g.illnesses.fleas ? Math.min(g.maxHp, g.hp + Math.ceil((g.maxHp - g.hp) / 2)) : g.maxHp;
          g.energy = g.illnesses.fleas ? Math.min(8, g.energy + 4) : 8;
          if (g.nightmares > 0) g.nightmares--;
          if (bodies(g, g.depth, g.room).some((e) => e.friend))
            g.residue[1] = Math.max(g.residueFloor[1], g.residue[1] - 2);
          if (status(g, 'dream of health')) {
            const dream = g.dreamOfHealth;
            if (dream?.kind === 'injury') {
              const w = g.injuries.find((w) => w.name === dream.name && w.grade < 4);
              if (w) w.remaining /= 2;
            }
            if (dream?.kind === 'residue')
              g.residue[dream.seat] = Math.max(g.residueFloor[dream.seat], g.residue[dream.seat] - 3);
            if (dream?.kind === 'nightmares') g.nightmares = 0;
            delete g.dreamOfHealth;
            delete g.effects['dream of health'];
          }
          g.residue[2] = Math.max(g.residueFloor[2], g.residue[2] - 3);
          g.logLine?.('awake');
        }),
      f,
    ),
  ];
}
const BASE_GEAR = new Set([
  'dagger',
  'sword',
  'wooden spear',
  'torch',
  'rope',
  'stained shirt',
  'shirt',
  'pants',
  'sneakers',
  'belt + holster',
  'golden key',
]);
// The star and the held light's page use the same flame or dry match.
function lightChoice(g) {
  const it = hand(g);
  if (it?.kind !== 'light' || it.lit || it.fuel <= 0 || it.wear >= 3 || it.dampUntil > g.turn) return null;
  const room = here(g);
  if (!usesPreFormat11Rules(g) && gearUnderWater(g, room)) return null;
  const flame =
    (room.lights ?? []).some((light) => {
      if (!(light.radius > 0) || distance(g, light) > 1) return false;
      if (light.kind) return ['lantern', 'fire'].includes(light.kind);
      return room.lanterns?.some((sconce) => same(sconce, light));
    }) ||
    room.tiles.some(
      (tile, k) =>
        ['embers', 'fire', 'burning water'].includes(tile) &&
        distance(g, { x: k % 7, y: Math.floor(k / 7) }) <= 1,
    ) ||
    room.features.some((f) => f.item?.lit && f.item.name !== 'safety lamp' && distance(g, f) <= 1);
  const match = g.items.find(it => usableMatches(g, it));
  if (!flame && !match) return null;
  return {
    ...action('light ' + it.name, () => {
      if (!flame) finishUse(g, match);
      it.lit = true;
      g.logLine?.('[you light the ' + it.name + ']');
      return { turns: 1, effect: { type: 'light' } };
    }),
    color: 'light-yellow',
  };
}
function legacySoakLights(g, room) {
  const hereTile = room.tiles[g.y * 7 + g.x];
  if (!['under water', 'deep water', 'cold water', 'foul water'].includes(hereTile)) return;
  if (status(g, 'solid water') || room.features.some((f) => f.kind === 'bridge' && same(f, g))) return;
  for (const it of g.items.filter((i) => i.kind === 'light')) {
    if (it.lit) g.logLine?.('[the ' + it.name + ' goes out]');
    it.lit = false;
    it.dampUntil = g.turn + 60;
  }
}
// A number is only needed when the player sees two otherwise identical choices.
function choiceLocation(item, candidates, describe) {
  const sameName = candidates.filter(other => other.name === item.name);
  if (sameName.length < 2) return '';
  const place = describe(item);
  const peers = sameName.filter(other => describe(other) === place);
  const number = peers.length > 1 ? (peers.indexOf(item) + 1) + ' of ' + peers.length : '';
  return [place, number].filter(Boolean).join(', ');
}

function fillLocation(v, vessels, waterQuality = false) {
  return choiceLocation(v, vessels, it => [
    vesselLocation(it), it.vented && 'lid with holes', waterQuality && (it.foul ? 'foul water' : 'water'),
  ].filter(Boolean).join(', '));
}

const emptyWaterPot = it => it.name === 'pot' && !it.water && !it.doses.length;

function poolFillActions(g, room, pool, target) {
  const vessels = g.items.filter(v => v.kind === 'vessel' && !(v.wear >= 3) && !v.gas &&
    !v.contents?.length && !v.specimen && v.doses.length < v.capacity);
  const otherPool = !target && room.features.some(f =>
    f !== pool && f.kind === 'pool' && f.dose && distance(g, f) <= 1);
  return vessels.map(v => {
    const label = 'fill ' + v.name;
    const parts = [];
    if (!usesPreFormat6Rules(g)) {
      const place = fillLocation(v, vessels);
      if (place) parts.push(place);
      if (!usesPreFormat8Rules(g) && emptyWaterPot(v) && (!target || same(target, g)) &&
          room.tiles[g.y * 7 + g.x].includes('water')) parts.push(pool.dose.color + ' essence');
      if (otherPool) parts.push(directionFrom(g, pool));
    }
    return {
      label: [label, ...parts].join(' · '),
      at: pool,
      pool: { x: pool.x, y: pool.y, key: actionItemKey(g, v), label },
      run() {
        addDose(v, drawFromPool(room, pool));
        g.logLine?.('you fill the ' + v.name);
        return 1;
      },
    };
  });
}

function waterPotActions(g, terrain, poolChoices) {
  const pots = g.items.filter(emptyWaterPot);
  return pots.map(pot => {
    const label = 'fill pot';
    const key = actionItemKey(g, pot);
    const details = [];
    if (!usesPreFormat8Rules(g)) {
      const place = fillLocation(pot, pots);
      if (place) details.push(place);
      if (poolChoices.some(o => o.pool?.key === key)) details.push(terrain);
    }
    return {
      label: [label, ...details].join(' · '),
      at: g,
      water: { x: g.x, y: g.y, kind: terrain, key, label },
      run() {
        pot.water = true;
        pot.foul = /foul|black/.test(terrain);
        return 1;
      },
    };
  });
}

export function resourceActions(
  g,
  target,
  { includeStorage = true, compactMachines = false, aimSpells = false } = {},
) {
  const r = here(g),
    a = [];
  identifyLooseFinds(g, r);
  const light = !target && lightChoice(g);
  if (light) a.push(light);
  for (const f of r.features) {
    if (distance(g, f) > 1 || (target && !same(f, target))) continue;
    if (f.kind === 'item') {
      const onFixture = r.features.some(
        (other) => same(other, f) && (fixtureBlocks(other) || (other.kind === 'hole' && other.hatch?.shut)),
      );
      const position = waterPosition(g, r, f);
      const canReach = position === 'on the bottom' ? same(g, f) :
        position === 'floating' || same(g, f) || onFixture || !BASE_GEAR.has(f.item.name);
      if (canReach)
        a.push(...getItemActions(g, f, f.item, () => r.features.splice(r.features.indexOf(f), 1), position));
    }
    if (includeStorage && f.items) a.push(...containerActions(g, f));
    if (f.moths?.count) {
      if (!f.moths.found)
        a.push(
          action(
            'search closet',
            () => {
              f.moths.found = true;
              g.logLine?.('poor moths');
              return 1;
            },
            f,
          ),
        );
      else
        a.push(
          action(
            'gather poor moths',
            () => {
              if (!takeItem(g, { ...materials['poor moths'] })) return 0;
              f.moths.count = 0;
              return 1;
            },
            f,
          ),
        );
      if (hand(g)?.name === 'torch' && hand(g).lit)
        a.push(
          action(
            'hold torch by closet',
            () =>
              duration(Math.max(1, 10 - f.moths.nearFlame), 'wait', () => {
                f.moths.count = 0;
              }),
            f,
          ),
        );
    }
    if (['refrigerator', 'healingMachine', 'squeezer'].includes(f.kind))
      a.push(...machineActions(g, f, compactMachines));
    if (f.kind === 'bed') {
      a.push(...bedActions(g, f));
      if (g.depth && f.fleas && !f.searched)
        a.push(
          action(
            'search bed',
            () => {
              f.searched = true;
              g.logLine?.('fleas');
              return 1;
            },
            f,
          ),
        );
      if (f.fleas && f.searched && g.items.some((i) => i.name === 'tedorixe'))
        a.push(
          action(
            'clear fleas',
            () => {
              f.fleas = false;
              return 1;
            },
            f,
          ),
        );
    }
    if (f.kind === 'pool' && f.dose) a.push(...poolFillActions(g, r, f, target));
    if (f.kind === 'pool' && f.dose)
      a.push(
        action(
          'drink ' + f.name,
          () => {
            applyDose(g, drawFromPool(r, f));
            return 1;
          },
          f,
        ),
      );
  }
  for (const s of r.stocks ?? []) {
    if (g.depth === 1 && r.kind === 'worm ground' && s.name === 'worms') continue;
    if (s.underChest && r.features.some((f) => f.kind === 'chest' && same(f, s))) continue;
    if (distance(g, s) > 1 || (target && !same(s, target)) || s.count <= 0) continue;
    const net = hand(g);
    const audible = s.name === 'cicadas' && cicadaSong(g) === 'singing';
    if (s.kind === 'small' && (s.found || audible) && net?.name === 'hand net' && net.wear < 3)
      a.push(action('sweep the net', () => sweepNet(g, net, s), s));
    if (s.name === 'cicadas') continue;
    if (s.name === 'fish' && s.found && g.items.some((i) => i.name === 'fishing line') && s.count > 0) {
      a.push(
        action(
          'fish',
          () =>
            duration(10, 'tend', () => {
              if (chance(g.bodyRng, 0.6)) materialAt(g, s);
              else g.logLine?.('nothing bites');
            }),
          s,
        ),
      );
      continue;
    }
    if (s.kind === 'small' && !s.found) {
      if (same(g, s))
        a.push(
          action(
            'inspect ' + r.tiles[g.y * 7 + g.x],
            () => {
              s.found = true;
              g.logLine?.(s.name);
              return 1;
            },
            s,
          ),
        );
    } else if (s.name !== 'fish')
      a.push(action((s.kind === 'small' ? 'gather ' : 'take ') + s.name, () => materialAt(g, s), s));
  }
  const terrain = r.tiles[g.y * 7 + g.x];
  if ((!target || same(target, g)) && terrain.includes('water')) {
    a.push(...waterPotActions(g, terrain, a));
    a.push(...washActions(g, /foul|black/.test(terrain), g));
    if (!g.effects.drinking)
      a.push(
        action(
          'drink water',
          () => {
            affect(g, 'drinking', 50);
            if (terrain.includes('foul') || terrain.includes('black')) {
              infect(g, 'flux');
              infect(g, 'surfeit', 0.3);
            }
            return 1;
          },
          g,
        ),
      );
  }
  if (!target) a.push(...spellActions(g, aimSpells));
  if (!usesPreFormat6Rules(g)) nameLooseChoices(g, a, target);
  return a;
}
function takeFitting(g, vessel, field) {
  const child = vessel[field];
  return {
    label: 'take ' + child.name,
    refusal: TEXT.log.handsFull,
    run() {
      if (vessel[field] !== child) return 0;
      if (!takeItem(g, child)) {
        g.logLine?.(TEXT.log.handsFull);
        return 0;
      }
      delete vessel[field];
      return 1;
    },
  };
}
function vesselActions(g, it) {
  const a = [];
  const nearby = bodies(g, g.depth, g.room).filter((e) => touches(e, g));
  const room = here(g);
  const pool = room.features.find((f) => f.kind === 'pool' && f.dose && distance(f, g) <= 1);
  if (pool && !it.gas && !it.specimen && !it.contents?.length && it.doses.length < it.capacity) {
    a.push(
      action('fill here', () => {
        addDose(it, drawFromPool(room, pool));
        g.logLine?.('you fill the ' + it.name);
        return 1;
      }),
    );
  }
  if (it.water) {
    a.push(
      ...washActions(g, it.foul, null, () => {
        it.water = false;
        delete it.foul;
      }),
    );
    for (const e of nearby) {
      a.push(
        action('pour water on ' + e.name, () => {
          spillWater(g, it, e);
          return 1;
        }),
      );
    }
  }
  if (it.doses.length) {
    const color = it.doses.map((d) => d.color).join(' + ');
    if (it.gas)
      a.push(
        action('release ' + color, () => {
          here(g).essenceGas = { ...it.doses.shift(), left: 50 };
          return 1;
        }),
      );
    else {
      a.push(
        action('pour out', () => {
          poolAt(
            room,
            g,
            it.doses.splice(0).map((d) => modifiedDose(d, it.stone)),
          );
          g.logLine?.('you pour out the ' + it.name);
          return 1;
        }),
      );
      a.push(
        action('drink ' + color, () => {
          const mixture = new Set(it.doses.map((d) => d.color)).size > 1;
          for (const d of it.doses.splice(0, mixture ? it.doses.length : 1))
            applyDose(g, modifiedDose(d, it.stone), it.stone?.name);
          return 1;
        }),
      );
      for (const w of g.items.filter((i) => (i.blade || i.pointed) && !(i.wear >= 3)))
        a.push(
          action('coat ' + w.name, () => {
            const uses = w.name === 'arrows' ? Math.min(3, w.count) : w.name === 'arrow' ? 1 : 3;
            w.coat = { ...it.doses.shift(), uses, until: g.turn + 100 };
            return 1;
          }),
        );
      const destinations = g.items.filter(
        (i) =>
          i !== it &&
          i.kind === 'vessel' &&
          !(i.wear >= 3) &&
          !i.contents?.length &&
          !i.specimen &&
          !i.gas &&
          i.doses.length < i.capacity,
      );
      for (const v of destinations) {
        a.push({
          label: 'pour into ' + v.name,
          ...(v.gainKey && { itemKey: v.gainKey }),
          ...(destinations.some((other) => other !== v && other.name === v.name) && { place: vesselLocation(v) }),
          run() {
            addDose(v, it.doses.shift());
            return 1;
          },
        });
      }
      for (const e of nearby)
        a.push(
          action('pour on ' + e.name, () => {
            douseLantern(g, e);
            giveCreatureDose(g, e, modifiedDose(it.doses.shift(), it.stone));
            return 1;
          }),
        );
    }
  }
  if (it.stone) a.push(takeFitting(g, it, 'stone'));
  else
    for (const s of g.items.filter((i) => i.kind === 'stone'))
      a.push(
        action('steep ' + s.name, () => {
          removeItem(g, s);
          it.stone = s;
          return 1;
        }),
      );
  return a;
}
function needsOil(it) {
  return ['lantern', 'safety lamp'].includes(it.name) && it.fuel < goods[it.name].fuel && !(it.wear >= 3);
}
function fillLamp(g, lamp, oil) {
  return duration(2, 'tend', () => {
    lamp.fuel = goods[lamp.name].fuel;
    finishUse(g, oil);
    g.logLine?.('[you fill the ' + lamp.name + ']');
  });
}
function toolActions(g, it) {
  const a = [];
  if (it.name === 'lamp oil' && it.uses > 0)
    for (const lamp of g.items.filter(needsOil))
      a.push(action('fill ' + lamp.name, () => fillLamp(g, lamp, it)));
  if (needsOil(it)) {
    const oil = g.items.find((i) => i.name === 'lamp oil' && i.uses > 0);
    if (oil) a.push({ ...action('fill it', () => fillLamp(g, it, oil)), keepPage: true });
  }
  if (['bandage', 'rag', 'tape'].includes(it.name) && !visibleHostile(g)) {
    const sticks = g.items.filter(
      (i) => ['staff', 'club', 'torch', 'spear', 'wooden spear'].includes(i.name) && !(i.wear >= 3),
    );
    let canDress = false;
    for (const w of g.injuries.filter((i) => !i.tended && i.grade < 4)) {
      const broken = /broken (arm|leg|bone)/.test(w.name);
      if (broken && !sticks.length) continue;
      if (!broken && it.name === 'tape') continue;
      if (!broken && !/cut|torn|scratch|bleeding/.test(w.name)) continue;
      if (!broken) canDress = true;
      const method = broken ? 'set' : 'bandage';
      for (const stick of broken ? sticks : [null])
        a.push(
          action(method + ' ' + w.name + (broken && sticks.length > 1 ? ' · ' + stick.name : ''), () =>
            quietDuration(5, 'tend', () => {
              w.tended = broken ? 'set' : 'bandaged';
              w.remaining /= 2;
              if (broken) removeItem(g, stick);
              else {
                g.bleeding = 0;
                w.ragged = it.name === 'rag';
              }
              finishUse(g, it);
              g.logLine?.(w.name + ' [' + w.tended + ']', 'good');
            }),
          ),
        );
    }
    if (g.bleeding && !canDress && it.name !== 'tape')
      a.push(
        action('stop the bleeding', () =>
          quietDuration(5, 'tend', () => {
            g.bleeding = 0;
            finishUse(g, it);
            g.logLine?.('[the bleeding stops]', 'good');
          }),
        ),
      );
  }
  if (it.name === 'pills' && g.injuries.length)
    a.push(
      action('take pill', () => {
        affect(g, 'painless', 200);
        finishUse(g, it);
        return 1;
      }),
    );
  if (it.name === 'salt')
    for (const m of g.items.filter((i) => i.kind === 'meat' && !i.salted))
      a.push(
        action('salt ' + m.name, () => {
          m.salted = true;
          m.keeps = (m.keeps ?? 150) * 4;
          finishUse(g, it);
          return 1;
        }),
      );
  if (['whetstone', 'sewing kit', 'tape'].includes(it.name)) {
    const formerMenu = usesPreFormat10Rules(g);
    const targets = g.items.filter(w => {
      if (!(w.wear > 0) || (w.element && w.wear >= 3)) return false;
      if (w.name === 'matches' && w.wear >= 3 && !usesPreFormat11Rules(g)) return false;
      if (!usesPreFormat20Rules(g) && w.wear >= 3 && isGlassGear(w)) return false;
      if (it.name === 'whetstone') return w.blade && w.wear < 3;
      if (it.name === 'sewing kit')
        return ['clothing', 'book', 'pack'].includes(w.kind) || (!formerMenu && isSoftHolder(w));
      return !w.blade && w.kind !== 'rope' && w.kind !== 'book' &&
        !(isRopeLadder(w) && !usesOldClimbingRules(g)) && !(isGlassContainer(w) && !usesPreFormat8Rules(g));
    });
    for (const w of targets) {
      const repair = action('mend ' + w.name, () =>
        duration(it.name === 'whetstone' ? 10 : it.name === 'sewing kit' ? 20 : 5, 'tend', () => {
          w.wear--;
          finishUse(g, it);
          if (!formerMenu && isSoftHolder(w)) reportHolderCondition(g, w);
        }),
      );
      // Old menus had no place text. Their previously selected row can still
      // be followed to its current location if the held item already has an ID.
      repair.itemKey = formerMenu ? w.actionKey ?? w.gainKey : actionItemKey(g, w);
      if (!formerMenu) {
        const place = choiceLocation(w, targets, item =>
          [itemLocation(item), brokenWord(item) || wearWords[item.wear]].filter(Boolean).join(', '));
        if (place) repair.place = place;
      }
      a.push(repair);
    }
  }
  if (['snare', 'jaw trap'].includes(it.name))
    a.push(
      action('set ' + it.name, () =>
        duration(it.name === 'snare' ? 3 : 5, 'tend', () => {
          removeItem(g, it);
          here(g).features.push({
            kind: 'trap',
            name: it.name,
            x: g.x,
            y: g.y,
            hold: it.name === 'snare' ? 8 : 14,
          });
        }),
      ),
    );
  return a;
}
export function inventoryActions(g, it, includeCarry = true) {
  if (!g.items.includes(it)) return [];
  const a = [];
  if (it.meals > 0 && status(g, 'secret taste'))
    a.push(
      action('read the food', () => {
        const line = observedDetails(g, g, null, { item: it });
        return { report: { title: it.name, lines: [line] } };
      }),
    );
  if (it.meals > 0 && g.belly < 1.999 && !visibleHostile(g))
    a.push(
      action('eat ' + it.name, () => {
        if (!eat(g, it)) return 0;
        if (it.meals <= 0) removeItem(g, it);
        return duration(1, 'eat');
      }),
    );
  if (it.kind === 'book') a.push(...readingActions(g, it));
  if (it.kind === 'vessel' && !(it.wear >= 3)) a.push(...vesselActions(g, it));
  if (it.kind === 'light' && it.slot === 'hand' && !it.lit) {
    const ignition = lightChoice(g);
    if (ignition) a.push({ ...ignition, label: 'light it' });
  }
  if (it.kind === 'light' && it.lit)
    a.push(
      action('put out ' + it.name, () => {
        it.lit = false;
        return 1;
      }),
    );
  if (
    ['shirt', 'stained shirt', 'pants'].includes(it.name) &&
    !(it.wear >= 3) &&
    g.items.some((i) => i.blade && i.wear < 3)
  )
    a.push(
      action('cut into rags', () => {
        it.wear = 3;
        resettle(g);
        for (let i = 0; i < 2; i++) {
          const rag = newItem('rag');
          if (!takeItem(g, rag)) loose(g, rag);
        }
        g.logLine?.('[you cut two rags from the ' + it.name + ']');
        return 1;
      }),
    );
  if (it.kind === 'rope' && it.yards >= 6 && it.uses > 0 && g.items.some((i) => i.blade && i.wear < 3))
    a.push(
      action('cut rope', () => {
        it.yards = 3;
        const half = newItem('rope', { yards: 3, uses: it.uses });
        if (!takeItem(g, half, () => TEXT.log.cut)) {
          loose(g, half);
          g.logLine?.(TEXT.log.cut);
        }
        return 1;
      }),
    );
  if (it.kind === 'rope' && it.yards === 3 && it.uses > 0) {
    const other = g.items.find((i) => i !== it && i.kind === 'rope' && i.yards === 3 && i.uses > 0);
    if (other)
      a.push(
        action('tie the pieces together', () => {
          it.yards += other.yards;
          it.uses = Math.min(it.uses, other.uses);
          removeItem(g, other);
          g.logLine?.('[you tie the pieces together]');
          return 1;
        }),
      );
  }
  if (it.name === 'ditimo' && (g.illnesses.flux || g.injuries.some((w) => w.grade === 1)))
    a.push(
      action('chew ditimo', () => {
        const i = g.injuries.findIndex((w) => w.grade === 1);
        if (i >= 0) g.injuries.splice(i, 1);
        delete g.illnesses.flux;
        removeItem(g, it);
        return 1;
      }),
    );
  const remedy = { zinziana: 'ague', illioris: 'worms', tedorixe: 'fleas' };
  if (g.illnesses[remedy[it.name]])
    a.push(
      action('use ' + it.name, () => {
        delete g.illnesses[remedy[it.name]];
        if (it.name === 'illioris') {
          g.belly = Math.max(0, g.belly - 1);
          g.residue[2] = Math.max(g.residueFloor[2], g.residue[2] - 3);
        }
        removeItem(g, it);
        return 1;
      }),
    );
  const room = here(g);
  const flame = room.tiles.some(
    (t, i) => t === 'fire' && distance(g, { x: i % 7, y: Math.floor(i / 7) }) <= 1,
  );
  const dryHerb = ['plant', 'fungus'].includes(it.kind);
  if (dryHerb) {
    if (!it.meals && !remedy[it.name] && it.name !== 'ditimo')
      a.push(
        action('chew ' + it.name, () => {
          applyDose(g, { color: it.color, weight: it.weight });
          if (it.vapour && it.vapour !== it.color) applyDose(g, { color: it.vapour, weight: it.weight });
          removeItem(g, it);
          return duration(1, 'eat');
        }),
      );
    if (flame || hand(g)?.lit)
      a.push(
        action('burn ' + it.name, () => {
          room.essenceGas = {
            color: it.vapour ?? it.color,
            weight: it.keeps && it.age >= 2 * it.keeps ? it.weight : it.weight >= 5 ? 3 : 1,
            left: 30,
          };
          removeItem(g, it);
          return 1;
        }),
      );
    if (flame && canWork(g)) {
      const pots = g.items.filter(v => v.name === 'pot' && v.water && v.doses.length < v.capacity);
      const label = 'boil ' + it.name;
      const legacy = usesPreFormat8Rules(g);
      for (const pot of legacy ? pots.slice(0, 1) : pots) {
        const place = !legacy && fillLocation(pot, pots, pots.some(v => !!v.foul !== !!pot.foul));
        a.push({
          label: place ? label + ' · ' + place : label,
          water: { x: g.x, y: g.y, kind: 'boil', key: actionItemKey(g, pot), label },
          run: () => duration(20, 'tend', () => {
            removeItem(g, it);
            addDose(pot, { color: it.color, weight: it.weight >= 5 ? 3 : 1, source: it.name });
            if (pot.doses.length === pot.capacity) pot.water = false;
          }),
        });
      }
    }
  }
  if (it.kind === 'meat' && !it.cooked && flame)
    a.push(
      action('cook ' + it.name, () =>
        duration(10, 'tend', () => {
          it.cooked = true;
          it.keeps = Math.max(300, it.keeps ?? 150);
        }),
      ),
    );
  if (it.name === 'jar of honey')
    for (const meat of g.items.filter((v) => v.kind === 'meat' && v.keeps && it.meals >= 0.25))
      a.push(
        action('preserve ' + meat.name, () => {
          meat.keeps = 0;
          meat.preserved = true;
          it.meals -= 0.25;
          if (it.meals <= 0) removeItem(g, it);
          return 1;
        }),
      );
  if (it.name === 'jar' && !(it.wear >= 3) && !it.doses.length && !it.contents?.length && !it.specimen) {
    const specimens = g.items.filter(v => v.kind === 'small' && !v.dead);
    for (const m of specimens) {
      const label = 'put ' + m.name + ' in jar';
      if (usesPreFormat14Rules(g)) {
        a.push(action(label, () => {
          removeItem(g, m);
          it.specimen = m;
          it.closedTurns = 0;
          return 1;
        }));
      } else {
        a.push({
          label,
          itemKey: actionItemKey(g, m),
          place: choiceLocation(m, specimens, itemLocation) || undefined,
          run: () => storeCarried(g, it, m),
        });
      }
    }
  }
  if (it.specimen) a.push(takeFitting(g, it, 'specimen'));
  if (
    it.name === 'jar' && !it.vented &&
    (!(it.wear >= 3) || usesPreFormat8Rules(g)) && g.items.some((v) => v.blade && v.wear < 3)
  )
    a.push(
      action('pierce lid', () => {
        it.vented = true;
        return 1;
      }),
    );
  if (it.name === 'flute' && g.illnesses.dance)
    a.push(
      action('play flute', () => {
        delete g.illnesses.dance;
        g.logLine?.('your feet grow still', 'good');
        return 1;
      }),
    );
  a.push(...toolActions(g, it));
  if (includeCarry) a.push(...carryActions(g, it));
  return a;
}
function ageUnderLid(jar, occupant, timer) {
  timer.closedTurns = (timer.closedTurns ?? 0) + 1;
  if (!jar.vented && timer.closedTurns >= 100) occupant.dead = true;
}
function age(g, item, carried = false, cool = false) {
  if (item.coat && item.coat.until <= g.turn) delete item.coat;
  if (item.specimen) {
    const m = item.specimen;
    m.age = (m.age ?? 0) + 1;
    if (m.age >= m.keeps) m.dead = true;
    ageUnderLid(item, m, item);
  }
  if (item.kind === 'light' && item.lit) {
    if (--item.fuel <= 0) {
      item.lit = false;
      item.fuel = 0;
      if (carried && item.slot === 'hand')
        g.logLine?.(item.name === 'torch' ? TEXT.log.torchOut : '[the ' + item.name + ' goes out]');
    }
  }
  if (item.keeps > 0 || item.kind === 'small') {
    if (cool && item.keeps > 0 && item.kind !== 'small') {
      item.coolHalfTurn = !item.coolHalfTurn;
      if (!item.coolHalfTurn) item.age = (item.age ?? 0) + 1;
    } else item.age = (item.age ?? 0) + 1;
  }
  if (item.kind === 'small' && item.age >= item.keeps) item.dead = true;
  if (item.kind === 'meat' && item.keeps > 0 && item.age >= item.keeps * 4) {
    Object.assign(item, {
      name: 'bones',
      kind: 'remains',
      color: 'white',
      size: 'small',
      meals: 0,
      keeps: 0,
    });
  }
  if (item.kind === 'fungus' && item.keeps > 0 && item.age >= 2 * item.keeps) {
    item.color = 'black';
    item.weight = 1;
  }
  for (const stored of item.contents ?? []) {
    if (!stored.item) continue;
    age(g, stored.item, false, cool || (item.name === 'cooler' && !(item.wear >= 3)));
    // Jars packed from the old general storage page hold their original objects here.
    // Their time under the lid starts with the first turn for which it is known.
    if (item.name === 'jar' && stored.item.kind === 'small' && !usesPreFormat14Rules(g))
      ageUnderLid(item, stored.item, stored);
  }
  if (
    carried &&
    item.kind === 'small' &&
    !item.dead &&
    item.age % 50 === 0 &&
    (item.slot === 'pocket' ||
      (item.slot === 'pack' && g.items.some((i) => i.slot === 'worn' && i.name === 'satchel')))
  ) {
    removeItem(g, item);
    here(g).stocks.push({ ...item, x: g.x, y: g.y, found: false, count: 1, capacity: 1, regrow: 0 });
    g.logLine?.(item.name + ' · gone');
  }
}
export function tickBody(g, effort, floodedPassage = false) {
  tickPhysiology(g, effort);
  if (usesPreFormat11Rules(g)) legacySoakLights(g, here(g));
  else setGearImmersion(g, floodedPassage || gearUnderWater(g, here(g)));
  for (const scheduled of g.delayedDoses ?? []) if (scheduled.on === g.turn) applyDose(g, scheduled.dose);
  if (g.delayedDoses) g.delayedDoses = g.delayedDoses.filter((s) => s.on > g.turn);
  for (const i of [...g.items]) age(g, i, true);
  const level = g.dungeon.levels[g.depth];
  level.resourceTurns = (level.resourceTurns ?? 0) + 1;
  for (const room of Object.values(level.rooms)) {
    room.localTurn = (room.localTurn ?? 0) + 1;
    for (const f of [...room.features]) {
      if (f.kind === 'pool') {
        f.expires ??= room.localTurn + 100;
        const animal = bodies(g, g.depth, room.id).find((e) => occupies(e, f.x, f.y));
        if (animal) {
          for (const dose of f.doses ?? [f.dose]) giveCreatureDose(g, animal, dose);
        }
        if (animal || f.expires <= room.localTurn) room.features.splice(room.features.indexOf(f), 1);
        continue;
      }
      if (f.moths?.count) {
        const lit = room === here(g) && distance(f, g) <= 1 && hand(g)?.name === 'torch' && hand(g).lit;
        f.moths.nearFlame = lit ? f.moths.nearFlame + 1 : 0;
        if (f.moths.nearFlame >= 10) f.moths.count = 0;
      }
      if (f.kind === 'item') {
        age(g, f.item);
        f.name = f.item.name;
      }
      if (f.stock && f.stock.count <= 0) f.depleted = true;
      else if (f.depleted) delete f.depleted;
      if (f.kind === 'refrigerator' && f.battery?.charges > 0) {
        f.coldTurns = (f.coldTurns ?? 0) + 1;
        if (f.coldTurns >= 250) {
          f.battery.charges--;
          f.charges = f.battery.charges;
          f.coldTurns = 0;
        }
      } else for (const item of f.items ?? []) age(g, item);
      if (f.kind === 'trap') {
        const e = bodies(g, g.depth, room.id).find((a) => occupies(a, f.x, f.y) && (a.held ?? 0) <= 0);
        if (e && (f.name === 'snare' ? e.size === 'small' : e.size !== 'small')) {
          e.held = f.hold;
          f.kind = 'sprung trap';
        }
      }
    }
    for (const s of room.stocks ?? []) {
      if (
        s.count < s.capacity &&
        s.regrow &&
        room.localTurn >= s.growAt &&
        level.healthy !== false &&
        (level.lifeRatio ?? 1) >= 0.5
      ) {
        s.count++;
        s.growAt = room.localTurn + s.regrow;
      }
    }
    if (room.essenceGas) {
      if (room.essenceGas.left % 10 === 0) {
        for (const e of bodies(g, g.depth, room.id)) giveCreatureDose(g, e, room.essenceGas);
        if (room.id === g.room && !status(g, 'holding breath')) applyDose(g, room.essenceGas);
      }
      if (--room.essenceGas.left <= 0) delete room.essenceGas;
    }
  }
  ageCarriedBags(g);
  if (g.mood > 0 && effort !== 'attack') g.mood = Math.max(0, g.mood - 0.001);
}
export { balks } from './resources-conditions.js';
const wearWords = ['good', 'fair', 'poor'];
export const isRopeLadder = it => it?.kind === 'ladder' && (it.material === 'rope' || it.name === 'rope ladder');

export function climbingWear(it) {
  const wear = it.wear ?? 0;
  if (it.uses == null) return wear;
  const scale = isRopeLadder(it) ? 2 : 1;
  const left = it.uses;
  if (left <= 0) return 3;
  const fromClimbs = left >= 6 * scale ? 0 : left >= 3 * scale ? 1 : 2;
  return Math.max(wear, fromClimbs);
}

export function climbingCondition(it) {
  const wear = climbingWear(it);
  return wear >= 3 ? 'broken' : TEXT.inCondition(wearWords[wear]);
}

function fuelWord(left, total) {
  if (left <= 0) return TEXT.burn.out;
  if (left <= Math.round(total * CONFIG.torch.low)) return TEXT.burn.low;
  return left <= total / 2 ? TEXT.burn.half : '';
}
export function describeItem(g, it) {
  const lines = [];
  if (it.name === 'torch') {
    const burn = fuelWord(it.fuel, CONFIG.torch.burns);
    lines.push(TEXT.slot.torch + (burn ? '. ' + burn : ''));
  } else if (it.description) {
    const counts = {
      arrows: [it.count, 'shaft', 'shafts'],
      matches: [it.uses, 'match', 'matches'],
      'lamp oil': [it.uses, 'fill', 'fills'],
      pills: [it.uses, 'pill', 'pills'],
      salt: [it.uses, 'handful', 'handfuls'],
    };
    const count = counts[it.name];
    const description =
      count && count[0] != null
        ? it.description.replace(
            new RegExp('\\d+ ' + count[2]),
            count[0] + ' ' + (count[0] === 1 ? count[1] : count[2]),
          )
        : it.description;
    lines.push(it.name === 'jar of honey' && it.wear >= 3 ? 'glass, a screw lid' : description);
  }
  if (it.kind === 'light' && it.dampUntil > g.turn) lines.push('wet');
  if (it.name === 'rope') lines.push(TEXT.slot.rope(it.yards));
  if (it.name === 'shirt' || it.name === 'pants') {
    const size = TEXT.slot.pocketSize[it.pocketSize];
    lines.push(it.pockets ? TEXT.slot.pockets(it.pockets, size ? size + ' ' : '') : TEXT.slot.noPockets);
    if (it.thick) lines.push('thick cloth');
  }
  if ((it.kind === 'rope' || it.kind === 'ladder') && !usesOldClimbingRules(g)) {
    lines.push(climbingCondition(it));
  } else if (it.kind === 'rope') {
    const condition = it.uses > 5 ? 'good' : it.uses > 2 ? 'fair' : 'poor';
    lines.push(it.uses <= 0 || brokenWord(it) ? 'broken' : TEXT.inCondition(condition));
  } else if (
    it.name === 'torch' ||
    ['weapon', 'ammo', 'clothing', 'armour', 'pack', 'book', 'ladder', 'tool'].includes(it.kind) ||
    (it.kind === 'bag' && (isSoftHolder(it) || usesPreFormat10Rules(g)))
  )
    lines.push(brokenWord(it) || TEXT.inCondition(wearWords[it.wear ?? 0]));
  else if (brokenWord(it)) lines.push(brokenWord(it));
  if (['sewing kit', 'tape', 'whetstone'].includes(it.name) && !usesPreFormat10Rules(g)) {
    const left = it.uses;
    if (left === 0) lines.push(TEXT.burn.out);
    else if (left === 1) lines.push(TEXT.burn.low);
    else if (left === 2) lines.push(TEXT.burn.half);
  }
  if (it.kind === 'battery') lines.push('■'.repeat(it.charges) + '□'.repeat(8 - it.charges));
  if (it.kind === 'book') {
    lines.push(it.color + ' cover');
    for (const [index, name] of it.acts.entries())
      lines.push(g.magic.learned[name] ? 'the ' + name + ' · ' + g.magic.learned[name] : 'act ' + (index + 1) + ' · unread');
    const refusal = readingRefusal(g, it);
    if (refusal) lines.push(refusal);
  }
  if (it.kind === 'light' && it.name !== 'torch') {
    const burn = fuelWord(it.fuel, goods[it.name]?.fuel ?? 400);
    lines.push(it.lit ? 'lit' : 'unlit');
    if (burn) lines.push(burn);
  }
  if (it.doses && !it.contents?.length && !it.specimen)
    lines.push(
      ...(it.doses.length
        ? it.doses.map(
            (d) => d.color + ' · ' + (['', 'slight', '', 'plain', '', 'heavy'][d.weight] ?? 'grave'),
          )
        : ['empty']),
    );
  const specimens = it.specimen ? [it.specimen] : [];
  if (it.name === 'jar' && !usesPreFormat14Rules(g)) {
    for (const { item } of it.contents ?? []) {
      if (item.kind === 'small') specimens.push(item);
    }
  }
  for (const m of specimens) lines.push(m.name + ' · ' + (m.dead ? 'dead' : 'living'));
  if (it.name === 'jar' && it.vented) lines.push('lid with holes');
  if (it.name === 'pot' && it.water) lines.push(it.foul ? 'foul water' : 'water');
  if (it.name === 'gas mask' && (it.filter ?? 200) < 200)
    lines.push(it.filter <= 0 ? 'spent filter' : it.filter < 50 ? 'filter nearly spent' : 'used filter');
  if (it.coat) lines.push(it.coat.color + ' · coated');
  if (it.stone) lines.push(it.stone.name);
  if (it.meals > 0 || it.keeps) {
    const mature = it.keeps && it.age >= it.keeps,
      expired = it.keeps && it.age >= it.keeps * 2;
    const state =
      it.kind === 'plant'
        ? expired
          ? 'dry'
          : mature
            ? 'wilted'
            : 'fresh'
        : expired
          ? 'rotten'
          : mature
            ? 'stale'
            : 'fresh';
    lines.push(it.dead ? 'dead' : state);
    if (it.cooked) lines.push('cooked');
    if (it.salted) lines.push('salted');
    if (it.preserved) lines.push('preserved');
    if (it.meals > 0 && it.meals < (goods[it.name]?.meals ?? materials[it.name]?.meals ?? 0))
      lines.push('partly eaten');
    if (it.meals > 0 && g.belly >= 1.999) lines.push('[you are full]');
    else if (it.meals > 0 && visibleHostile(g)) lines.push('[you cannot eat with a foe in sight]');
  }
  if (['bandage', 'rag', 'tape'].includes(it.name) && (g.bleeding || g.injuries.length) && visibleHostile(g))
    lines.push('[you need a quiet moment to tend the wound]');
  if (it.element && it.knownPower) lines.push(it.element);
  return lines;
}
export function observedDetails(g, p, entity, feature) {
  const food = feature?.item ?? feature?.stock ?? feature;
  const words = [];
  if (food?.meals > 0 && status(g, 'secret taste')) {
    words.push(
      food.meals + ' meals',
      food.color,
      food.age >= food.keeps * 2 && food.keeps
        ? 'rotten'
        : food.age >= food.keeps && food.keeps
          ? 'stale'
          : 'fresh',
    );
    if (--g.effects['secret taste'].power === 0) delete g.effects['secret taste'];
  }
  if (status(g, 'aware gaze')) {
    let extra = '';
    if (entity && !entity.bane)
      extra = [
        entity.state,
        entity.friend ? 'friendly' : entity.hostile ? 'hostile' : 'neutral',
        entity.color,
      ]
        .filter(Boolean)
        .join(', ');
    else if (feature?.item) extra = describeItem(g, feature.item).join(', ');
    else {
      const stock = here(g).stocks?.find((s) => same(s, p) && s.count > 0);
      if (stock) {
        stock.found = true;
        extra = stock.name;
      }
    }
    if (extra) {
      words.push(extra);
      if (--g.effects['aware gaze'].power === 0) delete g.effects['aware gaze'];
    }
  }
  return words.join(', ');
}

// All delivery routes use the same colors and residues. A pool counts as a
// single dose; glass and its contents cannot be collected again after a splash.
export function splashVessel(g, vessel, end) {
  if (!g.items.includes(vessel) || !vessel.doses?.length) return false;
  removeItem(g, vessel);
  spillVesselContents(g, vessel, end);
  return true;
}

export function spillVesselContents(g, vessel, end) {
  const depth = end.depth ?? g.depth;
  const roomId = end.room ?? g.room;
  const room = g.dungeon.levels[depth].rooms[roomId];
  const sameRoom = depth === g.depth && roomId === g.room;
  const stone = vessel.stone;
  const squares = [];
  for (let y = 1; y < 6; y++)
    for (let x = 1; x < 6; x++)
      if (
        ((x === end.x && y === end.y) || (stone?.name === 'fire stone' && distance({ x, y }, end) <= 1)) &&
        room.tiles[y * 7 + x] !== 'wall'
      )
        squares.push({ x, y });
  const hit = new Set();
  const creatures = bodies(g, depth, roomId);
  const doses = vessel.doses.splice(0).map((d) => modifiedDose(d, stone));
  for (const p of squares) {
    const cell = p.y * 7 + p.x;
    for (const d of doses) {
      if (d.color === 'white' && room.fire?.[cell] !== undefined) {
        delete room.fire[cell];
        room.tiles[cell] = 'ash';
      }
      if (d.color === 'red' && ['straw', 'grass', 'web', 'brambles'].includes(room.tiles[cell])) {
        room.fire[cell] = 6;
        room.tiles[cell] = 'fire';
      }
      if (d.color === 'light yellow' && room.tiles[cell].includes('water'))
        room.tiles[cell] = room.tiles[cell].includes('shallow') ? 'mud' : 'shallow water';
      if (d.color === 'deep green' && room.tiles[cell] === 'dirt') room.tiles[cell] = 'grass';
      const stock = (room.stocks ?? []).find((s) => same(s, p));
      if (stock?.count && d.color === 'violet' && stock.kind !== 'stone') takeFromStock(g, room, stock, stock.count);
      if (stock && ['light green', 'deep green'].includes(d.color))
        stock.count = Math.min(stock.capacity, stock.count + 1);
    }
    if (sameRoom && same(g, p) && stone?.name !== 'guardian stone')
      for (const d of doses) applyDose(g, d, stone?.name);
    for (const e of creatures.filter((e) => occupies(e, p.x, p.y))) {
      if (hit.has(e)) continue;
      douseLantern(g, e);
      for (const d of doses) giveCreatureDose(g, e, d);
      hit.add(e);
    }
  }
  if (!hit.size && !(sameRoom && same(g, end))) poolAt(room, end, doses);
  if (stone) layDown(room, stone, end.x, end.y);
}
export function giveCreatureDose(g, creature, dose) {
  doseAnimal(creature, dose);
  receiveLordDose(g, creature, dose);
}
export function spillWater(g, vessel, creature) {
  if (!vessel.water) return;
  delete vessel.water;
  delete vessel.foul;
  if (creature) {
    g.logLine('water splashes over the ' + creature.name);
    douseLantern(g, creature);
  }
}
function modifiedDose(d, stone) {
  if (!stone || stone.color !== d.color) return { ...d };
  const weight = d.weight >= 5 ? 8 : d.weight >= 3 ? 5 : 3;
  return { ...d, weight };
}
