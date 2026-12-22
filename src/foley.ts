/**
 * Natural sound material rendered straight into memory: no files, only physics-like recipes.
 * Noise is split into half-octave bands; how loud each band is, how it flickers and how fast it dies
 * was measured on field recordings, so a stone, a boot or a jacket keeps its real colour.
 */
export const RATE = 44100;
type Mono = Float32Array;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function noise(n: number) {
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return d;
}

/** Noise with the spectrum of wind and earth: equal power per octave. */
function pink(n: number) {
  const d = new Float32Array(n);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913;
    d[i] = (a + b + c + w * 0.1848) * 0.2;
  }
  return d;
}

/** One-pole low-pass, in place. */
function low(d: Mono, f: number) {
  const k = 1 - Math.exp((-2 * Math.PI * f) / RATE);
  let y = 0;
  for (let i = 0; i < d.length; i++) d[i] = y += (d[i] - y) * k;
  return d;
}
function high(d: Mono, f: number) {
  const l = low(d.slice(), f);
  for (let i = 0; i < d.length; i++) d[i] -= l[i];
  return d;
}
function level(d: Mono, peak: number) {
  let m = 1e-6;
  for (const v of d) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < d.length; i++) d[i] *= peak / m;
  return d;
}
/** Same average loudness for every loop, with rare peaks rounded off. */
function loud(d: Mono, rms: number) {
  let e = 0;
  for (const v of d) e += v * v;
  const k = rms / Math.sqrt(e / d.length + 1e-12);
  for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k);
  return d;
}
/** Blend the tail into the head so that loops have no seam. */
function seamless(d: Mono, over = 4000) {
  const n = d.length - over, o = d.slice(0, n);
  for (let i = 0; i < over; i++) {
    const t = i / over;
    o[i] = d[i] * Math.sqrt(t) + d[n + i] * Math.sqrt(1 - t);
  }
  return o;
}

/** A damped resonance of a metal tube. */
function ping(d: Mono, at: number, f: number, tau: number, amp: number) {
  const n = Math.min(d.length - at, Math.floor(tau * 6 * RATE)), w = (2 * Math.PI * f) / RATE, r = Math.exp(-1 / (tau * RATE));
  // Two-pole resonator: the same decaying sine without calling sin().
  const c = 2 * r * Math.cos(w), rr = r * r;
  let y1 = 0, y0 = amp * r * Math.sin(w);
  for (let i = 1; i < n; i++) { d[at + i] += y0; const y = c * y0 - rr * y1; y1 = y0; y0 = y; }
}

/** Band centres: 50 Hz to 12.8 kHz, half an octave apart. */
const BANDS = Array.from({ length: 17 }, (_, k) => 50 * Math.pow(2, k / 2));
/** Measured band levels, dB. */
const TRAIL = [-54, -51, -50, -50, -49, -47, -46, -45, -43, -42, -41, -40, -41, -44, -49, -52, -59];
const GRAVEL = [-56, -53, -51, -49, -47, -44, -43, -41, -39, -38, -38, -40, -40, -40, -40, -42, -48];
const SNOW = [-52, -48, -44, -41, -38, -37, -37, -39, -41, -43, -45, -47, -49, -52, -55, -59, -65];
const LEAVES = [-56, -54, -53, -52, -52, -51, -50, -48, -46, -44, -41, -39, -38, -37, -37, -39, -42];
const WIND = [-43, -41, -38, -35, -31, -30, -28, -29, -32, -36, -41, -45, -49, -52, -56, -60, -66];
const COAT = [-54, -52, -50, -49, -49, -49, -49, -49, -49, -48, -47, -46, -44, -41, -39, -39, -41];
const HUB = [-90, -85, -80, -74, -70, -66, -64, -61, -58, -54, -52, -48, -44, -39, -38, -41, -42];
const EARTH = [-22, -18, -16, -14, -13, -14, -15, -18, -21, -22, -25, -27, -28, -31, -33, -35, -37], EARTH_T = [80, 75, 70, 60, 50, 45, 35, 30, 40, 40, 45, 50, 40, 50, 55, 60, 70];
const WOOD = [-31, -28, -25, -22, -22, -19, -15, -19, -16, -16, -17, -23, -27, -32, -35, -39, -44], WOOD_T = [70, 80, 90, 65, 60, 50, 38, 42, 28, 22, 20, 20, 25, 30, 35, 35, 35];
const BODY = [-21, -17, -14, -13, -13, -14, -17, -18, -20, -20, -24, -27, -29, -32, -35, -39, -45], BODY_T = [85, 85, 80, 80, 60, 60, 70, 60, 60, 70, 70, 70, 70, 65, 65, 65, 65];
const STEEL = [-39, -36, -33, -29, -25, -22, -17, -11, -12, -18, -22, -25, -26, -23, -24, -27, -32], STEEL_T = [80, 80, 90, 90, 100, 120, 130, 140, 140, 130, 120, 110, 90, 80, 60, 55, 50];
const CHAIN = [-67, -64, -61, -56, -52, -48, -44, -41, -38, -35, -33, -30, -27, -24, -21, -19, -23], CHAIN_T = BANDS.map(() => 38);
const STONE = [-32, -31, -29, -28, -26, -25, -22, -18, -15, -12, -10, -12, -17, -19, -23, -27, -32], STONE_T = BANDS.map((_, k) => 26 - k);

