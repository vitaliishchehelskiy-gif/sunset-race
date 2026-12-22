import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { merge, paint, sculpt } from './models';
import { clamp, smooth } from './rng';
import { patch, worldMaterial } from './shading';
import { BARSPIN, BELLY, CLAP, NOHAND, SUPERMAN, TABLE } from './tricks';

export const FP_LAYER = 1;
type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Colours that skins may replace, as painted in the constructor. */
const PAINT = { frame: ['#c8502c'], fork: ['#d9b56a'], tube: ['#30333d'], tyre: ['#16171b', '#1c1d22'], glove: ['#24282e', '#1f2328'], knuckle: ['#1d2a30'], cuff: ['#b4532c'], sleeve: ['#323c48'] };
type Part = keyof typeof PAINT;
type Skin = Partial<Record<Part, string>>;
const BIKES: (Skin & { gloss?: number })[] = [
  {}, { frame: '#12808f', fork: '#cfd6dd', tube: '#1c2a33' }, { frame: '#d8b80e', fork: '#22242b' },
  { frame: '#5f9c7c', fork: '#d8d2c4', tube: '#8a8f98', tyre: '#b89a72' }, { frame: '#e0951a', fork: '#e0951a', tube: '#b9781a', gloss: 0.16 },
];
const BARS: Skin[] = [{}, { tube: '#9c2418' }, { tube: '#a9aeb8' }, {}, {}];
const GLOVES: Skin[] = [
  {}, { glove: '#9c1f18', knuckle: '#2a1512', cuff: '#e8dcc8', sleeve: '#3a2a2a' }, { glove: '#2f9379', knuckle: '#123c33', cuff: '#e6d9b8', sleeve: '#24453f' },
  { glove: '#17181c', knuckle: '#d9d5c8', cuff: '#d9d5c8', sleeve: '#1c1d22' }, { glove: '#b87a14', knuckle: '#5a3808', cuff: '#e9c25a', sleeve: '#2a2438' },
];

interface Arm { group: THREE.Group; grip: THREE.Vector3; elbow: THREE.Vector3; dir: THREE.Vector3 }
export interface Pose {
  steer: number; lean: number; bob: number; wheel: number; tuck: number;
  /** Trick pose id or -1, its progress 0..1 and side. */
  pose: number; poseT: number; side: number;
  /** Fall kind or -1 and seconds since impact. */
  fall: number; fallT: number;
}

/** First-person bike: handlebar, gloved hands, fork, front wheel, bike computer and a live mirror. */
export class Cockpit {
  readonly root = new THREE.Group();
  /** The bike flies off on its own in a fall; the arms stay with the rider. */
  readonly bike = new THREE.Group();
  readonly bar = new THREE.Group();
  private arms: Arm[] = [];
  private frame = new THREE.Group();
  readonly mirrorTarget = new THREE.WebGLRenderTarget(384, 212, { type: THREE.HalfFloatType });
  private wheel = new THREE.Group();
  private depth = 0.75;
  private drop = -0.42;
  private half = 1;
  private metal: THREE.MeshStandardMaterial;
  private rubber: THREE.MeshStandardMaterial;
  private screen: CanvasRenderingContext2D;
  private screenTex: THREE.CanvasTexture;
  private shown = '';
  private dyed: { mesh: THREE.Mesh; base: Float32Array }[] = [];
  private extras: Record<'fender' | 'basket' | 'cross' | 'horns' | 'tassels' | 'lights', THREE.Object3D>;
  private env = 1;
  /** Garage view: the bike stands further away. */
  stand = false;

