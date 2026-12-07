// Recorded from the waking screen through the computer using the public actions.
// Two digits tap a map square. Brackets select an option by its visible label.
const beginning = [
  "next*4 [rise from your bed] [rise!] e 31 [pants] [belt + holster] [rope] back wait*3 s 34",
  "[climb down] 43 e*2 24 35 s*2 43 [climb down] 32 n wait*12 n w 14 n w 44 w*2 13 w*2 34 s*2",
  "[open door] wait*13 s 42 [coat] [can of beans] [can of fish] [crackers] back wait*4 n",
  "wait*15 inventory [can of beans] [eat can of beans] 44 [climb down] n*3 [backpack] back",
  "wait 53 e [raise bars] wait*16 e*3 44 [jaw trap] back wait n*3 44 53 e n 23 e*4 22 e*2 53",
  "e*2 34 45 [climb down] 34 43 [steel shield] [gas mask] back inventory [steel shield]",
  "[put on] back*2 n 42 e abilities [take deep green staff] wait*12 33 s*4 e 52 s e 24 34 s*2",
  "[open door] wait*12",
];
const finishes = {
  27: [
    "wait s 22 13 w n*2 [climb down] wait*6 s*2 e s [climb down] 23 32 n*3 44 e 63 abilities",
    "[descend] 22 e*2 wait*12 53 e*2 32 abilities [take flesh mace] wait*9 23 34 s*2 22",
    "[climb down · slope] e*2 53 e*3 abilities [take light yellow sword] wait*9 w*3 s*2",
    "[climb down] w 34 23 w*2 n [climb down] wait*15 inventory [rope] [drop] inventory",
    "[deep green staff] [equip] back*2 41 w n 44 53 e*6 22 31 wait*15 n*2 33 [strike] abilities",
    "[throw] [deep green staff] 33 inventory [flesh mace] [equip] back*2 wait 43 abilities",
    "[set jaw trap] 42*2 abilities [throw] [flesh mace] 42 52 41 w*2 12 s w wait*5 inventory",
    "[can of fish] back*2 e wait*60 inventory [can of fish] back*2 w wait*60 inventory",
    "[can of fish] back*2 e wait*60 inventory [can of fish] [eat can of fish] wait*40 s 25 e s 42 e",
    "63 abilities [descend] inventory [light yellow sword] [equip] back*2 24 35 s 42 53 e*7 wait*3",
    "33 [strike] 33*2 abilities [throw] [light yellow sword] 33 inventory [backpack] [drop] w",
    "wait*60 inventory [crackers] [eat crackers] w 42 31 n*4 31 [use computer]",
  ],
  137: [
    "24 13 w*2 44 35 s n 44 53 e 24 34 s 24 13 w*2 44 wait*12 35 s e*2 [climb down] s*2 e s",
    "[climb down] wait*9 23 32 n*3 44 e 63 abilities [descend] 22 e*2 53 e wait*12 e 32",
    "abilities [take flesh mace] 23 34 s*2 22 [climb down · slope] e*2 53 e*3 abilities",
    "[take light yellow sword] wait*12 w*3 s*2 [climb down] wait*6 w 34 23 w*2 n [climb down]",
    "wait*12 inventory [rope] [drop] inventory [deep green staff] [equip] back*2 wait*5 41 w n",
    "44 53 e*6 22 31 n*2 33 [strike] abilities [throw] [deep green staff] 33 wait*16 inventory",
    "[flesh mace] [equip] back*2 s*2 22 13 w*6 44 35 s abilities [set jaw trap] 32*2 abilities",
    "[throw] [flesh mace] 32 inventory [can of fish] back*2 wait*96 inventory",
    "[light yellow sword] [equip] back*2 42 s 44*2 abilities [throw] [light yellow sword] 44 e",
    "wait*50 inventory [can of fish] [eat can of fish] 42 31 n 44 n*2 31 n*3 42 [jump down]",
    "inventory [backpack] [drop] 53 e*6 24 35 s*6 22 13 w 42 31 n*4 31 [use computer]",
  ],
};

export function* journeyTokens(seed) {
  if (!finishes[seed]) throw Error('No recorded journey for seed ' + seed);
  for (const line of [...beginning, ...finishes[seed]]) {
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
  if (/^[0-6]{2}$/.test(token)) return { type: 'travel', x: Number(token[0]), y: Number(token[1]) };
  if (token === 'inventory' || token === 'abilities')
    return { type: 'menu', id: token === 'inventory' ? 'inv' : 'act' };
  if (['next', 'back', 'wait'].includes(token)) return { type: token };
  throw Error('Unknown journey input “' + token + '”');
}
