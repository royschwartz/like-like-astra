// Opt-in public-input replay: node test/fixtures/astra-recovery.mjs --replay
import assert from 'node:assert/strict';
import { act, newGame, view } from '../../astra/game.js';
import { withLegacyRules } from '../../astra/save-legacy.js';
import { expandJourney, journeyAction } from './astra-journeys.js';

// The first campaign ends at the Guide. The second begins with the actual
// restart button, so it uses the seed derived by the game from the original 7.
const liftRope = ' abilities [take rope]';
// The belt has a free holster on the return trip. Put the mace there before
// using a plain rope, then draw it again on the next floor.
const climbWithMace = (square, freeHands) => freeHands
  ? `inventory [flesh mace] [unequip] back*2 ${square} [climb down] inventory [flesh mace] [equip] back*2`
  : square + ' [climb down]';
// The old recording reopened this plant page repeatedly without advancing a turn.
const herbVisits = '34 back '.repeat(179) + '34';
const oldHerbApproach = Array(4).fill(herbVisits).join(' wait back ') + ' [step here]';
const danceJourney = swimming => [
  // Wake, descend, suffer the spider bite and dance it out.
  "next*4 [rise from your bed] [rise!] e 31 [pants] [belt + holster] [rope] back wait*3 s 34 [climb down] 43",
  `e*2 24 35 s*2 43 [climb down] 32 n wait*12 n w 14 n w${swimming ? liftRope : ''} 44 w*2 13 w*2 34 s*2 [open door] wait*${swimming ? 12 : 13} s 42`,
  "[coat] [can of beans] [can of fish] [crackers] back wait*4 n wait*15 inventory [can of beans]",
  "[eat can of beans] 44 [climb down] n*3 [backpack] back wait 53 e [raise bars] wait*16 e*3 44 [jaw trap]",
  "back wait n*3 44 53 e n 23 e*4 22 e 23 w*2 psy back s 45 w s 22 13 w s 45 w*2 s [clear rubble] s*6 psy",
  "back s abilities [ascend] back wait psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy",
  "back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back",
  "wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back inventory",
  "[can of fish] [eat can of fish] wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6",
  "psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back",
  "wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back inventory [crackers]",
  "[eat crackers] wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy",
  "back wait*6 psy back wait*6 psy back wait*6 psy back inventory back wait*6 psy back inventory back wait*6",
  "psy back inventory back wait*6 psy back inventory back wait*6 psy back inventory back wait*6 psy back",
  "inventory back wait*3 psy back wait*18 s 35 s psy back",
  'inventory back 22 13 w 44 35 s*6 42',
];

