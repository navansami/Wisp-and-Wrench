# RUSTWAKE

*The city fell to the Overseer. Every machine obeys — except one.*

A mobile-first 3D open-world survival shooter for the web, built with **Three.js + TypeScript + Vite**.
You are Unit 7, a small maintenance robot in a smog-choked megacity. Scavenge scrap and power cells,
fight the Overseer's drones, rogue units and Enforcers, reactivate five relay towers in any order,
then breach the Spire.

## Run
```
cd web
npm install
npm run dev        # http://localhost:5173 (also on your LAN for phone testing)
npm run build
```
Deploy: `bash tools/deploy_web.sh` (Vercel project `wisp-and-wrench`).

## Controls
- **Touch:** left thumb moves (push far to sprint) · right thumb looks · FIRE auto-aims · PUNCH · DASH · JUMP · USE
- **Desktop:** WASD · mouse look · click fire · Q punch · Shift dash · Space jump · E use · Esc pause

## Code map (`web/src`)
- `game.ts` — loop, renderer & adaptive quality, camera, spawning, objectives, save
- `city.ts` — procedural megacity (merged geometry, canvas textures, colliders, minimap)
- `player.ts`, `enemies.ts` — Unit 7 and the Overseer's forces
- `collision.ts` — spatial-hash box collision and raycasts
- `fx.ts` — particles, projectiles, flash lights, ash
- `world.ts` — sky, relay towers, safehouses, loot
- `input.ts`, `hud.ts`, `screens.ts`, `audio.ts` — controls, HUD, menus, procedural audio

Models: see `web/public/models/CREDITS.md` (CC0 robot by Tomás Laulhé; Kenney Starter Kit FPS, MIT).
