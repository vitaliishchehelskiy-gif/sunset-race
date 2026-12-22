import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { paint, sculpt } from './models';

/** Bike space: the origin is the middle of the handlebar, +X right, +Z towards the rider. */
export type Geo = THREE.BufferGeometry;
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const CRANK = V(0, -0.64, 0.42), FRONT_HUB = V(0, -0.68, -0.32), REAR_HUB = V(0, -0.68, 0.86);
/** Pedal offset from the crank axle: sideways and along the arm. */
export const PEDAL = { side: 0.165, arm: 0.165 };

// ---- skins -----------------------------------------------------------------

/** Colours that skins may replace, as painted by the builders. */
export const PAINT = {
  frame: ['#c8502c'], fork: ['#d9b56a'], tube: ['#30333d'], tyre: ['#16171b', '#1c1d22'], rim: ['#3d3128'], spoke: ['#c9cdd8'], seat: ['#1f1416'],
  glove: ['#24282e', '#1f2328'], knuckle: ['#1d2a30'], cuff: ['#b4532c'], sleeve: ['#323c48'], sleeve2: ['#3a2f52'],
  pants: ['#2c3a2a'], pad: ['#142018'], sock: ['#d6cfc4'], shoe: ['#7a1f2c'], sole: ['#f0ece0'],
};
export type Part = keyof typeof PAINT;
/** `fade` is a second frame colour towards the rear wheel. */
export type Skin = Partial<Record<Part, string>> & { gloss?: number; fade?: string };
export type Kind = 'trail' | 'enduro' | 'dh' | 'bmx' | 'city' | 'fat' | 'chopper' | 'moto' | 'neon';
export type Fork = 'single' | 'dual' | 'rigid';