const journey = (swimming, paidPackStow, footlocker, freeHands, timedRegrowth) => [
  ...danceJourney(swimming),
  // Return upstairs, eat the remaining food and sleep in the house of dream.
  // From the north door take one step east to reach the footlocker and the chest together.
  `[chocolate] back ${footlocker ? 'e 51' : '42'} [chocolate] back 42 [bandage] back ${footlocker ? '51' : '42'}`,
  `[fishing line] back ${footlocker ? 'w ' : ''}inventory [chocolate] [eat chocolate] inventory [chocolate] [eat chocolate] 22 23`,
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23",
  "back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 back 23 abilities [take tedorixe] 21 psy",
  `back n*2 e 54 n e 24 35 s n ${footlocker ? '' : 's n s n '}s*2 43 e*2 22 [flute] back w*2 32 n*2 24 13 w 42 31 n*3 abilities`,
  "back n abilities [inspect shallow water] abilities",
  // Fish in shallow water, feed the solar bird, and revisit the straw field.
  '[fish] abilities [fish] abilities [fish] inventory [fish] [eat fish] abilities [fish] abilities [fish]',
  timedRegrowth ? 'wait*10' : 'abilities [fish]',
  'inventory [fish] [eat fish]',
  timedRegrowth ? 'wait*20' : 'abilities [fish] abilities [fish]',
  's*6 44 [climb down] 35 s',
  "32 51 psy back @31*3 31 [feed fish] @31*2 e*2 51 [cheese] [leftovers] [sandwich] [milk] back inventory",
  "back w n 43 e*2 22 31 n 44 53 e*5 wait*30 e 22 e*2 53 e s 25 e s*2 23 12",
  // Change at the D4 chest before feeding the otter. The vest goes straight on
  // with the coat in the chest; take the coat back before leaving.
  paidPackStow
    ? "[put items back] [coat] back [life vest] [can of beans] [coat] back"
    : "[life vest] [can of beans] back inventory [life vest] [put on] back*2",
  "@22*3 22 [feed tedorixe] 32 e abilities [take desert herb]",
  "abilities [take desert herb] @43 psy back w 22 [feed desert herb] 22 [feed desert herb] @22 22 back @22*3",
  "inventory [sandwich] [eat sandwich] s*4 31 back 22 13 w [open door] w 42 31 [jar of honey] [crackers]",
  "[chocolate]*2 back 53 e 22 31 n*6 wait*15 45 [climb down] 34 43 [steel shield] [gas mask] back inventory",
  "[steel shield] [put on] back*2 n 42 e abilities [take deep green staff] psy back @44 53 s @44 44 psy back",
  "wait*32 w 33 s*2 44 [wake] @44*2 inventory [milk] [eat milk] 23 w*2 44 35 s 42 53 e*2 24 @33 33 psy back",
  "@43 43",
  // Play with the otter, try the narrow passage and recover the loaded pack.
  "[play] @43 wait*20 43 [wake] 43 [play] wait*18 43 psy back n 41 [play] @41*2 41 [touch] @41 33 s*3 e",
  "wait*12 51 [climb down] w*2 n 24 13 w*2 wait w wait w wait w psy back inventory [backpack] [drop] w*2",
  "wait w wait w wait w psy back inventory [jar of honey] back [rope] back [gas mask] back [steel shield]",
  "back [rope] [drop] w e w*2 wait w wait w wait w psy back abilities back inventory [backpack] back*2 e w",
  "abilities back @12 n s*3 psy back inventory back 21 42 back n*2 44 [climb down] 53 e 22 31 n 44 53 e*5",
  "wait*18 e 22 e*2 53 e*2 34 wait*12 45 [climb down] 34 w 13 w 44 35 s 42 53 e*2 24 35 s e wait*16 51",
  "[climb down] s*2 e psy back inventory [can of beans] [eat can of beans] 14 back inventory [rope] [drop]",
  "22 31 n*6 24 [rope ladder] [pills] back s*6 22 s wait*18 14",
  // Install a ladder, change packs and find the Lantern through the abyss.
  "[set up ladder] back 14 [climb down] psy back abilities back n 22 [soda]*2 back e 32 n*3 44 e wait*24 e",
  "43 w*4 abilities back e*6 22 e*2 53 e*2 32 abilities [take flesh mace] 43 e*2 [open door] e 22",
  "[can of beans] [whetstone] back psy back inventory [crackers] [eat crackers] @51 w 44 35 s wait*25 22",
  "[climb down · slope] e*2 53 e*3 abilities [take light yellow sword] n*3 [clear rubble] n 44 n 32 n*4 32",
  "[rope] [large backpack] back inventory [large backpack] [put on] back*2 32 [rope] back inventory",
  "[backpack] [deep green staff] [light yellow sword] [jaw trap] [can of beans] [whetstone] [soda] [cheese]",
  "[leftovers] [coat] [drop] e*2 wait*35 e 24 35 s*2 wait s wait s wait s psy back inventory [can of beans]",
  "[eat can of beans] 44 53 e 24 e*2 53 e 22 [look down] back*2 22 [climb down] inventory [flesh mace]",
  "[equip] back*2 psy back @32 32 back 13 w 44 35 s*2 wait s wait s wait s psy back 24 13 w 44 35 s*6 42 psy",
  "back wait*36 33 [ask about lantern] 33 [ask about tree]",
  // Restart. Take boots before crossing the field of ashes.
  "[restart] next*4 [rise from your bed] [rise!] e 31 [pants] [belt + holster] [rope] back wait*3 s 34",
  "[climb down] s*2 22 13 14 [boots] back psy back inventory [boots] back*2 24 e 43 e*4 43 [climb down] 32",
  "23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23",
  "32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 32 23 s 35 24 13 w 42 31 n 24 13 w s 45 w s",
  "[open door] s 42 [coat] [can of beans] [can of fish] [crackers] back n wait*20 44 [climb down] n*2 41",
  "[backpack] back 53 e [raise bars] e*3 44 [jaw trap] back psy back inventory [can of beans]",
  "[eat can of beans] e*3 22 31 n e 54 n wait*30 e 22 e*2 53 e*2 34 wait*15 45 [climb down] 34 43",
  "[steel shield] [gas mask] back inventory [steel shield] [put on] back*2 n 42 e abilities",
  "[take deep green staff] 33 23 w*2 44 35 s 42 53 e*2 24 35 s e wait*18 51 [climb down] s*2 e wait*16 14",
  '[climb down] 23 32 n*3 44 53 e psy back 22',
  swimming ? `e${liftRope} e 53 e${liftRope} e${liftRope} 32${liftRope}` : 'e*2 53 e*2 32',
  'abilities [take flesh mace]',
  swimming ? `43${liftRope} 34${liftRope} s*2 wait*19 22` : '43 34 s*2 wait*20 22',
  "[climb down · slope] e*2 53 e*3 abilities [take light yellow sword] w*3 s wait*14 55 [climb down] w 34 23",
  // Rest before the descent. The rope parts and lands beside the traveller.
  "w*2 wait*18 52 [climb down] psy back inventory [crackers] [eat crackers] abilities [take rope] 43 wait*21 33 psy back 42",
  "[sell rope · 1 love] inventory [flesh mace] [equip] back*2 42",
  // Bind the Guide, retreat from the lords and wake at the chamber bed.
  "[set jaw trap] 42*3 psy back abilities [throw] [deep green staff] 32 e*2 psy back 11 23 34 [jump down]",
  // With the patch already gathered, a tap walks onto its bare square.
  `s*2 42 53 e*3 43 [jump down] ${timedRegrowth ? '34' : oldHerbApproach} 23 w*2 42 31 n 24`,
  `13 w 43 34 s*2 42 [rope] back n wait*25 ${climbWithMace('44', freeHands)} 53 e 22 31 n 44 53 e*5 wait*20 e 22 e*2 53 e s 25`,
  "e s e 52 s 44 35 s 22 13 w [open door] w 42 31 [jar of honey] [crackers] back w 23 14 back inventory",
  "[jar of honey] [eat jar of honey] wait*35 34 43 e*2 22 31 n 43 e*2 w e w e w e w e w e w e w e w e w e w",
  `e w e w psy back abilities [shout] wait*8 psy back psy back 41 w n wait*32 ${climbWithMace('45', freeHands)} 34 23 w*2 44`,
  `35 s 42 53 e*2 24 35 s e wait*18 ${climbWithMace('51', freeHands)} s*2 e wait*18 ${climbWithMace('14', freeHands)} 23 32 n*3 44 53 e 22`,
  `${swimming ? '31 42 53 e*2' : '33 e*4'} 32 43 e*2 [open door] e 22 [can of beans] back w 44 35 s wait*20 22 [climb down · slope] 13 w 42 31 n`,
  "44 53 e [raise bars] e 12 back inventory [can of beans] [eat can of beans] 12 [sleep] w 44 35 s 42 53 e",
  "24 e*2 wait*3 psy back wait*90 w 42 31 n*2 44 53 e*3 42 53 e [open door] e*2 32 [rope] back 34 e 53",
  "wait*20 e*6 24 e*2 53 e 22 [climb down] psy back 13 w 44 w*2 13 w 44 35 s*6 abilities",
  // Recover lost equipment and pass through the workshop hatch.
  "[take deep green staff] back inventory [rope] [drop] inventory [rope] [drop] abilities",
  "[take deep green staff] inventory [deep green staff] back*2 n wait psy back inventory [can of fish]",
  "[eat can of fish] wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back wait*6 psy back psy",
  "back 44 53 e*6 22 31 wait*18 n abilities [throw] [deep green staff] 33 psy back abilities [throw]",
  "[light yellow sword] 33 s psy back wait*5 psy back wait*78 inventory [crackers] [eat crackers] w 42 31",
  "n*2 44 53 e 24 e*2 53 e 22 32 [flesh mace] back 13 w 44 33 w*3 44 35 s*6 w 12 [aluminium ladder] back psy",
  "back s 33 [open hatch] back 33 [set up ladder] back 12 [flesh mace] back wait*18 33 [climb down] e 52",
  "[jump down] psy back s e 24 e*2 53 e 22 31 n*5 wait*25 n*2 abilities",
  // Retrieve the staff and sword. Return to the Tree and the computer.
  "[take deep green staff] inventory [deep green staff] [equip] back*2 43 abilities",
  "[take light yellow sword] @33 psy back wait*30 33 [strike] 33 psy back inventory [deep green staff] back",
  "[light yellow sword] back [flesh mace] [equip] back*2 abilities [throw] [flesh mace] 33 psy back",
  // Fastening the held staff to the pack while drawing the mace uses one of the old waits.
  `abilities ${swimming ? 'back e' : '[take flesh mace]'} wait*${paidPackStow ? 67 : 68} 34 s*2 42 53 e 24 35 s 42 53 e*6 22 31 n wait*16 inventory`,
  "[light yellow sword] [equip] back*2 s psy back s 33 [eat its fruit] n*2 wait*60 psy back psy back s",
  "abilities [throw] [light yellow sword] 33 abilities [throw] [flesh mace] 33 s abilities",
  "[take light yellow sword] n abilities [throw] [light yellow sword] 33 psy back abilities [throw]",
  "[flesh mace] 33 s abilities [take light yellow sword] n abilities [throw] [light yellow sword] 33",
  "abilities [throw] [flesh mace] 33 psy back",
  // Draw the Tree away from the sword, retrieve it, then throw at its new square.
  swimming ? 'n wait*27 s*2 abilities [take light yellow sword] n abilities [throw] [light yellow sword] 42' : '',
  "inventory [deep green staff] [drop] inventory [backpack]",
  "[drop] 22 13 w 42 31 n*4 31 [use computer]",
];
const forageJourney = format => [
  ...danceJourney(true),
  // The dance ends in the D3 kitchen. Forage in the roots and return to the D2 bed.
  "43 n 51 [cheese] [leftovers] back inventory [cheese] [eat cheese] 53 e n abilities back n abilities",
  "[inspect roots] abilities [gather tree worms] inventory [tree worms] [eat tree worms] abilities [rest] s*2",
  "24 [step here] s 36 wait*24 36 22 13 w 44 35 s*6 21 42 [chocolate] [bandage] back e 51 [fishing line] back w",
  "n e 54 n e abilities",
  // Fish the young river until one bites. Feed a bird, and feed the D4 sheep.
  "[inspect shallow water] abilities [fish] abilities [fish] abilities [fish] abilities [feed fish · north]",
  "inventory [leftovers] [eat leftovers] w 44 [climb down] 33 n*3 24 [climb down] e*2 53 e s 25 e s e 52",
  "[take desert herb] abilities back w 21 [feed desert herb] wait*18 n 45 [climb down] 34 43",
  // Wear the shield and cross the prison and frozen lake. Recover the rope from the bank.
  "[steel shield] [gas mask] back inventory [steel shield] [put on] back*2 n 42 e 52 w 33 23 w*6 03*2 34 s*7 22",
  "s 14 back wait*27 14 [climb down] n 22 [soda] back e 32 n*3 44 e 63 e 22 e*2 53 e*2 32 42 inventory",
  "[flesh mace] [unequip] back*2 w 23 w*3 abilities [take rope] 42 31 n wait*24 44 n 52 [climb down] s e w e w",
  "e w e w e w e w e w e w e w e w e w e w 44 35 s 41",
  // Carry the parted rope to the Guide. The last three love pay for its touch.
  "[dried meat] back inventory [dried meat] [eat dried meat] wait*28 s*6 33 [open hatch] back 33 [climb down] e",
  "52 back abilities back w e 52 [jump down] 43 33 [sell rope · 1 love] 33 [ask about lantern] 33",
  "[ask about tree] 33 [accept its touch · 3 love]",
  // Restart through the ending, gather three bane weapons, then confront all three lords.
  '[restart]',
  "next*4 [rise from your bed] [rise!] e 31 [pants] [belt + holster] [rope] back wait*3 s 34 [climb down] 43 e*2",
  "24 35 s*2 43 [climb down] 32 n wait*12 n w 14 n w abilities [take rope] 44 w*2 13 w*2 34 s*2 [open door]",
  "wait*13 s 42 [coat] [can of beans] [can of fish] [crackers] back wait*4 n wait*15 inventory [can of beans]",
  "[eat can of beans] 44 [climb down] n*3 [backpack] back wait 53 e [raise bars] wait*16 e*3 44 [jaw trap] back",
  "wait n*3 44 53 e n 23 e*4 22 e*2 53 e*2 34 45 [climb down] 34 43 [steel shield] [gas mask] back inventory",
  "[steel shield] [put on] back*2 n 42 e abilities [take deep green staff] wait*12 33 s*4 e 52 s e 24 34 s*2",
  "[open door] wait*13 s 22 13 w n*2 [climb down] wait*6 s*2 e s [climb down] 23 32 n*3 44 e 63 abilities",
  "[descend] 22 31 42 wait*12 53 e abilities [take rope] e abilities [take rope] 32 abilities [take rope]",
  "abilities [take flesh mace] wait*9 23 abilities [take rope] 34 abilities [take rope] s*2 22",
  "[climb down · slope] e*2 53 e*3 abilities [take light yellow sword] wait*9 w*3 s*2 [climb down] w 34 23 w*2",
  "wait*12 n [climb down] wait*25 42 [sell rope · 3 love] 42 [ask about lantern] 42 [ask about tree] inventory",
  "[flesh mace] [equip] back*2 wait*18 42 [set jaw trap] 42*3 abilities [throw] [deep green staff] 11 41 31 n",
  "wait*4 s wait*3 n wait*3 s wait*3 n wait*3 s wait*3 n inventory [can of fish] [eat can of fish] wait*2 s",
  "wait*93 w abilities [take deep green staff] inventory [deep green staff] [equip] back*2 e n",
  // Earlier travellers paused to inspect a creature in the frozen lake.
  // The later crossing finds that square already clear.
  format < 20 ? '44 back wait*4' : 'wait*3',
  "n*5 44 53 e 24 33 e*3 n 21 32 [strike] abilities [throw]",
  "[deep green staff] 32 wait 12 s*2 25 e s 42 e 63 abilities [descend] inventory [light yellow sword] [equip]",
  "back*2 24 wait*20 35 s 42 53 e*7 wait*3 33 [strike] 33 abilities [throw] [light yellow sword] 33 inventory",
  "[backpack] [drop] w wait*60 inventory [crackers] [eat crackers] w 42 31 n*4 31 [use computer]",
];

