# Starburn

A pixel-art space crawl. You fly a small ship out from Haven Dock through six concentric rings, each
stranger than the last, shooting aliens, laying mines and bouncing off walls that fight back. Every
two hours the rings collapse and everything resets except your skills.

It's the same core as Ashring (rings 50 → 100, skills that rise as you use them, boons, minibosses,
rival pilots, a wipe timer and an arcade leaderboard), rebuilt around a ship with thrusters and momentum.
Single player for now; the server half of online play is here and switched off.

- **Rules:** [docs/GAME_RULES.md](docs/GAME_RULES.md)
- **Art:** [docs/ART_GUIDE.md](docs/ART_GUIDE.md)

## Run it

```
npm install
npm run dev:client      # http://localhost:5173
npm test
npm run build           # client/dist
```

Node 20 or later. Add `?debug` to the URL to get `window.__sb` in the console (the sim and game state).

## Layout

| Folder | What's there |
|---|---|
| `shared/` | The rules, used by both the browser and the server. `constants.js` (rings, surfaces, skills, guns, aliens, boons), `geo.js` (ring walls, gates, obstacles, collisions), `sim.js` (the simulation), `scores.js` (points and the leaderboard) |
| `client/` | The browser game (Vite). `src/main.js` draws and runs Solo, `src/ships.js` builds ship sprites from a look, `src/input.js` is keyboard, mouse and controller with rebinding, `src/art.js` loads Aseprite art |
| `server/` | Colyseus game server running `shared/sim.js` for online rooms (not used by the browser yet) |
| `worker/` | Cloudflare Worker that serves the built client and a small status API |
| `art-src/` | Your Aseprite files; `npm run art` exports them to `client/art/` |

## Controls

Mouse aims. Hold right-click to burn toward the pointer, or steer with WASD. Left-click fires, Space
brakes, Shift is the afterburner, F braces shields (tap it just before a hit to deflect), E lays a
mine, G fits a gun you're floating over, I pilot sheet, Tab leaderboard, M map, Esc menu.
A controller works too: left stick thrusts, right stick aims, RT fires, LT shields. Everything can be
rebound under Controls.

## Deploying

The client deploys like Ashring: `npm run build`, then Cloudflare Workers with `wrangler.jsonc`
(worker name `starburn`). The server's Fly app is named `starburn` in `fly.toml`; its deploy workflow
runs only when started by hand. Neither Cloudflare KV nor the status push is set up yet; the comments
in `wrangler.jsonc` and `fly.toml` say where they go when online play is switched on
(`client/src/config.js`).
