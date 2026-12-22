import * as THREE from 'three';
import { box, CRANK, FRONT_HUB, PEDAL, REAR_HUB, V, type Fork, type Geo, type Kind, type Tread } from './bikes';
import { coat } from './models';
import { bend, both, can, cut, join, mold, peg, ring, rod, sheet, slab, soft, spin, tube, type Solid } from './solid';

/** Meshes are grouped by material: lacquer, bare metal, rubber and leather, light. */
export interface Built { paint: Geo[]; metal: Geo[]; rubber: Geo[]; glow: Geo[] }
const built = (): Built => ({ paint: [], metal: [], rubber: [], glow: [] });

// Colours that skins replace keep the exact values from PAINT; the others stay as they are.
const F = '#c8502c', FORK = '#d9b56a', T = '#30333d', S = '#1f1416', TYRE = '#16171b', KNOB = '#1c1d22', RIM = '#3d3128', SPOKE = '#c9cdd8';
export const DARK = '#3a3d48', STEEL = '#d0d3da', BLACK = '#121317', NEON = '#28e0ff';
const LOWERS = '#1a1c24', X = V(1, 0, 0);

const sides = (fn: (s: number) => void) => { fn(-1); fn(1); };
/** Bolt head on the side of the bike. */
const bolt = (x: number, y: number, z: number, r = 0.009, t = 0.005, c = STEEL): Geo => {
  const s = Math.sign(x) || 1;
  return spin([[0, t * 0.35], [r * 0.45, t * 0.35], [r * 0.5, t], [r * 0.86, t], [r, t * 0.6], [r, 0]], V(x, y, z), V(s, 0, 0), c, 18, 0.0008);
};
/** Mudguard with a rolled section around a hub; angles run from the back over the top to the front. */
export const guard = (hub: THREE.Vector3, r: number, w: number, from: number, to: number, c: string): Geo => {
  const out: [number, number][] = [], n = 10, skin = 0.0028;
  for (let i = 0; i <= n; i++) { const a = (i / n) * 2 - 1; out.push([r - 0.016 * a * a, (a * w) / 2]); }
  for (let i = n; i >= 0; i--) { const a = (i / n) * 2 - 1; out.push([r - skin - 0.016 * a * a, (a * w) / 2]); }
  out.push(out[0]);
  return spin(out, V(0, 0, 0), V(0, 1, 0), c, 44, 0.0006, from, to - from).rotateZ(Math.PI / 2).translate(0, hub.y, hub.z);
};
const spring = (a: THREE.Vector3, b: THREE.Vector3, r: number, turns: number, wire: number, c: string) => {
  const up = b.clone().sub(a), l = up.length(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up.normalize()), pts: THREE.Vector3[] = [];
  for (let i = 0; i <= turns * 10; i++) { const k = i / (turns * 10), t = k * turns * Math.PI * 2; pts.push(V(Math.cos(t) * r, k * l, Math.sin(t) * r).applyQuaternion(q).add(a)); }
  return tube(pts, wire, c, turns * 20, 9);
};

/** Moulded saddle: a slim nose, a wide dished tail, a relief channel, and steel rails on a clamp. */
function saddle(y: number, z: number, long = 0.27, wide = 0.142, tilt = 0): Built {
  const b = built(), z0 = -long * 0.56, cs = Math.cos(tilt), sn = Math.sin(tilt);
  const shell: Solid = (x, py, pz) => {
    const v = py - y, w = pz - z, q = v * cs + w * sn, t = Math.min(1, Math.max(0, (w * cs - v * sn - z0) / long)), u = w * cs - v * sn - z0 - t * long;
    const back = Math.min(1, Math.max(0, (t - 0.25) / 0.6)), flare = back * back * (3 - 2 * back), tip = Math.sqrt(Math.max(0.02, Math.min(1, t * 7, (1 - t) * 6)));
    const hw = (0.019 + (wide / 2 - 0.019) * flare) * tip, ax = Math.abs(x), lift = 0.012 * back * back + 0.004 * (1 - t) - (ax / (wide / 2)) ** 2 * 0.016 * flare;
    const hh = 0.02 * (0.62 + 0.38 * tip), a = ax / hw, c = (q - lift) / hh;
    return Math.max(((a ** 3 + Math.abs(c) ** 3) ** (1 / 3) - 1) * Math.min(hw, hh), Math.abs(u) - 0.002, -(q - lift) - 0.011) * 0.8;
  };
  const groove = rod([0, y + 0.03, z - long * 0.16], [0, y + 0.036, z + long * 0.3], 0.0155, 0.017);
  b.rubber.push(mold(cut(0.012, shell, groove), [-wide / 2 - 0.012, y - 0.075, z - long * 0.62], [wide / 2 + 0.012, y + 0.075, z + long * 0.5], 0.0066, S));
  const at = (x: number, u: number, d: number) => V(x, y + d * cs + -u * sn, z + u * cs + d * sn);
  sides((s) => b.metal.push(tube([at(s * 0.012, -long * 0.44, -0.012), at(s * 0.02, -long * 0.24, -0.032), at(s * 0.022, long * 0.12, -0.034), at(s * 0.034, long * 0.32, -0.01)], 0.0036, STEEL, 24, 8)));
  b.metal.push(mold(join(0.006, rod([-0.022, y - 0.036, z], [0.022, y - 0.036, z], 0.011), rod([0, y - 0.05, z], [0, y - 0.034, z], 0.015)), [-0.04, y - 0.075, z - 0.03], [0.04, y - 0.015, z + 0.03], 0.004, DARK));
  return b;
}

// ---- frames ------------------------------------------------------------------

/** Chain with separate links over the chainring, the cassette and, with gears, through the derailleur. */
function chain(b: Built, gears: boolean, ringX: number, cogX: number) {
  const C = CRANK, R = REAR_HUB, r0 = 0.077, r1 = gears ? 0.033 : 0.031, pts: THREE.Vector3[] = [];
  const lay = (z: number) => ringX + (cogX - ringX) * Math.min(1, Math.max(0, (z - C.z) / (R.z - C.z - 0.03)));
  const arc = (c: THREE.Vector3, r: number, a: number, e: number, n: number) => { for (let i = 0; i <= n; i++) { const t = a + ((e - a) * i) / n, z = c.z + Math.cos(t) * r; pts.push(V(lay(z), c.y + Math.sin(t) * r, z)); } };
  // Around the front of the chainring, back below, up around the sprocket.
  arc(C, r0, 1.38, Math.PI * 2 - (gears ? 1.75 : 1.48), 16);
  if (gears) {
    pts.push(V(cogX, -0.802, 0.845), V(cogX, -0.801, 0.858), V(cogX, -0.789, 0.868), V(cogX, -0.775, 0.862), V(cogX, -0.757, 0.856), V(cogX, -0.742, 0.86), V(cogX, -0.73, 0.872));
    arc(R, r1, -1.15, 1.38, 7);
  } else arc(R, r1, -1.48, 1.38, 8);
  pts.push(pts[0].clone());
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < pts.length; i++) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
  const n = Math.round(path.getLength() / 0.0127 / 2) * 2, m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    path.getPointAt(i / n, p); path.getPointAt(((i + 1) % n) / n, q);
    const wide = i % 2 ? 0.0066 : 0.0046, l = p.distanceTo(q) + 0.005;
    m.lookAt(p, q, X).setPosition(p.add(q).multiplyScalar(0.5));
    b.metal.push(coat(new THREE.BoxGeometry(i % 2 ? 0.0082 : 0.007, wide, l).applyMatrix4(m), i % 2 ? '#858993' : '#767a84'));
  }
  if (!gears) return;
  const x = cogX, jockey = (y: number, z: number) => b.rubber.push(sheet(ring(0.0135, 0, 11, 0.003).map((v) => v.add(new THREE.Vector2(-z, y))), [], 0.005, x, BLACK));
  jockey(-0.744, 0.873); jockey(-0.788, 0.855);
  sides((s) => b.metal.push(mold(slab([[0.866, -0.735], [0.882, -0.74], [0.864, -0.797], [0.848, -0.795]], 0.0026, 0.002, x + s * 0.0062), [x + s * 0.0062 - 0.008, -0.81, 0.835], [x + s * 0.0062 + 0.008, -0.72, 0.895], 0.0036, DARK)));
  b.metal.push(mold(join(0.01, rod([x + 0.016, -0.742, 0.874], [x + 0.03, -0.712, 0.888], 0.011, 0.009), rod([x + 0.03, -0.712, 0.888], [0.07, -0.69, 0.872], 0.009, 0.008)), [x - 0.004, -0.765, 0.85], [0.092, -0.67, 0.91], 0.0045, DARK), bolt(x + 0.009, -0.744, 0.873, 0.006, 0.003), bolt(x + 0.009, -0.788, 0.855, 0.006, 0.003));
}

