// Sable Fjord Run — world definition: terrain, scatter, rings, runway.
// Pure data + math, no DOM, so it can be unit-tested under Node.

export const WORLD = {
  name: "Sable Fjord",
  waterLevel: 0,
  // Runway sits on a flattened shelf on the east shore, heading north (000).
  runway: { x: 640, z: -1500, length: 760, width: 48, heading: 0, elev: 7 },
  start: { x: -60, y: 185, z: -2350, heading: 0.06, speed: 64 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Centre line of the fjord channel at a given z. */
export function channelCenter(z) {
  return 340 * Math.sin(z * 0.00042) + 120 * Math.sin(z * 0.0011 + 1.7);
}

/** Deterministic pseudo-noise from layered sines (stable across runs). */
function ridge(x, z) {
  return (
    Math.sin(x * 0.0041 + z * 0.0017) * 0.45 +
    Math.sin(z * 0.0053 - x * 0.0022 + 2.1) * 0.35 +
    Math.sin((x + z) * 0.0091 + 0.6) * 0.2
  );
}

/** Terrain height in metres at world (x, z). Water is y = 0. */
export function terrainHeight(x, z) {
  const d = Math.abs(x - channelCenter(z));
  // Fjord walls rise steeply away from the channel.
  const wall = Math.pow(clamp((d - 430) / 950, 0, 1.6), 1.55) * 560;
  const rough = (ridge(x, z) * 0.5 + 0.5) * clamp((d - 380) / 700, 0, 1) * 190;
  // A snow island mid-fjord and a headland near the lighthouse.
  const island = 95 * Math.exp(-(((x + 260) / 240) ** 2 + ((z - 350) / 330) ** 2));
  const headland = 70 * Math.exp(-(((x - 560) / 260) ** 2 + ((z - 1150) / 300) ** 2));
  let h = wall + rough + island + headland - 14;
  // Flatten a shelf for the runway and its village.
  const r = WORLD.runway;
  const rd = Math.hypot((x - r.x) / 400, (z - r.z) / 720);
  h = h * smooth(0.55, 1.15, rd) + r.elev * (1 - smooth(0.55, 1.15, rd));
  return h;
}

export function groundHeight(x, z) {
  return Math.max(WORLD.waterLevel, terrainHeight(x, z));
}

/** Colour ramp for a terrain quad by height and slope. Returns [r,g,b]. */
export function terrainColor(h, slope) {
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * clamp(t, 0, 1)));
  const sand = [196, 170, 128], grass = [74, 116, 66], pine = [43, 84, 58];
  const rock = [96, 92, 100], snow = [238, 243, 250];
  let c = mix(sand, grass, smooth(3, 26, h));
  c = mix(c, pine, smooth(30, 120, h));
  c = mix(c, rock, smooth(140, 270, h) * 0.8 + clamp(slope * 0.9, 0, 0.5));
  c = mix(c, snow, smooth(255, 385, h));
  return c;
}

// --- deterministic scatter -------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261220);

function scatter(count, accept) {
  const out = [];
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const x = -2600 + rng() * 5200;
    const z = -3200 + rng() * 6400;
    const h = terrainHeight(x, z);
    const item = accept(x, z, h);
    if (item) out.push(item);
  }
  return out;
}

export const TREES = scatter(340, (x, z, h) =>
  h > 6 && h < 240 ? { x, z, h, s: 0.75 + rng() * 0.9, tone: rng() } : null);

export const ROCKS = scatter(90, (x, z, h) =>
  h > 4 && h < 420 ? { x, z, h, s: 0.6 + rng() * 1.6, rot: rng() * Math.PI } : null);

// Village of painted cabins beside the runway shelf.
export const HOUSES = [];
{
  const palette = ["#c8433c", "#e0a33e", "#3e7ea6", "#e8e2d4", "#7a4a8c", "#2e8b74"];
  for (let i = 0; i < 26; i++) {
    const x = 745 + (rng() - 0.5) * 140;
    const z = -1500 + (rng() - 0.5) * 680;
    HOUSES.push({
      x, z, h: terrainHeight(x, z), rot: (rng() - 0.5) * 0.7,
      w: 16 + rng() * 12, d: 20 + rng() * 14, wallH: 9 + rng() * 5,
      color: palette[i % palette.length], roof: i % 3 === 0 ? "#5b4636" : "#37414d",
    });
  }
}

export const LIGHTHOUSE = { x: 545, z: 1120 };
LIGHTHOUSE.h = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);

export const TOWER = { x: -980, z: -420 };
TOWER.h = terrainHeight(TOWER.x, TOWER.z);

// Suspension bridge across the channel.
export const BRIDGE = { z: 780, deckY: 64 };
BRIDGE.x0 = channelCenter(BRIDGE.z) - 520;
BRIDGE.x1 = channelCenter(BRIDGE.z) + 520;

export const BOATS = [
  { x: channelCenter(-700) - 90, z: -700, rot: 0.4, sail: "#f4ead8" },
  { x: channelCenter(60) + 130, z: 60, rot: -0.9, sail: "#e8f0f4" },
  { x: channelCenter(1500) - 60, z: 1500, rot: 2.6, sail: "#f6d9c8" },
  { x: channelCenter(-1750) + 150, z: -1750, rot: 1.2, sail: "#ffffff" },
];

export const BUOYS = [];
for (let i = 0; i < 9; i++) {
  const z = -2100 + i * 520;
  BUOYS.push({ x: channelCenter(z) + (i % 2 ? 170 : -170), z, red: i % 2 === 0 });
}

/** The ring course: eight gates threading the fjord, then home to the strip. */
export const RINGS = [
  { x: channelCenter(-1750), y: 150, z: -1750, r: 36 },
  { x: channelCenter(-1150) - 60, y: 205, z: -1150, r: 34 },
  { x: channelCenter(-520) + 80, y: 150, z: -520, r: 33 },
  { x: -190, y: 235, z: 180, r: 32 },
  { x: channelCenter(780), y: 130, z: 780, r: 31 }, // under the bridge cables, over the deck
  { x: 430, y: 215, z: 1240, r: 32 }, // past the lighthouse
  { x: channelCenter(1850), y: 285, z: 1850, r: 34 },
  { x: 640, y: 120, z: -2050, r: 35 }, // final gate on runway centreline
];
