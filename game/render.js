// Sable Fjord Run — renderer. Draws through a tiny 2D command interface
// (sky/poly/circle/ellipse/line/rect/text/ring) so the exact same scene can
// be painted by a browser canvas or by the headless screenshot rasterizer.

import {
  WORLD, RINGS, TREES, ROCKS, HOUSES, BOATS, BUOYS,
  LIGHTHOUSE, TOWER, BRIDGE, terrainHeight, terrainColor, channelCenter,
} from "./world.js";
import { knots, feet, headingDeg, wrapAngle } from "./flight.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FOG = [92, 66, 96];
const css = (c, a = 1) => `rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
function fogged(c, depth, light = 1) {
  const t = clamp(depth / 2700, 0, 0.82);
  return css(c.map((v, i) => (v * light) * (1 - t) + FOG[i] * t));
}

class Camera {
  constructor(f, mode, W, H) {
    this.W = W; this.H = H;
    this.focal = H * 1.12;
    const back = mode === "cockpit" ? 0 : 34;
    const up = mode === "cockpit" ? 2.2 : 9.5;
    const fx = Math.sin(f.heading), fz = Math.cos(f.heading);
    this.pos = {
      x: f.pos.x - fx * back,
      y: f.pos.y + up - Math.sin(f.pitch) * back * 0.55,
      z: f.pos.z - fz * back,
    };
    // View direction: heading + a slice of pitch/roll for feel.
    this.yaw = f.heading;
    this.pitch = f.pitch * 0.72 - (mode === "cockpit" ? 0.02 : 0.085);
    this.roll = f.roll * (mode === "cockpit" ? 0.92 : 0.55);
    this.cy = Math.cos(this.yaw); this.sy = Math.sin(this.yaw);
    this.cp = Math.cos(this.pitch); this.sp = Math.sin(this.pitch);
    this.cr = Math.cos(this.roll); this.sr = Math.sin(this.roll);
  }
  /** World point -> {x, y, depth} screen point, or null when behind. */
  project(p) {
    const dx = p.x - this.pos.x, dy = p.y - this.pos.y, dz = p.z - this.pos.z;
    // yaw: forward = +z rotated by heading
    const fwd0 = dx * this.sy + dz * this.cy;
    const right0 = dx * this.cy - dz * this.sy;
    // pitch
    const fwd = fwd0 * this.cp + dy * this.sp;
    const up0 = dy * this.cp - fwd0 * this.sp;
    if (fwd < 2.5) return null;
    // roll
    const right = right0 * this.cr + up0 * this.sr;
    const up = up0 * this.cr - right0 * this.sr;
    return {
      x: this.W / 2 + (right / fwd) * this.focal,
      y: this.H / 2 - (up / fwd) * this.focal,
      depth: fwd,
      scale: this.focal / fwd,
    };
  }
}

function polyOf(ctx, pts, fill, alpha = 1) {
  if (pts.some((p) => !p)) return;
  ctx.poly(pts.map((p) => [p.x, p.y]), fill, alpha);
}

export function drawScene(ctx, view) {
  const { flight: f, camera: mode, time, started, showHelp } = view;
  const W = view.width, H = view.height;
  const cam = new Camera(f, mode, W, H);

  drawSky(ctx, W, H, f, time);
  drawWater(ctx, cam, f, time);
  drawTerrain(ctx, cam, f);
  drawObjects(ctx, cam, f, time);
  drawRings(ctx, cam, f, time);
  if (mode !== "cockpit") drawPlaneShadow(ctx, cam, f);
  if (mode === "cockpit") drawCockpit(ctx, W, H, f, time);
  else drawPlane(ctx, W, H, f, time);
  drawHud(ctx, W, H, f, cam, mode, time);
  if (!started || showHelp) drawBriefing(ctx, W, H, started);
  if (f.state !== "flying") drawEndCard(ctx, W, H, f);
}

// ---------------------------------------------------------------- sky/water
function drawSky(ctx, W, H, f, time) {
  ctx.sky([[0, "#1d2447"], [0.42, "#4b3a6e"], [0.68, "#b45a6d"], [0.86, "#ef9a5c"], [1, "#f7c873"]]);
  // Sun low over the fjord mouth, offset by heading so it tracks the world.
  const sunBearing = wrapAngle(0.62 - f.heading); // dusk sun over the fjord mouth, ahead-right outbound
  if (Math.abs(sunBearing) < 1.25) {
    const sx = W / 2 + Math.tan(sunBearing) * H * 1.12;
    const sy = H * 0.545 - f.pitch * H * 0.5;
    ctx.circle(sx, sy, H * 0.16, "#ffb35c", 0.22);
    ctx.circle(sx, sy, H * 0.085, "#ffd9a0", 0.5);
    ctx.circle(sx, sy, H * 0.045, "#fff3d6", 0.95);
  }
  // Stars fading in up top.
  for (let i = 0; i < 70; i++) {
    const x = ((i * 173.3) % W), y = ((i * 97.7) % (H * 0.34));
    ctx.circle(x, y, i % 5 === 0 ? 1.7 : 1, "#ffffff", 0.25 + 0.45 * Math.abs(Math.sin(time * 0.7 + i)));
  }
  // Dusk clouds: clusters of small soft puffs drifting slowly.
  for (let i = 0; i < 8; i++) {
    const cx = ((i * 331 + time * (4 + i)) % (W + 420)) - 210;
    const cy = H * (0.09 + (i % 4) * 0.085);
    const warm = i % 2 ? "#e88ca0" : "#8d7bb8";
    for (let k = 0; k < 5; k++) {
      const ox = (k - 2) * 52 + Math.sin(i * 7 + k * 2.3) * 18;
      const oy = Math.cos(i * 3 + k * 1.7) * 7;
      ctx.ellipse(cx + ox, cy + oy, 46 + ((i + k) % 3) * 17, 9 + ((i + k) % 3) * 3, warm, 0.20);
    }
    ctx.ellipse(cx + 20, cy + 11, 84, 7, "#f2a56b", 0.18);
  }
  // Distant birds.
  ctx.line(W * 0.72, H * 0.2, W * 0.735, H * 0.192, "#241d38", 2.4, 0.8);
  ctx.line(W * 0.735, H * 0.192, W * 0.75, H * 0.2, "#241d38", 2.4, 0.8);
  ctx.line(W * 0.78, H * 0.24, W * 0.792, H * 0.233, "#241d38", 2, 0.7);
  ctx.line(W * 0.792, H * 0.233, W * 0.804, H * 0.24, "#241d38", 2, 0.7);
}

function drawWater(ctx, cam, f, time) {
  const R = 4200;
  const corners = [
    { x: f.pos.x - R, y: 0, z: f.pos.z - R }, { x: f.pos.x + R, y: 0, z: f.pos.z - R },
    { x: f.pos.x + R, y: 0, z: f.pos.z + R }, { x: f.pos.x - R, y: 0, z: f.pos.z + R },
  ].map((p) => cam.project(p));
  // If any corner is behind, fall back to filling below the horizon line.
  if (corners.some((p) => !p)) {
    ctx.rect(0, cam.H * 0.52, cam.W, cam.H * 0.48, "#274b66", 1);
  } else {
    polyOf(ctx, corners, "#274b66");
  }
  // Sunset glitter path + ripple strokes on the channel.
  for (let i = 0; i < 84; i++) {
    const z = f.pos.z - 500 + i * 52;
    const x = channelCenter(z) + Math.sin(i * 12.9898) * 300;
    const p = cam.project({ x, y: 0.4, z });
    if (!p || p.depth > 2400) continue;
    const w = clamp(p.scale * (14 + (i % 5) * 7), 3, 90);
    const warm = Math.abs(x - channelCenter(z)) < 150;
    ctx.line(p.x - w / 2, p.y, p.x + w / 2, p.y, warm ? "#f7b267" : "#7fb2c9",
      clamp(p.scale * 0.55, 1, 3.4), warm ? 0.55 : 0.32);
  }
  void time;
}

// ------------------------------------------------------------------ terrain
function drawTerrain(ctx, cam, f) {
  const step = 118, range = 13;
  const cx = Math.round(f.pos.x / step) * step;
  const cz = Math.round(f.pos.z / step) * step;
  const heights = [];
  for (let j = -range; j <= range; j++) {
    heights.push([]);
    for (let i = -range; i <= range; i++) {
      heights[j + range].push(terrainHeight(cx + i * step, cz + j * step));
    }
  }
  const quads = [];
  for (let j = 0; j < range * 2; j++) {
    for (let i = 0; i < range * 2; i++) {
      const x0 = cx + (i - range) * step, z0 = cz + (j - range) * step;
      const hs = [heights[j][i], heights[j][i + 1], heights[j + 1][i + 1], heights[j + 1][i]];
      const avg = (hs[0] + hs[1] + hs[2] + hs[3]) / 4;
      if (avg < 1.2 && Math.max(...hs) < 4) continue; // open water
      const pts = [
        { x: x0, y: hs[0], z: z0 }, { x: x0 + step, y: hs[1], z: z0 },
        { x: x0 + step, y: hs[2], z: z0 + step }, { x: x0, y: hs[3], z: z0 + step },
      ].map((p) => cam.project(p));
      if (pts.some((p) => !p)) continue;
      const slope = (Math.max(...hs) - Math.min(...hs)) / step;
      const depth = (pts[0].depth + pts[2].depth) / 2;
      // Simple sun shading: west faces catch the dusk light.
      const light = clamp(1.06 - (hs[1] - hs[0]) / 160, 0.68, 1.22);
      quads.push({ pts, depth, fill: fogged(terrainColor(avg, slope), depth, light) });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) polyOf(ctx, q.pts, q.fill);
}

// ------------------------------------------------------------------ objects
function drawObjects(ctx, cam, f, time) {
  const jobs = [];
  const add = (x, y, z, fn) => {
    const p = cam.project({ x, y, z });
    if (p && p.depth < 2600 && p.x > -260 && p.x < cam.W + 260 && p.y > -260 && p.y < cam.H + 260) {
      jobs.push({ depth: p.depth, fn: () => fn(p) });
    }
  };

  add(WORLD.runway.x, WORLD.runway.elev, WORLD.runway.z, () => drawRunway(ctx, cam, time));
  add(BRIDGE.x0 + 520, BRIDGE.deckY, BRIDGE.z, () => drawBridge(ctx, cam));
  add(LIGHTHOUSE.x, LIGHTHOUSE.h + 30, LIGHTHOUSE.z, (p) => drawLighthouse(ctx, cam, p, time));
  add(TOWER.x, TOWER.h + 40, TOWER.z, (p) => drawTower(ctx, cam, p, time));

  for (const t of TREES) {
    if (Math.abs(t.x - f.pos.x) > 2100 || Math.abs(t.z - f.pos.z) > 2100) continue;
    add(t.x, t.h, t.z, (p) => {
      const s = p.scale * t.s;
      if (s < 0.35) return;
      const green = fogged([34 + t.tone * 26, 78 + t.tone * 30, 52], p.depth);
      ctx.line(p.x, p.y, p.x, p.y - 5 * s, "#4a3626", Math.max(1, 1.4 * s), 1);
      for (let k = 0; k < 3; k++) {
        const wHalf = (7.5 - k * 2) * s, yBase = p.y - (3.5 + k * 5.2) * s;
        ctx.poly([[p.x - wHalf, yBase], [p.x + wHalf, yBase], [p.x, yBase - 8.5 * s]], green, 1);
      }
      ctx.poly([[p.x - 1.8 * s, p.y - 17.5 * s], [p.x + 1.8 * s, p.y - 17.5 * s], [p.x, p.y - 21 * s]],
        fogged([240, 245, 250], p.depth), 0.9);
    });
  }
  for (const r of ROCKS) {
    if (Math.abs(r.x - f.pos.x) > 1900 || Math.abs(r.z - f.pos.z) > 1900) continue;
    add(r.x, r.h, r.z, (p) => {
      const s = p.scale * r.s;
      if (s < 0.4) return;
      const c = Math.cos(r.rot), sn = Math.sin(r.rot);
      const pts = [[-9, 0], [-4, -7], [3, -10], [9, -3], [7, 0]].map(([x, y]) =>
        [p.x + (x * c - y * sn * 0.3) * s, p.y + y * s]);
      ctx.poly(pts, fogged([112, 106, 104], p.depth), 1);
    });
  }
  for (const h of HOUSES) add(h.x, h.h, h.z, () => drawHouse(ctx, cam, h, time));
  for (const b of BOATS) add(b.x, 0, b.z, (p) => drawBoat(ctx, p, b));
  for (const b of BUOYS) add(b.x, 0, b.z, (p) => {
    const s = p.scale;
    if (s < 0.3) return;
    ctx.poly([[p.x - 3 * s, p.y], [p.x + 3 * s, p.y], [p.x, p.y - 8 * s]],
      b.red ? "#c8433c" : "#2e8b74", 1);
    const blink = Math.sin(time * 2.4 + b.z) > 0.55;
    if (blink) ctx.circle(p.x, p.y - 9 * s, Math.max(1.6, 1.5 * s), "#ffe9a8", 0.95);
  });

  jobs.sort((a, b) => b.depth - a.depth);
  for (const j of jobs) j.fn();
}

function drawRunway(ctx, cam, time) {
  const r = WORLD.runway, hw = r.width / 2, hl = r.length / 2, y = r.elev + 0.4;
  const P = (x, z, yy = y) => cam.project({ x, y: yy, z });
  polyOf(ctx, [P(r.x - hw - 9, r.z - hl - 14), P(r.x + hw + 9, r.z - hl - 14),
    P(r.x + hw + 9, r.z + hl + 14), P(r.x - hw - 9, r.z + hl + 14)], "#5d6b52");
  polyOf(ctx, [P(r.x - hw, r.z - hl), P(r.x + hw, r.z - hl), P(r.x + hw, r.z + hl), P(r.x - hw, r.z + hl)], "#333a44");
  // Threshold piano keys + centreline dashes.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    polyOf(ctx, [P(r.x + i * 6 - 1.6, r.z - hl + 8), P(r.x + i * 6 + 1.6, r.z - hl + 8),
      P(r.x + i * 6 + 1.6, r.z - hl + 42), P(r.x + i * 6 - 1.6, r.z - hl + 42)], "#eef2f4");
  }
  for (let z = -hl + 70; z < hl - 40; z += 62) {
    polyOf(ctx, [P(r.x - 1.1, r.z + z), P(r.x + 1.1, r.z + z), P(r.x + 1.1, r.z + z + 30), P(r.x - 1.1, r.z + z + 30)], "#f4f6f2", 0.92);
  }
  // Edge lights, warm against the dusk.
  for (let z = -hl; z <= hl; z += 76) {
    for (const sx of [-hw - 3, hw + 3]) {
      const p = P(r.x + sx, r.z + z, y + 1.2);
      if (p) ctx.circle(p.x, p.y, clamp(p.scale * 1.1, 1.2, 5), "#ffd98a", 0.95);
    }
  }
  const num = P(r.x, r.z - hl + 78, y + 0.6);
  if (num && num.depth < 900) {
    ctx.text("36", num.x, num.y, clamp(num.scale * 17, 10, 54), "#ffffff", "center", "700", 0.9);
  }
  // Windsock.
  const sockBase = P(r.x + hw + 26, r.z - hl + 60, y);
  const sockTop = P(r.x + hw + 26, r.z - hl + 60, y + 17);
  if (sockBase && sockTop) {
    ctx.line(sockBase.x, sockBase.y, sockTop.x, sockTop.y, "#d8dde2", 2, 1);
    const flap = Math.sin(time * 3.1) * 3;
    ctx.poly([[sockTop.x, sockTop.y], [sockTop.x + sockTop.scale * 11, sockTop.y + 2 + flap],
      [sockTop.x, sockTop.y + sockTop.scale * 3.4]], "#e8722a", 1);
  }
}

function drawBridge(ctx, cam) {
  const { x0, x1, z, deckY } = BRIDGE;
  const P = (x, y, zz = z) => cam.project({ x, y, z: zz });
  const deck = [P(x0, deckY, z - 9), P(x1, deckY, z - 9), P(x1, deckY, z + 9), P(x0, deckY, z + 9)];
  polyOf(ctx, deck, "#46525e");
  const edge = [P(x0, deckY + 2.5, z - 9), P(x1, deckY + 2.5, z - 9)];
  if (edge[0] && edge[1]) ctx.line(edge[0].x, edge[0].y, edge[1].x, edge[1].y, "#c8d2da", 2, 0.9);
  for (const tx of [x0 + 300, x1 - 300]) {
    for (const dz of [-9, 9]) {
      const a = P(tx, 0, z + dz), b = P(tx, deckY + 78, z + dz);
      if (a && b) ctx.line(a.x, a.y, b.x, b.y, "#7d8b96", clamp(b.scale * 2.4, 1.5, 7), 1);
    }
    const topA = P(tx, deckY + 78, z - 9), topB = P(tx, deckY + 78, z + 9);
    if (topA && topB) ctx.line(topA.x, topA.y, topB.x, topB.y, "#7d8b96", 3, 1);
  }
  // Main cables with sag + suspenders.
  for (const dz of [-9, 9]) {
    let prev = null;
    for (let i = 0; i <= 24; i++) {
      const x = x0 + (x1 - x0) * (i / 24);
      const sag = Math.sin((i / 24) * Math.PI) * -52;
      const p = P(x, deckY + 76 + sag, z + dz);
      if (p && prev) ctx.line(prev.x, prev.y, p.x, p.y, "#d5dde4", 1.8, 0.95);
      if (p && i % 3 === 0) {
        const d = P(x, deckY, z + dz);
        if (d) ctx.line(p.x, p.y, d.x, d.y, "#aebac4", 1, 0.65);
      }
      prev = p;
    }
  }
}

function drawLighthouse(ctx, cam, base, time) {
  const top = cam.project({ x: LIGHTHOUSE.x, y: LIGHTHOUSE.h + 58, z: LIGHTHOUSE.z });
  if (!top) return;
  const bw = clamp(base.scale * 7, 2, 60), tw = clamp(top.scale * 4.6, 1.5, 40);
  const bands = ["#e8e2d4", "#c8433c", "#e8e2d4", "#c8433c", "#e8e2d4"];
  for (let i = 0; i < bands.length; i++) {
    const t0 = i / bands.length, t1 = (i + 1) / bands.length;
    const y0 = base.y + (top.y - base.y) * t0, y1 = base.y + (top.y - base.y) * t1;
    const w0 = bw + (tw - bw) * t0, w1 = bw + (tw - bw) * t1;
    ctx.poly([[base.x - w0, y0], [base.x + w0, y0], [base.x + w1, y1], [base.x - w1, y1]], bands[i], 1);
  }
  ctx.rect(top.x - tw * 1.35, top.y - clamp(top.scale * 4, 2, 22), tw * 2.7, clamp(top.scale * 4, 2, 22), "#2c333c", 1);
  const lampY = top.y - clamp(top.scale * 6.5, 3, 34);
  ctx.poly([[top.x - tw * 1.1, lampY + clamp(top.scale * 2.6, 1, 14)],
    [top.x + tw * 1.1, lampY + clamp(top.scale * 2.6, 1, 14)], [top.x, lampY - clamp(top.scale * 4, 2, 20)]], "#22282f", 1);
  ctx.circle(top.x, lampY, clamp(top.scale * 3.2, 2, 16), "#ffe9a8", 1);
  // Rotating beam.
  const ang = time * 0.55;
  const bx = top.x + Math.cos(ang) * clamp(top.scale * 150, 30, 520);
  const by = lampY + Math.sin(ang) * clamp(top.scale * 26, 6, 90);
  ctx.poly([[top.x, lampY], [bx, by - clamp(top.scale * 9, 3, 44)], [bx, by + clamp(top.scale * 9, 3, 44)]],
    "#ffedb5", 0.13);
}

function drawTower(ctx, cam, base, time) {
  const top = cam.project({ x: TOWER.x, y: TOWER.h + 92, z: TOWER.z });
  if (!top) return;
  const bw = clamp(base.scale * 13, 2, 70);
  ctx.line(base.x - bw, base.y, top.x, top.y, "#39424c", 2.4, 1);
  ctx.line(base.x + bw, base.y, top.x, top.y, "#39424c", 2.4, 1);
  for (let i = 1; i < 6; i++) {
    const t = i / 6, y = base.y + (top.y - base.y) * t, w = bw * (1 - t);
    ctx.line(base.x - w, y, base.x + w, y, "#4b565f", 1.4, 0.9);
    ctx.line(base.x - w, y, base.x + w * 0.82, y + (top.y - base.y) / 6, "#4b565f", 1, 0.6);
  }
  if (Math.sin(time * 2.2) > 0.2) ctx.circle(top.x, top.y, clamp(top.scale * 2.6, 2, 9), "#ff5147", 1);
}

function drawHouse(ctx, cam, h, time) {
  const c = Math.cos(h.rot), s = Math.sin(h.rot);
  const corner = (lx, lz, y) => cam.project({
    x: h.x + lx * c - lz * s, y: h.h + y, z: h.z + lx * s + lz * c,
  });
  const hw = h.w / 2, hd = h.d / 2, wh = h.wallH, rh = wh + h.w * 0.42;
  const a = corner(-hw, -hd, 0), b = corner(hw, -hd, 0), cc = corner(hw, hd, 0), d = corner(-hw, hd, 0);
  const a2 = corner(-hw, -hd, wh), b2 = corner(hw, -hd, wh), c2 = corner(hw, hd, wh), d2 = corner(-hw, hd, wh);
  const r1 = corner(0, -hd - 1.5, rh), r2 = corner(0, hd + 1.5, rh);
  if ([a, b, cc, d, a2, b2, c2, d2, r1, r2].some((p) => !p)) return;
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    return css([((n >> 16) & 255) * k, ((n >> 8) & 255) * k, (n & 255) * k]);
  };
  polyOf(ctx, [b, cc, c2, b2], shade(h.color, 0.72)); // east wall
  polyOf(ctx, [a, b, b2, a2], shade(h.color, 1.0));   // south wall
  polyOf(ctx, [a2, r1, r2, d2], shade(h.roof, 0.8));
  polyOf(ctx, [b2, c2, r2, r1], shade(h.roof, 1.05));
  polyOf(ctx, [a2, b2, r1], shade(h.color, 0.9));     // gable
  // Lit windows.
  const win = (lx, y) => {
    const p = corner(lx, -hd - 0.3, y);
    if (p) ctx.rect(p.x - clamp(p.scale * 1.5, 1, 7), p.y - clamp(p.scale * 1.9, 1, 9),
      clamp(p.scale * 3, 2, 14), clamp(p.scale * 3.8, 2, 18), "#ffd98a", 0.95);
  };
  win(-hw * 0.45, wh * 0.55); win(hw * 0.45, wh * 0.55);
  void time;
}

function drawBoat(ctx, p, b) {
  const s = p.scale;
  if (s < 0.25) return;
  ctx.poly([[p.x - 11 * s, p.y], [p.x + 11 * s, p.y], [p.x + 7 * s, p.y + 3.4 * s], [p.x - 7 * s, p.y + 3.4 * s]], "#5b4636", 1);
  ctx.line(p.x, p.y, p.x, p.y - 21 * s, "#3a3f45", Math.max(1, 1.2 * s), 1);
  ctx.poly([[p.x, p.y - 21 * s], [p.x, p.y - 2 * s], [p.x + 10.5 * s, p.y - 2.5 * s]], b.sail, 0.96);
  ctx.poly([[p.x, p.y - 19 * s], [p.x, p.y - 2 * s], [p.x - 7.5 * s, p.y - 2.5 * s]], "#e8e2d4", 0.9);
  void b.rot;
}

// -------------------------------------------------------------------- rings
function drawRings(ctx, cam, f, time) {
  const items = RINGS.map((ring, i) => ({ ring, i, p: cam.project(ring) }))
    .filter((it) => it.p && it.p.depth < 3200)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { ring, i, p } of items) {
    const rPx = ring.r * p.scale;
    if (rPx < 3) continue;
    const isNext = i === f.ringIndex;
    const done = i < f.ringIndex;
    const pulse = isNext ? 1 + Math.sin(time * 4) * 0.045 : 1;
    const color = done ? "#57d98d" : isNext ? "#ffd166" : "#5fd4e8";
    ctx.ring(p.x, p.y, rPx * pulse, color, clamp(p.scale * 2.6, 2, 15), done ? 0.35 : 0.95);
    ctx.ring(p.x, p.y, rPx * pulse * 0.86, color, clamp(p.scale * 0.9, 1, 5), done ? 0.18 : 0.5);
    if (isNext) {
      ctx.circle(p.x, p.y, clamp(p.scale * 2.2, 2, 10), "#ffd166", 0.9);
      const dist = Math.round(Math.hypot(f.pos.x - ring.x, f.pos.y - ring.y, f.pos.z - ring.z));
      ctx.text(`RING ${i + 1} · ${dist} m`, p.x, p.y - rPx - 14, 17, "#ffe9b0", "center", "700", 1);
      for (let k = 0; k < 4; k++) {
        const a = time * 1.6 + k * Math.PI / 2;
        ctx.circle(p.x + Math.cos(a) * rPx, p.y + Math.sin(a) * rPx,
          clamp(p.scale * 2.4, 2, 11), "#fff3d6", 1);
      }
    }
  }
}

// -------------------------------------------------------------------- plane
function drawPlaneShadow(ctx, cam, f) {
  const groundY = Math.max(0, terrainHeight(f.pos.x, f.pos.z));
  const p = cam.project({ x: f.pos.x + 14, y: groundY + 0.6, z: f.pos.z + 8 });
  if (!p) return;
  const hAbove = f.pos.y - groundY;
  const a = clamp(0.42 - hAbove / 900, 0.05, 0.42);
  ctx.ellipse(p.x, p.y, clamp(p.scale * 13, 4, 130), clamp(p.scale * 3.6, 1.5, 36), "#10131f", a);
}

function drawPlane(ctx, W, H, f, time) {
  // Detailed tail-chase seaplane, drawn in screen space with bank/pitch feel.
  const cx = W / 2, cy = H * 0.585 - f.pitch * H * 0.16;
  const s = H / 720;
  const roll = -f.roll * 0.62;
  const cos = Math.cos(roll), sin = Math.sin(roll);
  const T = (x, y) => [cx + (x * cos - y * sin) * s, cy + (x * sin + y * cos) * s];
  const P = (pts, fill, alpha = 1) => ctx.poly(pts.map(([x, y]) => T(x, y)), fill, alpha);

  // Floats + struts (it is a fjord seaplane).
  for (const sx of [-66, 66]) {
    ctx.line(...T(sx * 0.45, 30), ...T(sx, 76), "#39424c", 5 * s, 1);
    ctx.line(...T(sx * 0.25, 4), ...T(sx, 74), "#39424c", 4 * s, 1);
    P([[sx - 46, 80], [sx + 42, 76], [sx + 56, 86], [sx + 32, 95], [sx - 38, 94]], "#d8dde2");
    P([[sx - 46, 80], [sx + 42, 76], [sx + 46, 82], [sx - 40, 86]], "#c8433c");
  }
  // Main wing (high wing) with dihedral and tip tanks.
  P([[-218, -34], [-30, -52], [30, -52], [218, -34], [226, -18], [34, -34], [-34, -34], [-226, -18]], "#e8e2d4");
  P([[-218, -34], [-120, -43], [-118, -27], [-226, -18]], "#c8433c");
  P([[218, -34], [120, -43], [118, -27], [226, -18]], "#c8433c");
  ctx.line(...T(-218, -30), ...T(218, -30), "#9aa4ae", 2 * s, 0.8);
  // Aileron hints + nav lights.
  const blink = Math.sin(time * 5) > 0.4;
  ctx.circle(...T(-224, -24), 6 * s, "#ff5147", blink ? 1 : 0.45);
  ctx.circle(...T(224, -24), 6 * s, "#3ddc84", blink ? 1 : 0.45);
  ctx.circle(...T(0, -58), 4.5 * s, "#ffffff", blink ? 1 : 0.3);
  // Fuselage: tapered body from cowling (far, up-screen) to tail (near).
  P([[-17, -58], [17, -58], [31, -18], [33, 26], [20, 66], [-20, 66], [-33, 26], [-31, -18]], "#eef1f3");
  P([[-31, -18], [-12, -24], [-13, 62], [-20, 66], [-33, 26]], "#d5dade"); // shaded flank
  P([[-32, 8], [32, 8], [33, 26], [-33, 26]], "#c8433c"); // cheatline
  P([[-20, 52], [20, 52], [20, 66], [-20, 66]], "#dfe3e6");
  // Cabin windows along the flanks.
  for (const sx of [-24, 24]) {
    ctx.ellipse(...T(sx, -34), 6.5 * s, 9 * s, "#274b66", 1, roll);
    ctx.ellipse(...T(sx, -12), 6.5 * s, 9 * s, "#274b66", 1, roll);
  }
  // Canopy glass with dusk reflection, ahead of the wing.
  ctx.ellipse(cx, cy - 40 * s, 21 * s, 24 * s, "#274b66", 1, roll);
  ctx.ellipse(cx - 6 * s, cy - 49 * s, 9 * s, 13 * s, "#9fd4e8", 0.75, roll);
  ctx.ellipse(cx + 8 * s, cy - 32 * s, 6 * s, 9 * s, "#f7b267", 0.55, roll);
  // Tailplane (nearest the camera) + tall fin with registration.
  P([[-104, 58], [-18, 46], [18, 46], [104, 58], [98, 74], [-98, 74]], "#e8e2d4");
  P([[-104, 58], [-58, 52], [-56, 68], [-98, 74]], "#c8433c");
  P([[104, 58], [58, 52], [56, 68], [98, 74]], "#c8433c");
  ctx.line(...T(-100, 63), ...T(100, 63), "#9aa4ae", 2 * s, 0.8);
  P([[-8, 68], [-4, 8], [3, -2], [11, 4], [13, 68]], "#c8433c");
  P([[-3, 44], [0, 12], [6, 8], [8, 44]], "#f4ead8");
  ctx.text("LN-SFJ", cx + 1 * s, cy + 62 * s, 13 * s, "#39424c", "center", "700", 0.9);
}

function drawCockpit(ctx, W, H, f, time) {
  const s = H / 720;
  // Propeller blur arc ahead of the nose.
  ctx.ellipse(W / 2, H * 0.52, 235 * s, 235 * s, "#1a1d24", 0.10);
  ctx.ring(W / 2, H * 0.52, 232 * s, "#2c333c", 5 * s, 0.35);
  const bladeA = time * 47;
  for (let k = 0; k < 3; k++) {
    const a = bladeA + k * (Math.PI * 2 / 3);
    ctx.line(W / 2, H * 0.52, W / 2 + Math.cos(a) * 228 * s, H * 0.52 + Math.sin(a) * 228 * s,
      "#22262e", 13 * s, 0.30);
  }
  ctx.ellipse(W / 2, H * 0.60, 62 * s, 34 * s, "#c8433c", 1); // cowling
  ctx.ellipse(W / 2, H * 0.575, 44 * s, 20 * s, "#e05a4e", 1);
  // Windshield pillars + glareshield.
  ctx.poly([[0, 0], [W * 0.10, 0], [W * 0.20, H * 0.70], [0, H * 0.78]], "#23272f", 1);
  ctx.poly([[W, 0], [W * 0.90, 0], [W * 0.80, H * 0.70], [W, H * 0.78]], "#23272f", 1);
  ctx.poly([[0, 0], [W, 0], [W, H * 0.045], [W * 0.72, H * 0.085], [W * 0.28, H * 0.085], [0, H * 0.045]], "#23272f", 1);
  ctx.poly([[W * 0.13, H], [W * 0.20, H * 0.70], [W * 0.80, H * 0.70], [W * 0.87, H]], "#2b2f36", 1);
  ctx.poly([[W * 0.20, H * 0.70], [W * 0.80, H * 0.70], [W * 0.78, H * 0.735], [W * 0.22, H * 0.735]], "#171a20", 1);
  // Gauges: airspeed, attitude, altimeter, heading, VSI, throttle quadrant.
  gauge(ctx, W * 0.335, H * 0.845, 62 * s, "KT", clamp(knots(f.speed) / 220, 0, 1), knots(f.speed));
  gauge(ctx, W * 0.665, H * 0.845, 62 * s, "FT", (feet(f.pos.y) % 1000) / 1000, feet(f.pos.y));
  attitude(ctx, W * 0.5, H * 0.83, 74 * s, f);
  gauge(ctx, W * 0.245, H * 0.845, 44 * s, "HDG", headingDeg(f.heading) / 360, headingDeg(f.heading));
  gauge(ctx, W * 0.755, H * 0.845, 44 * s, "VSI", clamp(0.5 + f.vy / 24, 0, 1), Math.round(f.vy * 197));
  // Yoke.
  const yx = W * 0.5, yy = H * 1.01;
  ctx.line(yx, yy, yx - f.roll * 22 * s, yy - 44 * s, "#171a20", 12 * s, 1);
  ctx.ring(yx - f.roll * 22 * s, yy - 54 * s, 34 * s, "#171a20", 10 * s, 1);
  // Warning lamps.
  const stall = f.speed < 36 && f.state === "flying";
  ctx.rect(W * 0.435, H * 0.725, 62 * s, 20 * s, stall ? "#ff5147" : "#3a2c2c", 1);
  ctx.text("STALL", W * 0.435 + 31 * s, H * 0.725 + 15 * s, 13 * s, stall ? "#ffffff" : "#8a7a7a", "center", "700", 1);
  ctx.rect(W * 0.53, H * 0.725, 62 * s, 20 * s, "#2c3a2e", 1);
  ctx.text("GEAR", W * 0.53 + 31 * s, H * 0.725 + 15 * s, 13 * s, "#9fd8a8", "center", "700", 1);
}

function gauge(ctx, x, y, r, label, frac, value) {
  ctx.circle(x, y, r, "#101318", 1);
  ctx.ring(x, y, r, "#c8d2da", Math.max(2, r * 0.05), 1);
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.line(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8,
      x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93, "#e8eef2", Math.max(1.4, r * 0.035), 1);
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.line(x, y, x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78, "#ffd166", Math.max(2.4, r * 0.06), 1);
  ctx.circle(x, y, r * 0.09, "#e8eef2", 1);
  ctx.text(label, x, y + r * 0.52, r * 0.3, "#9fb4c0", "center", "700", 1);
  ctx.text(String(value), x, y - r * 0.34, r * 0.34, "#ffffff", "center", "700", 1);
}

function attitude(ctx, x, y, r, f) {
  ctx.circle(x, y, r, "#101318", 1);
  ctx.ring(x, y, r, "#c8d2da", Math.max(2, r * 0.05), 1);
  const horizonY = y + clamp(f.pitch, -0.45, 0.45) * r * 1.15;
  const tilt = -f.roll * r * 0.85;
  ctx.poly([[x - r * 0.78, horizonY - tilt], [x + r * 0.78, horizonY + tilt],
    [x + r * 0.62, horizonY + tilt + r * 0.52], [x - r * 0.62, horizonY - tilt + r * 0.52]], "#8a5a3b", 0.95);
  ctx.poly([[x - r * 0.78, horizonY - tilt], [x + r * 0.78, horizonY + tilt],
    [x + r * 0.62, horizonY + tilt - r * 0.52], [x - r * 0.62, horizonY - tilt - r * 0.52]], "#3e7ea6", 0.95);
  ctx.line(x - r * 0.55, y, x - r * 0.16, y, "#ffd166", r * 0.07, 1);
  ctx.line(x + r * 0.16, y, x + r * 0.55, y, "#ffd166", r * 0.07, 1);
  ctx.circle(x, y, r * 0.07, "#ffd166", 1);
}

// ---------------------------------------------------------------------- HUD
function drawHud(ctx, W, H, f, cam, mode, time) {
  const s = H / 720;
  const panel = (x, y, w, h) => {
    ctx.rect(x, y, w, h, "#0d1420", 0.62);
    ctx.line(x, y, x + w, y, "#5fd4e8", 1.6, 0.75);
    ctx.line(x, y + h, x + w, y + h, "#5fd4e8", 1.6, 0.35);
  };

  // Score block, top-left.
  panel(18 * s, 16 * s, 252 * s, 86 * s);
  ctx.text("SABLE FJORD RUN", 32 * s, 42 * s, 19 * s, "#ffd166", "left", "700", 1);
  ctx.text(`SCORE ${f.score}`, 32 * s, 70 * s, 22 * s, "#ffffff", "left", "700", 1);
  const mm = String(Math.floor(f.time / 60)).padStart(2, "0");
  const ss = String(Math.floor(f.time % 60)).padStart(2, "0");
  ctx.text(`RINGS ${f.ringsHit}/${RINGS.length}   ${mm}:${ss}`, 32 * s, 94 * s, 16 * s, "#bfe6f2", "left", "600", 1);

  // Compass tape, top-centre.
  const cw = 430 * s, cx0 = W / 2 - cw / 2, cy0 = 16 * s;
  panel(cx0, cy0, cw, 46 * s);
  const hdg = headingDeg(f.heading);
  for (let abs = Math.ceil((hdg - 60) / 5) * 5; abs <= hdg + 60; abs += 5) {
    const d = abs - hdg;
    const deg = ((abs % 360) + 360) % 360;
    const x = W / 2 + (d / 60) * (cw / 2 - 14 * s);
    if (deg % 30 === 0) {
      const label = { 0: "N", 90: "E", 180: "S", 270: "W" }[deg] || String(deg / 10).padStart(2, "0");
      ctx.text(label, x, cy0 + 21 * s, 17 * s, deg % 90 === 0 ? "#ffd166" : "#e8f4f8", "center", "700", 1);
      ctx.line(x, cy0 + 27 * s, x, cy0 + 38 * s, "#e8f4f8", 2, 0.9);
    } else {
      ctx.line(x, cy0 + 31 * s, x, cy0 + 38 * s, "#8fb8c8", 1.4, 0.7);
    }
  }
  ctx.poly([[W / 2 - 8 * s, cy0 + 44 * s], [W / 2 + 8 * s, cy0 + 44 * s], [W / 2, cy0 + 33 * s]], "#ffd166", 1);
  ctx.text(`HDG ${String(hdg).padStart(3, "0")}°`, W / 2, cy0 + 64 * s, 17 * s, "#ffffff", "center", "700", 1);

  // ALT (left) and SPD (right) tapes.
  tape(ctx, 26 * s, H * 0.30, 104 * s, H * 0.40, "ALT", `${feet(f.pos.y)} ft`,
    feet(f.pos.y), 200, (v) => String(Math.round(v)), s);
  tape(ctx, W - 130 * s, H * 0.30, 104 * s, H * 0.40, "SPD", `${knots(f.speed)} kt`,
    knots(f.speed), 20, (v) => String(Math.round(v)), s);

  // Vertical speed + throttle, bottom-left.
  panel(18 * s, H - 96 * s, 252 * s, 78 * s);
  ctx.text(`VSI ${f.vy >= 0 ? "+" : ""}${Math.round(f.vy * 197)} ft/min`, 32 * s, H - 66 * s, 17 * s, "#bfe6f2", "left", "600", 1);
  ctx.text("THR", 32 * s, H - 36 * s, 15 * s, "#9fb4c0", "left", "700", 1);
  ctx.rect(76 * s, H - 50 * s, 170 * s, 15 * s, "#1c2836", 0.9);
  ctx.rect(76 * s, H - 50 * s, 170 * s * f.throttle, 15 * s, f.throttle > 0.85 ? "#ff9a5c" : "#57d98d", 1);
  ctx.text(`${Math.round(f.throttle * 100)}%`, 32 * s, H - 14 * s, 14 * s, "#ffffff", "left", "600", 0); // spacing anchor

  // Flight-path marker + next-ring guidance diamond.
  const fx = W / 2, fy = H / 2 - f.pitch * H * 0.28;
  ctx.ring(fx, fy, 13 * s, "#aef2c0", 2.4, 0.95);
  ctx.line(fx - 30 * s, fy, fx - 15 * s, fy, "#aef2c0", 2.4, 0.95);
  ctx.line(fx + 15 * s, fy, fx + 30 * s, fy, "#aef2c0", 2.4, 0.95);
  ctx.line(fx, fy - 24 * s, fx, fy - 15 * s, "#aef2c0", 2.4, 0.95);

  const ring = RINGS[f.ringIndex];
  if (ring && f.state === "flying") {
    const p = cam.project(ring);
    let gx, gy;
    if (p && p.x > 60 && p.x < W - 60 && p.y > 90 && p.y < H - 60) { gx = p.x; gy = p.y; }
    else {
      const bearing = Math.atan2(ring.x - f.pos.x, ring.z - f.pos.z);
      const rel = wrapAngle(bearing - f.heading);
      gx = clamp(W / 2 + Math.sin(rel) * W * 0.42, 70 * s, W - 70 * s);
      gy = clamp(H * 0.42 - (ring.y - f.pos.y) * 0.35 * s, 110 * s, H - 150 * s);
    }
    const bob = Math.sin(time * 4) * 3 * s;
    ctx.poly([[gx, gy - 15 * s + bob], [gx + 11 * s, gy + bob], [gx, gy + 15 * s + bob], [gx - 11 * s, gy + bob]],
      "#ffd166", 0.95);
    ctx.circle(gx, gy + bob, 3.4 * s, "#7a4a12", 1);
  }

  drawMinimap(ctx, W, H, f, s);

  // Camera + controls hint, bottom-centre.
  ctx.text(`${mode === "cockpit" ? "COCKPIT" : "CHASE"} CAM · C camera · H help · R restart`,
    W / 2, H - 16 * s, 15 * s, "#d8ecf4", "center", "600", 0.85);

  // Message banner / stall warning.
  if (f.messageT > 0 && f.state === "flying") {
    const w = Math.min(W * 0.72, (f.message.length * 11.5 + 44) * s);
    panel(W / 2 - w / 2, H * 0.145, w, 44 * s);
    ctx.text(f.message, W / 2, H * 0.145 + 29 * s, 19 * s, "#ffffff", "center", "600", 1);
  }
  if (f.speed < 36 && f.state === "flying" && Math.sin(time * 7) > -0.2) {
    ctx.text("STALL — nose down, add power", W / 2, H * 0.24, 26 * s, "#ff6b5e", "center", "700", 1);
  }
}

function tape(ctx, x, y, w, h, label, value, current, step, fmt, s) {
  ctx.rect(x, y, w, h, "#0d1420", 0.55);
  ctx.line(x, y, x + w, y, "#5fd4e8", 1.6, 0.7);
  ctx.line(x, y + h, x + w, y + h, "#5fd4e8", 1.6, 0.35);
  const midY = y + h / 2;
  const base = Math.round(current / step) * step;
  for (let k = -4; k <= 4; k++) {
    const v = base + k * step;
    if (v < 0) continue;
    const yy = midY - ((v - current) / step) * (h / 9);
    if (yy < y + 12 * s || yy > y + h - 8 * s) continue;
    ctx.line(x + w - 16 * s, yy, x + w - 5 * s, yy, "#8fb8c8", 1.6, 0.8);
    ctx.text(fmt(v), x + w - 21 * s, yy + 5 * s, 14 * s, "#bfe6f2", "right", "600", 0.9);
  }
  ctx.poly([[x + 2, midY - 17 * s], [x + w - 2, midY - 17 * s], [x + w - 2, midY + 17 * s], [x + 2, midY + 17 * s]],
    "#ffd166", 0.92);
  ctx.text(value, x + w / 2, midY + 7 * s, 20 * s, "#241a08", "center", "700", 1);
  ctx.text(label, x + w / 2, y - 9 * s, 16 * s, "#ffd166", "center", "700", 1);
}

function drawMinimap(ctx, W, H, f, s) {
  const mw = 196 * s, mh = 196 * s;
  const x0 = W - mw - 18 * s, y0 = H - mh - 18 * s;
  ctx.rect(x0, y0, mw, mh, "#0d1a26", 0.72);
  ctx.line(x0, y0, x0 + mw, y0, "#5fd4e8", 1.6, 0.8);
  const map = (x, z) => [
    x0 + ((x + 1900) / 3800) * mw,
    y0 + mh - ((z + 2900) / 5800) * mh,
  ];
  // Fjord channel ribbon.
  let prev = null;
  for (let z = -2900; z <= 2900; z += 200) {
    const p = map(channelCenter(z), z);
    if (prev) ctx.line(prev[0], prev[1], p[0], p[1], "#2e6b8a", 15 * s, 0.85);
    prev = p;
  }
  // Runway tick.
  const r = WORLD.runway;
  const [rx1, ry1] = map(r.x, r.z - r.length / 2);
  const [rx2, ry2] = map(r.x, r.z + r.length / 2);
  ctx.line(rx1, ry1, rx2, ry2, "#ffffff", 4 * s, 1);
  ctx.text("RWY 36", rx2 + 6 * s, ry2, 12 * s, "#ffffff", "left", "700", 0.95);
  // Rings.
  RINGS.forEach((ring, i) => {
    const [x, y] = map(ring.x, ring.z);
    const color = i < f.ringIndex ? "#57d98d" : i === f.ringIndex ? "#ffd166" : "#5fd4e8";
    ctx.ring(x, y, i === f.ringIndex ? 8 * s : 5.5 * s, color, 2.4 * s, 1);
  });
  // Lighthouse.
  const [lx, ly] = map(LIGHTHOUSE.x, LIGHTHOUSE.z);
  ctx.circle(lx, ly, 3.6 * s, "#ffe9a8", 1);
  // Plane arrow.
  const [px, py] = map(f.pos.x, f.pos.z);
  const a = f.heading;
  const nose = [px + Math.sin(a) * 13 * s, py - Math.cos(a) * 13 * s];
  const left = [px + Math.sin(a + 2.5) * 9 * s, py - Math.cos(a + 2.5) * 9 * s];
  const right = [px + Math.sin(a - 2.5) * 9 * s, py - Math.cos(a - 2.5) * 9 * s];
  ctx.poly([nose, left, right], "#ffffff", 1);
  ctx.text("N ↑", x0 + 10 * s, y0 + 19 * s, 14 * s, "#ffd166", "left", "700", 1);
}

function drawBriefing(ctx, W, H, started) {
  const s = H / 720;
  ctx.rect(0, 0, W, H, "#0a0f1c", started ? 0.55 : 0.38);
  const bw = 620 * s, bh = 430 * s, x = W / 2 - bw / 2, y = H / 2 - bh / 2;
  ctx.rect(x, y, bw, bh, "#101827", 0.94);
  ctx.line(x, y, x + bw, y, "#ffd166", 3, 1);
  ctx.text("SABLE FJORD RUN", W / 2, y + 58 * s, 42 * s, "#ffd166", "center", "700", 1);
  ctx.text("Thread 8 rings over the dusk fjord, then land on runway 36.", W / 2, y + 92 * s, 18 * s, "#d8ecf4", "center", "600", 1);
  const rows = [
    ["↑ / W", "climb"], ["↓ / S", "descend"],
    ["← → / A D", "bank & turn"], ["Shift / Ctrl", "throttle up / down"],
    ["Mouse drag", "steer"], ["Wheel", "throttle"],
    ["Space", "brake"], ["C", "chase / cockpit camera"],
    ["R", "restart"], ["P", "pause"],
  ];
  rows.forEach(([key, what], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const rx = x + 52 * s + col * 300 * s, ry = y + 140 * s + row * 40 * s;
    ctx.rect(rx, ry - 21 * s, 118 * s, 30 * s, "#1c2836", 1);
    ctx.text(key, rx + 59 * s, ry, 15 * s, "#ffd166", "center", "700", 1);
    ctx.text(what, rx + 130 * s, ry, 16 * s, "#e8f4f8", "left", "600", 1);
  });
  ctx.text(started ? "Press H to close" : "Click or press any key to fly",
    W / 2, y + bh - 34 * s, 20 * s, "#aef2c0", "center", "700", 1);
}

function drawEndCard(ctx, W, H, f) {
  const s = H / 720;
  const bw = 560 * s, bh = 220 * s, x = W / 2 - bw / 2, y = H * 0.30;
  ctx.rect(x, y, bw, bh, "#101827", 0.92);
  ctx.line(x, y, x + bw, y, f.state === "landed" ? "#57d98d" : "#ff6b5e", 3, 1);
  ctx.text(f.state === "landed" ? "TOUCHDOWN" : "DOWN IN THE FJORD", W / 2, y + 56 * s, 36 * s,
    f.state === "landed" ? "#aef2c0" : "#ffb0a6", "center", "700", 1);
  ctx.text(f.message, W / 2, y + 102 * s, 18 * s, "#ffffff", "center", "600", 1);
  ctx.text(`Rings ${f.ringsHit}/${RINGS.length} · Score ${f.score} · Time ${Math.floor(f.time / 60)}:${String(Math.floor(f.time % 60)).padStart(2, "0")}`,
    W / 2, y + 140 * s, 18 * s, "#bfe6f2", "center", "600", 1);
  ctx.text("Press R to fly again", W / 2, y + 182 * s, 19 * s, "#ffd166", "center", "700", 1);
}
