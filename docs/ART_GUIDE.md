# Starburn art guide

Every picture in the game has a built-in drawing. To replace one, draw it in Aseprite, save it in
`art-src/` under the slot name below, and run `npm run art`. The game picks up any slot that has a file
and keeps the built-in drawing for the rest, so you can replace things one at a time.

Art is part of the build; players can't change it from the game.

## Scale

The world is drawn on a low-res canvas, then scaled up with crisp pixels. How many low-res pixels a
game unit gets depends on the zoom the player picks: 0.4, 0.5 (default), 0.6 or 0.75.
**Draw ships on a 24 × 24 canvas** (16–20 px of actual ship). The game treats the canvas as one ship
and scales it to the zoom, so in flight a ship is about 10–18 px across, and 48 px in the hangar
preview. Keep shapes bold and high-contrast so they survive being shrunk; Aseprite's 50% zoom is a
good preview of the default view. A bigger canvas (say 48 × 48) also works and is scaled the same way.
Aliens are drawn to fit their size (their width is scaled to the alien's diameter), so any canvas works;
24 × 24 for small ones and 48 × 48 for big ones is a good start.

## Ships: `ship-<hull>.aseprite`

Slots: `ship-dart`, `ship-arrow`, `ship-wing`, `ship-saucer`, `ship-talon`, `ship-manta`, `ship-crescent`, `ship-hornet`.

- Draw the ship **pointing right**, centred on the canvas. The game rotates it (48 directions).
- Paint in **key colours** so players' colour choices work:
  - **red** shades (red is the strongest channel) become the **hull colour**,
  - **green** shades become the **trim colour**,
  - **blue** shades become the **engine glow colour**,
  - anything grey, black or white stays as drawn (cockpit glass, outlines, highlights).
  Brightness carries over, so dark red becomes a dark version of the player's hull colour.
- Thruster flames are drawn by the game from the jet points in `client/src/ships.js` (`HULL_SHAPES`);
  if your tail is somewhere else, move those points to match.

New hull shapes are added in `shared/constants.js` (`HULLS`) plus a shape in `HULL_SHAPES`.

## Aliens: `<type>.aseprite`

Slots: `drone`, `mite`, `scav`, `spitter`, `jelly`, `lancer`, `hulk`, `brood`, `swarmer`, `hivelord`,
`wraith`, `watcher`. Draw them **facing right**; the game turns them toward where they're going.

Tags (all optional): `idle` loops; `windup` plays while it's about to lunge, shoot or dash.
The game flashes them white when hit.

## Obstacles: `obs-<kind>.aseprite`

Slots: `obs-rock`, `obs-crate`, `obs-buoy`, `obs-crystal`, `obs-well`, `obs-wreck`, `obs-polyp`,
`obs-spore`, `obs-eye`, `obs-shard`. One frame is picked per obstacle (several frames = variety),
scaled to the obstacle's size. The eye's pupil, the well's ripples and rifts are drawn live.

## Shots, pick-ups and effects

| Slot | What |
|---|---|
| `proj-blaster`, `proj-scatter`, `proj-rail`, `proj-plasma`, `proj-spit` | Shots, pointing right; frames loop |
| `pu-overdrive`, `pu-twin`, `pu-seeker`, `pu-overcharge`, `pu-reflector`, `pu-nanites` | Power-up pods |
| `item-gun` | A gun module floating free |
| `fx-blast`, `fx-ring`, `fx-sparks`, `fx-zap`, `fx-warp`, `fx-deflect`, `fx-shieldpop`, `fx-puff` | One-shot effects; frames play once over the effect's life |

Ring walls (metal, bounce field, arc fence, membrane, warp seam) are drawn in code in
`client/src/main.js` (`wallArc`), because they're arcs thousands of units long.

## Exporting

`npm run art` exports every file in `art-src/`; `npm run art ship` only the ones with "ship" in the name.
If Aseprite isn't found, put its full path in a file named `.aseprite-path` at the repo root.
