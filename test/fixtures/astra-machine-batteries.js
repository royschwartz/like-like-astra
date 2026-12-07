// From bed, take the kitchen battery in a satchel. Use two helpings of grass
// in the workshop to bring both original batteries to three charges.
export const workshopBatteryRoute = [
  'next*4 [rise from your bed] [rise!] 31 [pants] [rope] back 34 [climb down] 03',
  '11 [take battery · 5/8] back 21 [satchel] back 11 [take battery · 5/8] 63',
  'abilities [take glowing grass] abilities [take glowing grass] 63 63 33 [secure the rope and let it down] [climb down]',
  '52 [take battery · 3/8] 52 [insert battery · 5/8] 42 [satchel] [put a thing in] [battery] back*2',
  '52 [put in hopper] [glowing grass] [squeeze to liquid] [onto the floor]',
  '52 [put in hopper] [glowing grass] [squeeze to liquid] [onto the floor] 52 [take battery · 3/8]',
];