/** Shock absorber from a to b: air can or coil. */
function shock(b: Built, a: THREE.Vector3, e: THREE.Vector3, coil: string | null, r = 0.021) {
  const at = (t: number) => a.clone().lerp(e, t), d = e.clone().sub(a), l = d.length();
  b.metal.push(peg(a.clone().setX(-0.026), a.clone().setX(0.026), 0.0075, DARK), peg(e.clone().setX(-0.026), e.clone().setX(0.026), 0.0075, DARK));
  if (coil) {
    b.metal.push(peg(at(0.06), at(0.94), 0.0075, STEEL), spin([[0, 0], [0.013, 0], [0.013, 0.42 * l], [0, 0.42 * l]], at(0.06), d, DARK), spring(at(0.17), at(0.83), r * 1.15, 6, 0.0052, coil));
    for (const t of [0.13, 0.83]) b.metal.push(spin([[0, 0], [r * 1.25, 0], [r * 1.4, 0.004], [r * 1.4, 0.009], [0, 0.009]], at(t), d, DARK, 30));
  } else {
    b.metal.push(spin([[0, 0], [r * 0.7, 0], [r, 0.012], [r, 0.5 * l], [r * 0.86, 0.52 * l], [r * 0.86, 0.55 * l], [0, 0.55 * l]], at(0.07), d, '#24262d', 32), peg(at(0.5), at(0.9), 0.0105, FORK), spin([[0, 0], [0.0165, 0], [0.0165, 0.016], [0.009, 0.024], [0, 0.024]], at(0.84), d, DARK));
    b.rubber.push(spin([[0.0106, 0], [0.0128, 0.001], [0.0128, 0.004], [0.0106, 0.005]], at(0.72), d, '#b3202a', 20, 0.0005));
  }
}

const HEAD: [[number, number, number], [number, number, number]] = [[0, -0.024, 0.0527], [0, -0.194, -0.0465]];
const LO = [-0.14, -0.78, -0.1] as const, HI = [0.14, 0.02, 0.96] as const;

