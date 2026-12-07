# LIKE LIKE · Astra

A hand-built dungeon for a phone. You wake beside a bed with empty hands. Twelve levels below it, a computer waits behind a door with three crown slots. Each crown belongs to a living lord.

[Play Astra](https://royschwartz.github.io/like-like-astra/)

Tap to move or interact. Hold a square to observe it. Tap your own sign for inventory, the stat row for attributes, the star for abilities, or the three dots for settings and restart. On a keyboard, the arrow keys move. Tab to your sign and press Enter or Space to open inventory. Enter chooses and Escape goes back. Your browser keeps your run on this device.

Walk onto a loose item to pick it up. Tap the chest or closet to take something or put it back. Carry the rope down a hole to keep it with you, or secure it above if you want to climb back. Below the bedroom, put a dagger or torch away before climbing a rope. If your hands are full, you can still jump down an open shaft. Sense gives you clues about nearby passages.

Jumping can wear your pants or shoes. A blow can wear anything you have on. If a pocket, holster or pack is ruined, its contents move to another available slot or fall at your feet. You can check a garment’s condition in your inventory.

Pants and boots protect your legs in thorns. Beside a thicket, sleeves guard your arms. The spare pants in the lantern room are thick cloth and wear more slowly there. With a blade in hand, choose “cut thorns” from the star to clear a nearby square. A dagger takes six turns. A machete or sickle takes two. The cut patch grows back after a day on that level.

A jump can also break carried glass or cost a battery one charge. A safe rope descent keeps fragile supplies intact.

A large item slips from your hand when you swim. You can take a floating item from the bank. For something that sank, swim onto its square and choose “dive for” from the star.

<details>
<summary>Finding level two</summary>

From soft grass on level one, tap the east passage beside the wall lantern. If you cut your bare feet and stop, tap the passage again to keep walking. The brown ring in the lantern room leads down to the workshop. Jump, or climb with a rope.

</details>

The rooms, routes, creatures, and supplies start in the same places each game. The water, air, animals, and lords change as you play. A level you leave keeps its state. A lord can visit another level and retreat to its temple.

Inspect the roots on the damp banks of the first level to find snails. On level two, you can fish the stream with a line or search the roots under the hanged tree. Animals feed from the same patches you gather. A picked patch takes time on its own floor to grow again.

The eleven lord signs are cut from the original one-bit sheet in reading order. The signs span the squares a lord occupies. Water uses the original one-bit mesh. Other objects use the inherited drawings or characters from Crooked Hand.

## Run locally

From this directory, run `python3 -m http.server 5173` and open `http://localhost:5173/`. Append `?seed=42` for a fresh run with repeatable simulation rolls. An explicit seed runs separately from the browser's saved game.

Run `node --test test/*.test.mjs` for the simulation and interface tests. For the phone playtests, run `npm ci`, `npx playwright install chromium webkit`, and `npm test` from `test/browser/`.

The authored rooms and routes are in [world-levels.js](astra/world-levels.js), the animal placements in [life-population.js](astra/life-population.js), and the supplies in [resources-deal.js](astra/resources-deal.js).

Astra grew from commit `dfded01` of [LIKE LIKE](https://github.com/royschwartz/like-like). The two games have their own repositories and Pages sites. The original esoteric drawings, type, opening and phone controls are shared history.

## Preview the Pages release

GitHub Pages serves the game built from `main`. To preview the same artifact from a local checkout, use Node, Git and tar. The output directory must be empty, and the checkout must contain commit `9052631`.

```sh
site_dir=$(mktemp -d)
node tools/package-pages.mjs "$site_dir"
python3 -m http.server 5173 --directory "$site_dir"
```

Open `http://localhost:5173/`. The current game loads from `releases/<sha256>/`. The site keeps the previous distinct runtime at its own `releases/<sha256>/` and V9 at its original URLs so a player can recover missing assets during an interrupted upgrade. Edit `astra/`, `src/`, `esoteric/`, `style.css` and `index.html` in the checkout. The packager generates the deployment files.
