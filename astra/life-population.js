// Each den is [species, room, x, y, social group]. The groups, initial positions
// and food webs belong to these particular rooms. Only later behavior uses chance.
export const POPULATION = [null,
  [ // A single worm ground, and grazers in the neighboring grass.
    ['golden toad',1,2,1], ['small toad',7,2,3,'bramble'], ['small toad',7,3,3,'bramble'],
    ['hare',4,4,2], ['urchin',0,3,3],
  ],
  [ // The branch birds roost by running water. Rabbits have a dry warren beyond the workshop.
    ['bird of the branch',4,1,2,'bank'], ['bird of the branch',4,2,2,'bank'],
    ['rabbit',8,3,3,'warren'], ['rabbit',8,4,4,'warren'], ['rabbit',8,3,4,'warren'],
    ['blind animal',3,1,4], ['thief',8,5,2],
  ],
  [ // Bone shelves, a shaded pool and a kitchen attract three different scavengers.
    ['blue dog',5,1,5,'moon'], ['flesh dog',5,2,5,'moon'], ['black bird',1,1,1,'carrion'],
    ['black bird',1,2,1,'carrion'], ['solar bird',6,4,2], ['dormouse',7,1,4], ['fox',0,5,3],
  ],
  [ // The sheep rest together on straw; the goat and the pig can use the thorn path.
    ['sheep',4,1,1,'flock'], ['sheep',4,2,1,'flock'], ['sheep',4,2,2,'flock'],
    ['goat',7,2,3], ['horse',4,4,3], ['earthly pig',0,4,3],
    ['thirst serpent',1,2,4], ['eagle',2,1,1], ['blue animal',6,3,3],
  ],
  [ // Still water in the garden links the fishers to the thicket and its grazers.
    ['otter',4,3,3,'bank'], ['otter',4,4,2,'bank'], ['crayfish',8,2,2],
    ['hidden stag',4,1,1], ['goat',1,1,2], ['urchin',1,5,4], ['blind animal',4,2,5],
    ['sleep serpent',7,3,4], ['amorous beast',1,4,4], ['bird of the branch',4,5,5],
  ],
  [ // The thaw forms a feeding pool for seals, a great fish and the otter.
    ['great fish',4,3,3], ['seal',8,4,4,'shelf'], ['seal',8,5,4,'shelf'],
    ['otter',4,4,2], ['horse of the river',6,3,3], ['beast of tears',0,5,3],
    ['blue dog',7,4,3,'moon'], ['flesh dog',7,4,4,'moon'], ['bats',3,3,4], ['white bird',2,2,5],
  ],
  [ // Dark dens open onto salt. An ermine and a little king can meet here.
    ['ermine',1,2,4], ['little king',1,4,4], ['blood serpent',4,4,3], ['thirst serpent',1,1,1],
    ['dark dog',3,2,2,'pack'], ['dark dog',3,2,3,'pack'], ['bats',6,1,3,'colony'],
    ['bats',6,2,3,'colony'], ['green lion',6,4,4], ['lantern bird',8,3,4],
  ],
  [ // Scavengers live above the drowned room and the white serpent on its frozen shore.
    ['double serpent',3,4,3], ['flesh animal',4,2,2], ['black bird',5,3,3,'carrion'],
    ['black bird',5,2,3,'carrion'], ['glutton',5,5,1], ['mirror cat',0,2,2],
    ['goat',7,4,3], ['crayfish',4,3,3], ['bats',1,1,2],
  ],
  [ // Birds light a dark improvised roost. A phoenix waits at the far end of the crystal.
    ['lantern bird',0,3,4,'roost'], ['lantern bird',0,3,5,'roost'], ['eternal bird',2,2,3],
    ['phoenix',8,5,1], ['white bird',5,3,3], ['jealous cat',8,1,4],
    ['amorous beast',2,4,4], ['mirror cat',7,2,4], ['bats',1,5,3],
  ],
  [ // The water and bones still feed a few animals near the domain.
    ['circular serpent',6,2,4], ['double serpent',7,4,4], ['fish of music',1,3,2],
    ['great fish',1,4,3], ['bats',3,3,5,'colony'], ['bats',3,3,4,'colony'],
    ['dark dog',5,4,4], ['eternal bird',4,3,2], ['little king',5,2,1], ['flesh animal',7,3,1],
  ],
  [ // The free animals shelter in the dark between the two temples.
    ['bats',1,2,2,'colony'], ['bats',1,2,3,'colony'], ['black bird',7,3,3],
    ['dark dog',7,4,4], ['double serpent',3,2,2], ['eternal bird',4,4,4],
  ],
  [ // A last tail-eater feeds with the ice behind it; nothing spawns in the throne room.
    ['circular serpent',6,3,4], ['double serpent',6,2,3], ['little king',1,3,4],
    ['bats',0,3,4,'colony'], ['bats',0,3,5,'colony'], ['eternal bird',8,2,5],
  ],
];
