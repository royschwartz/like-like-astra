# LIKE LIKE · Astra

A hand-built dungeon for a phone. You wake beside a bed with empty hands. Twelve levels below it, a computer waits behind a door with three crown slots. Each crown belongs to a living lord.

[Play Astra](https://royschwartz.github.io/like-like-astra/)

Tap to move or interact. Hold a square to observe it. Tap your own sign for inventory, the stat row for attributes, the star for abilities, or the three dots for settings and restart. Arrow keys move, Enter chooses, and Escape goes back. Your browser keeps your run on this device.

Walk onto a loose item to pick it up. Tap the chest or closet to take something or put it back. Carry the rope down a hole to keep it with you, or secure it above if you want to climb back. Sense gives you clues about nearby passages.

<details>
<summary>Finding level two</summary>

From soft grass on level one, follow the east passage beside the wall lantern. The brown ring in the lantern room leads down to the workshop. Jump, or climb with a rope.

</details>

The rooms, routes, creatures, and supplies start in the same places each game. The water, air, animals, and lords change as you play. A level you leave keeps its state. A lord can visit another level and retreat to its temple.

The eleven lord signs are cut from the original one-bit sheet in reading order. The signs span the squares a lord occupies. Water uses the original one-bit mesh. Other objects use the inherited drawings or characters from Crooked Hand.

## Run locally

From this directory, run `python3 -m http.server 5173` and open `http://localhost:5173/`. Append `?seed=42` for a fresh run with repeatable simulation rolls. An explicit seed runs separately from the browser's saved game.

Run `node --test test/*.test.mjs` for the simulation and interface tests. For the phone playtests, run `npm ci`, `npx playwright install chromium webkit`, and `npm test` from `test/browser/`.

The authored rooms and routes are in [world-levels.js](astra/world-levels.js), the animal placements in [life-population.js](astra/life-population.js), and the supplies in [resources-deal.js](astra/resources-deal.js).

Astra grew from commit `dfded01` of [LIKE LIKE](https://github.com/royschwartz/like-like). The two games have their own repositories and Pages sites. The original esoteric drawings, type, opening and phone controls are shared history.
