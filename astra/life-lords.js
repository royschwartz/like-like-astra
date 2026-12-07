// The three temples, their inhabitants and their weapons share this fixed cast.

function lord(id, name, seenAs, temple, color, bane, kin, homeDepth, width, height, hp, blow, hit, sleep, fill, maxForce, reach, weakness) {
  return {id, name, seenAs, temple, color, bane, kin, homeDepth, width, height, hp, blow, hit, sleep, fill, maxForce, reach, weakness};
}

export const LORDS = [
  lord(1, 'THE PERFECT MIRROR', 'white ring', 'cold ring', 'white', 'black', null, 11, 1, 1, 16, 1, 100, 30, 9, 10, 6, 'darkness'),
  lord(4, 'THE WATER OF HEAVEN', 'blue claw', 'calm pool', 'light blue', 'red', 'deep blue', 11, 2, 2, 14, 5, 75, 40, 6, 6, 10, 'the ebb'),
  lord(5, 'THE PILLAR OF ORDER', 'pillar', 'court', 'deep blue', 'deep yellow', 'light blue', 11, 1, 2, 18, 8, 80, 30, 6, 6, 10, 'disorder'),
  lord(7, 'THE AWARE LANTERN', 'lantern', 'room of light', 'light yellow', 'deep green', 'deep yellow', 11, 1, 2, 12, 3, 100, 20, 6, 8, 8, 'water'),
  lord(10, 'THE NUMEROUS MIND', 'grub', 'golden house', 'deep yellow', 'deep blue', 'light yellow', 11, 1, 1, 6, 1, 100, 20, 0, 10, 6, 'smoke'),
  lord(11, 'THE IMPERSONAL GUIDE', 'stranger', 'crossing', 'violet', 'flesh', null, 11, 1, 1, 18, 5, 70, 0, 0, 12, 4, 'a trap'),
  lord(6, 'THE DOUBLE HEART', 'pale thing', 'warm room', 'flesh', 'violet', 'red', 12, 1, 1, 10, 3, 60, 20, 8, 12, 5, 'the change'),
  lord(8, 'THE INSTINCTIVE EAGLE', 'red wing', 'high place', 'red', 'light blue', 'flesh', 12, 2, 2, 14, 8, 80, 10, 8, 10, 7, 'water'),
  lord(2, 'THE CELESTIAL ROOT', 'green bulb', 'house of roots', 'light green', 'white', 'deep green', 12, 1, 2, 14, 1, 80, 20, 0, 12, 5, 'digging'),
  lord(9, 'THE GENEROUS TREE', 'tree', 'fertile garden', 'deep green', 'light yellow', 'light green', 12, 2, 2, 16, 3, 100, 0, 0, 6, 11, 'drought'),
  lord(3, 'THE NAMELESS SHELL', 'black shell', 'bottom', 'black', 'light green', null, 12, 1, 2, 20, 8, 70, 30, 8, 6, 11, 'a corpse'),
];

export function templeLords() {
  const homes = [
    {id:7, room:2, x:3, y:2},
    {id:11, room:6, x:3, y:3},
    {id:9, room:8, x:3, y:3},
  ];
  return homes.map(({id,room,x,y},slot) => ({...LORDS.find(lord=>lord.id===id),homeRoom:room,x,y,slot}));
}
