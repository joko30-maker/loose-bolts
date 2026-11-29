[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![Rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/joko30-maker/loose-bolts/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard)
[![Reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/joko30-maker/loose-bolts/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

# 🔩 LOOSE BOLTS

**LOOSE BOLTS** is a 2D physics sandbox workshop that runs entirely in the browser. It is an original game built on a hand-written rigid-body engine in vanilla JavaScript — no physics library, no game framework. You get a workbench, a pile of parts, and gravity; what you build (and how spectacularly it falls apart) is up to you.

## What's in the workshop

**Parts** — Boxes, planks, balls, wheels, and wedges. Pick a part, then click to drop it into the world; drag a box or plank before releasing to stretch it to the size you want, and use the part-size slider for finer control.

**Materials** — Every part is made of something, and it matters:

- **Wood** — the all-rounder: medium weight, medium grip.
- **Steel** — heavy and strong; great for wrecking, hard to budge.
- **Rubber** — light and bouncy; builds that refuse to sit still.
- **Ice** — slippery and low-friction; everything slides.

**Connectors** — Click two parts to join them:

- **Springs** stretch and bounce back.
- **Ropes** hold parts together up to a fixed length, then go slack.
- **Axles** pin a wheel (or any part) to another body so it can spin — tick *Motor on new axles* and the axle drives itself, which is how you build working cars.

**Tools** — A grab hand for dragging parts around mid-simulation, a delete tool, and a bomb for when a build has it coming. A gravity slider lets you dial gravity from zero-G floating all the way up to crushing. Pause and single-step buttons let you freeze time and advance the simulation one tick at a time, and Clear sweeps the bench clean.

## Scenes and challenges

One click loads a ready-made setup:

- **Tower** — a tall stack begging to be toppled.
- **Bridge** — span the gap and see if your structure holds.
- **Car & Ramp** — a motorised car, a ramp, and physics.
- **Domino Run** — a line of dominoes waiting for one small push.
- **Castle & Ball** — a castle and the wrecking ball parked next to it.

For players who want a goal, the **Golden Crate Challenge** hides heavy golden crates on the field: knock every one of them down. The HUD keeps score as you play — it counts your parts, tracks how many golden crates are down, and watches the flag zone for the tower-height record, so your tallest standing tower is remembered even after it falls.

## Controls

| Action | How |
| --- | --- |
| Choose a part / material / tool | Click its button in the left toolbar |
| Place a part | Click on the stage |
| Size a box or plank | Drag while placing |
| Rotate the ghost part | Press **R** or use the mouse wheel |
| Connect two parts | Pick Spring, Rope, or Axle, then click the two parts |
| Drag a part around | Grab tool, then drag |
| Remove a part | Delete tool, then click the part |
| Detonate | Bomb tool, then click |
| Pause / resume | **Space** or the Pause button |
| Advance one tick | Step button (while paused) |
| Clear the bench | Clear button |

## How to play

No build step and no server: just open `game/index.html` in a desktop browser and start building. Everything — engine, rendering, scenes — is plain JavaScript and CSS in the `game/` folder.

## About this repository

This repo is the make.fun hand-in for the bounty above. The `main.ts` program at the root is the submission entry point: when run, it copies `game/` and `screenshots/` into the output directory and writes a `dossier.json` describing the entry. The `screenshots/` folder holds the preview images of the game in action.
