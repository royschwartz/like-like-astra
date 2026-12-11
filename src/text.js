// Every word the player reads is in this file, and nowhere else.
// Lower case unless Roy's writing calls for capitals.
//
// Three kinds:
//   HIS    Roy's own words, kept as he wrote them.
//   PLAIN  a plain stand-in so the game can be played. Not writing. Waiting for his words.
//   [...]  an empty slot. Shown in the game as it is, in square brackets, so the gap is visible.

export const TEXT = {
  // HIS. The first line in the log. He asked for the two lines joined with a period.
  opening: ['you have been asked to retrieve the amulet of yendor. it is at the bottom of this dungeon, probably'],
  // HIS (November 28). The hole's page: "jump into the hole" was his, from the opening it had
  // before; December 5: "for the hole change the initial text to jump down". The rope is
  // listed on the page to take ("or you can take the rope with you").
  hole: {
    // HIS (December 3): with the rope, in place of the jump ("replace jump down the hole with
    // climb down"): it is tied to something secure and you go down it.
    climb: 'climb down',
    jump: 'jump down',
    // HIS (December 3): "you should have the option to tie the rope when you go to the hole,
    // should not be specified what you tied it to"; then, the same day, "with the cave and the
    // rope it should be 'secure and drop the rope'" (it was "tie the rope"); then, of the
    // wordings he asked for, "secure the rope and let it down is good".
    tie: 'secure the rope and let it down',
  },

  // HIS (November 28). Abilities by what's beside you: "you will get a tie rope to x option in
  // abilities menu"; "slink it down the hole"; "you can also pull and push objects like the
  // chest. push which way, pull which way, after you select". {name} is the thing's name.
  // [...]: untying it, his to name. PLAIN: the four ways, as the screen is.
  ability: {
    tie: (name) => `tie rope to ${name}`,
    slink: 'slink it down the hole',
    untie: '[untie the rope]',
    // PLAIN, from his words (December 2): "you can light it on lanterns", the torch.
    light: 'light torch',
    push: (name) => `push ${name}`,
    pull: (name) => `pull ${name}`,
    // Not used since December 3 ("you should only be able to push pull things in the direction
    // you are"): there is one way, so no page asks which.
    pushWhich: 'push which way',
    pullWhich: 'pull which way',
    ways: { n: 'up', e: 'right', s: 'down', w: 'left' },
  },

  // HIS (November 28): "if you try to tie it to the chest it will say the chest is not secure!"
  rope: {
    notSecure: (name) => `the ${name} is not secure!`,
  },

  // HIS (November 28). "intro is gone. instead you wake up in a room at the highest level":
  // the game begins in bed. Since November 29 the waking is a screen at a time, as he laid it
  // out: "all these breaks are different screens. if there are no options clicking anywhere
  // brings you to the next screen". Each list here is a screen, in order, its paragraphs as he
  // wrote them: his song, as plain words (November 30: he typed its letters spaced out, then
  // chose plain words in larger type in the song study; the "!" is his, and stays); the
  // waking; the voice; your eyes open, and
  // rise, which begins the game on the bed, or sleep a little longer; then the dream, with
  // its three choices, which all go on the same ("no matter what the choice is it follows this
  // way"); the figure, and under it the wound (December 1: "remove - the form - replace with
  // there is a wound, it is growing, so all may enter"); and, "--- (next page)", the form
  // entering your wound, and awake. December 2: "'find the crowns'", "remove so before 'all
  // may enter'", "'you realize' replcae with you are awake". You begin on the bed ("everytime you wake up you should
  // just start on the bed").
  waking: {
    lines: [
      'awake! sleeper',
      'descend descend',
      'find the crowns',
      'spell them well',
    ],
    // HIS (December 2: "change opening paragraph text", "you stir (doesn't change)"): his two
    // paragraphs as he laid them out, his "--" at the end of the first. December 5: "In the
    // other you sit at a long table / Modify to this".
    stir: [
      'you stir, caught between two worlds. in one you lie on a cold bed, in the other you sit at a long table--',
      "facing you is a figure seen only in outline, but you're sure they're smiling. the figure speaks",
    ],
    // the title, after the song, where the blank black screen was (December 2: "for the blank
    // black screen it should say in big letters / LIKE LIKE / smaller letters a space below /
    // (version number let's start using start at v .1) / then below that / verbatim /
    // INSTRUCTIONS: tap to move, hold to observe"). Then: "it could be lower case, but still
    // big, let's try that", and "instructions: / tap to move, hold to observe (fit this on one
    // line)": the name, the version, and the instructions on two lines of their own. v .2 since
    // December 3 ("post this on the github site as the updated like like version").
    title: ['like like', 'v .2', 'instructions:', 'tap to move, hold to observe'],
    voice: ['"would you dare question what we have created?"'],
    // December 5: "you open your eyes, the dream receding momentarily", "correct spelling"
    // (he typed "momentarilyy")
    open: ['you open your eyes, the dream receding momentarily'],
    rise: 'rise from your bed',
    sleep: 'sleep a little longer',
    // HIS (December 5): rising from your bed is a screen of its own, "your body feels
    // exceedingly heavy >rise!" ("you resist rising from your bed and get rise! instead");
    // and "when the dream is over you also get -- rise!"
    // December 10: "change this to 'too heavy'" (was "exceedingly heavy")
    heavy: ['your body feels too heavy'],
    riseUp: 'rise!',
    // HIS (December 5): "the initial event when you come out should be / you stumble out of
    // bed": the log's first line once you are up, either way
    // December 11: "replace stumble with step 'out of bed" (was "you stumble out of bed")
    stumble: 'you step out of bed',
    dream: [
      'like a dart through the night you are plunged back into dream',
      'the smiling figure extends a finger across the whole of the table, into your body',
    ],
    escape: 'escape',
    fight: 'fight back',
    accept: 'accept the finger',
    figure: [
      "this is the kind of dream where things just happen, so you don't try to escape or fight back. the figure pushes their finger into your body, then follows behind, ribbonlike in the air",
      'there is a wound, it is growing, all may enter',
    ],
    // if you chose to escape, the figure's first paragraph reads this way instead (November
    // 30: "switch the intro text to so you can’t escape …. if you try to take that option")
    // (December 1: "fight back should be included it is omitted here"); and if you fought back
    // (December 2: "use can't instead of don't for fight back")
    escaped: 'this is the kind of dream where things just happen, so you can’t escape or fight back. the figure pushes their finger into your body, then follows behind, ribbonlike in the air',
    awake: [
      'as the form enters your wound you gasp with the weight',
      'you are awake',
    ],
  },
  repeated: (text, count) => `${text} ×${count > 9 ? '?' : count}`,

  // HIS, from his drawing of the screen.
  stat: { str: 'str', love: 'love', hp: 'hp', will: 'will', unknown: '??' },
  // HIS: inv, psy, use, and "..." for wait ("change wait to ..."). HIS: act, the button that
  // opens the list of abilities, the star (December 5: "Star instead of more"; for a day it
  // was ". . ." and then "more"). HIS (December 3): menu, once the word on the button at the
  // end of the stat row; since December 5 the name of the three dots under the star and the
  // title of the page they open ("Put the 3 square dots below for the menu").
  button: {
    inv: 'inv', psy: 'psy', act: '*', wait: '...', use: 'use', sys: 'menu',
    // psyche: HIS (December 4), the title of the page the stat row opens, and of the page of
    // all of them under its more: "change psyche to attributes" (it was "psyche")
    inventory: 'inventory', psyche: 'attributes', memories: 'memories', abilities: 'abilities', waitName: 'wait',
    // HIS: "the options menu" (November 23), the settings' page; since December 4 the only
    // options screen, from the square at the bottom right. Since December 5 the page and its
    // box say menu (sys); this is still the box's name for a screen reader
    options: 'options',
  },

  // HIS. What the wide button says, by where you stand; inspect in the inventory.
  // [...]: climbing the rope back up out of the hole above (November 28), his to name.
  context: { sense: 'sense', corpse: 'corpse', stairs: 'stairs', inspect: 'inspect', climb: '[climb the rope]' },

  // HIS: sword, corpse. [...]: the worms, his to name. The golden key and the locket that
  // holds it, from his lines for the locket ("you open the locket and find a golden key",
  // "take the golden key", November 23).
  // HIS (November 28): the chest's worn dagger, wooden spear and torch. The dagger renamed
  // (December 1: "we need to find something new for worn dagger - we could used diminished,
  // ruined / broken"), as "worn" now says what you wear: his first, diminished, which since
  // December 2 is how it is (`ruin`, below), so it is a dagger, diminished.
  // HIS (December 4): what kind of condition a thing is in, on its page after what it is:
  // "good, fair, poor, broken/ruined", "items become broken, clothes get ruined". Broken and
  // ruined are also said in its brackets ("dagger [in hand, broken]") and before its name
  // where it lies on the ground. It replaces diminished and ruined before a name (December 2).
  condition: { good: 'good', fair: 'fair', poor: 'poor', broken: 'broken', ruined: 'ruined' },
  // PLAIN, the stand-in for how its page says the first three, with his word "condition";
  // broken and ruined are said alone.
  inCondition: (how) => `${how} condition`,
  thing: {
    sword: 'sword', corpse: 'corpse', key: 'golden key', worms: '[worms]', locket: 'locket',
    dagger: 'dagger', spear: 'wooden spear', torch: 'torch',
    // HIS (November 28): "there will also be a rope in the hole"
    rope: 'rope',
    // HIS (December 1), the closet's clothes: "a shirt / belt + holster (...) / pants (with
    // pockets) / shirt (with pockets) / sneakers". A shirt with pockets is a shirt too
    // (December 4: "shirts will be shirts, pants will be pants, though amount of pocket and
    // pocket size may differ").
    shirt: 'shirt', belt: 'belt + holster', pants: 'pants', sneakers: 'sneakers',
    // HIS (December 3): the stained shirt, "a non-generic one", touched: it holds a memory.
    // He calls it "shirt" ("shirt - stained in several places. pocket over the heart").
    stainedShirt: 'shirt',
  },

  // What an item is, on its page (inspect, in the archived original). [...]: his to write.
  // HIS: the worms.
  // HIS (December 3), after Claude's first tries: the dagger, the wooden spear, the torch, the
  // rope ("x yards", x its length), the pants, the sneakers, and the stained shirt.
  // "these are the kinds of descriptions I want, write this into principle, you can kind of
  // follow from them" (design principle 18): a few plain words on what you would see, with
  // what it fits or holds, never what it does for you ("none of this is listed though").
  // CLAUDE'S, following his, stand-ins his to change ("variations you know", "of generic
  // items"): the belt + holster, and a shirt's or a pair of pants' pockets when they are not
  // his three (December 4: "amount of pocket and pocket size may differ"): how many, and their
  // size when it is not the plain one. What condition a thing is in follows what it is
  // (`condition`, above).
  slot: {
    sword: '[sword]',
    dagger: 'a nondescript short blade. fits a holster',
    spear: 'a shaft of pale wood, crudely sharpened. too long for a holster',
    torch: 'a stick bound with oily rags at the end',
    rope: (yards) => `${yards} yards`,
    belt: 'leather. holster at the hip',
    // a shirt, or pants: his "3 pockets". {size} is nothing, or one of the two words under
    // it and a space; with none, the line after.
    pockets: (n, size) => `${n} ${size}${n === 1 ? 'pocket' : 'pockets'}`,
    pocketSize: { small: 'small', large: 'large' },
    noPockets: 'no pockets',
    stainedShirt: 'stained in several places. pocket over the heart',
    sneakers: 'thick soled',
    key: '[golden key, description]',
    worms: 'the worms look normal, but you cannot help but imagine them as limbless people',
  },

  // HIS (December 3): how far a torch has burned, after what it is: "a stick bound with oily
  // rags at the end [half-gone/almost used up]". [...]: burned out, his to write.
  burn: { half: 'half-gone', low: 'almost used up', out: '[used up]' },

  // HIS (December 3): a further detail of a thing, a choice on its page, and what it says:
  // "> inspect the stains" ("they automatically get inspected but further details can be seen
  // like this"), on the stained shirt. What it says was "you run your hands over the stains.
  // blood?", then this, the same day.
  detail: {
    stains: { ask: 'inspect the stains', says: 'you run your hands over the stains. a creeping dark embedded between thin lines' },
  },
  // HIS (December 3): under a detail that wakes a memory, the first time: "you gain a new
  // memory [memory is underlined]", "memory underlined brings you to that page". The second
  // is the word of the first that is underlined, not a line of its own.
  gainMemory: 'you gain a new memory',
  gainMemoryWord: 'memory',

  // What observe says about a thing you click on. [...]: his to write.
  // One click, one line. A list is what further clicks say, going round.
  // A unit (the toad) says its plain line instead (TEXT.unit), and what sensing found.
  // None may run past two lines of the log (see test/log.test.mjs).
  // Since November 22 the main game says a plain line for most things (TEXT.readout, below).
  // It still uses you, wall, stairs, entrance and upstairs from here. corpse, grass, dirt,
  // door, golddoor, toad, statue and statueLifeless are the archived original's. mother,
  // motherKnown and statueUnruly are his and not used now, kept for him to place.
  observe: {
    you: '[you]',
    corpse: '[corpse]',
    grass: '[grass]',
    dirt: '[dirt]',
    wall: '[wall]',
    door: '[door]',
    stairs: '[stairs]',
    entrance: '[entrance]',
    upstairs: '[stairs up]', // the way you came down, in the wall (esoteric)
    // The awake toad's plain line, his to write: what it is doing.
    toad: '[toad, awake]',
    // HIS.
    golddoor: 'the door at the far corner of the room is golden',
    // HIS. The mother as you first see her.
    mother: 'a cloaked woman',
    motherKnown: 'the mother',
    // The bust. "statue description is short": before it has spoken, [...], his to write.
    statue: '[bust]',
    statueUnruly: 'statue of an unruly man',
    // HIS. After it has spoken. It is also the text of its event from then on.
    // No period at the end: "as a rule we should limit periods".
    statueLifeless: 'the lifeless bust of DEE',
  },

  // The plain line of a unit, as Brogue's (decision 152): who, doing what, on what ground.
  // HIS: "a toad sleeping on grass" ("unit type / activity / what terrain they're on").
  // "dirt" is his word for the bare ground (decision 52). Ground with no word here, or a
  // toad awake, says the whole-line slot instead.
  //
  // HIS (decision 185): the plain line is "a toad" every time ("the obsversation can be the
  // same every time use A 'a toad sleeping on dirt'"). And a line of his that starts "it"
  // keeps it only right after an observation of the same thing; otherwise "it" becomes its
  // name ("sometimes its unclear what the obsveration is in reference to", decision 183):
  // "the toad seems stronger than you".
  unit: {
    line: (who, doing, ground) => `${who} ${doing} on ${ground}`,
    who: { toad: 'a toad' },
    the: { toad: 'the toad' },
    named: (text, name) => text.replace(/^it /, `${name} `),
    doing: { asleep: 'sleeping' },
    ground: { grass: 'grass', floor: 'dirt' },
    elsewhere: { toad: '[toad, asleep]' },
  },

  // HIS (November 22, decisions 386 to 391). What holding on a thing says in the main game:
  // one plain line, "entity, activity, kind of terrain its on", with commas between:
  // "toad, sleeping, dirt". "toad can be preceded by an additional modifier, like wounded".
  // A part that doesn't apply is left out, and a name changes with what you know:
  // "statue of a man", then "statue of DEE" ("observations can change like this").
  // "cloaked woman is awake"; awake is "a neutral term", and "we could also use hostile for
  // the toad": "toad, hostile, dirt" (decision 395). "let's call it the golden door" (394).
  // Claude's readings, his to change: "mother" once you have met her (his "the mother") and
  // "golden door", with no article, as "toad" has none. Never what a thing carries: "you only
  // see the locket on the toad when you walk into it, never through observation" (November 23).
  // line and modified only put the parts together.
  readout: {
    line: (parts) => parts.join(', '),
    modified: (modifier, who) => `${modifier} ${who}`,
    who: {
      toad: 'toad',
      mother: 'cloaked woman',
      // HIS (December 3): MOTHER is a proper name, in capitals, as DEE is.
      motherKnown: 'MOTHER',
      statue: 'statue of a man',
      statueKnown: 'statue of DEE',
      golddoor: 'golden door',
      // HIS words (November 28): "bed", "chest". Also the top of the chest's page.
      bed: 'bed',
      chest: 'chest',
      // HIS words (November 28): the hole in the top room, and its rope, also the top of
      // the hole's page. Holding on the hole says "hole, rope" while the rope is in it.
      hole: 'hole',
      rope: 'rope',
      // HIS word (December 1): "these are closets". Also the top of its page.
      closet: 'closet',
      // HIS word (December 2): "there are also lanterns that are attached to walls".
      lantern: 'lantern',
      // HIS words (December 4): "clothing can be dropped on the ground, where it will form
      // pile of clothing". Clothing lying on a square, one piece or many.
      pile: 'pile of clothing',
    },
    // HIS (December 1). A thing you walk into titles its page with its name, underlined, in
    // lower case but for a proper name (December 3: "all the capitalized stuff like this should
    // go away. use lowercase fro everything except for the proper noun names"). The chest, the
    // closet, the hole and the toad by their names above; the cloaked woman by hers, which
    // changes once you have met her; the statue by this. The toad's page is golden toad, as
    // he titled it (December 2); holding on it still says "toad".
    title: { statue: 'statue', toad: 'golden toad' },
    // PLAIN, from his words (December 2: "if that ground is affected it will change, grow
    // weaken etc."): weakened and grown, the toad a step or more weaker or larger than it began.
    modifier: { wounded: 'wounded', weakened: 'weakened', grown: 'grown' },
    // PLAIN, from his words (December 2: "it eats worms there"): eating. A toad that woke by
    // itself is "awake", his neutral word; one you woke or struck is "hostile".
    doing: { asleep: 'sleeping', awake: 'awake', hostile: 'hostile', eating: 'eating' },
    // the first room's grass, the toad room's purple-green grass (decision 371), bare ground,
    // and the top room's floor, one plain tile to a square: HIS, "just plain tile, 1 tile"
    // (November 29).
    ground: { grass: 'grass', purple: 'purplish grass', floor: 'dirt', plainTile: 'plain tile' },
  },

  // HIS. What observing the toad says after its plain line, never sensing (decision 180:
  // sense is ambient, what is about a thing is observed). "stronger" at any distance, asleep
  // or awake (172); the chain only within 2 steps, while it has the key ("when you come
  // closer you can get additional observations"). The song, TEXT.toad.singing, comes after
  // them, within 2 steps, while it sleeps. Once had, each stays in the round at any distance
  // while it holds. "a large sleeping toad" is gone (173).
  toadSeen: {
    stronger: 'it seems stronger than you',
    chain: 'it wears a chain with a golden key around its neck',
  },

  // HIS. The esoteric encounters in the first floor's eastern room. asleep and chain were
  // what holding on the toad said; since November 22 it says its plain line (TEXT.readout),
  // and these two are not used, kept for him to place.
  // Its page (November 23): "the giant toad sleeps ruefully", its muscles, and the locket
  // while it still has it. "you cannot talk to it": no talk. "should be try to grab the locket".
  // HIS rewrite (December 2), under GOLDEN TOAD: the opening as one paragraph ("we're going
  // back to a more paragraph oriented style"), then "> listen more" and closer, and after it
  // "the old song": TEXT.toad's verses, stirs, growls and wakes, a verse in quotation marks
  // as anything said aloud is ("keep the formatting consistent with the mother convo").
  // "the toad no longer has the locket. the locket is inside, when you kill it" (December 2):
  // locket and key, its line on the page and the choice to grab it, are not used now, kept
  // for him to place; its corpse holds the locket.
  toadEsoteric: {
    asleep: 'a toad sleeping in the dirt',
    chain: 'around the toad’s neck is necklace holding a golden key',
    opening: ['it sleeps ruefully, heaving muscles exposed. its rough breath catches and breaks, making strange vocal-like sounds'],
    closer: 'you get closer. you’re sure of it now, the toad is singing!',
    // its song as it is said on its page: TEXT.toad.verses, each verse in quotation marks,
    // opened on its first line and closed on its last (the archived original keeps its own).
    // Every I a capital, and the lines close together (December 3: "include quotes at the
    // beginning and end", "single line it, you know no double space", "capitalize all the Is")
    verses: [
      ['"when I was small', 'a mischievous girl did I love', 'who I let open my mouth', 'and she pulled out my tongue"'],
      ['"and she didn\'t care', 'so she never knew', 'that my tongue grew back"'],
      ['"I changed for a long time', 'now I\'m coming back different"'],
    ],
    locket: 'it wears a golden locket around its neck',
    key: 'try to grab the locket',
    attack: 'attack the toad',
  },
  // HIS. Walking up to the statue, and touching and inspecting it (November 23).
  statueEsoteric: {
    // HIS rewrite (December 2): the opening, the engraving and the touch, each a paragraph as
    // he wrote it, its sentences together ("we're going back to a more paragraph oriented
    // style", later that day, in place of a sentence a paragraph). "you pause next to the
    // statue" and "you feel slightly different after touching it" are not in it. talk,
    // "[talk to it] (remove this option)", is not a choice now; kept for him to place.
    // "make the statue cold not warm" (December 2): it was "it is surprisingly warm".
    opening: ['a wild man with open arms. his granite eyes blaze with passion and discontent'],
    touch: 'touch the statue',
    cold: ['it is surprisingly cold'],
    inspect: 'inspect the statue',
    engraving: ['there is an engraving near the bottom, a streak of flame running cross the base. it moves as the stone is still'],
    talk: 'talk to it',
    offer: 'place an item in its arms',
    glow: (name, plural) => `the ${name} ${plural ? 'glow' : 'glows'} and the statue emits a low hum`,
    // His paragraphs, as he first wrote them (November 20), their sentences together again:
    // "format the dialogue and descriptions to match. we're going back to a more paragraph
    // oriented style" (December 2; a sentence a paragraph between, November 23).
    // What is said, his or yours, is in quotes and lower case, in place of capitals: "this is
    // how we're going to dialogue from now on. change all instances" (November 28); "no caps
    // on the speech too" (December 2). "I" and "DEE" keep their capitals, as he writes them.
    greeting: ['"I live. thank you"', '"I am DEE. we used to know each other"', '"I’ve been on your side since day one"'],
    where: '"where am I?"',
    world: ['"the world was destroyed, that\'s true"'],
    who: '"who are you?"',
    friend: ['"I am DEE, your old friend"', '"remember? I showed you the hole"'],
    continue: 'continue',
    farewell: ['DEE shudders', '"I am getting sleepy. bring me something else"', '"and put some love into it"'],
    end: 'end',
    gained: 'gained new ability: imbue',
  },

  // HIS. The toad's event, opened by moving into it while it sleeps (decision 155).
  // "singing" is what observing it tells of its song, up close. The event opens on "sings",
  // with "necklace" before it while you have not been told of its key (decisions 176, 186:
  // "here let's break this apart a little"). All lower case (decision 177).
  toad: {
    singing: 'it is singing in its sleep, in an irish style',
    necklace: 'the toad wears a necklace with a golden key around its neck',
    sings: 'it sings softly in its sleep, in an irish style',
    verses: [
      ['when i was small', 'a mischievous girl did i love', 'who i let open my mouth', 'and she pulled out my tongue'],
      ["and she didn't care", 'so she never knew', 'that my tongue grew back'],
      ['i changed for a long time', "now i'm coming back different"],
    ],
    // "dialogue should have text about it" (decision 187): his line under the second verse,
    // and his line before the third (decision 188).
    stirs: 'the toad stirs momentarily',
    growls: 'its voice becomes lower, almost like a growl',
    // his, for the last "listen more" (decision 189), in place of "the toad wakes up"
    wakes: ['its eyelids flutter, then it sees you', 'immediately you know it is bloodthirsty'],
    success: 'success!',
    failure: ['failure! the toad wakes up'], // one paragraph again, as he wrote it (December 2)
    // HIS, from "(listen more)", "(go for the key)", "(attack!)", "(back)".
    options: { listen: 'listen more', key: 'go for the key', attack: 'attack!', back: 'back' },
  },

  // HIS. Entering the mother's room, then approaching her. What you say to her (November 23),
  // in place of "talk to her": "what happened?" and "can I help you?" ("question marks for all
  // questions you ask to the mother"), each with her answer. "the mother looks at you as if
  // offended" replaces "the mother looks at you with great offense" ("the mothers", fixed
  // with his yes).
  // talk, "she keeps mumbling about her baby", was what talking said; not used now, kept for
  // him to place. What is said is in quotes and lower case (November 28, as DEE's); "MY" is
  // his emphasis. December 2, his rewrite of her page: the opening, both answers and the
  // seizing. A question you ask her goes away once she has answered it ("this is a new
  // principle"). Her answer to "can I help you?" is one paragraph, as in his picture ("we're
  // going back to a more paragraph oriented style", December 2).
  mother: {
    // HIS, not used since December 3 ("remove the room is cold blah blah"): it came unasked
    // the first time you entered her room. Kept for him to place.
    room: 'the room is cold and you are suddenly afraid',
    opening: ['she looks up at you with ghoulish eyes', '"it was MY baby, you know"'],
    talk: 'she keeps mumbling about her baby',
    answers: {
      happened: ['she looks at you as if offended'],
      help: ['"it\'s ok, I see my baby where there is light. a baby\'s face reflects the universe"'],
    },
    death: [
      'as you move towards her she seizes you, hands passing through your body as if it were butter',
      '"you didn’t care about my baby, I knew it"',
    ],
    options: { happened: '"what happened?"', help: '"can I help you?"', cloak: 'try to take her cloak', attack: 'attack her', item: 'item', die: 'die' },
  },

  // HIS. Stock writing for statues: "you may not encounter DEE first so this is stock
  // writing that can be used for other statues" (decision 163). DEE's is the only one yet.
  statue: {
    opens: 'the statue shudders and the face folds back, revealing a flat area. somehow you know this to be an altar where an item might be placed',
  },

  // HIS. The bust's event, opened by moving into it the first time. Each line is a paragraph.
  // Two pages: "it should end at the question", and then "do we know each other" is
  // "something you say", the only option for now (decision 157).
  dee: {
    // what you see as you walk into it; too long for the log, so it is only here.
    // His November 19 version.
    bust: 'on a pedestal, the granite bust of a man of young or middle age, bushy hair sprouting at the sides, wearing a ravenous expression',
    speaks: 'suddenly the empty eyes begin to glow and the statue speaks',
    greets: '"long time no see, compadre"',
    // what you say: the first page's one option
    ask: 'do we know each other?',
    // the second page
    lines: [
      '"are you on one? it\'s your old friend DEE. we used to stack boxes together"',
      'he winks at you. "now we\'re doing other things"',
    ],
    // after the stock line of a statue opening (TEXT.statue.opens), the last of the page.
    // In place of "the statue goes lifeless": "instead of the statue going lifeless" (decision 162).
    still: 'then all is still',
    back: 'back', // from "[back]"; also the last option of its opening
    // [...]. What the event says when an item goes in the opening, his to write.
    enchants: '[the statue enchants it]',
    nothingMore: '[nothing more happens]',
  },

  // HIS. The toad's room's own lines, in this order: its air and its ground. The last tells
  // you about the worms. The archived original senses them. The esoteric edition starts over
  // without them ("in general we should remove everything else that we sense, we're starting
  // over with game content", November 20): its grass is inspected instead (TEXT.inspect).
  toadRoom: [
    'there is the smell of cinnamon in the air',
    'you have a feeling you have been here before',
    'the ground struggles gently beneath your feet',
    'worms are down there you think',
  ],

  // HIS (December 3). "I want to have a sense ability that opens up a subpage when you use
  // it", four paragraphs on one page: "sight / sounds / smell / feel of air". He wrote them for
  // the top chamber and the room below it, then, the same day, "we should change things when you
  // sense you get ambient details not so much descriptions of what is the room", gave the
  // chamber's four again, and the mother's room's four: "we're revising the patterns", "find
  // the pattern of what I'm doing and revise the text guiding here". The pattern, from his two
  // revised pages (design.md, Sense, has it in full):
  //   - four lines, sight, sound, smell, feel, each one short plain sentence, no full stop;
  //     at most a second short one ("people leave trails")
  //   - every sense has its line: where there is nothing it says so ("there is no smell"), and
  //     a silence has a quality ("the silence is heavy")
  //   - sight is the whole place in one stroke, "the {space} is ...": one quality ("plain"),
  //     or the colour it is cast in with a word for how that colour feels ("cast abysmal
  //     magenta"), the colour its page is. Never what is in it.
  //   - sound is what you hear and where it comes from: a thing in the room, by its name as
  //     you know it ("the cloaked woman / the mother"), or a side for what is next door
  //   - smell is what it is like, plainly ("one of an inhabited room")
  //   - feel is what the place does to your body: its air ("warm, thick, uncomfortable") or
  //     what you feel ("you are tingling all over"), the one line that may say "you"
  //   - a thing is never listed or described, only named as the source of what you sense
  //   - the clue is in the plain words of ease or unease (heavy, abysmal, uncomfortable,
  //     tingling), set side by side with commas
  // His slashes are the parts that change: {space} is room or passage, by the room's shape;
  // {who} is her name as you know it. Claude wrote none of these lines. A line that is still a
  // slot is left off the page, never shown. `was` is the first form's lines of what a room
  // holds, his, not used.
  sense: {
    space: { room: 'room', passage: 'passage' },
    // sight, where a room below has none of its own yet: his line for the room under the chamber
    rock: (space) => `the ${space} seems blasted out of rock. the walls and floor are uninteresting`,
    // what carries in from next door: a sound, with its side; smells, with none ("perhaps
    // it's not important which direction the smell is coming from , breeze is going to
    // determine that"); moving air, with its side
    rumble: (side) => `to the ${side} you hear an undulating rumble`,
    faint: 'there are other smells too, but they are faint',
    breeze: (side) => `a breeze comes from the ${side}`,
    // HIS: west, east. PLAIN: north, south.
    side: { n: 'north', e: 'east', s: 'south', w: 'west' },
    // what the cloaked woman gives off while she is in a room: the cast of her light, and her
    // whistle, with her name as you know it ("the cloaked woman / the mother", as he typed it)
    mother: {
      cast: (space) => `the ${space} is cast abysmal magenta`,
      whistle: (who) => `a high pitched whistle emanates from ${who}`,
      who: { unknown: 'the cloaked woman', known: 'the mother' },
    },
    // each room's own: its look, where it has one of its own; its silence, said when no sound
    // reaches you; its smell; its feel. HIS: the top chamber's four, the first room's smell
    // and feel ("the air is a fresh" is as he typed it), the mother's room's smell and feel.
    // [...]: the rest, his to write. `cave` is any other room below.
    room: {
      top: {
        sight: 'the chamber is plain',
        silence: 'the silence is heavy',
        smell: 'the smell is one of an inhabited room. people leave trails',
        feel: 'the air is warm, thick, uncomfortable',
      },
      first: {
        silence: '[the first room, no sound]',
        smell: 'the smell is sweet and alive',
        feel: 'the air is a fresh',
      },
      mother: {
        silence: '[her room, no sound]',
        smell: 'there is no smell',
        feel: 'you are tingling all over',
      },
      toad: { silence: '[the toad’s room, its sounds]', smell: '[the toad’s room, its smell]', feel: '[the toad’s room, its feel]' },
      cave: { silence: '[a room below, its sounds]', smell: '[a room below, its smell]', feel: '[a room below, its feel]' },
    },
    // HIS, not used since the page became ambient: the first form's lines of what a room holds
    // and how it is lit. {space} was chamber, room or passage; {list}, the names of the things
    // in sight, as "bed, closet, and chest"; {where}, corner or center.
    was: {
      lit: (space) => `the ${space} is well lit`,
      contains: (list) => `it contains a ${list}`,
      hole: 'there is a gaping hole in the floor large enough for you to fit through',
      grass: (where) => `a patch of grass grows in the ${where}`,
      where: { corner: 'corner', center: 'center' },
    },
  },

  // HIS. Inspecting the grass you stand in (esoteric), by its kind (November 20). The first
  // room's grass glows; the toad's room's is purple-green, with worms underneath. "gained"
  // comes with the first time only, and from then on you can dig for worms.
  inspect: {
    glowing: 'it looks like regular grass, except it is glowing',
    purple: {
      struggles: 'the ground struggles gently beneath your hand',
      gained: 'gained new ability: dig for worms',
      // [...]: the same ground with no worms left in it, dug out or eaten (December 2), his
      // to write.
      still: '[the ground, no worms in it]',
    },
  },

  // HIS (November 23). The toad's golden locket, which holds its key: "a locket that opens
  // when you inspect it". Inspecting it says its engraving, then the first time it opens and
  // you find the key; afterwards what it holds ("the locket contains a [whatever small object
  // you put into it]"), with a choice to take it, or that it is empty, with a choice to put
  // something in. Each sentence a paragraph.
  locket: {
    engraved: 'the locket is engraved with a half moon',
    opens: 'you open the locket and find a golden key',
    contains: (name) => `the locket contains a ${name}`,
    take: (name) => `take the ${name}`,
    empty: 'the locket is empty but you feel a cool energy bound within it',
    place: 'place item inside locket',
  },

  // What you can do with an item, on its page (esoteric). HIS: equip and throw, from "inspect
  // / equip / throw / do other things to the item"; inspect is TEXT.context.inspect.
  // PLAIN: unequip, the way back from equip; drop, putting it down where you stand; put on
  // and take off, for clothing (December 4: "clothing worn [or not]").
  item: {
    equip: 'equip', unequip: 'unequip', throw: 'throw', drop: 'drop',
    putOn: 'put on', takeOff: 'take off',
    // HIS words (December 3): "you can use the dagger or sword to cut off a piece of rope", on the
    // rope's page while you carry a dagger or the sword
    cut: 'cut off a piece of rope',
  },

  // HIS words (December 1): "jumping down holes can lead you to sprains or breaking bones
  // (afflictions)". Their names on the psyche, under hp: "sprain"; "broken bone" from his
  // "breaking bones". [...]: the lines when they happen and when they heal, his to write.
  // PLAIN, from his words (December 3): "your feet will just start to bleed and stuff without
  // them", walking with nothing on your feet. [...]: when they heal, his to write.
  affliction: {
    sprain: 'sprain',
    broken: 'broken bone',
    feet: 'bleeding feet',
    gotSprain: '[you sprain your ankle]',
    gotBroken: '[you break a bone]',
    gotFeet: 'your feet start to bleed',
    heals: (name) => `[your ${name} heals]`,
    healsFeet: '[your feet heal]',
  },

  // HIS. Memories, by what wakes them. Each line is a paragraph of the event, as he wrote
  // them (November 11): two. They were a sentence each from November 23 to December 2
  // ("we're going back to a more paragraph oriented style").
  memories: {
    worms: [
      'memory! you are standing amongst people wearing full bodied suits, all white. you are in a suit yourself. the figure next to you extends his hand, upon which rests a single, normal looking worm',
      '"we have programmed these worms to consume harmful substances that are in the ground, or just about any substance"',
    ],
    // HIS (December 3): the stained shirt's, from inspecting its stains. Two paragraphs: the
    // last line is on its own in his message.
    shirt: [
      'in darkness you struggle against someone who is your size. they are pushing you, into walls and through doors. somehow they cannot hurt you. you are in your house, you know. in the kitchen the faintest light reveals a rack of knives. should you put an end to such an inconvenience?',
      'yes, this was their shirt',
    ],
  },

  // PLAIN. Words on the option buttons.
  menu: {
    back: 'back',
    // HIS (December 4): ">return", "return brings you back to the game"; since later that day
    // on the options alone: "return is ONLY in when options menu is clicked / otherwise >back
    // is used"
    return: 'return',
    more: 'more',
    rest: 'rest',
    restart: 'restart',
    inHand: 'in hand', // beside an item in the inventory
    // HIS (December 1). Where a thing you carry is, beside its name in the inventory and under
    // it on its page, which the screen puts in brackets: "sneakers [wearing]" ("actually it
    // should be worn not wearing"), "[in holster]",
    // "[held]", "[in pocket]", "etc this applies to all items and clothing". In your hands,
    // whatever its size, is "in hand" (December 4: "items may be [in hand] or not , clothing
    // worn [or not]", "dagger [in hand, broken]"; it was "held"). PLAIN: "in pack", after his,
    // for a pack.
    at: { hand: 'in hand', worn: 'worn', pocket: 'in pocket', holster: 'in holster', pack: 'in pack' },
    nothing: 'nothing',
    lookDark: 'dark',
    lookPaper: 'paper',
    textBrightness: 'text brightness',
    // PLAIN. The size of all the text, on the options page ("an option to make ALL the text
    // smaller").
    textSize: 'text size',
    // PLAIN. The menu's setting for the whole screen, black round the game.
    fullScreen: 'full screen',
    leaveFullScreen: 'leave full screen',
    // PLAIN. The menu's setting for the lines round the buttons: none, or a step of grey.
    outlines: (n) => (n ? `outlines ${n}` : 'outlines off'),
    dig: 'dig for worms', // HIS
    imbue: 'imbue', // HIS
    // HIS (November 20): "you can eat the corpse take items". The esoteric corpse's menu.
    eat: 'eat',
    takeItems: 'take items',
    // HIS words (December 3): "you should have the option to put items back in a closet/ chest
    // as well as take them", on the chest's and the closet's pages, and the page it opens
    putBack: 'put items back',
    // HIS words (December 4): "this should say something like put which back", at the top of
    // that page, under the chest's or the closet's name, over what you carry
    putWhich: 'put which back',
    memory: '[memory]', //  a memory you have, under psy: his to name
    enchanted: '[enchanted]', // beside an enchanted item in the inventory: his to write
  },

  // Lines in the log. PLAIN unless marked. An action adds at most two wrapped lines
  // in total (see test/log.test.mjs).
  log: {
    // What you arrive in, by what the entrance stands in. HIS: grass, and dirt (November 20).
    descend: { grass: 'you descend and find yourself in low, soft grass', dirt: 'you descend, dirt' },
    // [...]: going back up the stairs (esoteric), his to write.
    ascend: '[you go back up]',
    // [...]. Beds (November 28), his to write: walking into one when you are not tired, and
    // sleeping in it when you are; and the line that says you have been awake long enough.
    notTired: '[you are not tired]',
    sleep: '[you sleep]',
    tired: '[you are tired]',
    // [...]. The rope (November 28), his to write: tied ({name} is what to), slunk down the
    // hole, untied and back in your hands, pulled up out of the hole, let go of, its end
    // taken up again, and pulled tight at its length.
    tied: (name) => `[you tie the rope to the ${name}]`,
    // [...]. Tied from the hole's page, or on the way down it, never saying to what (December
    // 3: "should not be specified what you tied it to"), his to write. The stand-in follows the
    // choice's words, his ("secure the rope and let it down").
    tiedAtHole: '[you secure the rope and let it down]',
    // [...]. A piece cut off the rope with a blade (December 3: "you can use the dagger or sword
    // to cut off a piece of rope"), his to write.
    cut: '[you cut off a piece of rope]',
    slink: '[you slink it down the hole]',
    untie: '[you untie the rope]',
    pullUp: '[you pull the rope up]',
    letGo: '[you let go of the rope]',
    holdRope: '[you take the end of the rope]',
    taut: '[the rope is pulled tight]',
    // [...]. Pushing and pulling (November 28), his to write; {name} is the thing.
    push: (name) => `[you push the ${name}]`,
    pull: (name) => `[you pull the ${name}]`,
    fallsDown: (name) => `[the ${name} falls down the hole]`,
    // [...]. A throw chosen, waiting for where (November 28), his to write.
    throwWhere: '[throw it where?]',
    // PLAIN, the stand-in for throwing with his "down the hole".
    throwsDown: (name) => `you throw the ${name} down the hole`,
    // [...]. Nowhere to carry it (December 1: "you can only carry one weapon at a time"), his
    // to write. And what you held put in the chest or closet in place of what you took.
    handsFull: '[your hands are full]',
    // [...]. Too little energy left to push or pull (December 3: "with effort"), his to write.
    spent: '[you are too worn out to move it]',
    putIn: (name, box) => `[you put the ${name} in the ${box}]`,
    // [...]. A thrown weapon worn a step (December 2: "thrown weapons and items don't gone,
    // just go to ruined or diminished"), his to write: its name, and the condition it is in
    // now, fair or poor; and a thing become broken, or clothing ruined (December 4: "items
    // become broken, clothes get ruined"): its name, and broken or ruined.
    wears: (name, how) => `[the ${name} is in ${how} condition]`,
    breaks: (name, how) => `[the ${name} is ${how}]`,
    // [...]. A lit torch burned to its end (December 3), his to write.
    torchOut: '[the torch burns out]',
    // PLAIN. Putting a thing down where you stand.
    drops: (name) => `you put down the ${name}`,
    // [...]: eating a corpse (esoteric), his to write.
    eat: '[you eat the corpse]',
    // said in place of the blow that kills you
    youDie: 'you die',
    youRest: 'you rest',
    restBetter: 'you feel better',
    restStopped: 'you stop resting',
    inHand: (name) => `${name}, in hand`,
    putAway: (name) => `${name}, put away`,
    // PLAIN, after those two: clothing put on, and taken off (December 4).
    putOn: (name) => `${name}, put on`,
    takeOff: (name) => `${name}, taken off`,
    // PLAIN. Throwing an item, and picking one up off the floor (esoteric).
    throws: (name) => `you throw the ${name}`,
    thrownHits: (name, n) => (n ? `the ${name} hits the toad for ${n} damage` : `the ${name} hits the toad`),
    pickUp: (name) => `you pick up the ${name}`,
    take: (name) => `you take the ${name}`,
    corpseEmpty: 'the corpse has nothing',
    // PLAIN, on the pattern of his line "you strike the goblin for x damage".
    // (The goblins are gone: "remove the goblins too".)
    youHitToad: (n) => `you strike the toad for ${n} damage`,
    youMissToad: 'you miss the toad',
    toadHits: (n) => `the toad strikes you for ${n} damage`,
    toadMisses: 'the toad misses you',
    toadDies: 'the toad dies',
    // [...]. The golden door, his to write.
    golddoorOpens: '[the golden door opens]',
    golddoorLocked: '[the golden door is locked]',
    // [...]. Digging, his to write.
    dig: '[you dig]',
    digFound: '[you find worms]',
    // [...]: digging where the ground has none left (December 2), his to write.
    digNothing: '[you find no worms]',
    digStopped: '[you stop digging]',
    // HIS: "you have a memory".
    memory: 'you have a memory',
    // [...]. Sounds from the bust's opening, his to write.
    sounds: '[sounds from the opening, DEE]',
    // [...]. The toad woken by noise, his to write.
    toadWakes: '[the toad wakes]',
    // HIS. Sensing when there is nothing new to find: "it should always say you sense nothing new".
    senseNothing: 'you sense nothing new',
  },
};

// True for a string that is wholly an empty slot, like '[sword]'.
export function isSlot(text) {
  return typeof text === 'string' && /^\[[^\]]*\]$/.test(text);
}
