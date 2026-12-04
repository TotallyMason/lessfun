# New Vespera 3D - GTA VI Prototype

A Babylon.js + Rapier 3D prototype for a GTA VI-style open world game.

## Tech Stack
- **Engine**: Babylon.js (3D graphics)
- **Physics**: Rapier 3D (rigid body physics)
- **Deployment**: GitHub Pages

## Features (v27.2.164-3D)
- ✅ 4-lane roads (200px wide)
- ✅ 50% NPC survival with chase/punch/steal mechanics
- ✅ Super car class (2x speed, sports car - $15 surcharge)
- ✅ Fixed spinning at turns (reduced turn sensitivity at high speed)
- ✅ Phone UI with Uber app integration
- ✅ Taxi system with multiple vehicle classes
- ✅ No 45fps cap (uses browser refresh rate)

## Controls
- **W / Arrow Up**: Accelerate
- **S / Arrow Down**: Brake/Reverse
- **A / Arrow Left**: Turn Left
- **D / Arrow Right**: Turn Right
- **P**: Toggle Phone UI
- **B**: Spawn NPC Car

## Uber Classes
| Class | Price | Speed | Description |
|-------|-------|-------|-------------|
| Standard | $1 | 1x | Basic taxi |
| Van | $4 | 0.82x | 6 seats |
| Super | $15 | 2x | Sports car |

## Running

Open `index.html` in a modern browser. No build step required.

## Parallel with LessFun Game

This is a new experimental 3D version. The original 2D LessFun game remains available at:
https://totallymason.github.io/lessfun/

Both versions share:
- Same city design (4-lane roads, 200px wider)
- Same taxi system mechanics
- Same Uber class system (Super replaces Heli)
- Same physics fixes (spin prevention)