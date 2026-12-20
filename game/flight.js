// Sable Fjord Run — flight model, scoring and landing judgement.
// Pure simulation (no DOM): step(state, input, dt) mutates and returns events.

import { WORLD, RINGS, groundHeight } from "./world.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function newFlight() {
  const s = WORLD.start;
  return {
    pos: { x: s.x, y: s.y, z: s.z },
    heading: s.heading, // radians, 0 = north (+z), clockwise from above
    pitch: 0, roll: 0,
    speed: s.speed, // m/s
    throttle: 0.72,
    vy: 0,
    ringIndex: 0,
    score: 0,
    ringsHit: 0,
    time: 0,
    state: "flying", // flying | landed | crashed
    message: "Thread the glowing rings, then land on the east-shore strip.",
    messageT: 6,
    lastGrade: null,
  };
}

/**
 * input: { pitch: -1..1 (pull up positive), roll: -1..1, throttleDelta, brake }
 * Returns an array of event strings: "ring", "landed", "crashed", "stall".
 */
export function step(f, input, dt) {
  const events = [];
  if (f.state !== "flying") return events;
  dt = clamp(dt, 0, 0.05);
  f.time += dt;
  if (f.messageT > 0) f.messageT -= dt;

  // --- controls -----------------------------------------------------------
  f.throttle = clamp(f.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  const targetRoll = clamp(input.roll || 0, -1, 1) * 1.05;
  f.roll += (targetRoll - f.roll) * Math.min(1, dt * 3.2);
  const targetPitch = clamp(input.pitch || 0, -1, 1) * 0.42;
  f.pitch += (targetPitch - f.pitch) * Math.min(1, dt * 2.4);

  // Coordinated turn from bank; pitch trades speed for climb.
  const turnRate = Math.tan(f.roll) * 9.81 / Math.max(28, f.speed);
  f.heading = wrapAngle(f.heading + turnRate * dt);

  const thrust = f.throttle * 26;
  const drag = 0.0038 * f.speed * f.speed + Math.abs(f.roll) * 2.2;
  const gravityAlongPath = Math.sin(f.pitch) * 9.81;
  f.speed = clamp(f.speed + (thrust - drag - gravityAlongPath) * dt, 0, 118);
  if (input.brake) f.speed = Math.max(0, f.speed - 14 * dt);

  const stallSpeed = 34;
  const liftFactor = clamp(f.speed / stallSpeed, 0, 1.15);
  let climb = Math.sin(f.pitch) * f.speed * liftFactor;
  if (f.speed < stallSpeed) {
    climb -= (stallSpeed - f.speed) * 0.55; // nose drops, sink builds
    if (f.speed > 8) events.push("stall");
  }
  f.vy = climb;

  const prev = { ...f.pos };
  const horiz = Math.cos(f.pitch) * f.speed;
  f.pos.x += Math.sin(f.heading) * horiz * dt;
  f.pos.z += Math.cos(f.heading) * horiz * dt;
  f.pos.y += f.vy * dt;
  f.pos.y = Math.min(f.pos.y, 950);

  // --- ring gate ----------------------------------------------------------
  const ring = RINGS[f.ringIndex];
  if (ring) {
    const dPrev = Math.hypot(prev.x - ring.x, prev.y - ring.y, prev.z - ring.z);
    const dNow = Math.hypot(f.pos.x - ring.x, f.pos.y - ring.y, f.pos.z - ring.z);
    // Count a pass when the flight path segment comes within the hoop.
    const seg = segmentPointDistance(prev, f.pos, ring);
    if (seg < ring.r && dNow < dPrev + 4) {
      const centreBonus = Math.round((1 - seg / ring.r) * 150);
      f.score += 250 + centreBonus;
      f.ringsHit += 1;
      f.ringIndex += 1;
      f.message = f.ringIndex >= RINGS.length
        ? "Course clear! Bring her home to the strip."
        : `Ring ${f.ringsHit}/${RINGS.length}  +${250 + centreBonus}`;
      f.messageT = 3.2;
      events.push("ring");
    }
  }

  // --- ground contact -----------------------------------------------------
  const ground = groundHeight(f.pos.x, f.pos.z);
  if (f.pos.y <= ground + 1.6) {
    f.pos.y = ground + 1.6;
    const verdict = judgeLanding(f);
    if (verdict.ok) {
      f.state = "landed";
      f.score += verdict.points;
      f.lastGrade = verdict.grade;
      f.message = `${verdict.grade} landing  +${verdict.points}  —  final score ${f.score}`;
      events.push("landed");
    } else {
      f.state = "crashed";
      f.message = verdict.reason + "  Press R to fly again.";
      events.push("crashed");
    }
    f.messageT = 999;
  }
  return events;
}

export function segmentPointDistance(a, b, p) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz || 1e-9;
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2, 0, 1);
  return Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y, a.z + abz * t - p.z);
}

/** Judge a touchdown: must be on the strip, aligned, gentle and slow enough. */
export function judgeLanding(f) {
  const r = WORLD.runway;
  const along = f.pos.z - r.z;
  const across = f.pos.x - r.x;
  const onStrip = Math.abs(along) < r.length / 2 && Math.abs(across) < r.width / 2;
  if (!onStrip) {
    return { ok: false, reason: f.pos.y <= 2.2 ? "Ditched in the fjord." : "Touched down off the strip." };
  }
  const alignErr = Math.abs(wrapAngle(f.heading - r.heading));
  const alignErrRev = Math.abs(wrapAngle(f.heading - r.heading - Math.PI));
  if (Math.min(alignErr, alignErrRev) > 0.28) return { ok: false, reason: "Landed across the runway." };
  if (f.vy < -7.5) return { ok: false, reason: "Slammed in too hard." };
  if (f.speed > 62) return { ok: false, reason: "Too fast — ran out of strip." };
  if (Math.abs(f.roll) > 0.5) return { ok: false, reason: "Caught a wingtip." };

  const centre = 1 - Math.abs(across) / (r.width / 2);
  const gentleness = clamp(1 + f.vy / 7.5, 0, 1);
  const speedScore = clamp(1 - Math.max(0, f.speed - 34) / 30, 0, 1);
  const points = Math.round(300 + 350 * centre + 350 * gentleness + 200 * speedScore);
  const grade = points > 1050 ? "Silk-smooth" : points > 850 ? "Fine" : points > 650 ? "Firm" : "Bumpy but home";
  return { ok: true, points, grade };
}

export const knots = (ms) => Math.round(ms * 1.94384);
export const feet = (m) => Math.round(m * 3.28084);
export const headingDeg = (rad) => Math.round(((rad * 180 / Math.PI) % 360 + 360) % 360);