export function frame(kind: Kind): Built {
  const b = built(), C = CRANK, R = REAR_HUB, fat = kind === 'fat', hw = fat ? 0.086 : 0.066;
  const add = (o: Built) => { for (const k of ['paint', 'metal', 'rubber', 'glow'] as const) b[k].push(...o[k]); };
  const body = (h: number, k: number, ...parts: Solid[]) => b.paint.push(mold(join(k, ...parts), LO, HI, h, F));
  const shell = can([-0.042, C.y, C.z], [0.042, C.y, C.z], 0.0265), drop = both(can([hw - 0.012, R.y, R.z], [hw + 0.0115, R.y, R.z], 0.0175));
  /** Straight steering tube, a little wider at the bottom. */
  const head = (r0 = 0.0265, r1 = 0.0315) => can(HEAD[0], HEAD[1], r0, r1);
  const lower = (r: number, from = C.z + 0.03, y = C.y) => both(bend([[from, y, r * 1.1, 0.034], [0.505, y - 0.006, r, hw - 0.011], [0.62, R.y + 0.016, r, hw - 0.006], [R.z, R.y, r * 0.95, hw]]));
  const upper = (y: number, z: number, r: number) => both(bend([[z, y, r * 1.05, 0.012], [z + (R.z - z) * 0.2, y + (R.y - y) * 0.2, r, hw - 0.015], [z + (R.z - z) * 0.55, y + (R.y - y) * 0.55, r * 0.95, hw - 0.004], [R.z, R.y, r * 0.95, hw]]));
  const post = (from: THREE.Vector3, to: THREE.Vector3, r = 0.0142) => {
    const d = to.clone().sub(from).normalize();
    b.metal.push(peg(from, to, r, T), spin([[r, -0.004], [r + 0.0075, -0.004], [r + 0.0085, 0.001], [r + 0.0085, 0.011], [r + 0.006, 0.014], [r, 0.014]], from, d, DARK, 32), bolt(0.004, from.y + 0.005, from.z + r + 0.012, 0.004, 0.006));
  };
  // Headset cups, bottom bracket, axle and rear brake are the same everywhere.
  const h0 = V(...HEAD[0]), h1 = V(...HEAD[1]), hd = h1.clone().sub(h0).normalize();
  b.metal.push(spin([[0, -0.007], [0.022, -0.007], [0.0285, -0.002], [0.0285, 0.005], [0, 0.005]], h0, hd, DARK, 36), spin([[0, -0.005], [0.0335, -0.005], [0.0335, 0.003], [0.028, 0.008], [0, 0.008]], h1, hd, DARK, 36));
  sides((s) => b.metal.push(spin([[0, 0], [0.0235, 0], [0.0235, 0.005], [0.017, 0.008], [0, 0.008]], V(s * 0.041, C.y, C.z), V(s, 0, 0), DARK, 32), bolt(s * (hw + 0.012), R.y, R.z, 0.0115, 0.007, DARK)));
  if (kind !== 'chopper' && kind !== 'bmx') b.metal.push(caliper(V(-0.0445, R.y + 0.068, R.z - 0.045), 0.6));
  const gears = kind === 'trail' || kind === 'enduro' || kind === 'dh' || fat;
  chain(b, gears, fat ? 0.083 : 0.0685, gears ? (fat ? 0.062 : 0.045) : 0.045);

  if (kind === 'trail' || fat) {
    body(0.0072, 0.026, head(), bend([[-0.012, -0.138, 0.032, 0, 1.08], [0.06, -0.232, 0.033], [0.2, -0.388, 0.034], [C.z - 0.012, C.y + 0.012, 0.031]]), bend([[0.045, -0.062, 0.021, 0, 1.2], [0.17, -0.098, 0.0195], [0.38, -0.155, 0.017], [0.572, -0.208, 0.0165]]),
      rod([0, C.y, C.z], [0, -0.182, 0.581], 0.0188), shell, lower(fat ? 0.0125 : 0.0115), upper(-0.222, 0.566, 0.0092), drop, both(rod([0, -0.327, 0.662], [hw - 0.015, -0.327, 0.662], 0.008)));
    post(V(0, -0.18, 0.5817), V(0, -0.088, 0.614));
    add(saddle(-0.036, 0.63));
    if (fat) {
      b.rubber.push(mold(slab(soft([[0.13, -0.132], [0.3, -0.168], [0.51, -0.226], [0.495, -0.33], [0.45, -0.46], [0.405, -0.53], [0.27, -0.39], [0.125, -0.225]]), 0.036, 0.02, 0, 0.012), [-0.05, -0.56, 0.08], [0.05, -0.1, 0.56], 0.0075, '#5a4630'),
        mold(join(0.03, rod([0, -0.108, 0.668], [0, -0.075, 0.87], 0.026, 0.044, 1.35)), [-0.09, -0.18, 0.65], [0.09, -0.02, 0.95], 0.009, '#5a4630'), tube([V(0.0355, -0.175, 0.16), V(0.0365, -0.29, 0.36), V(0.0355, -0.31, 0.47)], 0.0022, BLACK, 20, 6));
      for (const z of [0.2, 0.42]) b.rubber.push(spin([[0.0255, 0], [0.0275, 0.001], [0.0275, 0.019], [0.0255, 0.02]], V(0, -0.105 - (z - 0.2) * 0.27, z), V(0, -0.27, 1), BLACK, 24, 0.0006));
    } else {
      // Bottle in a wire cage on the down tube.
      const d = V(0, -0.748, 0.663).normalize(), o = V(0, -0.306, 0.21), at = (k: number, up = 0, x = 0) => o.clone().addScaledVector(d, k).add(V(x, up * 0.663, up * 0.748));
      b.rubber.push(spin([[0, 0.172], [0.032, 0.172], [0.0355, 0.166], [0.0355, 0.09], [0.0325, 0.082], [0.0325, 0.07], [0.0355, 0.062], [0.0355, 0.018], [0.03, 0.004], [0.022, 0]], o, d, '#dfe6e8', 32, 0.002),
        spin([[0, -0.03], [0.007, -0.03], [0.009, -0.024], [0.009, -0.013], [0.024, -0.011], [0.0255, -0.007], [0.0255, 0.006], [0, 0.006]], o, d, BLACK, 32, 0.001));
      sides((s) => b.metal.push(tube([at(0.03, -0.04, s * 0.006), at(0.05, -0.034, s * 0.016), at(0.075, 0, s * 0.0385), at(0.12, 0.012, s * 0.0375), at(0.165, -0.004, s * 0.036), at(0.177, -0.022, s * 0.014), at(0.176, -0.036, 0)], 0.0026, DARK, 34, 8)));
      b.metal.push(tube([at(0.075, 0, -0.0385), at(0.075, 0.0385, 0), at(0.075, 0, 0.0385)], 0.0026, DARK, 18, 8));
    }
  } else if (kind === 'enduro' || kind === 'dh') {
    const dh = kind === 'dh', w = dh ? 0.004 : 0;
    const A: [number, number] = [0.509, -0.385], B: [number, number] = [0.432, -0.34], E: [number, number] = [0.606, -0.342], top: [number, number] = [0.571, -0.232];
    body(0.0072, 0.03, head(0.0275, 0.034), bend([[-0.01, -0.132, 0.036 + w, 0, 1.12], [0.05, -0.228, 0.037 + w], [0.19, -0.39, 0.036 + w], [C.z - 0.015, C.y + 0.02, 0.034]]),
      bend([[0.045, -0.064, 0.024 + w * 0.7, 0, 1.25], [0.16, -0.118, 0.023], [0.35, -0.2, 0.0205], [0.545, dh ? -0.29 : -0.262, 0.018]]), rod([0, C.y, C.z], [0, top[1], top[0]], 0.0205), shell,
      rod([-0.022, A[1], A[0]], [0.022, A[1], A[0]], 0.018), rod([-0.026, C.y + 0.052, C.z + 0.03], [0.026, C.y + 0.052, C.z + 0.03], 0.02), rod([0, -0.4, 0.21], [0, -0.382, 0.226], 0.016));
    // Swingarm: chainstay, seatstay and a bridge, moving apart from the main frame.
    body(0.0066, 0.022, drop, both(bend([[C.z + 0.03, C.y + 0.052, 0.0165, 0.042], [0.52, C.y + 0.022, 0.0135, hw - 0.009], [0.66, C.y - 0.014, 0.0125, hw - 0.004], [R.z, R.y, 0.0135, hw]])),
      both(bend([[E[0], E[1], 0.0125, 0.034], [0.665, -0.41, 0.0115, hw - 0.013], [0.76, -0.538, 0.0105, hw - 0.003], [R.z, R.y, 0.0115, hw]])), both(rod([0, E[1] - 0.012, E[0] + 0.012], [0.034, E[1] - 0.012, E[0] + 0.012], 0.0095)));
    sides((s) => {
      b.metal.push(mold(cut(0.004, join(0.012, rod([s * 0.03, A[1], A[0]], [s * 0.03, B[1], B[0]], 0.0135, 0.011), rod([s * 0.03, A[1], A[0]], [s * 0.03, E[1], E[0]], 0.0135, 0.011), rod([s * 0.03, B[1], B[0]], [s * 0.03, E[1], E[0]], 0.008)), join(0.001, (x) => 0.0055 - Math.abs(x - s * 0.031), rod([s * 0.03, -0.355, 0.505], [s * 0.03, -0.352, 0.53], 0.0055))),
        [s * 0.031 - 0.012, -0.42, 0.405], [s * 0.031 + 0.012, -0.31, 0.635], 0.0042, DARK));
      for (const [z, y] of [A, B, E]) b.metal.push(bolt(s * (E[0] === z ? 0.046 : 0.0365), y, z, 0.0085));
      b.metal.push(bolt(s * 0.0585, C.y + 0.052, C.z + 0.03, 0.0115, 0.006));
    });
    shock(b, V(0, B[1], B[0]), V(0, -0.378, 0.232), dh ? '#e8b02a' : null, 0.0195);
    post(V(0, top[1] + 0.004, top[0] + 0.0014), V(0, -0.118, 0.612), 0.0152);
    add(saddle(-0.066, 0.632, 0.262, 0.136));
    // Rubber armour under the down tube.
    b.rubber.push(mold(cut(0.004, bend([[0.12, -0.316, 0.034 + w, 0, 1.12], [0.19, -0.397, 0.039 + w], [C.z - 0.045, C.y + 0.03, 0.036]]), (_x, y, z) => -(z - 0.2) * 0.76 - (y + 0.4) * 0.65 - 0.017), [-0.06, -0.68, 0.04], [0.06, -0.24, 0.44], 0.006, BLACK));
  } else if (kind === 'bmx') {
    body(0.0066, 0.012, head(0.0235, 0.0235), rod([0, -0.158, -0.022], [0, C.y + 0.008, C.z - 0.006], 0.0205), rod([0, -0.066, 0.034], [0, -0.283, 0.548], 0.0165), rod([0, C.y, C.z], [0, -0.262, 0.5615], 0.0162), shell,
      lower(0.0105), upper(-0.296, 0.552, 0.0088), drop, slab([[0.012, -0.09], [0.075, -0.09], [0.035, -0.2], [0, -0.16]], 0.0045, 0.003), both(rod([0, -0.642, 0.487], [0.05, -0.642, 0.487], 0.007)));
    post(V(0, -0.262, 0.5615), V(0, -0.212, 0.58));
    add(saddle(-0.166, 0.592, 0.24, 0.12, 0.22));
    // Stunt pegs with knurled rings.
    sides((s) => { for (const h of [FRONT_HUB, R]) {
      const prof: [number, number][] = [[0, 0], [0.0185, 0]];
      for (let i = 0; i < 7; i++) prof.push([0.0195, 0.012 + i * 0.012], [0.0195, 0.019 + i * 0.012], [0.0182, 0.0205 + i * 0.012], [0.0182, 0.0225 + i * 0.012]);
      b.metal.push(spin([...prof, [0.0185, 0.1], [0.013, 0.1], [0.012, 0.07], [0, 0.07]], V(s * 0.082, h.y, h.z), V(s, 0, 0), STEEL, 28, 0.0006));
    } });
  } else if (kind === 'city') {
    body(0.0066, 0.018, head(0.0235, 0.0265), bend([[0.03, -0.085, 0.0165], [0.09, -0.24, 0.0165], [0.21, -0.41, 0.0165], [0.35, -0.487, 0.016], [0.47, -0.505, 0.015]], 7), bend([[-0.02, -0.158, 0.0195], [0.045, -0.35, 0.0195], [0.16, -0.53, 0.0195], [0.3, -0.622, 0.0195], [C.z, C.y, 0.0195]], 7),
      rod([0, C.y, C.z], [0, -0.225, 0.576], 0.0172), shell, lower(0.0105), upper(-0.3, 0.55, 0.0088), drop);
    post(V(0, -0.224, 0.5764), V(0, -0.082, 0.626));
    add(saddle(-0.03, 0.645, 0.265, 0.19));
    b.paint.push(guard(R, 0.392, 0.066, -0.42, 2.45, F));
    // Rear rack on two struts.
    sides((s) => {
      b.metal.push(tube([V(s * 0.016, -0.298, 0.56), V(s * 0.05, -0.27, 0.66), V(s * 0.055, -0.262, 0.8), V(s * 0.055, -0.262, 1.02), V(s * 0.04, -0.262, 1.08), V(0, -0.262, 1.092)], 0.005, STEEL, 44, 9));
      b.metal.push(tube([V(s * 0.055, -0.264, 0.98), V(s * 0.068, -0.46, 0.92), V(s * 0.077, R.y + 0.012, R.z)], 0.004, STEEL, 20, 8), tube([V(s * 0.055, -0.264, 0.76), V(s * 0.068, -0.46, 0.815), V(s * 0.077, R.y + 0.012, R.z)], 0.004, STEEL, 20, 8));
      b.metal.push(tube([V(s * 0.02, -0.262, 0.7), V(s * 0.02, -0.262, 1.088)], 0.0035, STEEL, 4, 8), tube([V(s * 0.028, R.y + 0.02, 1.248), V(s * 0.077, R.y, R.z)], 0.0022, STEEL, 4, 6));
    });
    for (const z of [0.72, 0.86, 1]) b.metal.push(tube([V(-0.054, -0.262, z), V(0.054, -0.262, z)], 0.0035, STEEL, 2, 8));
    // Chain case.
    b.paint.push(mold(cut(0.003, slab([[0.335, -0.58], [0.36, -0.55], [0.44, -0.538], [0.86, -0.632], [0.905, -0.655], [0.905, -0.7], [0.875, -0.726], [0.42, -0.742], [0.35, -0.722], [0.322, -0.66]], 0.0115, 0.008, 0.066), rod([0.03, C.y, C.z], [0.1, C.y, C.z], 0.03)), [0.045, -0.76, 0.3], [0.09, -0.52, 0.93], 0.0052, F));
    b.rubber.push(mold(rod([0, -0.4, 1.146], [0, -0.422, 1.153], 0.014, 0.014, 1.5), [-0.04, -0.45, 1.115], [0.04, -0.37, 1.185], 0.005, '#c0221a'));
  } else if (kind === 'chopper') {
    // Long curved tubes that run past the seat tube down to the rear axle.
    body(0.0072, 0.016, head(0.0245, 0.0275), both(bend([[0.045, -0.062, 0.0135, 0.008], [0.2, -0.112, 0.0135, 0.016], [0.38, -0.215, 0.0135, 0.018], [0.52, -0.33, 0.013, 0.03], [0.635, -0.452, 0.0125, hw - 0.012], [R.z, R.y, 0.0125, hw]], 6)),
      bend([[-0.018, -0.158, 0.0215], [0.03, -0.35, 0.0215], [0.14, -0.53, 0.0215], [0.28, -0.622, 0.0215], [C.z, C.y, 0.021]], 7), rod([0, C.y, C.z], [0, -0.262, 0.485], 0.0175), shell, lower(0.012), drop);
    b.paint.push(mold(bend([[0.115, -0.072, 0.026, 0, 1.4], [0.18, -0.086, 0.043], [0.27, -0.122, 0.044], [0.36, -0.182, 0.029], [0.43, -0.236, 0.013]], 7), [-0.09, -0.27, 0.08], [0.09, -0.02, 0.46], 0.0068, F), guard(R, 0.395, 0.08, -0.1, 2.35, F));
    b.metal.push(spin([[0, 0.014], [0.012, 0.014], [0.017, 0.009], [0.017, 0], [0, 0]], V(0, -0.0475, 0.2), V(0, 1, 0.3), STEEL, 30));
    sides((s) => b.metal.push(tube([V(s * 0.077, R.y + 0.01, R.z), V(s * 0.07, -0.42, 0.9), V(s * 0.066, -0.12, 0.965), V(s * 0.06, 0.12, 1.01), V(s * 0.036, 0.215, 1.03), V(0, 0.238, 1.035)], 0.0068, STEEL, 60, 10)));
    b.metal.push(peg(V(0, -0.262, 0.485), V(0, -0.205, 0.499), 0.0142, T), peg(V(-0.066, -0.13, 0.962), V(0.066, -0.13, 0.962), 0.006, STEEL));
    b.metal.push(mold(slab([[0.335, -0.555], [0.44, -0.536], [0.88, -0.625], [0.895, -0.64], [0.88, -0.648], [0.44, -0.562], [0.35, -0.575]], 0.0085, 0.006, 0.069), [0.05, -0.59, 0.31], [0.088, -0.51, 0.92], 0.0048, STEEL));
    // Banana seat with a padded back.
    const quilt: Solid = bend([[0.45, -0.176, 0.021, 0, 2], [0.6, -0.2, 0.026], [0.78, -0.186, 0.028], [0.955, -0.12, 0.024]], 7);
    b.rubber.push(mold((x, y, z) => quilt(x, y, z) + (z > 0.52 && z < 0.93 ? 0.0022 * Math.max(0, Math.cos(((z - 0.52) / 0.051) * Math.PI * 2)) ** 6 : 0), [-0.08, -0.26, 0.4], [0.08, -0.07, 1], 0.0068, S), mold(slab([[0.992, 0.06], [1.016, 0.06], [1.046, 0.2], [1.022, 0.205]], 0.052, 0.011), [-0.07, 0.03, 0.97], [0.07, 0.23, 1.07], 0.0068, S));
  } else if (kind === 'moto') {
    // Dark twin-spar chassis and swingarm under light plastic panels.
    const w = 0.052;
    b.metal.push(mold(join(0.022, head(0.0315, 0.036), both(bend([[0.035, -0.09, 0.021, 0.018], [0.13, -0.17, 0.0205, w], [0.3, -0.27, 0.019, w], [0.44, -0.4, 0.018, w], [0.47, -0.53, 0.018, 0.045], [C.z + 0.01, C.y, 0.018, 0.034]], 6)), both(bend([[-0.015, -0.16, 0.017, 0.012], [0.05, -0.36, 0.015, 0.044], [0.16, -0.58, 0.0145, 0.044], [0.27, -0.645, 0.0145, 0.04], [C.z, C.y, 0.0145, 0.034]], 6)), both(bend([[0.41, -0.36, 0.011, 0.045], [0.55, -0.25, 0.0105, 0.036], [0.72, -0.17, 0.0095, 0.024]])), shell), LO, [0.14, 0.02, 1.02], 0.0076, DARK),
      mold(join(0.024, drop, both(bend([[0.47, -0.555, 0.0215, 0.05], [0.545, -0.575, 0.021, hw + 0.002], [0.7, -0.62, 0.0195, hw + 0.004], [R.z, R.y, 0.0175, hw + 0.002]])), rod([-0.05, -0.555, 0.478], [0.05, -0.555, 0.478], 0.021)), [-0.12, -0.74, 0.42], [0.12, -0.5, 0.92], 0.0062, '#7c808b'));
    shock(b, V(0, -0.225, 0.532), V(0, -0.51, 0.478), '#d23a2a', 0.024);
    // Battery with cooling ribs, and the motor.
    const pack = slab([[0.075, -0.3], [0.31, -0.32], [0.41, -0.42], [0.42, -0.53], [0.27, -0.605], [0.19, -0.57], [0.09, -0.42]], 0.052, 0.012);
    b.rubber.push(mold((x, y, z) => pack(x, y, z) + 0.0035 * Math.max(0, Math.cos((y / 0.03) * Math.PI * 2)) ** 2 * (Math.abs(x) > 0.03 ? 1 : 0), [-0.07, -0.63, 0.03], [0.07, -0.27, 0.46], 0.0066, '#1f2128'));
    b.metal.push(spin([[0, 0], [0.046, 0], [0.052, 0.006], [0.052, 0.096], [0.046, 0.102], [0, 0.102]], V(-0.051, -0.605, 0.335), X, '#8b8f99', 40, 0.002));
    sides((s) => b.metal.push(bolt(s * 0.066, -0.555, 0.478, 0.013, 0.007), bolt(s * 0.053, -0.605, 0.335, 0.02, 0.004, DARK)));
    b.paint.push(mold(slab(soft([[0.08, -0.085], [0.16, -0.04], [0.28, -0.036], [0.4, -0.08], [0.45, -0.14], [0.35, -0.22], [0.14, -0.2]]), 0.066, 0.032, 0, 0.022), [-0.08, -0.25, 0.04], [0.08, -0.01, 0.48], 0.0068, F));
    b.paint.push(mold(slab(soft([[0.54, -0.145], [0.8, -0.094], [1.04, -0.032], [1.13, -0.018], [1.09, -0.055], [0.92, -0.135], [0.72, -0.215], [0.6, -0.232], [0.545, -0.2]]), 0.05, 0.013, 0, 0.014), [-0.07, -0.26, 0.52], [0.07, 0, 1.15], 0.0068, F));
    const wing = slab(soft([[0, -0.14], [0.1, -0.108], [0.25, -0.14], [0.345, -0.215], [0.22, -0.285], [0.1, -0.365], [0.045, -0.28]]), 0.0065, 0.005, 0.068);
    // Shrouds hug the tank and lean outwards at the front.
    sides((s) => b.paint.push(mold((x, y, z) => wing(x * s + (z - 0.1) * 0.05 + (y + 0.2) ** 2 * 0.5, y, z) * 0.9, [Math.min(s * 0.03, s * 0.1), -0.39, -0.03], [Math.max(s * 0.03, s * 0.1), -0.08, 0.36], 0.0055, F)));
    b.rubber.push(mold(bend([[0.4, -0.082, 0.026, 0, 1.9], [0.56, -0.108, 0.029], [0.78, -0.07, 0.027], [0.99, -0.012, 0.019]], 7), [-0.08, -0.16, 0.34], [0.08, 0.03, 1.04], 0.0068, S));
    b.glow.push(box(0.07, 0.012, 0.01, 0, -0.036, 1.117, '#ff3a2a', 0, 0, 0.004), box(0.003, 0.009, 0.11, 0.0535, -0.375, 0.25, NEON, 0, 0, 0.0014), box(0.003, 0.009, 0.11, -0.0535, -0.375, 0.25, NEON, 0, 0, 0.0014));
  } else {
    // Neon: a one-piece carbon frame without a seat tube, light strips set into its flanks.
    const down: [number, number, number, number, number][] = [[-0.008, -0.135, 0.036, 0, 1], [0.045, -0.26, 0.042, 0, 1], [0.16, -0.44, 0.045, 0, 1], [0.3, -0.575, 0.043, 0, 1], [C.z, C.y, 0.034, 0, 1]];
    const beam: [number, number, number, number, number][] = [[0.045, -0.07, 0.027, 0, 1.05], [0.2, -0.125, 0.028, 0, 1], [0.4, -0.195, 0.028, 0, 1], [0.545, -0.262, 0.028, 0, 1]];
    body(0.0072, 0.04, head(0.0285, 0.034), bend(down, 7), bend(beam, 6), shell, rod([0, -0.262, 0.545], [0, -0.182, 0.584], 0.021),
      both(bend([[0.52, -0.255, 0.018, 0.012], [0.62, -0.315, 0.017, hw - 0.014], [0.745, -0.46, 0.0165, hw - 0.002], [R.z, R.y, 0.0155, hw]], 6)), both(bend([[C.z + 0.015, C.y + 0.01, 0.018, 0.03], [0.51, C.y - 0.002, 0.0135, hw - 0.01], [0.66, R.y + 0.012, 0.013, hw - 0.004], [R.z, R.y, 0.0145, hw]])), drop);
    const strip = (pts: [number, number, number][]) => sides((s) => b.glow.push(tube(pts.map(([z, y, x]) => V(s * x, y, z)), 0.0026, NEON, 40, 6)));
    strip([[0.06, -0.285, 0.0425], [0.16, -0.44, 0.0448], [0.3, -0.575, 0.0428], [0.36, -0.61, 0.0385]]);
    strip([[0.1, -0.09, 0.0282], [0.2, -0.125, 0.0282], [0.4, -0.195, 0.0282], [0.48, -0.23, 0.0286]]);
    strip([[0.66, -0.354, 0.0735], [0.745, -0.46, 0.0806], [0.82, -0.6, 0.0818]]);
    post(V(0, -0.18, 0.585), V(0, -0.112, 0.613), 0.0145);
    add(saddle(-0.06, 0.632, 0.25, 0.13));
  }
  return b;
}

