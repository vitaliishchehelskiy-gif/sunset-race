import { lerp, smooth } from './rng';
import { BARSPIN, BIKEFLIP, CANCAN, CLAP, CRANKFLIP, NOFOOT, NOHAND, RUN, SEATGRAB, SUPERMAN, TABLE, TAILWHIP, XUP } from './tricks';

/** Where a hand or a foot goes; `off` 0 keeps it on the grip or the pedal. Metres from the resting handlebar. */
export interface Reach { off: number; x: number; y: number; z: number; roll: number; toe: number }
export interface Move {
  /** How much the body opens up, 0..1. */
  w: number;
  /** The bike: shift, tilt, and a full turn about its own long axis. */
  x: number; y: number; z: number; rx: number; ry: number; rz: number; flip: number;
  /** Turn of the bar, of the frame around the fork, of the cranks. Radians. */
  bar: number; whip: number; crank: number;
  /** Hands stay on the grips while the bar turns. */
  hold: boolean;
  /** The rider's gaze: up is positive, left is positive. Radians. */
  pitch: number; yaw: number;
  hands: [Reach, Reach]; feet: [Reach, Reach];
}
const reach = (): Reach => ({ off: 0, x: 0, y: 0, z: 0, roll: 0, toe: 0 });
export const still = (): Move => ({ w: 0, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, flip: 0, bar: 0, whip: 0, crank: 0, hold: false, pitch: 0, yaw: 0, hands: [reach(), reach()], feet: [reach(), reach()] });

const TAU = Math.PI * 2;
/** Rises from a0 to a1, stays, falls from b0 to b1. */
const env = (t: number, a0: number, a1: number, b0: number, b1: number) => smooth(a0, a1, t) * (1 - smooth(b0, b1, t));
const put = (r: Reach, off: number, x: number, y: number, z: number, roll = 0, toe = 0) => { r.off = off; r.x = x; r.y = y; r.z = z; r.roll = roll; r.toe = toe; };

