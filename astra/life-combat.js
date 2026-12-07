import { TEXT } from '../src/text.js';
import { incomingDamage } from './resources-body.js';

function name(entity) {
  if (entity.species === 1) return 'the toad';
  if (entity.kind === 'lord' && entity.known) return entity.name;
  return 'the ' + (entity.seenAs || entity.name);
}

export function playerBlow(g, e, damage) {
  const line =
    e.species === 1
      ? damage
        ? TEXT.log.youHitToad(damage)
        : TEXT.log.youMissToad
      : damage
        ? `you strike ${name(e)} for ${damage} damage`
        : `you miss ${name(e)}`;
  g.logLine(line, 'plain');
}

export function incomingBlow(g, e, power, events) {
  let guard;
  const damage = power > 0 ? incomingDamage(g, power, (item) => { guard = item; }) : 0;
  if (guard) {
    g.logLine('your ' + guard.name + ' turns the blow');
    events?.push({ type: 'attack', by: 'animal', hit: false, blockedBy: guard.name, x: g.x, y: g.y });
    return damage;
  }
  const line =
    e.species === 1
      ? damage
        ? TEXT.log.toadHits(damage)
        : TEXT.log.toadMisses
      : damage
        ? `${name(e)} strikes you for ${damage} damage`
        : `${name(e)} misses you`;
  g.logLine(line, damage ? 'bad' : 'plain');
  events?.push({ type: 'attack', by: 'animal', hit: damage > 0, x: g.x, y: g.y });
  return damage;
}

export function weaponFails(g, e) {
  g.logLine(`your blow leaves ${name(e)} unharmed`, 'plain');
}
