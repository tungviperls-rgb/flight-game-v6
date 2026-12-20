// Logic tests for Sable Fjord Run. Run: node --test tools/flight.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { newFlight, step, judgeLanding, segmentPointDistance } from "../game/flight.js";
import { RINGS, WORLD, terrainHeight, channelCenter } from "../game/world.js";

const idle = { pitch: 0, roll: 0, throttleDelta: 0, brake: false };

test("flight advances north and burns time", () => {
  const f = newFlight();
  const z0 = f.pos.z;
  for (let i = 0; i < 120; i++) step(f, idle, 1 / 60);
  assert.ok(f.pos.z > z0 + 80, `z moved ${f.pos.z - z0}`);
  assert.ok(Math.abs(f.time - 2) < 0.05);
  assert.equal(f.state, "flying");
});

test("banking right turns the heading clockwise", () => {
  const f = newFlight();
  for (let i = 0; i < 180; i++) step(f, { ...idle, roll: 1 }, 1 / 60);
  assert.ok(f.heading > 0.25, `heading ${f.heading}`);
});

test("pulling up climbs and bleeds speed; pushing down dives faster", () => {
  const up = newFlight(); const down = newFlight();
  for (let i = 0; i < 240; i++) {
    step(up, { ...idle, pitch: 1 }, 1 / 60);
    step(down, { ...idle, pitch: -1 }, 1 / 60);
  }
  assert.ok(up.pos.y > down.pos.y + 60);
  assert.ok(down.speed > up.speed);
});

test("flying through the first ring scores and advances the course", () => {
  const f = newFlight();
  const ring = RINGS[0];
  f.pos = { x: ring.x, y: ring.y, z: ring.z - 60 };
  f.heading = 0; f.speed = 60;
  let sawRing = false;
  for (let i = 0; i < 180 && !sawRing; i++) {
    sawRing = step(f, idle, 1 / 60).includes("ring");
  }
  assert.ok(sawRing);
  assert.equal(f.ringsHit, 1);
  assert.equal(f.ringIndex, 1);
  assert.ok(f.score >= 250);
});

test("segment distance finds the closest approach to a ring centre", () => {
  const d = segmentPointDistance({ x: 0, y: 0, z: -10 }, { x: 0, y: 0, z: 10 }, { x: 3, y: 4, z: 0 });
  assert.ok(Math.abs(d - 5) < 1e-9);
});

test("a gentle centred touchdown on runway 36 is graded, not crashed", () => {
  const f = newFlight();
  f.pos = { x: WORLD.runway.x + 3, y: WORLD.runway.elev + 1.6, z: WORLD.runway.z - 120 };
  f.heading = 0; f.speed = 42; f.vy = -1.8; f.roll = 0.05;
  const v = judgeLanding(f);
  assert.equal(v.ok, true);
  assert.ok(v.points > 800, `points ${v.points}`);
});

test("hard, fast, sideways and off-strip touchdowns all fail", () => {
  const base = () => {
    const f = newFlight();
    f.pos = { x: WORLD.runway.x, y: WORLD.runway.elev + 1.6, z: WORLD.runway.z };
    f.heading = 0; f.speed = 42; f.vy = -1.8; f.roll = 0;
    return f;
  };
  const hard = base(); hard.vy = -11;
  assert.equal(judgeLanding(hard).ok, false);
  const fast = base(); fast.speed = 85;
  assert.equal(judgeLanding(fast).ok, false);
  const sideways = base(); sideways.heading = 1.2;
  assert.equal(judgeLanding(sideways).ok, false);
  const water = base(); water.pos = { x: channelCenter(0), y: 1.6, z: 0 };
  assert.equal(judgeLanding(water).ok, false);
});

test("descending onto the strip ends the flight as landed", () => {
  const f = newFlight();
  f.pos = { x: WORLD.runway.x, y: WORLD.runway.elev + 26, z: WORLD.runway.z - 330 };
  f.heading = 0; f.speed = 44; f.throttle = 0.25;
  for (let i = 0; i < 60 * 20 && f.state === "flying"; i++) {
    // Fly a sink-rate approach: steep far out, flaring to a gentle arrival.
    const agl = f.pos.y - WORLD.runway.elev;
    const wantVy = -Math.max(0.7, Math.min(5, agl * 0.35));
    const pitch = Math.max(-1, Math.min(1, Math.asin(wantVy / f.speed) / 0.42));
    step(f, { ...idle, pitch }, 1 / 60);
  }
  assert.equal(f.state, "landed", f.message);
  assert.ok(f.score > 0);
});

test("terrain is water in the channel and snowy on the high walls", () => {
  assert.ok(terrainHeight(channelCenter(0), 0) < 2);
  assert.ok(terrainHeight(channelCenter(0) + 2400, 0) > 300);
  assert.ok(Math.abs(terrainHeight(WORLD.runway.x, WORLD.runway.z) - WORLD.runway.elev) < 3);
});

test("stall sinks the plane when speed decays", () => {
  const f = newFlight();
  f.speed = 22; f.throttle = 0; f.pos.y = 500;
  const y0 = f.pos.y;
  let stalled = false;
  for (let i = 0; i < 120; i++) stalled = step(f, idle, 1 / 60).includes("stall") || stalled;
  assert.ok(stalled);
  assert.ok(f.pos.y < y0);
});
