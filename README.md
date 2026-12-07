# HELLFIRE — 3D Offline 1v1 Arcade Fighting Game

A 60 FPS browser-based 3D offline 1v1 fighting game built with **Vite + TypeScript + Three.js**, featuring deterministic Tekken 3-inspired mechanics, an Obsidian Black (`#09090B`) / Dark Blood Red (`#8B0000` / `#DC143C`) / Dark Purple (`#5B0A91` / `#8A2BE2`) palette, data-driven JSON fighters & stages, and a multi-layered Web Audio foley synthesizer.

## Features
- **Fixed 60 FPS Deterministic Simulation:** Custom 3D fighter state machine, 10-frame rolling input buffer, limb-attached hitbox/hurtbox resolution, hitstop, air juggles, and wall-splats.
- **Tekken 3 Controls & Mechanics:** 4-button limbs (`1, 2, 3, 4`) + dedicated **Special** button, Neutral Guard + Back / Down-Back guard, 3D circular sidestepping, forward/back dashes, combo strings (`1,1,2`, `1,2,3`, `1,2,3,4`), `d/f+2` launchers, `d+4` sweeps, and `1+3` / `2+4` throws.
- **Roster:** Hulk (*Hulk Smash*), Ghost Rider (*Penance Chain*), Dr. Doom (*Latverian Rift*), Spider-Man (*Airstrike Lock-On*), Azazel, and Malakor.
- **Stages:** Underground Cage Arena, Brimstone Sanctum, and Abyssal Catacomb.
- **Controls:**
  - **P1:** `W/A/S/D` move & 3D sidestep (`Q/E` sidestep) | `U / I / J / K` limbs | `O` / `Space` Special
  - **P2:** `Arrow Keys` move & 3D sidestep (`Numpad 7/9` sidestep) | `Numpad 4 / 5 / 1 / 2` limbs | `Numpad 0` / `Enter` Special
  - **Debug:** `F1` toggles 3D hitbox/hurtbox wireframes, live frame data, and P2 Training Dummy modes.

## Run Locally
```bash
npm install
npm run dev
```