// ---- fork ----------------------------------------------------------------------

/** Two-piston brake caliper around the disc on the left side. */
const caliper = (at: THREE.Vector3, turn: number): Geo => {
  const c = Math.cos(turn), s = Math.sin(turn);
  const lump = join(0.008, rod([-0.011, 0.016, 0], [-0.011, -0.016, 0], 0.0115), rod([0.0095, 0.016, 0], [0.0095, -0.016, 0], 0.0105), rod([-0.011, 0.017, 0.008], [0.009, 0.017, 0.008], 0.0075));
  const f = cut(0.002, lump, (x, y, z) => Math.max(Math.abs(x) - 0.0032, z - 0.004, Math.abs(y) - 0.04));
  return mold((x, y, z) => { const v = y - at.y, w = z - at.z; return f(x - at.x, v * c - w * s, v * s + w * c); }, [at.x - 0.03, at.y - 0.036, at.z - 0.034], [at.x + 0.028, at.y + 0.036, at.z + 0.034], 0.0044, '#22242b');
};

const AXIS = V(0, 0.8638, 0.5039), AHEAD = V(0, 0.5039, -0.8638);
/** Point on the fork: across, up along the steering axis from the hub, and ahead of it. */
const onFork = (x: number, t: number, n = 0): [number, number, number] => [x, FRONT_HUB.y + AXIS.y * t + AHEAD.y * n, FRONT_HUB.z + AXIS.z * t + AHEAD.z * n];