export const BIKES: (Skin & { kind: Kind; legs: Fork; hang?: 'fender' | 'basket' })[] = [
  { kind: 'trail', legs: 'single' },
  { kind: 'enduro', legs: 'single', frame: '#12808f', fork: '#cfd6dd', tube: '#1c2a33' },
  { kind: 'trail', legs: 'single', frame: '#d8b80e', fork: '#22242b', hang: 'fender' },
  { kind: 'city', legs: 'rigid', frame: '#5f9c7c', fork: '#d8d2c4', tube: '#8a8f98', tyre: '#b89a72', seat: '#6b4026', hang: 'basket' },
  { kind: 'enduro', legs: 'single', frame: '#e0951a', fork: '#e0951a', tube: '#b9781a', gloss: 0.16 },
  { kind: 'bmx', legs: 'rigid', frame: '#b9bdc8', tube: '#b9bdc8', seat: '#a81f24', gloss: 0.2 },
  { kind: 'dh', legs: 'dual', frame: '#a3161c', fork: '#d9a441' },
  { kind: 'fat', legs: 'rigid', frame: '#d4611b', fork: '#d4611b' },
  { kind: 'chopper', legs: 'dual', frame: '#5a1450', fork: '#d5d8e0', tube: '#c9cdd8', seat: '#7a2a1c', gloss: 0.14 },
  { kind: 'moto', legs: 'dual', frame: '#e8e4da', fork: '#2b2d36', seat: '#1a1b21', hang: 'fender' },
  { kind: 'neon', legs: 'dual', frame: '#14161f', fork: '#2a2d3a', seat: '#14161f', gloss: 0.2 },
];
export const PAINTS: Skin[] = [
  {}, { frame: '#a81414' }, { frame: '#1746b0' }, { frame: '#d8437f' }, { frame: '#e9e4d8' }, { frame: '#15161a', gloss: 0.75 },
  { frame: '#c9cdd8', gloss: 0.06 }, { frame: '#12a08c', fade: '#6a1fb0', gloss: 0.18 }, { frame: '#f2a01e', fade: '#c4164a', gloss: 0.18 },
];
/** `style` picks the shape of the wheel, see wheel(). */
export const WHEELS: (Skin & { style: number })[] = [
  { style: 0, rim: '#31343f' }, { style: 1, rim: '#b9bdc8' }, { style: 0, rim: '#a81414', spoke: '#2a2c34' }, { style: 2, rim: '#22242b' },
  { style: 0, rim: '#c8922a', spoke: '#e0b04a' }, { style: 3, rim: '#e9e4d8' }, { style: 4, rim: '#2a2d3a' },
];
export const BARS: Skin[] = [{}, { tube: '#9c2418' }, { tube: '#a9aeb8' }, {}, {}, { tube: '#b9bdc8' }, {}, { tube: '#22242b' }];
export const GLOVES: Skin[] = [
  {}, { glove: '#9c1f18', knuckle: '#2a1512', cuff: '#e8dcc8', sleeve: '#3a2a2a' }, { glove: '#2f9379', knuckle: '#123c33', cuff: '#e6d9b8', sleeve: '#24453f' },
  { glove: '#17181c', knuckle: '#d9d5c8', cuff: '#d9d5c8', sleeve: '#1c1d22' }, { glove: '#b87a14', knuckle: '#5a3808', cuff: '#e9c25a', sleeve: '#2a2438' },
  { glove: '#1c4fae', knuckle: '#f0ece0', cuff: '#f0ece0' }, { glove: '#6a4326', knuckle: '#4a2c18', cuff: '#c9a06a' },
];
export const JACKETS: Skin[] = [
  {}, { sleeve: '#d6a412', cuff: '#22242b' }, { sleeve: '#3d5f8f', sleeve2: '#4a6f9f', cuff: '#c9b28a' }, { sleeve: '#e9e4d8', sleeve2: '#a81414', cuff: '#a81414' },
  { sleeve: '#4a2b1a', cuff: '#2c190f' }, { sleeve: '#c4376f', sleeve2: '#2b7f9c', cuff: '#f2d04a' },
];
export const SHOES: Skin[] = [
  { pants: '#66789a', pad: '#1a1d24', sock: '#d6cfc4', shoe: '#7a2a1c', sole: '#e6e0d2' }, { pants: '#3c5a94', pad: '#2b4272', sock: '#f0ece0', shoe: '#e9e4d8', sole: '#c8502c' },
  { pants: '#3a3c46', pad: '#a81414', sock: '#a81414', shoe: '#a81414', sole: '#f0ece0' }, { pants: '#6b6a45', pad: '#3c3a28', sock: '#c9a06a', shoe: '#5a3a20', sole: '#2a1c12' },
  { pants: '#2f9379', pad: '#123c33', sock: '#f2d04a', shoe: '#f2d04a', sole: '#ffffff' }, { pants: '#3d2a5c', pad: '#6a35b8', sock: '#35d0c8', shoe: '#6a35b8', sole: '#35d0c8' },
];

// ---- building blocks -------------------------------------------------------

export const between = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, color: string, seg = 16): Geo => {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
  return paint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color, 0, true);
};
export const pill = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: string): Geo => {
  const d = b.clone().sub(a), g = new THREE.CapsuleGeometry(r, d.length(), 5, 12);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
  return paint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color, 0, true);
};
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, rx = 0, rz = 0, r = 0.008): Geo =>
  paint(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)).rotateX(rx).rotateZ(rz).translate(x, y, z), c, 0, true);
export const tube = (pts: THREE.Vector3[], r: number, c: string, n = 30): Geo =>
  paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, 12), c, 0, true);
/** Part of a mudguard around a hub. */
export const guard = (hub: THREE.Vector3, r: number, w: number, from: number, to: number, c: string): Geo =>
  paint(new THREE.CylinderGeometry(r, r, w, 28, 1, true, from, to - from).rotateZ(Math.PI / 2).translate(0, hub.y, hub.z), c, 0, true);
