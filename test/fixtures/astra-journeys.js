// Recorded from the waking screen through the computer using the public actions.
// Two digits tap a map square. Brackets select an option by its visible label.
const beginning = [
  "next*4 [rise from your bed] [rise!] e 31 [pants] [belt + holster] [rope] back wait*3 s 34",
  "[climb down] 43 e*2 24 35 s*2 43 [climb down] 32 n wait*12 n w 14 n w abilities [take rope] 44 w*2 13 w*2 34 s*2",
  "[open door] wait*13 s 42 [coat] [can of beans] [can of fish] [crackers] back wait*4 n",
  "wait*15 inventory [can of beans] [eat can of beans] 44 [climb down] n*3 [backpack] back",
  "wait 53 e [raise bars] wait*16 e*3 44 [jaw trap] back wait n*3 44 53 e n 23 e*4 22 e*2 53",
  "e*2 34 45 [climb down] 34 43 [steel shield] [gas mask] back inventory [steel shield]",
  "[put on] back*2 n 42 e abilities [take deep green staff] wait*12 33 s*4 e 52 s e 24 34 s*2",
  "[open door] wait*12",
];
const finishes = (format) => ({
  27: [
    // Thorns take an extra turn on levels five and ten. Rest one turn less
    // after each crossing to reach the frozen lake while the serpent is clear.
    `${format < 20 ? 'wait ' : ''}s 22 13 w n*2 [climb down] wait*6 s*2 e s [climb down] 23 32 n*3 44 e 63 abilities`,
    "[descend] 22 31 42 wait*12 53 e abilities [take rope] e abilities [take rope] 32 abilities [take rope] abilities [take flesh mace] wait*9 23 abilities [take rope] 34 abilities [take rope] s*2 22",
    "[climb down · slope] e*2 53 e*3 abilities [take light yellow sword] wait*9 w*3 s*2",
    `[climb down] w 34 23 w*2 wait*${format < 20 ? 12 : 11} n [climb down] wait*25 42 [sell rope · 3 love] 42 [ask about lantern]`,
    "42 [ask about tree] inventory [flesh mace] [equip] back*2 wait*18 42 [set jaw trap] 42*3",
    "abilities [throw] [deep green staff] 11 41 31 n wait*4 s wait*3 n wait*3 s wait*3 n wait*3 s",
    "wait*3 n inventory [can of fish] [eat can of fish] wait*2 s wait*93 w abilities",
    // Walk above the eternal bird sleeping in the luminous cave.
    `[take deep green staff] inventory [deep green staff] [equip] back*2 e n 44 33 n 43 e*3 ${format >= 18 ? '33' : '34'} e 53`,
    "e 22 31 wait*25 n abilities [throw] [deep green staff] 33 n abilities [take deep green staff]",
    "s*2 42 53 e 24 35 s abilities [take deep green staff] 42 abilities [take deep green staff] 53 e*6 22 31 n wait*25 inventory [light yellow sword] [equip] back*2 s",
    "abilities [throw] [flesh mace] 33 abilities [throw] [deep green staff] 33 wait*14 s 33 n",
    "abilities [throw] [light yellow sword] 33 abilities [throw] [deep green staff] 33 abilities",
    "[take light yellow sword] wait*14 abilities [throw] [light yellow sword] 33 abilities back n",
    "wait*3 s wait*3 n wait*3 s wait*3 n wait*3 s wait*5 n wait s wait*5 n wait*3 inventory",
    "[crackers] [eat crackers] wait*60 s abilities back s abilities [take flesh mace] abilities",
    "[take deep green staff] abilities back inventory [light yellow sword] back*2 wait*18",
    "inventory [backpack] [drop] 22 13 w 42 31",
    "n*4 31 [use computer]",
  ],
  137: [
    "24 13 w*2 44 35 s n 44 53 e 24 34 s 24 13 w*2 44 wait*12 35 s e*2 [climb down] s*2 e s",
    "[climb down] wait*9 23 32 n*3 44 e 63 abilities [descend] 22 e abilities [take rope] e 53 e abilities [take rope] wait*12 e abilities [take rope] 32 abilities [take rope] abilities",
    "[take flesh mace] 23 abilities [take rope] 34 abilities [take rope] s*2 22 [climb down · slope] e*2 53 e*3 abilities",
    "[take light yellow sword] wait*12 w*3 s*2 [climb down] wait*6 w 34 23 w*2 n [climb down]",
    "wait*25 42 [sell rope · 3 love] 42 [ask about lantern] 42 [ask about tree] inventory",
    "[flesh mace] [equip] back*2 wait*18 42 [set jaw trap] 42*3 abilities [throw]",
    "[deep green staff] 44 s e wait inventory [can of fish] [eat can of fish] w wait*3 e wait*3 w",
    "wait*3 e wait*3 w wait*3 e wait*3 w wait*35 abilities [take deep green staff] inventory",
    "[deep green staff] [equip] back*2 e 22 e*2 53 e 22 31 n*5 wait*25 n abilities [throw]",
    "[deep green staff] 33 abilities [throw] [flesh mace] 33 n abilities [take deep green staff] n",
    "abilities [take flesh mace] s*3 42 53 e 24 35 s abilities [take deep green staff] 42 abilities [take deep green staff] 53 e*6 22 31 n wait*25 inventory",
    "[light yellow sword] [equip] back*2 s abilities [throw] [flesh mace] 33 abilities [throw]",
    "[deep green staff] 33 wait*14 s 33 n abilities [throw] [light yellow sword] 33 abilities",
    "[throw] [deep green staff] 33 abilities back inventory [backpack] [drop] 22 13 w 42 31 n*4 31",
    "[use computer]",
  ],
});

export function* journeyTokens(seed, format = 20) {
  const ending = finishes(format)[seed];
  if (!ending) throw Error('No recorded journey for seed ' + seed);
  yield* expandJourney([...beginning, ...ending]);
}

export function* expandJourney(lines) {
  for (const line of lines) {
    for (const [, token, count] of line.matchAll(/(\[[^\]]+\]|[^\s*]+)(?:\*(\d+))?/g)) {
      for (let i = 0; i < Number(count ?? 1); i++) yield token;
    }
  }
}

export function journeyAction(token, event) {
  if (token.startsWith('[')) {
    const name = token.slice(1, -1);
    const index = event?.options.findIndex(option => option.label === name) ?? -1;
    if (index < 0) throw Error('Expected “' + name + '” on ' + (event?.id ?? 'the map'));
    return { type: 'choose', index };
  }
  if (/^[nesw]$/.test(token)) return { type: 'move', dir: token };
  if (/^@[0-6]{2}$/.test(token)) return { type: 'observe', x: Number(token[1]), y: Number(token[2]) };
  if (/^[0-6]{2}$/.test(token)) return { type: 'travel', x: Number(token[0]), y: Number(token[1]) };
  if (token === 'psy') return { type: 'menu', id: 'psy' };
  if (token === 'inventory' || token === 'abilities')
    return { type: 'menu', id: token === 'inventory' ? 'inv' : 'act' };
  if (['next', 'back', 'wait'].includes(token)) return { type: token };
  throw Error('Unknown journey input “' + token + '”');
}
