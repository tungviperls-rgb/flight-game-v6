// Render the four README screenshots from the real game renderer.
// Step 1 (this file): record draw commands for four staged flight states.
// Step 2: python3 tools/rasterize.py turns the commands into PNGs.
// Usage: node tools/make-shots.mjs && python3 tools/rasterize.py

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { newFlight } from "../game/flight.js";
import { drawScene } from "../game/render.js";
import { RINGS, channelCenter } from "../game/world.js";

const here = dirname(fileURLToPath(import.meta.url));
const W = 1280, H = 720;

function recorder(commands) {
  const push = (op) => (...args) => commands.push([op, ...args]);
  return {
    sky: push("sky"), poly: push("poly"), circle: push("circle"),
    ellipse: push("ellipse"), ring: push("ring"), line: push("line"),
    rect: push("rect"), text: push("text"),
  };
}

function staged(patch) {
  const f = newFlight();
  Object.assign(f, patch);
  if (patch.pos) f.pos = { ...patch.pos };
  return f;
}
const headingTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

const shots = [];

// 1 — Chase view threading the fjord toward ring 2 at dusk.
{
  const pos = { x: channelCenter(-1500), y: 172, z: -1520 };
  shots.push({
    file: "01-chase-fjord-ring.png",
    view: {
      flight: staged({
        pos, heading: headingTo(pos, RINGS[1]), pitch: 0.05, roll: 0.22,
        speed: 63, throttle: 0.74, vy: 3.1, ringIndex: 1, ringsHit: 1,
        score: 398, time: 47, message: "Ring 1/8  +398", messageT: 3,
      }),
      camera: "chase", time: 12.4, started: true, showHelp: false,
    },
  });
}

// 2 — Cockpit view lining up on the bridge ring, lighthouse to starboard.
{
  const pos = { x: channelCenter(360) - 30, y: 142, z: 350 };
  shots.push({
    file: "02-cockpit-bridge.png",
    view: {
      flight: staged({
        pos, heading: headingTo(pos, RINGS[4]), pitch: -0.03, roll: -0.14,
        speed: 58, throttle: 0.66, vy: -1.7, ringIndex: 4, ringsHit: 4,
        score: 1642, time: 132, message: "Ring 4/8  +412", messageT: 3,
      }),
      camera: "cockpit", time: 31.7, started: true, showHelp: false,
    },
  });
}

// 3 — Final approach to runway 36, course complete.
{
  shots.push({
    file: "03-runway-final.png",
    view: {
      flight: staged({
        pos: { x: 624, y: 66, z: -2405 }, heading: 0.03, pitch: -0.06, roll: 0.06,
        speed: 46, throttle: 0.3, vy: -3.2, ringIndex: 7, ringsHit: 7,
        score: 2748, time: 244, message: "Final ring, then runway 36 straight ahead.", messageT: 3,
      }),
      camera: "chase", time: 55.2, started: true, showHelp: false,
    },
  });
}

// 4 — Banked turn high over the snow walls toward the last fjord ring.
{
  const pos = { x: -180, y: 335, z: 1240 };
  shots.push({
    file: "04-snow-walls-bank.png",
    view: {
      flight: staged({
        pos, heading: headingTo(pos, RINGS[6]) - 0.28, pitch: 0.1, roll: -0.58,
        speed: 71, throttle: 0.82, vy: 6.4, ringIndex: 6, ringsHit: 6,
        score: 2387, time: 198, message: "Ring 6/8  +401", messageT: 3,
      }),
      camera: "chase", time: 78.9, started: true, showHelp: false,
    },
  });
}

const out = shots.map(({ file, view }) => {
  const commands = [];
  drawScene(recorder(commands), { ...view, width: W, height: H });
  return { file, width: W, height: H, commands };
});

const dest = join(here, "shots-commands.json");
writeFileSync(dest, JSON.stringify(out));
console.log(`recorded ${out.length} scenes -> ${dest} (${out.map((s) => s.commands.length).join(", ")} commands)`);