// Earlier editions keep both their recorded inputs and the rules that accepted them.
export function replayRecovery(format = 20) {
  if (format >= 20) return playForageJourney(newGame({ seed: 7 }), format);
  const rules = {};
  const g = withLegacyRules(rules, format, () => newGame({ seed: 7 }, rules));
  return withLegacyRules(g, format, () => format >= 18 ? playForageJourney(g, format) : playRecovery(g, format));
}

function playForageJourney(g, format) {
  const lossTurn = format < 20 ? 1214 : 1215;
  const crownTurns = format < 20 ? [359, 510, 561] : [361, 511, 562];
  const seen = new Set(), depths = new Set(), deaths = [], crowns = [], fishing = [];
  let inputs = 0, restart, rope;
  for (const token of expandJourney(forageJourney(format))) {
    // A menu covers the map and HUD. Every recorded touch must be visible.
    const page = g.page && view(g).event;
    if (page) {
      const back = token === 'back' && page.options.some(option => option.label === 'back');
      const next = token === 'next' && g.page.id === 'waking' && !page.options.length;
      assert.ok(token.startsWith('[') || back || next, `${token} is hidden by the ${g.page.id} page at input ${inputs}`);
    }
    const depth = g.depth, before = g.nextLogId;
    const current = g.dungeon.levels[depth].rooms[g.room];
    const first = restart === undefined;
    const fromBank = first && depth === 8 && token === '[take rope]';
    const sellsRope = first && token === '[sell rope · 1 love]';
    const crownCount = g.crowns.filter(Boolean).length;
    if (fromBank) {
      const floating = current.features.find(f => f.item === rope);
      assert.ok(floating?.releasedInWater);
      assert.deepEqual([g.x, g.y, floating.x, floating.y], [4, 3, 3, 2]);
    }
    if (sellsRope) assert.ok(g.items.includes(rope) && rope.uses === 0);
    if (token === '[restart]') assert.deepEqual([g.ended, g.love, g.turn], ['lost', 0, lossTurn]);

    for (const e of act(g, journeyAction(token, page))) {
      if (e.type === 'death') deaths.push([depth, g.turn, g.bed.depth]);
      if (e.type === 'restart') {
        assert.equal(g.turn, 0);
        restart = g.seed;
      }
    }
    if (first && depth === 0 && token === '[rope]') {
      rope = g.items.find(it => it.name === 'rope');
      assert.ok(rope);
    }
    if (first && token === '[gather tree worms]') {
      const roots = current.stocks.find(s => s.name === 'tree worms' && s.x === g.x && s.y === g.y);
      assert.deepEqual([g.depth, g.room, g.x, g.y, roots.count], [3, 7, 1, 1, 1]);
      assert.equal(g.items.find(it => it.name === 'tree worms')?.meals, 0.25);
    }
    if (first && token === '[fish]') {
      const pool = current.stocks.find(s => s.name === 'fish' && s.x === g.x && s.y === g.y);
      assert.deepEqual([g.depth, g.room, g.x, g.y], [2, 4, 1, 3]);
      fishing.push(pool.count);
    }
    if (fromBank) assert.ok(g.items.includes(rope));
    if (first && depth === 9 && token === '[climb down]') {
      assert.deepEqual([g.depth, rope.uses], [10, 0]);
      assert.ok(!g.items.includes(rope));
      assert.ok(g.dungeon.levels[g.depth].rooms[g.room].features.some(f =>
        f.item === rope && f.x === g.x && f.y === g.y));
    }
    if (sellsRope) {
      assert.ok(g.lords.find(l => l.id === 11).bought.includes(rope));
      assert.ok(!g.items.includes(rope));
    }
    if (restart) depths.add(g.depth);
    if (!first && g.crowns.filter(Boolean).length > crownCount)
      crowns.push([g.turn, [...g.crowns]]);
    for (const line of g.log) if (line.id >= before) seen.add(line.text);
    inputs++;
  }
  for (const line of ['your feet grow still', 'you take the tree worms', '[you eat the tree worms]',
    'nothing bites', 'bird of the branch eats fish', 'sheep eats desert herb', 'the great door opens'])
    assert.ok(seen.has(line), line);
  assert.deepEqual(deaths, [[11, lossTurn, 2]]);
  assert.deepEqual(fishing, [1, 1, 0]);
  assert.equal(restart, 2109675859);
  assert.deepEqual([...depths], Array.from({ length: 13 }, (_, i) => i));
  assert.deepEqual(crowns, [
    [crownTurns[0], [false, true, false]], [crownTurns[1], [true, true, false]], [crownTurns[2], [true, true, true]],
  ]);
  assert.deepEqual([inputs, g.ended, g.turn, g.hp], [format < 20 ? 1659 : 1656, 'won', format < 20 ? 631 : 632, 9]);
  return { inputs, restart, deaths, turn: g.turn, hp: g.hp, ending: g.ended };
}