const spring = (a: THREE.Vector3, b: THREE.Vector3, r: number, turns: number, c: string) => {
  const up = b.clone().sub(a), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up.clone().normalize()), pts: THREE.Vector3[] = [];
  for (let i = 0; i <= turns * 10; i++) { const k = i / (turns * 10), t = k * turns * Math.PI * 2; pts.push(V(Math.cos(t) * r, k * up.length(), Math.sin(t) * r).applyQuaternion(q).add(a)); }
  return paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 14, 0.006, 6), c, 0, true);
};
const plate = (pts: [number, number][], w: number, c: string) => {
  // Side silhouette in (z, y), extruded across the bike.
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  return paint(new THREE.ExtrudeGeometry(s, { depth: w, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -w / 2).rotateY(Math.PI / 2), c, 0, true);
};

/** Meshes are grouped by material: painted metal, rubber and cloth, light. */
export interface Built { metal: Geo[]; rubber: Geo[]; glow: Geo[] }
const F = '#c8502c', D = '#3a3d48', T = '#30333d', S = '#1f1416', NEON = '#28e0ff';

function saddle(y: number, z: number, long = 0.27, w = 0.13, tilt = 0) {
  return [box(w, 0.045, long * 0.6, 0, y, z + long * 0.2, S, tilt, 0, 0.02), box(w * 0.42, 0.036, long * 0.75, 0, y + 0.002, z - long * 0.2, S, tilt, 0, 0.017)];
}

export function frame(kind: Kind): Built {
  const metal: Geo[] = [], rubber: Geo[] = [], glow: Geo[] = [], C = CRANK, R = REAR_HUB, fat = kind === 'fat', hw = fat ? 0.085 : 0.06;
  const pair = (fn: (s: number) => void) => { fn(-1); fn(1); };
  const head = () => metal.push(between(V(0, -0.02, 0.055), V(0, -0.2, -0.05), 0.027, 0.034, F));
  const stays = (r = 0.013, top = V(0, -0.2, 0.57)) => pair((s) => metal.push(
    between(V(s * 0.045, C.y, C.z + 0.02), V(s * hw, R.y, R.z), r, r * 0.85, F), between(V(s * 0.028, top.y, top.z), V(s * hw, R.y, R.z), r * 0.85, r * 0.8, F)));
  const post = (from: THREE.Vector3, to: THREE.Vector3) => metal.push(between(from, to, 0.0135, 0.0135, T), between(from, from.clone().lerp(to, 0.08), 0.022, 0.022, D));
  if (kind !== 'moto') head();
  pair((s) => metal.push(between(V(s * hw * 0.6, R.y, R.z), V(s * (hw + 0.014), R.y, R.z), 0.014, 0.014, D)));

  if (kind === 'trail' || kind === 'fat') {
    metal.push(tube([V(0, -0.15, -0.01), V(0, -0.36, 0.12), V(0, C.y, C.z)], 0.033, F), tube([V(0, -0.06, 0.07), V(0, -0.13, 0.3), V(0, -0.24, 0.56)], 0.023, F), between(V(0, C.y, C.z), V(0, -0.2, 0.575), 0.021, 0.019, F));
    post(V(0, -0.2, 0.575), V(0, -0.07, 0.625));
    stays(fat ? 0.017 : 0.013);
    rubber.push(...saddle(-0.05, 0.64));
    if (fat) rubber.push(plate([[0.15, -0.2], [0.5, -0.3], [0.44, -0.52], [0.2, -0.36]], 0.05, '#5a4630'), box(0.07, 0.09, 0.14, 0, -0.12, 0.83, '#5a4630', -0.2, 0, 0.03));
    else rubber.push(between(V(0, -0.33, 0.155), V(0, -0.5, 0.3), 0.036, 0.036, '#dfe6e8'), between(V(0, -0.29, 0.12), V(0, -0.33, 0.155), 0.018, 0.024, D));
  } else if (kind === 'enduro' || kind === 'dh') {
    const dh = kind === 'dh';
    metal.push(tube([V(0, -0.14, -0.01), V(0, -0.4, 0.1), V(0, C.y + 0.02, C.z - 0.02)], 0.043, F), tube([V(0, -0.05, 0.07), V(0, -0.2, 0.28), V(0, -0.3, 0.52)], 0.029, F),
      between(V(0, C.y, C.z), V(0, -0.28, 0.54), 0.03, 0.022, F), between(V(-0.045, C.y + 0.1, C.z + 0.02), V(0.045, C.y + 0.1, C.z + 0.02), 0.02, 0.02, D));
    post(V(0, -0.28, 0.54), V(0, -0.1, 0.61));
    // Swingarm, rocker and shock.
    pair((s) => metal.push(tube([V(s * 0.045, C.y + 0.08, C.z + 0.03), V(s * 0.062, C.y + 0.02, 0.62), V(s * hw, R.y, R.z)], 0.017, F), tube([V(s * 0.035, -0.33, 0.46), V(s * 0.05, -0.42, 0.66), V(s * hw, R.y, R.z)], 0.012, F),
      plate([[0.36, -0.27], [0.47, -0.31], [0.55, -0.27], [0.45, -0.36]], 0.008, D).translate(s * 0.035, 0, 0)));
    const a = V(0, -0.3, 0.38), b = V(0, -0.47, 0.2);
    metal.push(between(a, b, 0.012, 0.012, '#c9cdd8'), between(a, a.clone().lerp(b, 0.2), 0.024, 0.024, D), between(b.clone().lerp(a, 0.2), b, 0.024, 0.024, D));
    if (dh) metal.push(spring(a.clone().lerp(b, 0.16), b.clone().lerp(a, 0.16), 0.03, 7, '#e8b02a')); else metal.push(between(a.clone().lerp(b, 0.2), a.clone().lerp(b, 0.62), 0.023, 0.023, '#d9b56a'));
    rubber.push(...saddle(-0.08, 0.63, 0.26, 0.12));
    if (dh) rubber.push(plate([[-0.02, -0.2], [0.1, -0.34], [0.3, -0.56], [0.26, -0.6], [0.02, -0.4]], 0.1, '#1a1b21'));
  } else if (kind === 'bmx') {
    metal.push(between(V(0, -0.16, -0.03), V(0, C.y, C.z), 0.022, 0.022, F), between(V(0, -0.06, 0.05), V(0, -0.3, 0.55), 0.018, 0.018, F), between(V(0, C.y, C.z), V(0, -0.28, 0.555), 0.016, 0.016, F));
    post(V(0, -0.28, 0.555), V(0, -0.2, 0.58));
    stays(0.0105, V(0, -0.29, 0.55));
    rubber.push(...saddle(-0.18, 0.59, 0.22, 0.1, 0.25));
    pair((s) => { for (const h of [FRONT_HUB, R]) metal.push(between(V(s * 0.075, h.y, h.z), V(s * 0.17, h.y, h.z), 0.02, 0.02, '#c9cdd8')); });
  } else if (kind === 'city') {
    metal.push(tube([V(0, -0.08, 0.05), V(0, -0.4, 0.14), V(0, -0.56, 0.3), V(0, C.y, C.z)], 0.024, F), tube([V(0, -0.16, 0), V(0, -0.5, 0.12), V(0, -0.62, 0.28), V(0, C.y - 0.01, C.z)], 0.021, F), between(V(0, C.y, C.z), V(0, -0.24, 0.57), 0.019, 0.019, F));
    post(V(0, -0.24, 0.57), V(0, -0.05, 0.63));
    stays(0.011, V(0, -0.3, 0.55));
    metal.push(guard(R, 0.395, 0.07, -0.4, 2.2, F), guard(FRONT_HUB, 0.395, 0.07, -0.9, 1.5, F));
    pair((s) => metal.push(tube([V(s * 0.05, -0.29, 0.62), V(s * 0.055, -0.27, 0.8), V(s * 0.055, -0.27, 1.08)], 0.006, '#c9cdd8'), between(V(s * 0.055, -0.27, 1), V(s * 0.06, R.y, R.z), 0.005, 0.005, '#c9cdd8')));
    for (let i = 0; i < 5; i++) metal.push(between(V(-0.055, -0.27, 0.7 + i * 0.09), V(0.055, -0.27, 0.7 + i * 0.09), 0.004, 0.004, '#c9cdd8'));
    rubber.push(...saddle(-0.03, 0.64, 0.28, 0.17), plate([[0.34, -0.55], [0.84, -0.63], [0.84, -0.7], [0.4, -0.75], [0.3, -0.66]], 0.012, S).translate(0.07, 0, 0), box(0.03, 0.03, 0.02, 0, -0.42, 1.24, '#e0301c'));
  } else if (kind === 'chopper') {
    metal.push(tube([V(0, -0.06, 0.06), V(0, -0.16, 0.28), V(0, -0.33, 0.52), V(0, -0.5, 0.72)], 0.03, F, 40), tube([V(0, -0.17, -0.02), V(0, -0.5, 0.1), V(0, C.y, C.z)], 0.028, F, 40), between(V(0, C.y, C.z), V(0, -0.3, 0.47), 0.02, 0.02, F));
    stays(0.015, V(0, -0.36, 0.56));
    metal.push(paint(sculpt(new THREE.SphereGeometry(1, 24, 16).scale(0.075, 0.07, 0.17).rotateX(0.42), 0.004, 5).translate(0, -0.1, 0.24), F, 0, true), guard(R, 0.4, 0.09, 0.2, 2.3, F));
    pair((s) => metal.push(tube([V(s * 0.065, -0.24, 0.86), V(s * 0.065, 0.05, 0.98), V(s * 0.055, 0.22, 1.02), V(0, 0.27, 1.03)], 0.009, '#c9cdd8'), between(V(s * 0.065, -0.24, 0.86), V(s * 0.065, R.y, R.z), 0.008, 0.008, '#c9cdd8'),
      between(V(s * 0.09, -0.6, 0.5), V(s * 0.1, -0.52, 1.12), 0.022, 0.032, '#c9cdd8')));
    rubber.push(tube([V(0, -0.2, 0.46), V(0, -0.21, 0.64), V(0, -0.17, 0.82), V(0, -0.1, 0.95)], 0.045, S, 30), box(0.1, 0.16, 0.03, 0, 0.1, 0.99, S, 0.2, 0, 0.014));
  } else if (kind === 'moto') {
    metal.push(between(V(0, -0.01, 0.055), V(0, -0.2, -0.05), 0.034, 0.04, D), plate([[0.06, -0.05], [0.26, -0.02], [0.44, -0.1], [0.4, -0.26], [0.14, -0.3], [0, -0.17]], 0.13, F), plate([[0.62, -0.12], [1.08, -0.02], [1.1, -0.05], [0.72, -0.27], [0.56, -0.24]], 0.1, F),
      plate([[0.08, -0.31], [0.42, -0.27], [0.5, -0.55], [0.2, -0.6], [0.06, -0.42]], 0.15, '#22242b'));
    for (let i = 0; i < 5; i++) metal.push(box(0.19, 0.012, 0.26, 0, -0.35 - i * 0.045, 0.27, D, 0.1));
    pair((s) => metal.push(tube([V(s * 0.06, C.y + 0.06, C.z + 0.04), V(s * 0.085, C.y, 0.64), V(s * hw, R.y, R.z)], 0.024, D), plate([[-0.06, -0.16], [0.12, -0.12], [0.26, -0.34], [0.02, -0.42]], 0.012, F).translate(s * 0.1, 0, 0)));
    metal.push(spring(V(0, -0.24, 0.56), V(0, C.y + 0.05, 0.6), 0.034, 6, '#e8452e'), guard(R, 0.42, 0.11, 0.9, 2.1, F));
    rubber.push(tube([V(0, -0.055, 0.38), V(0, -0.1, 0.56), V(0, -0.05, 0.8), V(0, -0.01, 0.98)], 0.05, S, 30));
    glow.push(box(0.09, 0.02, 0.012, 0, -0.05, 1.1, '#ff3a2a'), box(0.004, 0.02, 0.2, 0.09, -0.45, 0.3, NEON), box(0.004, 0.02, 0.2, -0.09, -0.45, 0.3, NEON));
  } else {
    // Neon: folded plates with light along the edges.
    pair((s) => {
      const x = V(s * 0.03, 0, 0);
      metal.push(plate([[0.02, -0.04], [0.5, -0.2], [0.62, -0.17], [0.5, -0.3], [0.1, -0.17]], 0.014, F).translate(x.x, 0, 0), plate([[-0.03, -0.17], [0.08, -0.2], [0.5, -0.62], [0.4, -0.7], [0.26, -0.62]], 0.014, F).translate(x.x, 0, 0),
        plate([[0.42, -0.6], [0.5, -0.28], [0.58, -0.3], [0.88, -0.66], [0.84, -0.71]], 0.012, F).translate(s * 0.066, 0, 0));
      const L = (a: [number, number], b: [number, number], w = 0.052) => glow.push(between(V(s * w, a[1], a[0]), V(s * w, b[1], b[0]), 0.006, 0.006, NEON, 6));
      L([0.03, -0.055], [0.5, -0.21]); L([0.0, -0.18], [0.26, -0.6]); L([0.26, -0.6], [0.4, -0.68]); L([0.52, -0.3], [0.86, -0.67], 0.087);
    });
    post(V(0, -0.2, 0.575), V(0, -0.09, 0.61));
    rubber.push(...saddle(-0.07, 0.63, 0.25, 0.11));
  }
  return { metal, rubber, glow };
}

export function fork(kind: Fork): Built {
  const metal: Geo[] = [box(0.165, 0.045, 0.062, 0, -0.2, -0.075, '#23252e', 0, 0, 0.018)];
  for (const s of [-1, 1]) {
    const leg = (y: number) => V(s * 0.065, y, -0.078 + (y + 0.2) * 0.504);
    if (kind === 'rigid') metal.push(tube([leg(-0.2), leg(-0.42), V(s * 0.062, -0.68, -0.32)], 0.0165, '#d9b56a'));
    else {
      metal.push(between(leg(-0.2), leg(-0.43), 0.0175, 0.0175, '#d9b56a'), between(leg(-0.4), V(s * 0.065, -0.68, -0.32), 0.026, 0.023, '#24262f'), between(leg(-0.39), leg(-0.41), 0.029, 0.029, D));
      if (kind === 'dual') metal.push(between(leg(-0.21), V(s * 0.065, 0.012, 0.03), 0.021, 0.021, '#d9b56a'), between(V(s * 0.065, 0.012, 0.03), V(s * 0.065, 0.024, 0.036), 0.019, 0.015, F));
    }
  }
  if (kind === 'dual') metal.push(box(0.17, 0.022, 0.06, 0, -0.03, 0.02, '#23252e', 0, 0, 0.01));
  return { metal, rubber: [], glow: [] };
}

/** Wheel around the X axis. Styles: 0 spokes, 1 whitewall, 2 five-spoke, 3 painted disc, 4 neon ring. */
export function wheel(style: number, fat: boolean): Built {
  const rubber: Geo[] = [paint(new THREE.TorusGeometry(0.332, 0.032, 14, 64), '#16171b', 0, true)], glow: Geo[] = [];
  const metal: Geo[] = [
    paint(new THREE.TorusGeometry(0.297, 0.013, 8, 64).scale(1, 1, 1.4), '#3d3128', 0, true),
    paint(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 16).rotateX(Math.PI / 2), F, 0, true),
    paint(new THREE.RingGeometry(0.055, 0.088, 40).translate(0, 0, 0.045), '#b9bdc8', 0, true),
  ];
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    for (const z of i % 2 ? [-0.02, 0.02] : [0, -0.034, 0.034]) rubber.push(paint(new THREE.BoxGeometry(0.022, 0.014, 0.015).translate(0, Math.abs(z) > 0.03 ? 0.352 : 0.366, z).rotateZ(a), '#1c1d22', 0.1));
    if (i % 2 && style < 2) metal.push(paint(new THREE.CylinderGeometry(0.0014, 0.0014, 0.28, 4).rotateX(i % 4 === 1 ? 0.13 : -0.13).translate(0, 0.155, 0).rotateZ(a), '#c9cdd8', 0, true));
  }
  if (style === 1) for (const z of [-1, 1]) rubber.push(paint(new THREE.TorusGeometry(0.327, 0.0125, 6, 64).translate(0, 0, z * 0.024), '#e9e4d8', 0, true));
  if (style === 2) for (let i = 0; i < 5; i++) metal.push(box(0.05, 0.27, 0.022, 0, 0.16, 0, '#3d3128', 0, 0, 0.01).rotateZ((i / 5) * Math.PI * 2), box(0.012, 0.25, 0.026, 0, 0.16, 0, F, 0, 0, 0.004).rotateZ((i / 5) * Math.PI * 2));
  if (style === 3) for (const z of [-0.014, 0.014]) for (let i = 0; i < 12; i++) metal.push(paint(new THREE.RingGeometry(0.05, 0.292, 4, 1, (i / 12) * Math.PI * 2, Math.PI / 6).translate(0, 0, z), i % 2 ? '#3d3128' : F, 0, true));
  if (style === 4) {
    for (const z of [-0.02, 0.02]) glow.push(paint(new THREE.TorusGeometry(0.281, 0.0055, 6, 64).translate(0, 0, z), NEON, 0, true));
    for (let i = 0; i < 3; i++) metal.push(box(0.03, 0.27, 0.02, 0, 0.15, 0, '#3d3128', 0, 0, 0.008).rotateZ((i / 3) * Math.PI * 2));
  }
  const turn = (g: Geo) => g.rotateY(Math.PI / 2).scale(fat ? 1.9 : 1, 1, 1);
  return { rubber: rubber.map(turn), metal: metal.map(turn), glow: glow.map(turn) };
}

