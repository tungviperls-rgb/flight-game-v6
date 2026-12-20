# flight-game-v6

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/tungviperls-rgb/flight-game-v6/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/tungviperls-rgb/flight-game-v6/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Sable Fjord Run** — a dusk seaplane flight game. Thread eight glowing rings
over a snow-walled fjord in a red-and-cream floatplane, duck under the
suspension-bridge cables, sweep past the lighthouse, then bring her home to
runway 36 beside the painted cabins. Entered in
[make.fun's "Make the best flight game" bounty](https://make.fun/bounty/best-flight-game-20261219-1200).

![Chase view threading the fjord toward ring 2](screenshots/01-chase-fjord-ring.png)
![Cockpit view lining up on the bridge ring](screenshots/02-cockpit-bridge.png)
![Final approach to runway 36](screenshots/03-runway-final.png)
![Banked turn over the snow walls](screenshots/04-snow-walls-bank.png)

## Run it

```sh
python3 -m http.server 8000
# then open http://localhost:8000/
```

Any static host works — there is no build step, no dependency and no network
call. (Opening `index.html` via `file://` also works in most browsers.)

## How to fly

| Input | Action |
| --- | --- |
| ↑ / W, ↓ / S | climb / descend |
| ← → / A D | bank and turn |
| Shift / Ctrl | throttle up / down |
| Mouse drag | steer (pull down to climb, like a stick) |
| Mouse wheel | throttle |
| Space | brake |
| C | chase / cockpit camera |
| H | help overlay |
| P | pause |
| R | restart |

Score comes from the rings (250 each, plus up to 150 for threading the
centre) and from the landing: centreline, gentleness and approach speed are
all graded, from "Bumpy but home" to "Silk-smooth". Stall her, slam her in,
land across the strip or ditch in the fjord and the run ends.

## What's in the world

- A heightfield fjord at dusk: snow peaks, pine slopes, a mid-fjord island,
  sunset glitter on the channel, stars coming out overhead.
- A suspension bridge with sagging cables, a rotating lighthouse beam, a
  blinking radio tower, sailboats, channel buoys and 26 painted cabins with
  lit windows beside the strip.
- Runway 36 with threshold keys, centreline dashes, edge lights and a
  flapping windsock.
- Two cameras: a detailed chase view (floats, nav lights, canopy reflections,
  ground shadow) and a cockpit with working airspeed, altimeter, heading,
  VSI and attitude gauges, a stall lamp and a spinning prop blur.
- Full HUD: compass tape, ALT/SPD tapes, VSI, throttle bar, next-ring
  guidance diamond and a live minimap of the fjord course.

## Layout

- `index.html` — page shell; loads `game/main.js`.
- `main.ts` — typed entry point documenting the public shapes.
- `game/world.js` — terrain heightfield, scatter, rings, runway (pure, testable).
- `game/flight.js` — flight model, ring scoring, landing judgement (pure).
- `game/render.js` — the whole scene + HUD through a tiny 2D command
  interface, so the browser canvas and the screenshot rasterizer paint the
  exact same frames.
- `game/main.js` — canvas adapter, keyboard/mouse input, game loop.
- `tools/flight.test.mjs` — logic tests: `node --test tools/flight.test.mjs`
- `tools/make-shots.mjs` + `tools/rasterize.py` — regenerate the screenshots
  from the real renderer: `node tools/make-shots.mjs && python3 tools/rasterize.py`
- `screenshots/` + `shots.json` — the four 1280×720 captures above.
- `vendor/` — intentionally empty; zero third-party code.

## Licence

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
