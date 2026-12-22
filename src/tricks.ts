/** Trick ids: 0..3 turn the whole bike while held, the rest are poses on a tap (see moves.ts). */
export const BACK = 0, FRONT = 1, SPIN = 2, ROLL = 3, NOHAND = 4, CLAP = 5, BARSPIN = 6, TABLE = 7, SUPERMAN = 8;
export const XUP = 9, TAILWHIP = 10, CRANKFLIP = 11, NOFOOT = 12, RUN = 13, CANCAN = 14, BIKEFLIP = 15, SEATGRAB = 16;
export const POSES = [NOHAND, CLAP, BARSPIN, TABLE, SUPERMAN, XUP, TAILWHIP, CRANKFLIP, NOFOOT, RUN, CANCAN, BIKEFLIP, SEATGRAB];
/** These go round twice when the jump is high enough. */
export const DOUBLES = new Set([BARSPIN, TAILWHIP, CRANKFLIP, BIKEFLIP]);

export interface Landed { id: number; n: number }

/** Deals tricks in random order without repeats, so a plain hold or tap never gets stale. */
export class Deck {
  private left: number[] = [];
  private last = -1;
  constructor(private all: number[]) {}
  /** `fits` leaves out what there is no time for; something is always dealt. */
  draw(fits: (id: number) => boolean = () => true): number {
    const pick = () => this.left.map((_, i) => i).filter((i) => this.left[i] !== this.last && fits(this.left[i]));
    let can = pick();
    if (!can.length) { this.left = [...this.all]; can = pick(); }
    const i = can.length ? can[Math.floor(Math.random() * can.length)] : 0;
    return (this.last = this.left.splice(i, 1)[0]);
  }
  reset() { this.left = []; this.last = -1; }
}

export const OVER = 0, SLIDE = 1, TUMBLE = 2, BACKSLAM = 3, WHIRL = 4, BELLY = 5;

export interface Fall {
  kind: number;
  /** +1 falls to the right, -1 to the left. */
  side: number;
  height: number;
  /** Orientation at the moment of impact, degrees. */
  pitch: number; roll: number; yaw: number;
}

/**
 * Fall keyframes. Rider: time, pitch, roll towards the fall side, yaw, down, forward, sideways.
 * Bike relative to the hands: x, y, z, pitch, yaw, roll towards the side. Degrees and metres.
 */