let white: Mono | null = null;
/** Noise in one band, average loudness 1. */
function strip(n: number, f: number) {
  white ??= noise(RATE * 7);
  const w = (2 * Math.PI * f) / RATE, al = Math.sin(w) / 5.74, b = al / (1 + al), a1 = (-2 * Math.cos(w)) / (1 + al), a2 = (1 - al) / (1 + al);
  const d = new Float32Array(n), len = white.length, warm = Math.min(6000, Math.floor((RATE / f) * 12));
  let j = Math.floor(Math.random() * len), x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = -warm; i < n; i++) {
    const x = white[j], y = b * (x - x2) - a1 * y1 - a2 * y2;
    if (++j === len) j = 0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    if (i >= 0) d[i] = y;
  }
  // White noise of ±1 has power 1/3; a band-pass keeps its share of it.
  const k = 1 / Math.sqrt((1 / 3) * b + 1e-12);
  for (let i = 0; i < n; i++) d[i] *= k;
  return d;
}
const gain = (db: number) => Math.pow(10, db / 20);

/**
 * Endless rolling texture. Stones come at random, each excites a few neighbouring bands and dies in `tau` seconds;
 * `floor` is the part of the sound that never breaks up.
 */
function texture(levels: number[], rate: number, tau: number, floor: number, sec = 6) {
  const STEP = 64, n = Math.floor(sec * RATE), m = Math.ceil(n / STEP) + 1, out = new Float32Array(n), env = BANDS.map(() => new Float32Array(m));
  const p = (rate * STEP) / RATE, now = new Float32Array(17), slow = swell(m, (0.9 * RATE) / (RATE / STEP), 0.16);
  for (let i = 0; i < m; i++) {
    for (let q = p; q > 0 && Math.random() < q; q--) {
      const c = Math.floor(Math.random() * 17), a = Math.min(6, Math.pow(1 - Math.random(), -0.5) - 0.9);
      for (let k = 0; k < 17; k++) now[k] += a * (Math.exp(-Math.abs(k - c) * 0.8) + 0.12);
    }
    for (let k = 0; k < 17; k++) {
      env[k][i] = now[k];
      now[k] *= Math.exp(-STEP / RATE / (tau * (1.5 - k * 0.05)));
    }
  }
  BANDS.forEach((f, k) => {
    const e = env[k], d = strip(n, f);
    let q = 0;
    for (const v of e) q += v * v;
    const norm = (1 - floor) / Math.sqrt(q / m + 1e-9), g = gain(levels[k] + 40);
    for (let i = 0; i < n; i++) {
      const x = i / STEP, a = Math.floor(x), t = x - a;
      out[i] += d[i] * g * (floor + norm * (e[a] * (1 - t) + (e[a + 1] ?? 0) * t)) * slow[a];
    }
  });
  return loud(seamless(out, 12000), 0.11);
}

/** One or several blows: [seconds, strength]. Every blow has a colour of its own. */
function blows(sec: number, levels: number[], t20: number[], hits: number[][], vary = 3.5) {
  const n = Math.floor(sec * RATE), out = new Float32Array(n);
  BANDS.forEach((f, k) => {
    const d = strip(n, f), dec = Math.exp(-2303 / (t20[k] * RATE)), g = hits.map((h) => gain(levels[k] + 20 + rnd(-vary, vary)) * h[1]), at = hits.map((h) => Math.floor(h[0] * RATE));
    let e = 0, y = 0;
    for (let i = 0; i < n; i++) {
      for (let h = 0; h < at.length; h++) if (at[h] === i) e += g[h];
      y += (e - y) * 0.035;
      e *= dec;
      out[i] += d[i] * y;
    }
  });
  for (let i = 0; i < 1500; i++) out[n - 1 - i] *= i / 1500;
  return out;
}
function mix(a: Mono, b: Mono, k: number) { for (let i = 0; i < Math.min(a.length, b.length); i++) a[i] += b[i] * k; return a; }
/** Blows one after another, each a bit weaker. */
function tumble(first: number, count: number, gap0: number, gap1: number, fade: number) {
  const h = [[first, 1]];
  for (let i = 1; i < count; i++) h.push([h[i - 1][0] + rnd(gap0, gap1), Math.pow(fade, i) * rnd(0.55, 1.1)]);
  return h;
}

