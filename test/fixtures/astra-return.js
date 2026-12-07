// Recorded from the bedroom to level twelve and back. Coordinates are real
// board taps; a word in brackets is a visible choice. Both recordings reach
// the tower on the ninth floor with the same actions on the way home.
const throughNinthFloorTower = [
  [1, 4, '31 [pants] [belt + holster] [rope] back 34 [secure the rope and let it down] [climb down]'],
  [2, 5, '63 42 [wooden ladder] [put items back] [belt + holster] back back 33 [set up ladder] [climb down]'],
  [
    3,
    5,
    '30 03 03 36 36 [open door] 36 42 [rope] back 30 30 * [rest] 63 63 63 36 24 [open hatch] [secure the rope and let it down] [climb down] back * [rest] 24 [climb down]',
  ],
  [4, 0, '30 63'],
  [5, 5, '63 63 * [rest] 36 [raise bars] * [rest] 36 * [rest] 42 [climb down · wheel]'],
  [6, 2, '* [rest] 03 * [rest] 03 30 03'],
  [7, 3, '* [rest] 03 [open door] * [rest] 03 03 36 36 * [rest] 32 [climb down · chimney]'],
  [8, 3, '* [rest] 63 * [rest] 63 [open door] * [rest] 63 63 63'],
  [9, 7, '63 * [rest] 36 * [rest] 36 * [rest] 22 [climb down · slope]'],
  [10, 0, '63 30 [clear rubble] 30 30 32 [rope] back * [rest] 63 * [rest] 63'],
  [11, 2, '63 63 63 63 22 [secure the rope and let it down] [climb down]'],
  [12, 3, '36 * [rest] 63'],
  [11, 5, '* [rest] 03'],
  [10, 2, '30 30 * [rest] 22 [climb up] back * [rest] 22 [climb up]'],
  [9, 2, '03 03 * [rest] 03'],
];

// In the earlier deal the white bird blocked the house of health's exit.
export const outwardAndHome = [
  ...throughNinthFloorTower,
  [8, 7, '36 36 36 ' + '36 36 . '.repeat(18) + '36 03 ' + '03 03 . '.repeat(4) + '03 22 [climb up · slope]'],
  [7, 5, '* [rest] 30 03 * [rest] 03 * [rest] 03 * [rest] 03'],
  [
    6,
    3,
    '* [rest] 03 * [rest] 03 * [rest] 32 * [rest] 32 [climb up · chimney] back * [rest] 32 [climb up · chimney] back * [rest] 32 [climb up · chimney]',
  ],
  [5, 0, '* [rest] 30 63 * [rest] 63 63 * [rest] 63 * [rest] 63'],
  [4, 5, '* [rest] 36 * [rest] 63 63 * [rest] 42 [climb up · wheel]'],
  [3, 2, '* [rest] 30 03 03 03 * [rest] 03 * [rest] 03'],
  [2, 5, '* [rest] 36 24 [climb up]'],
  [1, 5, '* [rest] 33 [climb up]'],
  [0, 0, '42 [belt + holster] back * [rest] 03 * [rest] 34 [climb up]'],
];

// With the authored forage, the southern passage into the luminous cave is
// already clear. Rest there before walking west to the slope.
export const foragingOutwardAndHome = [
  ...throughNinthFloorTower,
  [8, 7, '36 36 36 * [rest] * [rest] 03 22 [climb up · slope]'],
  [7, 5, '* [rest] 30 . 30 . 30 . 30 . 30 03 03 . 03 . 03 . 03 03'],
  [
    6,
    3,
    '03 03 * [rest] 32 * [rest] 32 [climb up · chimney] back * [rest] . * [rest] 32 [climb up · chimney] back * [rest] . 32 [climb up · chimney]',
  ],
  [5, 0, '30 63 63 * [rest] 63 * [rest] 63 63 63 63 63 63 * [rest] 63'],
  [4, 5, '36 36 63 63 * [rest] 42 [climb up · wheel] back * [rest] 42 [climb up · wheel]'],
  [3, 2, '30 03 03 * [rest] 03 * [rest] 03 03 03 03 03 * [rest] 03'],
  [2, 5, '36 * [rest] 24 [climb up] back * [rest] 24 [climb up]'],
  [1, 5, '* [rest] 33 [climb up]'],
  [0, 0, '42 [belt + holster] back 03 * [rest] 34 [climb up]'],
];

export function returnGestures(sequence) {
  return sequence.match(/\[[^\]]+\]|\S+/g);
}
