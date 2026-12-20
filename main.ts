// Sable Fjord Run — typed entry point.
//
// The game itself ships as dependency-free ES modules under game/ so it runs
// from static files with no build step and no network. This file documents
// the public shapes for TypeScript consumers and boots the same entry the
// browser uses (index.html loads game/main.js directly).

export interface FlightState {
  pos: { x: number; y: number; z: number };
  heading: number; // radians, 0 = north
  pitch: number;
  roll: number;
  speed: number; // metres per second
  throttle: number; // 0..1
  vy: number;
  ringIndex: number;
  score: number;
  ringsHit: number;
  time: number;
  state: "flying" | "landed" | "crashed";
  message: string;
}

export interface FlightInput {
  pitch: number; // -1..1, positive pulls up
  roll: number; // -1..1, positive banks right
  throttleDelta: number;
  brake: boolean;
}

export type CameraMode = "chase" | "cockpit";

export interface View {
  flight: FlightState;
  camera: CameraMode;
  time: number;
  width: number;
  height: number;
  started: boolean;
  showHelp: boolean;
}

/** Boot the browser game (canvas, input, loop). No-op outside a browser. */
export async function boot(): Promise<void> {
  if (typeof document === "undefined") return;
  // @ts-expect-error plain-JS module, shapes documented above
  await import("./game/main.js");
}
