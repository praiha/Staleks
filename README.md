# Staleks

A modern HTML5 Canvas and Web Audio tribute to the classic 1986 Atari ST turn-based strategy game **Daleks** (Bloom County Software / Brian McClendon), featuring three playable modes.

**Play Online:** https://praiha.github.io/Staleks/

## Game Modes

Each mode tracks its own separate Top-5 high score leaderboard:

- **Classic ST (Default / Recommended):** Pure 1986 Atari ST rules with random Dalek scatter and unlimited risky random Teleport.
- **Deterministic:** Reproducible wave formations for fair practice, otherwise following classic 1986 rules (no pillars, unlimited risky random Teleport).
- **Tactical:** Reproducible wave formations, **2–4 Arena Pillars** for deterministic kiting/blocking, and **Targeted Blink** (`T` — click any highlighted safe tile within 6 spaces; starts with 1 charge, and every 3+ Dalek multi-crash awards +1 charge up to 3).

## How to Play

Open `index.html` directly in any modern browser (no build step or server required) or serve the `staleks/` directory over HTTP.

- **Goal:** Survive each wave by destroying all Daleks on the 28×18 grid.
- **Simultaneous Pursuit:** Whenever you move, wait, use the Sonic Screwdriver, or blink/teleport, every living Dalek takes one step straight toward your position (horizontal, vertical, or diagonal).
- **Destroying Daleks:** Lure two or more Daleks onto the same tile so they collide and form a smoldering **Scrap Heap** (+10 pts each), or lure Daleks into an existing scrap heap or Arena Pillar (+10 pts).
- **Sonic Screwdriver (`S`):** Vaporizes all Daleks adjacent to you (leaves no scrap heap). 1 charge per wave; +25 bonus points if unused when clearing a wave.
- **Targeted Blink / Teleport (`T`):** In Tactical mode, click a highlighted safe tile to blink there. In Deterministic or Classic mode, jumps to a random unoccupied tile before Daleks step.
- **Last Stand (`L`):** Stand completely still until the wave is cleared or you are caught. Earns **2× points** (+20 pts per Dalek destroyed).
- **Safe Guard:** Highlights lethal adjacent tiles and blocks accidental fatal moves (toggleable in the top bar).
- **Display Themes:** Switch between **Neo-ST** (dark cyber-retro with subtle scanlines) and **SM124 Mono** (crisp Atari ST high-res monochrome GEM window tribute).

## Controls

| Action | Keys / Input |
| --- | --- |
| Move (8 directions) | Mouse/Touch click toward direction, Numpad `1–9`, Arrow keys, or Vi-keys (`H J K Y U B N`) |
| Wait 1 turn | `5`, `.`, `Space`, or click your own tile |
| Sonic Screwdriver | `S` |
| Targeted Blink / Teleport | `T` (then click a highlighted tile in Tactical mode; `Esc` cancels) |
| Last Stand | `L` |
| Help / Rules | `?` |