export function fork(kind: Fork, fat = false): Built {
  const b = built(), P = (x: number, t: number, n = 0) => V(...onFork(x, t, n)), w = fat ? 0.094 : 0.072;
  const span = (h: number, c: string, f: Solid, t0: number, t1: number, list = b.paint) => { const a = onFork(0, t0), e = onFork(0, t1); list.push(mold(f, [-w - 0.045, a[1] - 0.05, a[2] - 0.06], [w + 0.045, e[1] + 0.045, e[2] + 0.055], h, c)); };
  const hose = (pts: [number, number, number][]) => b.rubber.push(tube(pts.map((p) => P(...p)), 0.0026, BLACK, 40, 7));
  sides((s) => b.metal.push(bolt(s * (w + 0.021), FRONT_HUB.y, FRONT_HUB.z, 0.0125, 0.007, DARK)));
  if (kind === 'rigid') {
    span(0.0065, FORK, join(0.02, rod(onFork(0, 0.545), onFork(0, 0.5), 0.024, 0.021), both(bend([[...zy(0, 0.508), 0.02, 0], [...zy(0, 0.492), 0.0185, w * 0.55], [...zy(-0.002, 0.44), 0.0165, w - 0.006], [...zy(-0.012, 0.28), 0.0148, w], [...zy(-0.009, 0.1), 0.0118, w], [...zy(0, 0.0), 0.0112, w]], 6)), can([w - 0.012, FRONT_HUB.y, FRONT_HUB.z], [w + 0.0205, FRONT_HUB.y, FRONT_HUB.z], 0.0155)), 0, 0.55);
    if (fat) b.metal.push(caliper(P(-0.045, 0.07, -0.046), 1.2));
    return b;
  }
  const off = kind === 'single' ? -0.008 : 0.014, legR = 0.0215;
  if (kind === 'usd') {
    // Upside down: thick painted tubes on top, polished ones below.
    sides((s) => {
      const lower = P(s * w, 0.03, off * 0.7), up = P(s * w, 0.36, off);
      b.metal.push(peg(lower, up, 0.0158, STEEL, 28), spin([[0, 0], [0.0205, 0], [0.0225, 0.004], [0.0225, 0.33], [0.024, 0.334], [0.024, 0.392], [0.0215, 0.396], [0, 0.396]], P(s * w, 0.372, off), AXIS, FORK, 32), spin([[0, 0.004], [0.007, 0.004], [0.008, 0.007], [0.013, 0.007], [0.0145, 0.004], [0.0145, 0], [0, 0]], P(s * w, 0.768, off), AXIS, DARK, 24));
      b.rubber.push(spin([[0.016, 0], [0.0195, 0.002], [0.0195, 0.011], [0.016, 0.013]], P(s * w, 0.36, off), AXIS, BLACK, 28));
    });
    span(0.005, LOWERS, both(join(0.014, rod(onFork(w, 0.085, off * 0.8), onFork(w, 0.02, off * 0.6), 0.0205, 0.0175), can([w - 0.02, FRONT_HUB.y, FRONT_HUB.z], [w + 0.0205, FRONT_HUB.y, FRONT_HUB.z], 0.019), rod(onFork(w + 0.004, 0.09, off + 0.012), onFork(w + 0.004, 0.3, off + 0.018), 0.0065, 0.005))), 0, 0.3);
  } else {
    // One casting: both legs, the arch over the tyre and the axle bosses.
    span(0.0065, LOWERS, join(0.018, both(rod(onFork(w, 0.335, off), onFork(w, 0.02, off), legR, legR * 0.9)), both(can([w - 0.02, FRONT_HUB.y, FRONT_HUB.z], [w + 0.0205, FRONT_HUB.y, FRONT_HUB.z], 0.019)),
      both(bend([[...zy(off + 0.012, 0.31), 0.0125, w - 0.002], [...zy(off + 0.022, 0.372), 0.0125, w * 0.78], [...zy(off + 0.026, 0.406), 0.0125, w * 0.36], [...zy(off + 0.027, 0.412), 0.0125, 0]], 6))), 0, 0.41);
    const top = kind === 'dual' ? 0.775 : 0.52;
    sides((s) => {
      b.metal.push(peg(P(s * w, 0.3, off), P(s * w, top, off), 0.0162, FORK, 32), spin([[0, 0.003], [0.006, 0.003], [0.007, 0.006], [0.0125, 0.006], [0.0145, 0.003], [0.0145, 0], [0, 0]], P(s * w, top, off), AXIS, s > 0 ? '#2a6fc0' : DARK, 24));
      b.rubber.push(spin([[0.0163, 0.012], [0.0195, 0.011], [0.0225, 0.007], [0.0225, 0]], P(s * w, 0.3445, off), AXIS, BLACK, 30), spin([[0.0163, 0], [0.0182, 0.0005], [0.0182, 0.0035], [0.0163, 0.004]], P(s * w, 0.41 + s * 0.012, off), AXIS, '#b3202a', 24, 0.0005));
    });
  }
  const clamp = (t: number, r: number, thick: number) => join(0.018, both(can(onFork(w, t - thick, off), onFork(w, t + thick, off), r)), both(rod(onFork(w * 0.75, t, off), onFork(0, t, off * 0.4), thick * 0.92, thick, 1)), can(onFork(0, t - thick, 0), onFork(0, t + thick, 0), 0.026));
  const pair = kind === 'usd' ? 0.0275 : 0.0215;
  span(0.006, '#22242b', clamp(0.503, pair, kind === 'single' ? 0.0175 : 0.013), 0.5, 0.5);
  if (kind !== 'single') span(0.006, '#22242b', clamp(0.758, pair, 0.0095), 0.75, 0.76);
  b.metal.push(caliper(P(-0.045, 0.07, -0.046), 1.2));
  hose([[-w + 0.02, 0.5, off - 0.02], [-w - 0.004, 0.43, off - 0.03], [-w - 0.004, 0.34, off - 0.0265], [-w - 0.004, 0.2, off - 0.026], [-w + 0.008, 0.12, off - 0.036], [-0.05, 0.085, -0.05]]);
  return b;
}
/** [z, y] of a point ahead of and along the fork, for bend(). */
function zy(n: number, t: number): [number, number] { const p = onFork(0, t, n); return [p[2], p[1]]; }

