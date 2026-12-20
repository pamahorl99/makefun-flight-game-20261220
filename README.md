# Aurora Post — Night Mail over the Fjords

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![make.fun rank](https://make.fun/badge/best-flight-game-20261220-1200/pamahorl99/makefun-flight-game-20261220/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![make.fun reward](https://make.fun/badge/best-flight-game-20261220-1200/pamahorl99/makefun-flight-game-20261220/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

Fly the night mail over a moonlit fjord. Thread the glowing aurora rings
from village to village, mind your fuel, your hull and the stall, then put
the little red-and-cream mail plane down on the ice strip. Three sorties:
**Fjord Mail**, **Aurora Slalom** and the gusty, low-cloud **Storm Post**.

![Aurora Post cover](screenshots/1-cover.jpg)

## How to play

Open `game/index.html` in a desktop browser — or run `node serve.ts` and
visit http://localhost:8080. No build step, no network, no downloads:
every sound is synthesised with WebAudio and all art is drawn in code.

Pick a sortie with **1 / 2 / 3** or a click. Each ring you thread scores
points (more for dead centre and for a streak); a missed ring costs the
streak but never ends the flight. After the last ring, follow the chart to
the lit ice strip and land gently, aligned and slow — flaps help. Score
rewards rings, a soft touchdown, fuel left in the tank and beating par.

## Controls

| Input | Action |
| --- | --- |
| W / S or ↑ / ↓ | Climb / descend |
| A / D or ← / → | Bank left / right |
| Mouse move | Steer (offset from centre) |
| Shift / Ctrl, mouse wheel | Throttle up / down |
| F | Flaps |
| V | Cockpit / chase view |
| P or Esc | Pause |
| R | Restart sortie |
| M | Mute |

The HUD shows a compass tape with heading, speed and altitude tapes,
vertical speed, throttle / fuel / hull bars and a fjord chart with the
rings, villages and runway. Watch the stall: below about 52 knots the
wings stop holding you up unless the flaps are down.

## Layout

- `game/` — the static game: `index.html` plus ES modules in `game/src/`
  (`world.js` the fjord and missions, `flight.js` the flight model,
  `render.js` sky, terrain, plane and instruments, `audio.js` synthesised
  sound, `main.js` loop, input and screens).
- `screenshots/` — four renders of the game itself (`?shot=cover`,
  `?shot=cockpit`, `?shot=landing`, `?shot=title` presets in `main.js`).
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `serve.ts` — tiny local static server for playing in a browser.

MIT licensed — see `LICENSE`.
