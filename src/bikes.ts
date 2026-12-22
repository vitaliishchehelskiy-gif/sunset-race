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
/** `fade` is a second frame colour towards the rear wheel, `gloss` the roughness of the paint, `metal` how much it is polished metal. */
export type Skin = Partial<Record<Part, string>> & { gloss?: number; metal?: number; fade?: string };
export type Kind = 'trail' | 'enduro' | 'dh' | 'bmx' | 'city' | 'fat' | 'chopper' | 'moto' | 'neon';
export type Fork = 'single' | 'dual' | 'usd' | 'rigid';
export type Tread = 'knobs' | 'slick' | 'fat';

export const BIKES: (Skin & { kind: Kind; legs: Fork; tread: Tread; hang?: 'fender' | 'basket' })[] = [
  { kind: 'trail', legs: 'single', tread: 'knobs' },
  { kind: 'enduro', legs: 'single', tread: 'knobs', frame: '#12808f', fork: '#cfd6dd', tube: '#1c2a33' },
  { kind: 'trail', legs: 'single', tread: 'knobs', frame: '#d8b80e', fork: '#3a3d48', hang: 'fender' },
  { kind: 'city', legs: 'rigid', tread: 'slick', frame: '#5f9c7c', fork: '#5f9c7c', tube: '#8a8f98', tyre: '#b89a72', seat: '#6b4026', hang: 'basket' },
  { kind: 'enduro', legs: 'single', tread: 'knobs', frame: '#e0951a', fork: '#e0951a', tube: '#b9781a', gloss: 0.2, metal: 0.9 },
  { kind: 'bmx', legs: 'rigid', tread: 'slick', frame: '#b9bdc8', fork: '#b9bdc8', tube: '#b9bdc8', seat: '#a81f24', gloss: 0.12, metal: 1 },
  { kind: 'dh', legs: 'dual', tread: 'knobs', frame: '#a3161c', fork: '#d9a441' },
  { kind: 'fat', legs: 'rigid', tread: 'fat', frame: '#d4611b', fork: '#d4611b' },
  { kind: 'chopper', legs: 'dual', tread: 'slick', frame: '#5a1450', fork: '#d5d8e0', tube: '#c9cdd8', seat: '#7a2a1c', gloss: 0.18, metal: 0.35 },
  { kind: 'moto', legs: 'usd', tread: 'knobs', frame: '#e8e4da', fork: '#d9a441', seat: '#1a1b21', hang: 'fender' },
  { kind: 'neon', legs: 'usd', tread: 'slick', frame: '#1c1f2b', fork: '#3a4054', seat: '#14161f', gloss: 0.3 },
];
export const PAINTS: Skin[] = [
  {}, { frame: '#a81414' }, { frame: '#1746b0' }, { frame: '#d8437f' }, { frame: '#e9e4d8' }, { frame: '#15161a', gloss: 0.75 },
  { frame: '#c9cdd8', gloss: 0.06, metal: 1 }, { frame: '#12a08c', fade: '#6a1fb0', metal: 0.3 }, { frame: '#f2a01e', fade: '#c4164a', metal: 0.3 },
];
/** `style` picks the shape of the wheel, see wheel() in frames.ts. */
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