/** Chainring and arms; the pedals are separate because they stay level. */
export function crank(): Built {
  const metal: Geo[] = [
    paint(new THREE.RingGeometry(0.056, 0.088, 32).rotateY(Math.PI / 2).translate(0.058, 0, 0), '#8d919c', 0, true),
    paint(new THREE.TorusGeometry(0.088, 0.004, 5, 32).rotateY(Math.PI / 2).translate(0.058, 0, 0), '#c9cdd8', 0, true), between(V(-0.08, 0, 0), V(0.08, 0, 0), 0.018, 0.018, D),
  ];
  for (let i = 0; i < 4; i++) metal.push(box(0.006, 0.12, 0.014, 0.058, 0, 0, D).rotateX((i / 4) * Math.PI));
  for (const s of [-1, 1]) metal.push(box(0.018, 0.03, PEDAL.arm + 0.03, s * 0.088, 0, (-s * PEDAL.arm) / 2, D, 0, 0, 0.008));
  return { metal, rubber: [], glow: [] };
}
export const pedal = (s: number): Built => ({
  metal: [box(0.1, 0.018, 0.02, s * 0.05, 0, 0, D), box(0.098, 0.016, 0.012, s * 0.055, 0, -0.042, F), box(0.098, 0.016, 0.012, s * 0.055, 0, 0.042, F), box(0.01, 0.016, 0.09, s * 0.012, 0, 0, F), box(0.01, 0.016, 0.09, s * 0.1, 0, 0, F)],
  rubber: [], glow: [],
});