  constructor() {
    const std = (roughness: number, metalness: number) =>
      patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, side: THREE.DoubleSide }), 'plain');
    const metal = (this.metal = std(0.3, 0.85)), rubber = (this.rubber = std(0.62, 0));
    const cloth = worldMaterial('rock');

    const between = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, color: string, seg = 16) => {
      const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), seg);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
      return paint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color, 0, true);
    };
    const pill = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: string) => {
      const d = b.clone().sub(a), g = new THREE.CapsuleGeometry(r, d.length(), 5, 12);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
      return paint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color, 0, true);
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, rx = 0, rz = 0, r = 0.008) =>
      paint(new RoundedBoxGeometry(w, h, d, 3, r).rotateX(rx).rotateZ(rz).translate(x, y, z), c, 0, true);
    const tube = (pts: THREE.Vector3[], r: number, c: string, n = 30) =>
      paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, 12), c, 0, true);

    const M: Geo[] = [
      tube([V(-0.4, 0.025, 0.05), V(-0.2, 0.02, 0.01), V(-0.07, 0, 0), V(0.07, 0, 0), V(0.2, 0.02, 0.01), V(0.4, 0.025, 0.05)], 0.0155, '#30333d', 48),
      box(0.062, 0.05, 0.1, 0, -0.004, 0.02, '#c8502c', 0, 0, 0.014),
      box(0.05, 0.02, 0.05, 0, 0.022, 0.0, '#3a3d48'),
      between(V(0, 0.022, 0.06), V(0, 0.034, 0.06), 0.021, 0.019, '#54586a'),
      between(V(0, -0.02, 0.055), V(0, -0.2, -0.05), 0.027, 0.034, '#c8502c'),
      box(0.165, 0.045, 0.062, 0, -0.2, -0.075, '#23252e', 0, 0, 0.018),
    ];
    const B: Geo[] = [
      tube([V(-0.17, 0.02, -0.02), V(-0.13, 0.035, -0.1), V(-0.05, -0.06, -0.13), V(0.02, -0.22, -0.09)], 0.0042, '#0e0f14'),
      tube([V(0.17, 0.02, -0.02), V(0.12, 0.045, -0.11), V(0.04, -0.05, -0.14), V(-0.02, -0.22, -0.09)], 0.0042, '#0e0f14'),
      tube([V(0.15, 0.015, -0.02), V(0.1, 0.02, -0.12), V(0.03, -0.1, -0.12), V(0.02, -0.24, -0.02)], 0.0038, '#0e0f14'),
    ];
    // Headlamp, seen from behind.
    B.push(between(V(0.115, 0.055, -0.03), V(0.115, 0.05, -0.1), 0.017, 0.025, '#1a1b21'), box(0.012, 0.03, 0.02, 0.115, 0.032, -0.012, '#1a1b21', 0, 0, 0.004));
    for (const s of [-1, 1]) {
      const C: Geo[] = [];
      // Grip with end cap, brake clamp and lever.
      B.push(between(V(s * 0.255, 0.022, 0.024), V(s * 0.41, 0.026, 0.052), 0.0205, 0.0205, '#17181d'));
      for (let i = 0; i < 9; i++) B.push(between(V(s * (0.262 + i * 0.016), 0.022 + i * 0.0004, 0.0255 + i * 0.0029), V(s * (0.268 + i * 0.016), 0.0222 + i * 0.0004, 0.0266 + i * 0.0029), 0.0225, 0.0225, '#101116'));
      M.push(
        between(V(s * 0.408, 0.026, 0.052), V(s * 0.418, 0.026, 0.054), 0.023, 0.021, '#c8502c'),
        between(V(s * 0.205, 0.02, 0.01), V(s * 0.232, 0.021, 0.016), 0.022, 0.022, '#3a3d48'),
        box(0.05, 0.026, 0.045, s * 0.2, 0.008, -0.02, '#2b2d36', 0, 0, 0.01),
        tube([V(s * 0.21, 0.004, -0.035), V(s * 0.25, 0, -0.058), V(s * 0.31, -0.004, -0.055), V(s * 0.355, -0.006, -0.04)], 0.0052, '#c9cdd8', 16),
      );
      // Hand: back of the glove, knuckles, three-joint fingers, thumb.
      const G = '#24282e', K = '#1d2a30';
      C.push(paint(sculpt(new RoundedBoxGeometry(0.098, 0.046, 0.094, 5, 0.022), 0.006, 14).rotateX(0.32).rotateZ(s * -0.08).translate(s * 0.33, 0.056, 0.064), G, 0, true));
      for (let i = 0; i < 4; i++) {
        const x = 0.294 + i * 0.0238, len = [0.92, 1, 0.96, 0.8][i], r = [0.0118, 0.0122, 0.0118, 0.0104][i], y0 = 0.066 - Math.abs(i - 1.2) * 0.003;
        const reach = i === 0 ? 0.018 : 0;
        const a = V(s * x, y0, 0.03), b = V(s * x, y0 - 0.008, -0.004 - reach), c = V(s * x, y0 - 0.038 * len, -0.016 - reach * 1.7), d = V(s * (x - 0.002), y0 - 0.06 * len, 0.004 - reach);
        C.push(pill(a, b, r, G), pill(b, c, r * 0.97, i % 2 ? '#1f2328' : G), pill(c, d, r * 0.92, '#c99a78'),
          paint(new THREE.SphereGeometry(r * 1.15, 12, 8).scale(1, 0.8, 1.2).translate(s * x, y0 + 0.004, 0.022), K, 0, true));
      }
      C.push(pill(V(s * 0.285, 0.048, 0.07), V(s * 0.262, 0.028, 0.05), 0.0135, G), pill(V(s * 0.262, 0.028, 0.05), V(s * 0.262, 0.004, 0.03), 0.0118, '#c99a78'));
      // Cuff and sleeve with soft folds.
      const wrist = V(s * 0.338, 0.052, 0.105), elbow = V(s * 0.47, -0.14, 0.58), dir = elbow.clone().sub(wrist);
      C.push(between(V(s * 0.335, 0.054, 0.1), V(s * 0.345, 0.036, 0.15), 0.032, 0.036, K));
      const L = dir.length(), prof: THREE.Vector2[] = [];
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        prof.push(new THREE.Vector2(0.036 + t * 0.04 + Math.sin(t * Math.PI) * 0.008 + Math.sin(t * 46) * 0.0016 * (1 - t), t * L));
      }
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
      const sleeve = (from: number, to: number, c: string) => paint(sculpt(new THREE.LatheGeometry(prof.slice(from, to + 1), 22), 0.007, 11, s).applyQuaternion(q).translate(wrist.x, wrist.y, wrist.z + 0.035), c, 0, true);
      C.push(sleeve(0, 8, '#323c48'), sleeve(8, 11, '#b4532c'), sleeve(11, 26, '#323c48'));
      const grip = V(s * 0.33, 0.056, 0.064), group = new THREE.Group(), arm = new THREE.Mesh(merge(C).translate(-grip.x, -grip.y, -grip.z), cloth);
      group.add(arm);
      this.root.add(group);
      this.arms.push({ group, grip, elbow, dir: elbow.clone().sub(grip).normalize() });
      M.push(
        between(V(s * 0.065, -0.2, -0.078), V(s * 0.065, -0.43, -0.19), 0.0175, 0.0175, '#d9b56a'),
        between(V(s * 0.065, -0.4, -0.177), V(s * 0.065, -0.68, -0.32), 0.026, 0.023, '#24262f'),
        between(V(s * 0.065, -0.39, -0.172), V(s * 0.065, -0.41, -0.182), 0.029, 0.029, '#3a3d48'),
      );
    }
    const add = (parts: Geo[], m: THREE.Material, to: THREE.Group) => { const x = new THREE.Mesh(merge(parts), m); to.add(x); return x; };
    add(M, metal, this.bar);
    add(B, rubber, this.bar);

    // Parts that come with garage items.
    const extra = (parts: Geo[], m: THREE.Material) => { const g = new THREE.Group(); add(parts, m, g); g.visible = false; this.bar.add(g); return g; };
    const arc = (r: number, w: number, from: number, to: number, c: string) => {
      const g = new THREE.CylinderGeometry(r, r, w, 28, 1, true, from, to - from).rotateZ(Math.PI / 2);
      return paint(g.translate(0, -0.68, -0.32), c, 0, true);
    };
    const wire = (pts: THREE.Vector3[], c = '#8d7a5c') => tube(pts, 0.0032, c, 12);
    const weave: Geo[] = [];
    for (let i = 0; i <= 5; i++) {
      const y = -0.16 + i * 0.036, k = 0.105 + i * 0.008;
      weave.push(wire([V(-k, y, -0.13), V(-k, y, -0.3 - i * 0.004), V(k, y, -0.3 - i * 0.004), V(k, y, -0.13), V(-k, y, -0.13)], i === 5 ? '#6b4a2a' : '#a9804e'));
    }
    for (let i = 0; i <= 8; i++) { const x = -1 + i / 4; weave.push(wire([V(x * 0.105, -0.16, -0.3), V(x * 0.145, 0.02, -0.32)]), wire([V(x * 0.105, -0.16, -0.13), V(x * 0.145, 0.02, -0.13)])); }
    const tassel: Geo[] = [], horn: Geo[] = [], dye = ['#e0488f', '#f4d35e', '#4fb8c9'];
    for (const s of [-1, 1]) {
      horn.push(tube([V(s * 0.405, 0.028, 0.05), V(s * 0.41, 0.06, 0.01), V(s * 0.4, 0.085, -0.05)], 0.012, '#c9cdd8', 14));
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4, r = 0.03 + (i % 4) * 0.012;
        tassel.push(tube([V(s * 0.415, 0.026, 0.054), V(s * (0.45 + r * 0.4), 0.02 + Math.sin(a) * r, 0.07), V(s * (0.46 + r), -0.07 - (i % 3) * 0.02, 0.1 + Math.cos(a) * r)], 0.0024, dye[i % 3], 10));
      }
    }
    const bulbs = new THREE.Group();
    for (let i = 0; i < 11; i++) {
      const x = -0.2 + i * 0.04, b = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(['#ffb347', '#ff5f7a', '#6ee0ff'][i % 3]).multiplyScalar(2.4) }));
      b.position.set(x, -0.016 - Math.cos(x * 40) * 0.006, 0.035);
      bulbs.add(b);
    }
    bulbs.add(new THREE.Mesh(tube(Array.from({ length: 21 }, (_, i) => V(-0.21 + i * 0.021, -0.01 - Math.cos((-0.21 + i * 0.021) * 40) * 0.006, 0.033)), 0.0016, '#20242a', 60), rubber));
    bulbs.visible = false;
    this.bar.add(bulbs);
    this.extras = {
      fender: extra([arc(0.395, 0.075, -0.5, 1.25, '#c8502c')], metal), basket: extra(weave, rubber),
      cross: extra([between(V(-0.16, 0.045, 0.005), V(0.16, 0.045, 0.005), 0.0085, 0.0085, '#c9cdd8'), box(0.17, 0.034, 0.034, 0, 0.047, 0.012, '#d23a2a', 0, 0, 0.014)], rubber),
      horns: extra(horn, metal), tassels: extra(tassel, rubber), lights: bulbs,
    };

    // The rest of the bike shows up in poses and falls.
    const FM: Geo[] = [
      between(V(0, -0.06, 0.05), V(0, -0.62, 0.4), 0.034, 0.036, '#c8502c'),
      between(V(0, -0.03, 0.07), V(0, -0.2, 0.52), 0.024, 0.022, '#c8502c'),
      between(V(0, -0.64, 0.42), V(0, -0.02, 0.6), 0.021, 0.017, '#30333d'),
    ];
    const FB: Geo[] = [
      box(0.13, 0.045, 0.27, 0, 0, 0.64, '#15161a', 0, 0, 0.02),
      paint(new THREE.TorusGeometry(0.332, 0.032, 12, 48).rotateY(Math.PI / 2).translate(0, -0.68, 0.86), '#16171b', 0, true),
    ];
    for (const s of [-1, 1]) {
      FM.push(
        between(V(s * 0.045, -0.64, 0.44), V(s * 0.06, -0.68, 0.86), 0.013, 0.011, '#c8502c'),
        between(V(s * 0.03, -0.18, 0.55), V(s * 0.06, -0.68, 0.86), 0.011, 0.01, '#c8502c'),
        between(V(s * 0.05, -0.64, 0.42), V(s * 0.085, -0.64 - s * 0.05, 0.42 - s * 0.16), 0.014, 0.011, '#3a3d48'),
      );
      FB.push(box(0.1, 0.018, 0.09, s * 0.14, -0.64 - s * 0.05, 0.42 - s * 0.16, '#202126'));
    }
    FM.push(paint(new THREE.TorusGeometry(0.297, 0.013, 8, 48).rotateY(Math.PI / 2).translate(0, -0.68, 0.86), '#31343f', 0, true),
      paint(new THREE.CylinderGeometry(0.085, 0.085, 0.006, 28).rotateZ(Math.PI / 2).translate(0.055, -0.64, 0.42), '#8d919c', 0, true));
    for (let i = 0; i < 16; i++) FM.push(paint(new THREE.CylinderGeometry(0.0016, 0.0016, 0.29, 4).translate(0, 0.15, 0).rotateX((i / 16) * Math.PI * 2).translate(0, -0.68, 0.86), '#c9cdd8', 0, true));
    add(FM, metal, this.frame);
    add(FB, rubber, this.frame);
    this.frame.visible = false;
    this.bike.add(this.frame);

    // Front wheel.
    const T: Geo[] = [paint(new THREE.TorusGeometry(0.332, 0.032, 14, 64), '#16171b', 0, true)];
    const W: Geo[] = [
      paint(new THREE.TorusGeometry(0.297, 0.013, 8, 64).scale(1, 1, 1.4), '#31343f', 0, true),
      paint(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 16).rotateX(Math.PI / 2), '#c8502c', 0, true),
      paint(new THREE.RingGeometry(0.055, 0.088, 40).translate(0, 0, 0.045), '#b9bdc8', 0, true),
    ];
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      for (const z of i % 2 ? [-0.02, 0.02] : [0, -0.034, 0.034]) T.push(paint(new THREE.BoxGeometry(0.022, 0.014, 0.015).translate(0, Math.abs(z) > 0.03 ? 0.352 : 0.366, z).rotateZ(a), '#1c1d22', 0.1));
      if (i % 2) W.push(paint(new THREE.CylinderGeometry(0.0014, 0.0014, 0.28, 4).rotateX(i % 4 === 1 ? 0.13 : -0.13).translate(0, 0.155, 0).rotateZ(a), '#c9cdd8', 0, true));
    }
    add(T.map((g) => g.rotateY(Math.PI / 2)), rubber, this.wheel);
    add(W.map((g) => g.rotateY(Math.PI / 2)), metal, this.wheel);
    this.wheel.position.set(0, -0.68, -0.32);
    this.bar.add(this.wheel);

    // Bike computer with a live speed readout.
    const cv = document.createElement('canvas');
    cv.width = 160; cv.height = 112;
    this.screen = cv.getContext('2d')!;
    this.screenTex = new THREE.CanvasTexture(cv);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const pod = new THREE.Group();
    pod.position.set(0, 0.052, -0.035);
    pod.rotation.x = -0.75;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.078, 0.0546), new THREE.MeshBasicMaterial({ map: this.screenTex }));
    face.position.z = 0.0092;
    pod.add(new THREE.Mesh(box(0.094, 0.07, 0.017, 0, 0, 0, '#15161b', 0, 0, 0.008), rubber), face);
    this.bar.add(pod);

    // Mirror housing and glass.
    const shape = (hw: number, hh: number) => {
      const s = new THREE.Shape(), r = hh * 0.8;
      s.moveTo(-hw + r, -hh).lineTo(hw - r, -hh).quadraticCurveTo(hw, -hh, hw, -hh + r).lineTo(hw, hh - r)
        .quadraticCurveTo(hw, hh, hw - r, hh).lineTo(-hw + r, hh).quadraticCurveTo(-hw, hh, -hw, hh - r).lineTo(-hw, -hh + r)
        .quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      return s;
    };
    const mirror = new THREE.Group();
    mirror.position.set(-0.3, 0.15, -0.03);
    mirror.rotation.set(-0.2, 0.22, 0.03);
    const glassGeo = new THREE.ShapeGeometry(shape(0.112, 0.06), 10), p = glassGeo.attributes.position, uv = glassGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - p.getX(i) / 0.224, 0.5 + p.getY(i) / 0.12);
    const glass = new THREE.Mesh(glassGeo, new THREE.MeshBasicMaterial({ map: this.mirrorTarget.texture }));
    glass.position.z = 0.0062;
    const shell = new THREE.ExtrudeGeometry(shape(0.115, 0.063), { depth: 0.008, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 10 });
    mirror.add(new THREE.Mesh(paint(shell.translate(0, 0, -0.008), '#1a1b21', 0, true), rubber), glass);
    this.bar.add(mirror, new THREE.Mesh(tube([V(-0.235, 0.02, 0.01), V(-0.25, 0.06, -0.03), V(-0.29, 0.1, -0.04)], 0.006, '#1a1b21'), metal));

    this.bike.add(this.bar);
    this.root.add(this.bike);
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh, c = mesh.isMesh && mesh.geometry.attributes.color;
      if (c) this.dyed.push({ mesh, base: (c.array as Float32Array).slice() });
    });
    this.root.traverse((o) => { o.layers.set(FP_LAYER); o.frustumCulled = false; });
  }

  /** Bake the sky into an environment map so metal reflects the sunset. */
  light(r: THREE.WebGLRenderer, sky: THREE.Object3D) {
    const gen = new THREE.PMREMGenerator(r), s = new THREE.Scene(), parent = sky.parent, at = sky.position.clone();
    sky.position.set(0, 0, 0);
    s.add(sky);
    const env = gen.fromScene(s, 0, 1, 2000).texture;
    parent?.add(sky);
    sky.position.copy(at);
    gen.dispose();
    for (const m of [this.metal, this.rubber]) { m.envMap = env; m.envMapIntensity = m === this.metal ? 0.9 : 0.35; m.needsUpdate = true; }
  }

  /** Dye the painted parts and hang the extras of the chosen garage items. */
  dress(bike: number, bar: number, glove: number) {
    const skin: Skin = { ...BIKES[bike], ...BARS[bar], ...GLOVES[glove] }, map: [THREE.Color, THREE.Color][] = [];
    for (const k of Object.keys(PAINT) as Part[]) if (skin[k]) for (const c of PAINT[k]) map.push([new THREE.Color(c), new THREE.Color(skin[k])]);
    for (const { mesh, base } of this.dyed) {
      const a = mesh.geometry.attributes.color, d = a.array as Float32Array;
      d.set(base);
      for (let i = 0; i < d.length; i += 3) for (const [from, to] of map) {
        if (Math.abs(base[i] - from.r) + Math.abs(base[i + 1] - from.g) + Math.abs(base[i + 2] - from.b) < 0.004) { to.toArray(d, i); break; }
      }
      a.needsUpdate = true;
    }
    this.metal.roughness = BIKES[bike].gloss ?? 0.3;
    const E = this.extras;
    E.fender.visible = bike === 2; E.basket.visible = bike === 3;
    E.cross.visible = bar === 1; E.horns.visible = bar === 2; E.tassels.visible = bar === 3; E.lights.visible = bar === 4;
  }

  /** Reflections fade together with the light outside. */
  dim(k: number) {
    if (Math.abs(k - this.env) < 0.01) return;
    this.env = k;
    this.metal.envMapIntensity = 0.9 * k;
    this.rubber.envMapIntensity = 0.35 * k;
  }

  display(speed: number, meters: number) {
    const a = String(Math.round(speed * 3.6)), b = (Math.floor(meters / 10) / 100).toFixed(2), key = a + b;
    if (key === this.shown) return;
    this.shown = key;
    const g = this.screen;
    g.fillStyle = '#c3cbb0'; g.fillRect(0, 0, 160, 112);
    g.fillStyle = '#1b2118';
    g.textAlign = 'right';
    g.font = '700 74px Bahnschrift, system-ui, sans-serif'; g.fillText(a, 148, 70);
    g.font = '700 26px Bahnschrift, system-ui, sans-serif'; g.fillText(b, 148, 102);
    this.screenTex.needsUpdate = true;
  }

  /** Keep both grips on screen for any aspect ratio. */
  fit(fovV: number, aspect: number) {
    const hv = Math.tan((fovV * Math.PI) / 360), hh = hv * aspect;
    this.half = hh;
    this.depth = Math.max(0.72, 0.42 / hh);
    this.drop = -hv * this.depth * 0.56;
  }

  private hand = new THREE.Vector3(); private back = new THREE.Vector3(); private to = new THREE.Vector3(); private aim = new THREE.Vector3();
  private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private barQ = new THREE.Quaternion(); private e = new THREE.Euler();

  update(p: Pose) {
    const t = p.poseT, active = p.pose >= 0 && p.fall < 0;
    const w = active ? smooth(0, 0.3, t) * (1 - smooth(0.68, 1, t)) : 0;
    const table = p.pose === TABLE ? w : 0, far = p.pose === SUPERMAN ? w : 0;
    const st = this.stand ? 1 : 0, x = p.lean * 0.05, y = this.drop + p.bob + p.tuck * 0.05 + st * 0.3, z = -this.depth + p.tuck * 0.05 - st * 0.42;
    this.bike.position.set(x - table * p.side * 0.1, y + table * 0.1 - far * 0.16, z - far * 0.42);
    this.bike.rotation.set(far * 0.42, table * p.side * 0.35, -table * p.side * 1.2);
    this.bar.rotation.set(0.05 + p.tuck * 0.12, -p.steer * 0.55, -p.lean * 0.4);
    this.wheel.rotation.x = -p.wheel;
    this.frame.visible = active || p.fall >= 0;

    // Hands follow the grips unless a pose or a fall takes them away.
    const barQ = this.barQ.setFromEuler(this.bike.rotation).multiply(this.q.setFromEuler(this.bar.rotation));
    const fw = p.fall >= 0 ? smooth(0.03, 0.16, p.fallT) * (1 - smooth(1.12, 1.46, p.fallT)) : 0;
    for (let i = 0; i < 2; i++) {
      const a = this.arms[i], s = i ? 1 : -1;
      const hand = this.hand.copy(a.grip).applyQuaternion(barQ), back = this.back.copy(a.elbow).applyQuaternion(barQ);
      const to = this.to, aim = this.aim.copy(a.elbow);
      const body = Math.max(table, far);
      let off = 0, roll = 0;
      if (fw > 0) {
        off = fw;
        const f = p.fallT;
        if (p.fall === BELLY) {
          to.set(s * 0.25 + Math.sin(f * 23 + i) * 0.012, 0.2 + Math.sin(f * 31 + i * 2) * 0.01, -0.12);
          aim.set(s * 0.42, -0.02, 0.5);
        } else {
          to.set(s * (0.3 + 0.12 * Math.sin(f * 9 + i * 2.4)), 0.3 + 0.16 * Math.sin(f * 11 + i * 1.7), 0.02 + 0.12 * Math.cos(f * 10 + i));
          aim.set(s * 0.5, -0.1, 0.45);
        }
      } else if (p.pose === NOHAND) {
        off = w;
        to.set(s * Math.min(0.48, this.half * (this.depth + 0.08) - 0.09), 0.44 + Math.sin(t * 20 + i) * 0.015, -0.08);
        aim.set(s * 0.5, -0.12, 0.42);
        roll = -s * 0.5;
      } else if (p.pose === CLAP) {
        const beat = Math.abs(Math.cos(clamp((t - 0.25) / 0.45, 0, 1) * Math.PI * 2));
        off = w;
        to.set(s * (0.045 + 0.17 * (1 - beat)), 0.33, 0.02);
        aim.set(s * 0.4, -0.02, 0.45);
        roll = s * 1.35;
      } else if (p.pose === BARSPIN) {
        off = w;
        to.set(s * Math.min(0.42, this.half * (this.depth - 0.17) - 0.05), 0.2, 0.17);
        aim.set(s * 0.5, -0.1, 0.62);
      }
      if (off > 0) { hand.lerp(to, off); back.lerp(aim, off); }
      else if (body > 0) back.lerp(aim, body * 0.9);
      // Swing the forearm from its resting direction to the wanted one.
      const base = off > 0 ? this.q2.copy(barQ).slerp(IDENT, off) : this.q2.copy(barQ);
      const dir = back.sub(hand).normalize().applyQuaternion(this.q.copy(base).invert());
      a.group.quaternion.copy(base).multiply(this.q.setFromUnitVectors(a.dir, dir));
      if (roll) a.group.quaternion.multiply(this.q.setFromAxisAngle(a.dir, roll * off));
      a.group.position.copy(hand);
      a.group.position.x += off ? x : this.bike.position.x;
      a.group.position.y += off ? y : this.bike.position.y;
      a.group.position.z += off ? z : this.bike.position.z;
    }
    // One full turn of the handlebar between letting go and catching it.
    if (active && p.pose === BARSPIN) this.bar.rotation.y += p.side * smooth(0.14, 0.8, t) * Math.PI * 2;
  }
}
const IDENT = new THREE.Quaternion();