// ---- wheels --------------------------------------------------------------------

/** Wheel around the X axis. Styles: 0 spokes, 1 whitewall, 2 five-spoke, 3 disc, 4 neon ring. */
export function wheel(style: number, tread: Tread, rear: boolean): Built {
  const b = built(), fat = tread === 'fat', O = V(0, 0, 0), half = fat ? 0.05 : tread === 'slick' ? 0.0275 : 0.0315, bead = fat ? 0.037 : 0.0155;
  const top = tread === 'slick' ? 0.3625 : 0.356, foot = 0.3115, mid = fat ? 0.3345 : 0.332;
  /** Carcass at angle `a` from the crown: across, radius. */
  const skin = (a: number, lift = 0): [number, number] => { const c = Math.cos(a), s = Math.sin(a); return [mid + (c > 0 ? (top - mid) * c : (mid - foot) * c) + lift * c, Math.sign(s) * Math.abs(s) ** (fat ? 0.8 : 1) * half + lift * s]; };
  const last = Math.PI - Math.asin(Math.min(1, bead / half)) * (fat ? 0.75 : 1), wall: [number, number][] = [];
  for (let i = 0; i <= 28; i++) wall.push(skin(-last + (i / 28) * last * 2));
  b.rubber.push(spin(wall, O, X, TYRE, 72, 0));
  if (style === 1) for (const s of [-1, 1]) b.rubber.push(spin(Array.from({ length: 7 }, (_, i) => skin(s * (1.5 + i * 0.13), 0.0007)), O, X, '#e9e4d8', 72, 0));

  // Tread blocks stand on the carcass, square to it, with their feet inside.
  const block = (a: number, along: number, w: number, l: number, h: number, yaw = 0) => {
    const [r, x] = skin(a), g = new THREE.BoxGeometry(w, h + 0.004, l), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.84, p.getY(i), p.getZ(i) * 0.84);
    const tilt = Math.atan2(Math.sin(a) / (top - mid), Math.cos(a) / half);
    b.rubber.push(coat(g.translate(0, (h - 0.004) / 2, 0).rotateY(yaw).rotateZ(-tilt).translate(x, r, 0).rotateX(along), KNOB));
  };
  if (tread !== 'slick') {
    const rows = 38, da = (Math.PI * 2) / rows, k = fat ? 1.25 : 1;
    for (let i = 0; i < rows; i++) {
      const at = i * da, odd = i % 2;
      for (const s of [-1, 1]) {
        if (odd) block(s * 0.2, at, 0.011 * k, 0.02, 0.0075); else block(s * (fat ? 0.27 : 0.26), at, 0.0125 * k, 0.017, 0.0075, s * 0.25);
        block(s * (odd ? 0.66 : 0.72), at + da / 2, 0.0095 * k, 0.018, 0.0068, s * 0.3);
        block(s * 1.13, at + (odd ? 0 : da * 0.12), 0.0125, odd ? 0.024 : 0.017, 0.006);
        if (fat) block(0, at + da / 2, 0.013, 0.016, 0.0072);
      }
    }
  } else for (let i = 0; i < 54; i++) for (const s of [-1, 1]) block(s * 0.62, (i / 54) * Math.PI * 2 + s * 0.03, 0.014, 0.0045, 0.0007, s * 0.7);

  // Hollow rim with a brake-free side wall, and the valve.
  const rw = bead + 0.0025, deep = style === 4 ? 0.262 : style === 2 ? 0.278 : 0.2855, rim: [number, number][] = [[0.3155, -rw], [0.3155, -rw + 0.003], [0.306, -rw + 0.004], [0.301, -0.006], [0.301, 0.006], [0.306, rw - 0.004], [0.3155, rw - 0.003], [0.3155, rw], [0.3, rw], [deep + 0.004, rw * 0.62], [deep, rw * 0.3], [deep, -rw * 0.3], [deep + 0.004, -rw * 0.62], [0.3, -rw], [0.3155, -rw]];
  b.metal.push(spin(rim, O, X, RIM, 72, 0.0012), peg(V(0, deep + 0.004, 0).applyAxisAngle(X, 0.1), V(0, deep - 0.028, 0).applyAxisAngle(X, 0.1), 0.003, STEEL, 10, 0.0024));

  // Hub shell with spoke flanges, brake disc on the left, sprockets on the right.
  const fl = fat ? 0.04 : 0.029, wideHub = fat ? 0.077 : 0.053;
  b.metal.push(spin([[0, -wideHub], [0.0115, -wideHub], [0.0125, -fl - 0.008], [0.019, -fl - 0.004], [0.0285, -fl - 0.0015], [0.0285, -fl + 0.0015], [0.0175, -fl + 0.007], [0.0135, 0], [0.0175, fl - 0.007], [0.0285, fl - 0.0015], [0.0285, fl + 0.0015], [0.019, fl + 0.004], [0.0125, fl + 0.008], [0.0115, wideHub], [0, wideHub]], O, X, DARK, 36));
  const holes: THREE.Vector2[][] = [], turn = (p: THREE.Vector2[], x: number, y: number, a: number) => p.map((v) => new THREE.Vector2(v.x + x, v.y + y).rotateAround(new THREE.Vector2(), a));
  for (let i = 0; i < 28; i++) holes.push(turn(ring(0.0031, 8), 0.0705 + (i % 2) * 0.0085 - 0.001, 0, (i / 28) * Math.PI * 2).reverse());
  const slot = (r0: number, r1: number, a: number, n: number) => { for (let i = 0; i < n; i++) holes.push([[r0, -a], [r1, -a * 0.82], [r1, a * 0.82], [r0, a]].map(([r, q]) => new THREE.Vector2(Math.cos(q + (i / n) * Math.PI * 2 + (r > 0.04 ? 0.25 : 0)) * r, Math.sin(q + (i / n) * Math.PI * 2 + (r > 0.04 ? 0.25 : 0)) * r)).reverse()); };
  slot(0.026, 0.0615, 0.4, 6);
  const wave = Array.from({ length: 96 }, (_, i) => { const a = (i / 96) * Math.PI * 2, r = 0.0845 + Math.cos(a * 12) * 0.0014; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); });
  b.metal.push(sheet(wave, holes, 0.0021, -0.0445, '#8d919b'), spin([[0, 0], [0.021, 0], [0.021, 0.004], [0, 0.004]], V(-0.044, 0, 0), V(-1, 0, 0), DARK, 24));
  if (rear) {
    const x0 = fat ? 0.05 : 0.0325, cogs = 7;
    for (let i = 0; i < cogs; i++) { const teeth = 27 - i * 2; b.metal.push(sheet(ring(teeth * 0.00205, 0, teeth, 0.0038), [ring(teeth * 0.00205 - 0.0105, 20).reverse()], 0.0018, x0 + i * 0.0031, i % 2 ? '#a9adb8' : '#8f939e')); }
    b.metal.push(spin([[0, 0], [0.019, 0], [0.019, 0.022], [0.0155, 0.0235], [0, 0.0235]], V(x0 - 0.002, 0, 0), X, DARK, 30));
  }

  if (style < 2) {
    // Thirty-two spokes, crossed three times like a real wheel.
    for (let i = 0; i < 32; i++) {
      const s = i % 2 ? 1 : -1, a = (i / 32) * Math.PI * 2, pull = i % 4 < 2 ? 1 : -1, f = a + pull * 1.05;
      const p = V(s * fl, Math.cos(f) * 0.0255, Math.sin(f) * 0.0255), q = V(s * (fat ? 0.012 : 0.003), Math.cos(a) * (deep + 0.003), Math.sin(a) * (deep + 0.003));
      b.metal.push(peg(p, q, 0.00125, SPOKE, 5), peg(q.clone().lerp(p, 0.052), q, 0.0023, STEEL, 6));
    }
  } else if (style === 3) {
    // Closed disc: two slightly domed shells with a coloured ring.
    for (const s of [-1, 1]) {
      const y = (r: number) => (fat ? 0.03 : 0.0245) - (r - 0.03) * (fat ? 0.03 : 0.046), band = (r0: number, r1: number, c: string) => spin(Array.from({ length: 7 }, (_, i) => { const r = r0 + ((r1 - r0) * i) / 6; return [r, y(r)] as [number, number]; }), O, V(s, 0, 0), c, 72, 0);
      b.paint.push(band(0.026, 0.21, RIM), band(0.21, 0.246, F), band(0.246, 0.2875, RIM));
    }
  } else {
    // Cast wheel: broad arms that flow into the rim and the hub.
    const n = style === 2 ? 5 : 3, step = (Math.PI * 2) / n, thick = style === 2 ? 0.0085 : 0.0105;
    const arm: Solid = (x, y, z) => {
      const r = Math.sqrt(y * y + z * z), a = Math.atan2(z, y), o = a - Math.round(a / step) * step, side = Math.abs(o) * r, k = Math.max(0, Math.min(1, (r - 0.03) / 0.23)), w = style === 2 ? 0.017 - 0.005 * Math.sin(k * Math.PI) : 0.036 - 0.016 * Math.sin(k * Math.PI);
      const web = style === 2 ? Math.max(0, 0.0045 - side) * 0.7 : 0, h = Math.abs(x) - thick * (1.25 - 0.45 * k) + web + 0.005, d = side - w + 0.005;
      return Math.max(Math.min(Math.max(h, d), 0) + Math.sqrt(Math.max(h, 0) ** 2 + Math.max(d, 0) ** 2) - 0.005, r - 0.29);
    };
    const lip: Solid = (x, y, z) => { const r = Math.sqrt(y * y + z * z) - deep - 0.004; return Math.sqrt(r * r + (x * 0.8) ** 2) - 0.009; };
    b.metal.push(mold(join(0.022, arm, lip, can([-0.021, 0, 0], [0.021, 0, 0], 0.031)), [-0.045, -0.3, -0.3], [0.045, 0.3, 0.3], 0.0078, RIM));
    if (style === 4) for (const s of [-1, 1]) b.glow.push(coat(new THREE.TorusGeometry(0.2925, 0.0034, 6, 72).rotateY(Math.PI / 2).translate(s * (rw * 0.86 + 0.001), 0, 0), NEON));
  }
  return b;
}