// ---- rider -----------------------------------------------------------------

/** Glove, cuff and forearm around the grip on side `s`. */
export function arm(s: number) {
  const C: Geo[] = [], G = '#24282e', K = '#1d2a30';
  C.push(paint(sculpt(new RoundedBoxGeometry(0.098, 0.046, 0.094, 5, 0.022), 0.006, 14).rotateX(0.32).rotateZ(s * -0.08).translate(s * 0.33, 0.056, 0.064), G, 0, true));
  for (let i = 0; i < 4; i++) {
    const x = 0.294 + i * 0.0238, len = [0.92, 1, 0.96, 0.8][i], r = [0.0118, 0.0122, 0.0118, 0.0104][i], y0 = 0.066 - Math.abs(i - 1.2) * 0.003, reach = i === 0 ? 0.018 : 0;
    const a = V(s * x, y0, 0.03), b = V(s * x, y0 - 0.008, -0.004 - reach), c = V(s * x, y0 - 0.038 * len, -0.016 - reach * 1.7), d = V(s * (x - 0.002), y0 - 0.06 * len, 0.004 - reach);
    C.push(pill(a, b, r, G), pill(b, c, r * 0.97, i % 2 ? '#1f2328' : G), pill(c, d, r * 0.92, '#c99a78'),
      paint(new THREE.SphereGeometry(r * 1.15, 12, 8).scale(1, 0.8, 1.2).translate(s * x, y0 + 0.004, 0.022), K, 0, true));
  }
  C.push(pill(V(s * 0.285, 0.048, 0.07), V(s * 0.262, 0.028, 0.05), 0.0135, G), pill(V(s * 0.262, 0.028, 0.05), V(s * 0.262, 0.004, 0.03), 0.0118, '#c99a78'));
  const wrist = V(s * 0.338, 0.052, 0.105), elbow = V(s * 0.47, -0.14, 0.58), dir = elbow.clone().sub(wrist);
  C.push(between(V(s * 0.335, 0.054, 0.1), V(s * 0.345, 0.036, 0.15), 0.032, 0.036, K));
  const L = dir.length(), prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    prof.push(new THREE.Vector2(0.036 + t * 0.04 + Math.sin(t * Math.PI) * 0.008 + Math.sin(t * 46) * 0.0016 * (1 - t), t * L));
  }
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
  const sleeve = (from: number, to: number, c: string) => paint(sculpt(new THREE.LatheGeometry(prof.slice(from, to + 1), 22), 0.007, 11, s).applyQuaternion(q).translate(wrist.x, wrist.y, wrist.z + 0.035), c, 0, true);
  C.push(sleeve(0, 5, '#323c48'), sleeve(5, 8, '#3a2f52'), sleeve(8, 11, '#b4532c'), sleeve(11, 14, '#323c48'), sleeve(14, 17, '#3a2f52'), sleeve(17, 20, '#323c48'), sleeve(20, 23, '#3a2f52'), sleeve(23, 26, '#323c48'));
  const grip = V(s * 0.33, 0.056, 0.064);
  return { parts: C.map((g) => g.translate(-grip.x, -grip.y, -grip.z)), grip, elbow };
}