/** Slow random swell around 1. */
function swell(n: number, f: number, depth: number) {
  const g = low(low(noise(n), f), f);
  let e = 0;
  for (const v of g) e += v * v;
  const k = depth / Math.sqrt(e / n + 1e-12);
  for (let i = 0; i < n; i++) g[i] = Math.max(0.05, 1 + g[i] * k);
  return g;
}

function wind() {
  // Air across the ears: steady colour, slow breath.
  return low(texture(WIND, 30, 0.12, 0.8, 7), 1400);
}

/** Boards under the wheels. */
function planks() {
  const h: number[][] = [];
  for (let t = 0.01; t < 3.8; t += rnd(0.062, 0.09)) h.push([t, rnd(0.35, 1)]);
  return loud(seamless(blows(4, WOOD, WOOD_T.map((t) => t * 0.7), h), 5000), 0.12);
}

/** Freehub: separate dry ticks, none like the last. */
function ratchet() {
  const h: number[][] = [];
  for (let i = 0; i < 67; i++) h.push([(i + rnd(0, 0.06)) / 34 + 0.002, rnd(0.6, 1)]);
  return level(blows(67 / 34 + 0.003, HUB, BANDS.map(() => 7), h, 2), 0.5);
}

/** Wheel, boots and earth meet: a dry slap with no drum in it. */
const land = () => level(blows(0.5, EARTH, EARTH_T, [[0.003, 1], [rnd(0.02, 0.04), rnd(0.4, 0.7)], [rnd(0.05, 0.09), rnd(0.15, 0.35)]]), 0.95);
/** A person hits the ground piece by piece: hip, shoulder, arm. */
const body = () => level(blows(0.75, BODY, BODY_T, tumble(0.003, 5, 0.025, 0.085, 0.8)), 0.95);
const knock = () => level(blows(0.4, WOOD, WOOD_T, [[0.003, 1], [0.016, 0.6]]), 0.9);

/** One stone kicked by the tyre. */
const stone = () => level(blows(0.12, STONE, STONE_T, [[0.002, 1], [rnd(0.008, 0.02), rnd(0.2, 0.6)]], 6), 0.7);
/** The wheel drops into a rut. */
const jolt = () => level(blows(0.22, EARTH, EARTH_T.map((t) => t * 0.55), [[0.002, 1], [0.014, 0.4]], 5), 0.8);

/** A bike dropped on the ground: tubes jump and ring, the chain slaps after them. */
function clatter(sec: number, hits: number) {
  const h = tumble(0.003, hits, 0.018, 0.09, 0.86), d = blows(sec, STEEL, STEEL_T, h, 5);
  level(d, 1);
  for (const [t, a] of h) for (let m = 0; m < 5; m++) ping(d, Math.floor(t * RATE), rnd(480, 1500), rnd(0.015, 0.045), a * rnd(0.02, 0.09));
  return level(mix(d, level(blows(sec, CHAIN, CHAIN_T, tumble(0.02, hits, 0.03, 0.1, 0.9)), 1), 0.4), 0.85);
}
/** Chain and cables slapping the frame. */
const rattle = () => level(mix(level(blows(0.35, CHAIN, CHAIN_T, tumble(0.003, 4, 0.02, 0.06, 0.7)), 1), level(blows(0.35, WOOD, WOOD_T, [[0.003, 1]]), 1), 0.5), 0.7);

/** Pebbles raining back down. */
function debris() {
  const h: number[][] = [];
  for (let i = 0; i < 38; i++) { const t = Math.pow(Math.random(), 1.5); h.push([0.01 + t, (1.1 - t) * Math.pow(Math.random(), 1.6)]); }
  return level(blows(1.2, STONE, STONE_T, h, 6), 0.6);
}

/** Jacket and trousers snapping in the wind. */
function cloth() {
  return level(blows(0.75, COAT, BANDS.map(() => 75), Array.from({ length: 9 }, (_, i) => [0.01 + i * 0.05 + rnd(0, 0.03), Math.sin((Math.PI * (i + 1)) / 10) * rnd(0.4, 1)]), 4), 0.6);
}