/** Body and bike at moment `t` (0..1) of a pose. `wide` keeps hands on narrow screens, `turns` is 2 in high jumps. */
export function pose(id: number, t: number, side: number, turns: number, wide: number, m: Move) {
  Object.assign(m, { w: 0, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, flip: 0, bar: 0, whip: 0, crank: 0, hold: false, pitch: 0, yaw: 0 });
  for (const r of [...m.hands, ...m.feet]) put(r, 0, 0, 0, 0);
  if (id < 0) return m;
  const w = env(t, 0, 0.24, 0.74, 1), look = env(t, 0, 0.2, 0.66, 0.92), each = (fn: (i: 0 | 1, s: number) => void) => { fn(0, -1); fn(1, 1); };
  m.w = w;
  if (id === NOHAND) {
    // Arms thrown wide, a glance at one glove and then at the other.
    each((i, s) => put(m.hands[i], w, s * Math.min(0.5, wide), 0.44 + Math.sin(t * 20 + i) * 0.015, -0.08, -s * 0.5));
    m.pitch = 0.06 * look; m.yaw = Math.sin(t * TAU) * 0.26 * side;
  } else if (id === CLAP) {
    const beat = Math.abs(Math.cos(Math.min(1, Math.max(0, (t - 0.25) / 0.45)) * TAU));
    each((i, s) => put(m.hands[i], w, s * (0.045 + 0.17 * (1 - beat)), 0.33, 0.02, s * 1.35));
  } else if (id === BARSPIN) {
    // One hand throws the bar, both wait above it, then catch.
    m.bar = side * TAU * turns * smooth(0.12, 0.8, t);
    m.y = -0.1 * w; m.z = -0.05 * w;
    each((i, s) => put(m.hands[i], env(t, 0.02, 0.17, 0.76, 0.92), s * Math.min(0.44, wide - 0.05), 0.12 + (s === side ? 0.07 : 0) * Math.sin(t * 9), 0.2, -s * 0.25));
    m.pitch = -0.42 * look;
  } else if (id === XUP) {
    // The bar is turned as far as crossed arms allow, first one way, then a flick back.
    m.hold = true;
    m.bar = side * (2.5 * env(t, 0.04, 0.36, 0.62, 0.86) - 0.5 * env(t, 0.8, 0.9, 0.92, 1));
    m.y = -0.14 * w; m.z = -0.08 * w; m.rz = -side * 0.35 * w;
    m.pitch = -0.45 * look; m.yaw = side * 0.12 * look;
  } else if (id === TABLE) {
    m.x = -side * 0.1 * w; m.y = 0.06 * w; m.z = -0.06 * w; m.ry = side * 0.25 * w; m.rz = -side * 1.05 * w; m.bar = side * 0.45 * w; m.hold = true;
    m.pitch = -0.4 * look; m.yaw = side * 0.18 * look;
  } else if (id === SUPERMAN) {
    m.y = -0.16 * w; m.z = -0.42 * w; m.rx = 0.42 * w;
    each((i, s) => put(m.feet[i], w, s * 0.17, -0.1, 1.75, 0, -1.1));
    m.pitch = -0.3 * env(t, 0.1, 0.25, 0.35, 0.55);
  } else if (id === TAILWHIP) {
    // The frame sweeps once around the fork under raised feet.
    m.whip = side * TAU * turns * smooth(0.12, 0.8, t);
    m.y = -0.38 * w; m.z = -0.16 * w; m.rz = side * 0.22 * w; m.bar = -side * 0.25 * w; m.hold = true;
    each((i, s) => put(m.feet[i], env(t, 0.02, 0.18, 0.74, 0.9), s * 0.2, -0.33 + Math.sin(t * 14 + i * 3) * 0.05, 0.36 + s * side * 0.08, 0, -0.5));
    m.pitch = -0.88 * look; m.yaw = side * 0.22 * Math.sin(t * TAU) * look;
  } else if (id === CRANKFLIP) {
    // Feet kick the pedals round and hop over them.
    m.crank = -TAU * (turns + 1) * smooth(0.14, 0.76, t);
    m.y = -0.3 * w; m.z = -0.16 * w;
    each((i, s) => put(m.feet[i], env(t, 0.06, 0.18, 0.72, 0.84), s * 0.3, -0.62 + Math.sin(t * 16 + i * 2) * 0.06, 0.2, 0, 0.35));
    m.pitch = -0.92 * look; m.yaw = -side * 0.1 * look;
  } else if (id === NOFOOT) {
    // Both legs swing out wide, twice.
    const kick = Math.abs(Math.sin(smooth(0.05, 0.92, t) * TAU));
    m.y = -0.2 * w; m.z = -0.12 * w;
    each((i, s) => put(m.feet[i], env(t, 0.02, 0.14, 0.82, 0.96), s * (0.2 + 0.36 * kick), -0.74 + 0.22 * kick, 0.12 - 0.42 * kick, s * 0.5 * kick, 0.3 * kick));
    m.pitch = -0.74 * look; m.yaw = Math.sin(t * TAU) * 0.3 * side;
  } else if (id === RUN) {
    // Running on thin air above the pedals.
    m.y = -0.42 * w; m.z = -0.2 * w; m.rx = 0.12 * w;
    each((i, s) => {
      const a = t * TAU * 3.2 + (i ? Math.PI : 0);
      put(m.feet[i], env(t, 0.02, 0.14, 0.82, 0.96), s * 0.19, -0.66 + 0.2 * Math.max(0, Math.cos(a)), 0.2 - 0.36 * Math.sin(a), 0, -0.55 * Math.cos(a));
    });
    m.pitch = -0.78 * look;
  } else if (id === CANCAN) {
    // One leg goes over the top tube to the other side and back.
    const i = side > 0 ? 1 : 0, over = env(t, 0.06, 0.4, 0.58, 0.92), arc = Math.sin(over * Math.PI);
    m.y = -0.24 * w; m.z = -0.12 * w; m.rz = side * 0.4 * w; m.x = side * 0.06 * w;
    put(m.feet[i], env(t, 0, 0.08, 0.92, 1), side * lerp(0.17, -0.5, over), -0.74 + 0.5 * arc + 0.12 * over, 0.2 - 0.42 * over, -side * 0.4 * over, 0.4 * over);
    m.pitch = -0.72 * look; m.yaw = side * 0.34 * look;
  } else if (id === BIKEFLIP) {
    // Let go of everything, kick the bike round under yourself and catch it.
    m.flip = side * TAU * turns * smooth(0.12, 0.8, t);
    m.y = -0.26 * w - 0.2 * Math.sin(Math.PI * smooth(0.1, 0.86, t)); m.z = -0.34 * w;
    const free = env(t, 0.03, 0.15, 0.78, 0.9);
    each((i, s) => { put(m.hands[i], free, s * Math.min(0.46, wide), -0.02 + Math.sin(t * 13 + i * 2) * 0.03, 0.1, -s * 0.3); put(m.feet[i], free, s * 0.27, -0.42 + Math.sin(t * 12 + i * 3) * 0.05, 0.42, 0, -0.3); });
    m.pitch = -0.76 * look;
  } else if (id === SEATGRAB) {
    // One hand on the bar, the other on the saddle, legs flying out behind.
    const i = side > 0 ? 1 : 0;
    m.y = -0.2 * w; m.z = -0.42 * w; m.rx = 0.3 * w; m.rz = side * 0.15 * w;
    put(m.hands[i], w, side * 0.05, -0.38, 0.17, -side * 0.4);
    each((k, s) => put(m.feet[k], env(t, 0.02, 0.2, 0.76, 0.95), s * (0.24 + 0.1 * Math.sin(t * 9)), -0.3, 1.7, s * 0.2, -1.1));
    m.pitch = -0.62 * look; m.yaw = -side * 0.12 * look;
  }
  return m;
}
