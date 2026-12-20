// Sable Fjord Run — browser bootstrap: canvas adapter, input, game loop.
// No network, no dependencies: open index.html from any static host.

import { newFlight, step } from "./flight.js";
import { drawScene } from "./render.js";

const canvas = document.getElementById("game");
const g = canvas.getContext("2d");

/** Adapt the renderer's command interface onto a real 2D canvas. */
function canvasAdapter() {
  return {
    sky(stops) {
      const grad = g.createLinearGradient(0, 0, 0, canvas.height);
      for (const [at, color] of stops) grad.addColorStop(at, color);
      g.globalAlpha = 1;
      g.fillStyle = grad;
      g.fillRect(0, 0, canvas.width, canvas.height);
    },
    poly(pts, fill, alpha = 1) {
      g.globalAlpha = alpha;
      g.fillStyle = fill;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
    },
    circle(x, y, r, fill, alpha = 1) {
      g.globalAlpha = alpha;
      g.fillStyle = fill;
      g.beginPath();
      g.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    },
    ellipse(x, y, rx, ry, fill, alpha = 1, rot = 0) {
      g.globalAlpha = alpha;
      g.fillStyle = fill;
      g.beginPath();
      g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    },
    ring(x, y, r, color, width, alpha = 1) {
      g.globalAlpha = alpha;
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    },
    line(x1, y1, x2, y2, color, width, alpha = 1) {
      g.globalAlpha = alpha;
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
      g.globalAlpha = 1;
    },
    rect(x, y, w, h, fill, alpha = 1) {
      g.globalAlpha = alpha;
      g.fillStyle = fill;
      g.fillRect(x, y, w, h);
      g.globalAlpha = 1;
    },
    text(str, x, y, size, color, align = "left", weight = "600", alpha = 1) {
      g.globalAlpha = alpha;
      g.fillStyle = color;
      g.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
      g.textAlign = align;
      g.textBaseline = "alphabetic";
      g.shadowColor = "rgba(5,8,16,0.65)";
      g.shadowBlur = Math.max(2, size * 0.14);
      g.fillText(str, x, y);
      g.shadowBlur = 0;
      g.globalAlpha = 1;
    },
  };
}
const ctx = canvasAdapter();

// ------------------------------------------------------------------- state
let flight = newFlight();
let camera = "chase";
let started = false;
let showHelp = false;
let paused = false;
const keys = new Set();
const mouse = { down: false, dx: 0, dy: 0, wheel: 0 };

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  canvas.style.width = window.innerWidth + "px";
  canvas.style.height = window.innerHeight + "px";
}
window.addEventListener("resize", resize);
resize();

window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  if (!started) { started = true; return; }
  keys.add(e.code);
  if (e.code === "KeyC") camera = camera === "chase" ? "cockpit" : "chase";
  if (e.code === "KeyH") showHelp = !showHelp;
  if (e.code === "KeyP") paused = !paused;
  if (e.code === "KeyR") { flight = newFlight(); paused = false; }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
canvas.addEventListener("pointerdown", (e) => {
  if (!started) { started = true; return; }
  mouse.down = true;
  mouse.x = e.clientX; mouse.y = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!mouse.down) return;
  mouse.dx += (e.clientX - mouse.x) / 90;
  mouse.dy += (e.clientY - mouse.y) / 90;
  mouse.x = e.clientX; mouse.y = e.clientY;
});
canvas.addEventListener("pointerup", () => { mouse.down = false; });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  mouse.wheel += e.deltaY < 0 ? 0.06 : -0.06;
}, { passive: false });

function readInput(dt) {
  const has = (...codes) => codes.some((c) => keys.has(c));
  let pitch = (has("ArrowUp", "KeyW") ? 1 : 0) + (has("ArrowDown", "KeyS") ? -1 : 0);
  let roll = (has("ArrowRight", "KeyD") ? 1 : 0) + (has("ArrowLeft", "KeyA") ? -1 : 0);
  // Mouse drag steers: pull down to climb, like a real stick.
  if (mouse.down || Math.abs(mouse.dx) > 0.01 || Math.abs(mouse.dy) > 0.01) {
    roll += Math.max(-1, Math.min(1, mouse.dx));
    pitch += Math.max(-1, Math.min(1, mouse.dy));
    mouse.dx *= Math.pow(0.02, dt);
    mouse.dy *= Math.pow(0.02, dt);
  }
  let throttleDelta = (has("ShiftLeft", "ShiftRight") ? 0.55 : 0)
    + (has("ControlLeft", "ControlRight") ? -0.55 : 0);
  if (mouse.wheel) { throttleDelta += mouse.wheel / Math.max(dt, 0.001) * 0.016; mouse.wheel = 0; }
  return {
    pitch: Math.max(-1, Math.min(1, pitch)),
    roll: Math.max(-1, Math.min(1, roll)),
    throttleDelta,
    brake: keys.has("Space"),
  };
}

// -------------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (started && !paused && !showHelp) {
    // Sub-step for stable ring/landing detection at low frame rates.
    const steps = Math.max(1, Math.round(dt / (1 / 120)));
    for (let i = 0; i < steps; i++) step(flight, readInput(dt / steps), dt / steps);
  }
  drawScene(ctx, {
    flight, camera, time: now / 1000,
    width: canvas.width, height: canvas.height,
    started, showHelp,
  });
  if (paused) {
    ctx.rect(0, 0, canvas.width, canvas.height, "#0a0f1c", 0.45);
    ctx.text("PAUSED — P to resume", canvas.width / 2, canvas.height / 2,
      canvas.height * 0.045, "#ffffff", "center", "700", 1);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