function playRecovery(g, format) {
  const swimming = format >= 12;
  const paidPackStow = format >= 14;
  const deaths = [];
  const seen = new Set();
  let restart, fallenRope, inputs = 0;
  for (const token of expandJourney(journey(swimming, paidPackStow, format >= 15, format >= 16, format >= 17))) {
    const event = token.startsWith('[') ? view(g).event : null;
    const depth = g.depth;
    const before = g.nextLogId;
    const carriedRope = restart && depth === 10 && token === '[climb down]'
      ? g.items.find(item => item.kind === 'rope' && item.uses > 0)
      : null;
    const ropeAtFeet = token === '[take rope]' ? g.dungeon.levels[depth].rooms[g.room].features
      .find(f => f.item?.kind === 'rope' && f.x === g.x && f.y === g.y)?.item : null;
    for (const e of act(g, journeyAction(token, event))) {
      if (e.type === 'death') deaths.push([depth, g.turn, g.bed.depth]);
      if (e.type === 'restart') {
        assert.equal(g.turn, 0);
        restart = g.seed;
      }
    }
    if (carriedRope && g.depth === 11 && carriedRope.uses === 0) {
      const { features } = g.dungeon.levels[g.depth].rooms[g.room];
      assert.ok(features.some(f => f.item === carriedRope && f.x === g.x && f.y === g.y));
      assert.ok(!g.items.includes(carriedRope));
      fallenRope = carriedRope;
    }
    if (token === '[take rope]') {
      assert.ok(ropeAtFeet && g.items.includes(ropeAtFeet));
      if (fallenRope) assert.equal(ropeAtFeet, fallenRope);
    }
    if (token === '[sell rope · 1 love]') {
      assert.ok(fallenRope && g.lords.find(lord => lord.id === 11).bought.includes(fallenRope));
      assert.ok(!g.items.includes(fallenRope));
    }
    for (const line of g.log) if (line.id >= before) seen.add(line.text);
    inputs++;
  }
  assert.equal(inputs, format >= 17 ? 3606 : format >= 16 ? 5024 : format >= 15 ? 4984 : paidPackStow ? 4986 : swimming ? 4988 : 4938);
  assert.deepEqual(deaths, [
    [6, 1283, 2], [11, 1694, 2], [11, swimming ? 473 : 468, 0],
    [9, swimming ? 1136 : 1132, 9], [11, swimming ? 1369 : 1365, 9],
  ]);
  for (const line of ['your feet grow still', 'solar bird eats fish', 'sheep eats desert herb',
    'friendly otter, playing, shallow water', 'wet otter, cuddling, shallow water',
    'you pick up the backpack', 'you wake beside your bed', 'the great door opens']) {
    assert.ok(seen.has(line), line);
  }
  assert.equal(restart, 2109675859);
  assert.deepEqual([g.ended, g.turn, g.hp], swimming ? ['won', 1828, 4] : ['won', 1791, 10]);
  assert.deepEqual(g.crowns, [true, true, true]);
  return { inputs, restart, deaths, turn: g.turn, hp: g.hp, ending: g.ended };
}

if (process.argv.includes('--replay')) {
  for (const format of [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]) console.log({ format, ...replayRecovery(format) });
}