type Key = readonly number[];
export const FALLS: { keys: readonly Key[]; impacts: readonly (readonly [number, number])[]; scrape: number }[] = [
  { // Over the handlebar with a full somersault.
    scrape: 0.25, impacts: [[0.02, 0.6], [0.6, 1], [0.8, 0.45]],
    keys: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0.15, -38, 4, 0, -0.12, 0.35, 0, 0, -0.12, 0.05, -42, 0, 0],
      [0.38, -150, 12, 0, 0.25, 0.9, 0.1, 0.1, -0.1, 0.3, -120, 10, 10],
      [0.6, -285, 16, 0, 1.12, 1.1, 0.2, -0.5, -0.1, -0.5, -215, 30, 30],
      [0.8, -345, 8, 4, 1.24, 0.9, 0.2, -0.75, -0.75, -1.5, -320, 50, 70],
      [1.08, -352, 4, 6, 1.12, 0.6, 0.15, -0.7, -0.88, -1.7, -352, 60, 82],
      [1.5, -360, 0, 0, 0, 0, 0, 0, 0, 0, -360, 0, 0],
    ],
  },
  { // The front wheel washes out and both slide on their side.
    scrape: 1, impacts: [[0.24, 0.8], [0.5, 0.3]],
    keys: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0.22, -6, 48, 8, 0.8, 0, 0.35, -0.1, -0.5, -0.75, 0, 10, 50],
      [0.45, 4, 74, 14, 1.27, -0.1, 0.55, -0.4, -0.92, -1.9, 0, 45, 83],
      [0.95, 8, 66, 22, 1.3, -0.1, 0.5, -0.5, -0.95, -2.4, 0, 135, 86],
      [1.18, 2, 26, 8, 0.95, 0, 0.3, -0.1, -0.75, -1, 0, 70, 60],
      [1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
  { // Rolling along the ground like a log.
    scrape: 0.4, impacts: [[0.2, 0.7], [0.46, 1], [0.92, 0.5]],
    keys: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0.2, -10, 62, 0, 0.75, 0.1, 0.3, -0.15, -0.35, -0.25, -10, 0, 35],
      [0.46, -22, 185, -8, 1.18, 0.2, 0.55, -0.6, -0.2, -1, -70, 60, 130],
      [0.7, -8, 300, -4, 0.92, 0.2, 0.6, -0.8, -0.5, -1.8, -140, 160, 260],
      [0.92, 4, 372, 0, 1.24, 0.1, 0.5, -0.7, -0.95, -2, -20, 210, 275],
      [1.15, 0, 364, 0, 1, 0, 0.3, -0.5, -0.85, -1.5, 0, 280, 285],
      [1.5, 0, 360, 0, 0, 0, 0, 0, 0, 0, 0, 360, 360],
    ],
  },
  { // Stopped dead and thrown on the back, staring at the sky.
    scrape: 0.15, impacts: [[0.02, 1], [0.55, 0.9]],
    keys: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0.1, -16, 3, 0, 0.12, 0.3, 0, 0, 0, 0.06, -8, 12, 0],
      [0.34, 34, 8, -6, 0.6, -0.35, 0.05, 0.1, -0.3, -0.6, 25, 30, 35],
      [0.56, 82, 12, -8, 1.27, -0.6, 0.1, 0.2, -0.9, -1.3, 5, 40, 80],
      [0.92, 74, 9, -4, 1.24, -0.6, 0.1, 0.2, -0.92, -1.5, 0, 42, 84],
      [1.2, 16, 5, 0, 0.8, -0.3, 0.05, 0.1, -0.7, -0.9, 0, 25, 50],
      [1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
  { // High-side: tossed up, then whirling across the ground.
    scrape: 0.7, impacts: [[0.05, 0.4], [0.5, 1], [0.78, 0.35]],
    keys: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0.2, -14, -28, -20, -0.28, 0.2, 0.2, 0, -0.1, -0.1, 0, -25, -40],
      [0.48, -20, 38, -130, 0.95, 0.3, 0.55, -0.5, -0.5, -0.9, -60, -150, 40],
      [0.75, -4, 30, -255, 1.2, 0.2, 0.6, -0.5, -0.9, -1.8, -10, -290, 82],
      [1.02, 2, 14, -335, 1.2, 0.1, 0.4, -0.4, -0.93, -2, 0, -375, 86],
      [1.5, 0, 0, -360, 0, 0, 0, 0, 0, 0, 0, -360, 0],
    ],
  },
  { // Flat on the belly, sliding hands first.
    scrape: 0.9, impacts: [[0.02, 0.5], [0.4, 1]],
    keys: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0.18, -46, 0, 0, 0.2, 0.5, 0, 0.1, -0.15, 0.1, -32, 0, 15],
      [0.4, -24, 6, 3, 1.26, 1, 0, 0.75, -0.75, -0.3, -10, -20, 65],
      [0.62, 4, -6, 6, 1.33, 0.9, 0, 0.95, -0.92, -1.1, 0, -50, 85],
      [1, 7, 5, -4, 1.32, 0.6, 0, 0.9, -0.93, -1.5, 0, -95, 87],
      [1.2, 2, 2, 0, 0.9, 0.3, 0, 0.5, -0.7, -0.9, 0, -50, 55],
      [1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
];

/** Smooth interpolation through the keyframes (Catmull-Rom on uneven times). */
export function sampleFall(kind: number, t: number, out: number[]) {
  const K = FALLS[kind].keys, n = K.length;
  let i = 0;
  while (i < n - 2 && t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], p = K[Math.max(0, i - 1)], q = K[Math.min(n - 1, i + 2)];
  const h = b[0] - a[0], u = Math.min(1, Math.max(0, (t - a[0]) / h)), u2 = u * u, u3 = u2 * u;
  for (let c = 1; c < 13; c++) {
    const ma = i === 0 ? 0 : (b[c] - p[c]) / (b[0] - p[0]), mb = i === n - 2 ? 0 : (q[c] - a[c]) / (q[0] - a[0]);
    out[c] = (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * ma + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * h * mb;
  }
  return out;
}