// ---- cranks --------------------------------------------------------------------

/** Chainring, spider and arms; the pedals are separate because they stay level. */
export function crank(fat: boolean): Built {
  const b = built(), x = fat ? 0.083 : 0.0685, ax = fat ? 0.1 : 0.0875, holes: THREE.Vector2[][] = [];
  for (let i = 0; i < 4; i++) {
    const p: THREE.Vector2[] = [], a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    for (let k = 0; k <= 8; k++) p.push(new THREE.Vector2(Math.cos(a - 0.6 + k * 0.15) * 0.0655, Math.sin(a - 0.6 + k * 0.15) * 0.0655));
    for (let k = 8; k >= 0; k--) p.push(new THREE.Vector2(Math.cos(a - 0.56 + k * 0.14) * 0.036, Math.sin(a - 0.56 + k * 0.14) * 0.036));
    holes.push(p.reverse());
  }
  b.metal.push(sheet(ring(0.0795, 0, 34, 0.0045), holes, 0.0032, x, '#5c606b'), peg(V(-ax, 0, 0), V(ax, 0, 0), 0.0125, STEEL));
  for (const s of [-1, 1]) {
    const e = -s * PEDAL.arm, lo = Math.min(0, e) - 0.028, hi = Math.max(0, e) + 0.028;
    // The arm narrows in the middle and has a shallow groove outside.
    const f = cut(0.006, join(0.02, can([s * (ax - 0.008), 0, 0], [s * (ax + 0.007), 0, 0], 0.0185), rod([s * ax, 0, e * 0.08], [s * ax, 0, e * 0.92], 0.0105, 0.009), can([s * (ax - 0.0075), 0, e], [s * (ax + 0.0075), 0, e], 0.0135)), rod([s * (ax + 0.0125), 0, e * 0.24], [s * (ax + 0.012), 0, e * 0.76], 0.0055));
    b.metal.push(mold(f, [s * ax - 0.02, -0.028, lo], [s * ax + 0.02, 0.028, hi], 0.0052, DARK), bolt(s * (ax + 0.006), 0, 0, 0.0105, 0.004), peg(V(s * (ax + 0.004), 0, e), V(s * (PEDAL.side - 0.04), 0, e), 0.0062, STEEL, 16));
  }
  return b;
}
/** Flat platform pedal with grip pins; x = 0 is its inner end. */
export function pedal(s: number): Built {
  const b = built(), c = s * 0.06, hole = (z: number) => slab([[z - 0.016, -0.03], [z + 0.016, -0.03], [z + 0.016, 0.03], [z - 0.016, 0.03]], 0.031, 0.006, c);
  const deck: Solid = (x, y, z) => { const u = Math.abs(x - c), v = Math.abs(z), q = (u + v - 0.083) * 0.7071, h = Math.abs(y) - 0.0085 + 0.0022 * (1 - Math.min(1, v / 0.045)), d = Math.max(u - 0.05, v - 0.048, q) + 0.004, e = h + 0.004; return Math.min(Math.max(d, e), 0) + Math.sqrt(Math.max(d, 0) ** 2 + Math.max(e, 0) ** 2) - 0.004; };
  b.paint.push(mold(join(0.005, cut(0.004, cut(0.004, deck, hole(0.0255)), hole(-0.0255)), rod([c - 0.046, 0, 0], [c + 0.046, 0, 0], 0.0088)), [c - 0.06, -0.02, -0.06], [c + 0.06, 0.02, 0.06], 0.0042, F));
  for (const x of [-0.042, -0.02, 0.02, 0.042]) for (const z of [-0.0435, 0.0435]) b.metal.push(peg(V(c + x * 0.86, 0.006, z), V(c + x * 0.86, 0.0125, z), 0.0018, STEEL, 6));
  return b;
}