const limb = (prof: [number, number][], c: string, seed: number) =>
  paint(sculpt(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 20), 0.007, 9, seed), c, 0, true);
/** Limb pieces run along +Y from the joint nearer to the body. */
export const LEG = 0.5;
export const upperArm = () => [limb([[0, -0.07], [0.055, -0.055], [0.076, 0], [0.082, 0.3], [0.086, 0.6], [0.09, 1]], '#323c48', 3)];
export const thigh = () => [
  limb([[0, -0.1], [0.06, -0.07], [0.086, 0], [0.088, 0.1], [0.082, 0.22], [0.073, 0.34], [0.067, 0.44], [0.063, LEG]], '#2c3a2a', 5),
  paint(sculpt(new THREE.SphereGeometry(0.07, 18, 14).scale(1, 1.1, 1), 0.006, 12).translate(0, LEG, 0), '#2c3a2a', 0, true),
];
/** The knee pad looks along -Z, like the toes. */
export const shin = () => [
  limb([[0.074, 0], [0.071, 0.08], [0.073, 0.17], [0.062, 0.28], [0.05, 0.37], [0.054, 0.385], [0.047, 0.39]], '#2c3a2a', 8),
  limb([[0.041, 0.36], [0.039, 0.42], [0.043, LEG + 0.01]], '#d6cfc4', 2),
  paint(sculpt(new THREE.SphereGeometry(1, 18, 14).scale(0.066, 0.1, 0.05), 0.004, 14).translate(0, 0.02, -0.052), '#142018', 0, true),
];
/** Shoe around the ankle, toes to -Z, sole 0.09 below. */
export const shoe = (s: number) => {
  const p: Geo[] = [
    box(0.098, 0.028, 0.285, 0, -0.077, -0.062, '#f0ece0', 0, 0, 0.013), box(0.088, 0.07, 0.15, 0, -0.04, 0.005, '#7a1f2c', 0, 0, 0.032),
    paint(new THREE.SphereGeometry(1, 20, 14).scale(0.047, 0.042, 0.115).rotateX(0.12).translate(0, -0.052, -0.095), '#7a1f2c', 0, true),
    paint(new THREE.TorusGeometry(0.041, 0.014, 8, 20).rotateX(Math.PI / 2).translate(0, -0.004, 0.012), '#7a1f2c', 0, true), box(0.05, 0.012, 0.07, 0, -0.017, -0.056, '#7a1f2c', 0.45, 0, 0.005),
    box(0.004, 0.022, 0.09, s * 0.046, -0.044, -0.03, '#f0ece0', 0.35), box(0.004, 0.022, 0.09, -s * 0.046, -0.044, -0.03, '#f0ece0', 0.35),
  ];
  for (let i = 0; i < 4; i++) p.push(box(0.058, 0.006, 0.009, 0, -0.01 - i * 0.0085, -0.04 - i * 0.019, '#f0ece0', 0.45, 0, 0.002));
  return p;
};