/** Soft kick for the band. */
function kick() {
  const n = Math.floor(0.4 * RATE), d = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    ph += (2 * Math.PI * (47 + 55 * Math.exp(-t / 0.028))) / RATE;
    d[i] = Math.sin(ph) * Math.exp(-t / 0.1) * Math.min(1, t / 0.003);
  }
  return d;
}

/** Mellow electric piano: a sine bent by its own octave, two of them slightly apart. */
function note(f: number, sec: number) {
  const n = Math.floor(sec * RATE), d = new Float32Array(n), w = (2 * Math.PI * f) / RATE;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, bend = 0.75 * Math.exp(-t / 0.35) + 0.12, a = Math.min(1, t / 0.006) * Math.exp(-t / (sec * 0.3)) * Math.min(1, (n - i) / 4000);
    d[i] = (Math.sin(w * i + bend * Math.sin(w * i)) + 0.6 * Math.sin(w * 1.0025 * i + bend * 0.6 * Math.sin(w * 2 * i))) * a;
  }
  return level(low(d, 2600), 0.7);
}

/** Diffuse darkening tail, no separate reflections: those ring like a tin can. */
function echo(sec: number, dark: number) {
  const n = Math.floor(sec * RATE), d = noise(n);
  let y = 0, z = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n, k = 1 - Math.exp((-2 * Math.PI * (dark * Math.pow(1 - t, 2) + 200)) / RATE);
    y += (d[i] - y) * k; z += (y - z) * k;
    d[i] = z * Math.pow(1 - t, 3) * Math.min(1, i / 1300);
  }
  return level(high(d, 120), 0.6);
}

/** Drops on leaves, ground and helmet: a dense hiss with separate taps in it. */
const rain = () => texture([-60, -58, -56, -54, -52, -50, -48, -46, -44, -42, -41, -40, -40, -41, -43, -46, -50], 420, 0.012, 0.45);
/** A long uneven roll that starts sharp and sinks into the ground. */
function thunder() {
  const n = Math.floor(5 * RATE), d = noise(n), h = Array.from({ length: 9 }, (_, i) => [Math.floor((i ? rnd(0.1, 2.6) : 0) * RATE), i ? rnd(0.25, 0.8) : 1]);
  let y = 0, z = 0, e = 0, a = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, k = 1 - Math.exp((-2 * Math.PI * (70 + 900 * Math.exp(-t * 2.2))) / RATE);
    for (const [at, v] of h) if (at === i) e += v;
    e *= 1 - 1.5 / RATE;
    a += (e - a) * 0.0012;
    y += (d[i] - y) * k; z += (y - z) * k;
    d[i] = z * a * Math.min(1, (n - i) / RATE) / Math.sqrt(k);
  }
  return level(high(d, 35), 0.95);
}

export const RECIPES = {
  rain, thunder,
  wind, windB: wind,
  dirt: () => texture(TRAIL, 55, 0.018, 0.08),
  sand: () => texture(GRAVEL.map((v, k) => v - (k > 5 && k < 11 ? 4 : 0)), 500, 0.02, 0.5),
  snow: () => texture(SNOW, 32, 0.03, 0.06),
  leaves: () => texture(LEAVES, 80, 0.022, 0.15),
  ash: () => texture(GRAVEL, 80, 0.014, 0.1),
  planks, ratchet, debris, cloth, kick,
  air: () => loud(seamless(pink(RATE * 3)), 0.2),
  scrape: () => texture(GRAVEL.map((v, k) => v + (k > 3 && k < 9 ? 3 : 0)), 240, 0.03, 0.25, 4),
  land, land2: land, land3: land, body, body2: body, body3: body, knock,
  clang: () => clatter(0.8, 7), clang2: () => clatter(0.65, 5), rattle,
  stone, stone2: stone, stone3: stone, jolt, jolt2: jolt, jolt3: jolt,
  echoL: () => echo(1.8, 2600), echoR: () => echo(1.8, 2600), caveL: () => echo(1.4, 1900), caveR: () => echo(1.4, 1900),
};
export type Recipe = keyof typeof RECIPES;

/** One buffer by name; `s45` is the piano key for MIDI note 45. */
export function renderJob(key: string): Float32Array {
  if (key in RECIPES) return RECIPES[key as Recipe]();
  const m = Number(key.slice(1));
  return note(440 * Math.pow(2, (m - 69) / 12), m < 54 ? 3.2 : 2.6);
}
