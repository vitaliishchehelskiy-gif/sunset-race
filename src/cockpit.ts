import * as THREE from 'three';
import { arm, BARS, between, BIKES, box, CRANK, FRONT_HUB, GLOVES, JACKETS, LEG, PAINT, PAINTS, PEDAL, REAR_HUB, shin, shoe, SHOES, thigh, upperArm, V, WHEELS, type Geo, type Part, type Skin } from './bikes';
import { BLACK, crank, DARK, fork, frame, guard, pedal, STEEL, wheel, type Built } from './frames';
import { merge, paint } from './models';
import { pose as strike, still } from './moves';
import type { Slot } from './progress';
import { clamp, lerp, smooth } from './rng';
import { patch, worldMaterial } from './shading';
import { can, cut, join, mold, rod, spin, tube } from './solid';
import { BELLY } from './tricks';

export const FP_LAYER = 1;

interface Arm { group: THREE.Group; upper: THREE.Mesh; grip: THREE.Vector3; elbow: THREE.Vector3; dir: THREE.Vector3; bone: THREE.Vector3 }
interface Leg { thigh: THREE.Mesh; shin: THREE.Mesh; shoe: THREE.Mesh; pedal: THREE.Group }
export interface Pose {
  steer: number; lean: number; bob: number; wheel: number; crank: number; tuck: number;
  /** Trick pose id or -1, its progress 0..1, side and number of turns. */
  pose: number; poseT: number; side: number; turns: number;
  /** Fall kind or -1 and seconds since impact. */
  fall: number; fallT: number;
}

/** First-person bike with the rider's arms and legs, a bike computer and a live mirror. */
export class Cockpit {
  readonly root = new THREE.Group();
  /** The bike flies off on its own in a fall; the limbs stay with the rider. */
  readonly bike = new THREE.Group();
  readonly bar = new THREE.Group();
  readonly mirrorTarget = new THREE.WebGLRenderTarget(384, 212, { type: THREE.HalfFloatType });
  /** What the body does now; the camera takes the gaze from here. */
  readonly move = still();
  private arms: Arm[] = [];
  private legs: Leg[] = [];
  private frame = new THREE.Group();
  private crank = new THREE.Group();
  private front = new THREE.Group();
  private rear = new THREE.Group();
  private podium: THREE.Mesh;
  /** Frames, forks and wheels are built when first worn. */
  private made = new Map<string, THREE.Group>();
  private worn: THREE.Group[] = [];
  private depth = 0.75;
  private drop = -0.42;
  private half = 1;
  private slope = 1;
  private lacquer: THREE.MeshPhysicalMaterial;
  private metal: THREE.MeshStandardMaterial;
  private rubber: THREE.MeshStandardMaterial;
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2) });
  private screen: CanvasRenderingContext2D;
  private screenTex: THREE.CanvasTexture;
  private shown = '';
  private dyed: { mesh: THREE.Mesh; base: Float32Array; part: Uint8Array }[] = [];
  private extras: Record<'fender' | 'basket' | 'cross' | 'horns' | 'tassels' | 'lights' | 'high' | 'neon' | 'rally', THREE.Object3D>;
  private env = 1;
  /** Garage: the part on show, or null on the road. */
  show: Slot | null = null;
  private showT = 0;

  constructor() {
    const std = (roughness: number, metalness: number) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness }), 'plain');
    // Colour coat under clear lacquer, bare metal, and rubber with leather.
    const lacquer = (this.lacquer = patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.07 }), 'plain'));
    const metal = (this.metal = std(0.3, 1)), rubber = (this.rubber = std(0.72, 0));
    const cloth = worldMaterial('rock');

    // Tapered bar, forged stem, headset stack, lock-on grips, brakes and cables.
    const P: Geo[] = [], M: Geo[] = [], B: Geo[] = [], axis = V(0, 0.8638, 0.5039), O = V(0, 0, 0), side = V(1, 0, 0);
    M.push(
      tube([V(-0.418, 0.0262, 0.0535), V(-0.255, 0.022, 0.024), V(-0.165, 0.0165, 0.0065), V(-0.08, 0.0012, 0.0004), V(0, 0, 0), V(0.08, 0.0012, 0.0004), V(0.165, 0.0165, 0.0065), V(0.255, 0.022, 0.024), V(0.418, 0.0262, 0.0535)], [0.0112, 0.0112, 0.0128, 0.0157, 0.0157, 0.0157, 0.0128, 0.0112, 0.0112], '#30333d', 72, 20),
      spin([[0, -0.034], [0.0225, -0.034], [0.0225, -0.0245], [0, -0.0245]], V(0, 0, 0.0665), axis, DARK, 32),
      spin([[0, 0.0235], [0.0215, 0.0235], [0.0215, 0.0265], [0.018, 0.0295], [0.0065, 0.0295], [0.006, 0.0275], [0, 0.0275]], V(0, 0, 0.0665), axis, DARK, 32),
    );
    const clamp = join(0.016, can([-0.0265, 0, 0], [0.0265, 0, 0], 0.0235), can([0, -0.0195, 0.0551], [0, 0.0195, 0.0779], 0.0218), rod([-0.012, 0, 0.012], [-0.009, 0, 0.056], 0.0135), rod([0.012, 0, 0.012], [0.009, 0, 0.056], 0.0135));
    P.push(mold(cut(0.002, clamp, (_x, _y, z) => Math.abs(z + 0.0062) - 0.0008), [-0.045, -0.045, -0.04], [0.045, 0.045, 0.115], 0.0043, '#c8502c'));
    for (const s of [-1, 1]) {
      for (const y of [-0.0155, 0.0155]) M.push(spin([[0, 0.002], [0.002, 0.002], [0.0024, 0.0045], [0.0042, 0.0045], [0.0044, 0], [0, 0]], V(s * 0.0185, y, -0.0172), V(0, 0, -1), STEEL, 12, 0.0005));
      const g0 = V(s * 0.257, 0.022, 0.0244), g1 = V(s * 0.41, 0.026, 0.0522), dir = g1.clone().sub(g0), L = dir.length(), rib: [number, number][] = [[0.0112, 0.011], [0.0232, 0.011], [0.0232, 0.0145], [0.0195, 0.017]];
      for (let i = 0; i < 13; i++) rib.push([0.0195, 0.0185 + i * 0.0096], [0.0211, 0.0197 + i * 0.0096], [0.0211, 0.0252 + i * 0.0096], [0.0195, 0.0264 + i * 0.0096]);
      B.push(spin([...rib, [0.0196, L - 0.008], [0.0112, L - 0.008]], g0, dir, BLACK, 24, 0));
      M.push(
        spin([[0.0112, 0], [0.0205, 0], [0.0215, 0.002], [0.0215, 0.008], [0.0205, 0.0105], [0.0112, 0.0105]], g0, dir, DARK, 32),
        spin([[0.0112, L - 0.0085], [0.0205, L - 0.0085], [0.0215, L - 0.006], [0.0215, L], [0.0195, L + 0.0035], [0.0165, L + 0.0045], [0, L + 0.0045]], g0, dir, DARK, 32),
        // Brake: clamp, reservoir and a hooked two-finger blade.
        spin([[0.012, 0], [0.0185, 0], [0.0195, 0.0015], [0.0195, 0.0125], [0.0185, 0.014], [0.012, 0.014]], V(s * 0.214, 0.0197, 0.0148), V(s, 0.05, 0.18), DARK, 28),
        mold(join(0.01, rod([s * 0.178, 0.007, -0.021], [s * 0.232, 0.004, -0.03], 0.0098, 0.0112), rod([s * 0.219, 0.013, 0.004], [s * 0.219, 0.006, -0.024], 0.0085), rod([s * 0.236, 0.003, -0.034], [s * 0.232, 0.001, -0.044], 0.0085, 0.0065)), [s * 0.21 - 0.05, -0.025, -0.065], [s * 0.21 + 0.05, 0.035, 0.025], 0.0043, '#22242b'),
        tube([V(s * 0.231, 0.001, -0.043), V(s * 0.262, 0, -0.054), V(s * 0.3, -0.0005, -0.0525), V(s * 0.33, -0.001, -0.0415), V(s * 0.346, -0.001, -0.0415), V(s * 0.353, -0.001, -0.047)], [0.0062, 0.0058, 0.005, 0.0048, 0.005, 0.0055], STEEL, 28, 12),
        paint(new THREE.SphereGeometry(0.0064, 14, 10).translate(s * 0.353, -0.001, -0.047), STEEL, 0, true),
        spin([[0, 0], [0.0042, 0], [0.0042, 0.014], [0.003, 0.016], [0, 0.016]], V(s * 0.18, 0.0065, -0.0215), V(-s, 0.02, 0.12), STEEL, 14, 0.0005),
      );
    }
    // Hoses leave the brakes in even curves: the left one to the fork, the others into the frame.
    B.push(
      tube([V(-0.17, 0.006, -0.02), V(-0.125, 0.002, -0.032), V(-0.085, -0.045, -0.068), V(-0.066, -0.14, -0.092), V(-0.056, -0.25, -0.085)], 0.0026, BLACK, 40, 8),
      tube([V(0.17, 0.006, -0.02), V(0.115, 0.004, -0.044), V(0.052, -0.035, -0.066), V(0.033, -0.095, -0.03), V(0.022, -0.13, 0.0)], 0.0026, BLACK, 40, 8),
      tube([V(0.245, 0.004, 0.006), V(0.17, -0.012, -0.035), V(0.075, -0.05, -0.064), V(0.036, -0.112, -0.034), V(0.022, -0.146, -0.01)], 0.0022, BLACK, 40, 8),
      // Headlamp body and its bracket, seen from behind.
      spin([[0, 0], [0.012, 0.001], [0.0155, 0.006], [0.016, 0.03], [0.0225, 0.05], [0.0235, 0.066], [0.021, 0.067], [0.019, 0.06], [0, 0.058]], V(0.115, 0.053, -0.02), V(0, -0.05, -1), BLACK, 30, 0.001),
      mold(join(0.006, rod([0.115, 0.03, -0.001], [0.115, 0.046, -0.04], 0.0065), can([0.108, 0.0062, 0.0022], [0.122, 0.0092, 0.0032], 0.0185)), [0.085, -0.025, -0.065], [0.145, 0.07, 0.04], 0.0055, BLACK),
    );
    const add = (parts: Geo[], m: THREE.Material, to: THREE.Object3D) => { const x = new THREE.Mesh(merge(parts), m); to.add(x); return x; };
    add(P, lacquer, this.bar);
    add(M, metal, this.bar);
    add(B, rubber, this.bar);

    // The rider: forearms with gloves, upper arms, two-piece legs and shoes.
    const loose = (parts: Geo[]) => add(parts, cloth, this.root);
    for (const s of [-1, 1]) {
      const { parts, grip, elbow } = arm(s), group = new THREE.Group(), bone = elbow.clone().sub(grip);
      add(parts, cloth, group);
      this.root.add(group);
      this.arms.push({ group, upper: loose(upperArm()), grip, elbow, bone, dir: bone.clone().normalize() });
      const p = new THREE.Group();
      p.position.set(s * PEDAL.side - s * 0.055, 0, -s * PEDAL.arm);
      const { paint: deck, metal: pins } = pedal(s);
      add(deck, lacquer, p);
      add(pins, metal, p);
      this.crank.add(p);
      this.legs.push({ thigh: loose(thigh()), shin: loose(shin()), shoe: loose(shoe(s)), pedal: p });
    }
    this.crank.position.copy(CRANK);
    this.front.position.copy(FRONT_HUB);
    this.rear.position.copy(REAR_HUB);
    this.frame.add(this.crank, this.rear);
    this.bar.add(this.front);
    this.podium = add([paint(new THREE.CylinderGeometry(1.02, 1.08, 0.07, 72).translate(0, -1.085, 0.27), '#2b2a3a', 0, true), paint(new THREE.TorusGeometry(1.03, 0.012, 8, 90).rotateX(Math.PI / 2).translate(0, -1.05, 0.27), '#ffb36b', 0, true)], rubber, this.bike);
    this.podium.visible = false;

    // Parts that come with garage items.
    const extra = (parts: Geo[], m: THREE.Material) => { const g = new THREE.Group(); add(parts, m, g); g.visible = false; this.bar.add(g); return g; };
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
    const lamps: Geo[] = [], beams: Geo[] = [], strip: Geo[] = [];
    for (const s of [-1, 1]) {
      lamps.push(paint(new THREE.SphereGeometry(0.036, 20, 14).scale(1, 1, 1.25).translate(s * 0.115, 0.075, -0.07), '#c9cdd8', 0, true), between(V(s * 0.115, 0.02, -0.005), V(s * 0.115, 0.06, -0.055), 0.006, 0.006, '#3a3d48'));
      beams.push(paint(new THREE.CircleGeometry(0.031, 24).rotateY(Math.PI).translate(s * 0.115, 0.075, -0.113), '#ffe9b8', 0, true), paint(new THREE.SphereGeometry(0.007, 8, 6).translate(s * 0.115, 0.075, -0.022), '#ff4a30', 0, true));
      strip.push(tube([V(s * 0.07, 0.018, 0.006), V(s * 0.16, 0.03, 0.01), V(s * 0.24, 0.042, 0.022)], 0.0035, '#28e0ff', 14), paint(new THREE.TorusGeometry(0.0225, 0.003, 6, 20).rotateY(Math.PI / 2).translate(s * 0.42, 0.026, 0.054), '#ff3aa8', 0, true));
    }
    const rally = extra(lamps, metal), neon = extra([box(0.03, 0.006, 0.03, 0, 0.034, 0, '#1a1b21')], rubber);
    add(beams, this.glow, rally);
    add(strip, this.glow, neon);
    this.extras = {
      fender: extra([guard(FRONT_HUB, 0.395, 0.07, -0.25, 1.75, '#c8502c')], lacquer), basket: extra(weave, rubber),
      cross: extra([between(V(-0.16, 0.045, 0.005), V(0.16, 0.045, 0.005), 0.0085, 0.0085, '#c9cdd8'), box(0.17, 0.034, 0.034, 0, 0.047, 0.012, '#d23a2a', 0, 0, 0.014)], rubber),
      horns: extra(horn, metal), tassels: extra(tassel, rubber), lights: bulbs, neon, rally,
      high: extra([tube([V(-0.23, 0.024, 0.014), V(-0.15, 0.085, 0.004), V(0, 0.092, 0), V(0.15, 0.085, 0.004), V(0.23, 0.024, 0.014)], 0.0115, '#30333d', 40), box(0.15, 0.042, 0.042, 0, 0.092, 0.002, '#1746b0', 0, 0, 0.018)], metal),
    };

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
    this.bar.add(mirror, new THREE.Mesh(tube([V(-0.2, 0.019, 0.013), V(-0.212, 0.05, -0.012), V(-0.245, 0.085, -0.034), V(-0.29, 0.11, -0.041)], 0.0052, '#22242b', 24, 12), metal));

    this.bike.add(this.bar, this.frame);
    this.root.add(this.bike);
    this.adopt(this.root);
    this.crank.rotation.order = 'YXZ';
  }

  /** Register a new part for dyeing and show it to the rider's eyes only. */
  private adopt(o: THREE.Object3D) {
    o.traverse((x) => {
      const mesh = x as THREE.Mesh, c = mesh.isMesh && mesh.geometry.attributes.color;
      if (c) {
        // Remember which part of the outfit every vertex belongs to; 0 keeps its own colour.
        const base = (c.array as Float32Array).slice(), part = new Uint8Array(c.count);
        for (let i = 0; i < c.count; i++) part[i] = DYES.findIndex(([, d]) => Math.abs(base[i * 3] - d.r) + Math.abs(base[i * 3 + 1] - d.g) + Math.abs(base[i * 3 + 2] - d.b) < 2e-4) + 1;
        this.dyed.push({ mesh, base, part });
      }
      x.layers.set(FP_LAYER);
      x.frustumCulled = false;
    });
  }

  private wear(key: string, to: THREE.Object3D, make: () => Built) {
    let g = this.made.get(key);
    if (!g) {
      g = new THREE.Group();
      const parts = make();
      for (const [list, m] of [[parts.paint, this.lacquer], [parts.metal, this.metal], [parts.rubber, this.rubber], [parts.glow, this.glow]] as const) if (list.length) g.add(new THREE.Mesh(merge(list), m));
      this.adopt(g);
      this.made.set(key, g);
      to.add(g);
    }
    g.visible = true;
    this.worn.push(g);
  }

  /** Bake the sky into an environment map so metal reflects the sunset. */
  light(r: THREE.WebGLRenderer, sky: THREE.Object3D) {
    const gen = new THREE.PMREMGenerator(r), s = new THREE.Scene(), parent = sky.parent, at = sky.position.clone();
    sky.position.set(0, 0, 0);
    // Earth and a jagged treeline below the sky, or polished parts would mirror nothing but haze.
    const ground: Geo[] = [paint(new THREE.CircleGeometry(900, 40).rotateX(-Math.PI / 2).translate(0, -60, 0), '#5a3a26', 0, true)];
    for (let i = 0; i < 60; i++) { const h = 95 + ((i * 37) % 11) * 9; ground.push(paint(new THREE.ConeGeometry(34, h, 5, 1).translate(0, h / 2 - 62, -520).rotateY((i / 60) * Math.PI * 2), i % 3 ? '#141d12' : '#22301a', 0, true)); }
    const earth = new THREE.Mesh(merge(ground), new THREE.MeshBasicMaterial({ vertexColors: true }));
    s.add(sky, earth);
    const env = gen.fromScene(s, 0, 1, 2000).texture;
    parent?.add(sky);
    sky.position.copy(at);
    gen.dispose();
    earth.geometry.dispose();
    earth.material.dispose();
    for (const m of [this.lacquer, this.metal, this.rubber]) { m.envMap = env; m.needsUpdate = true; }
    this.env = -1;
    this.dim(1);
  }

  /** Put on the chosen garage items: shapes first, then colours. */
  dress(use: Record<Slot, number>) {
    const b = BIKES[use.bike], w = WHEELS[use.wheel], fat = b.kind === 'fat', coat = PAINTS[use.paint], bar = use.bar;
    for (const g of this.worn) g.visible = false;
    this.worn.length = 0;
    this.wear('frame' + b.kind, this.frame, () => frame(b.kind));
    this.wear('fork' + b.legs + fat, this.bar, () => fork(b.legs, fat));
    this.wear('crank' + fat, this.crank, () => crank(fat));
    this.wear('front' + w.style + b.tread, this.front, () => wheel(w.style, b.tread, false));
    this.wear('rear' + w.style + b.tread, this.rear, () => wheel(w.style, b.tread, true));
    const skin: Skin = { ...b, ...w, ...(w.tyre ? {} : b.tyre && { tyre: b.tyre }), ...BARS[bar], ...GLOVES[use.glove], ...JACKETS[use.jacket], ...SHOES[use.shoe], ...coat };
    // A rigid fork is painted together with the frame.
    if (b.legs === 'rigid' && coat.frame) skin.fork = coat.frame;
    skin.sleeve2 = JACKETS[use.jacket].sleeve2 ?? skin.sleeve ?? PAINT.sleeve[0];
    const to = DYES.map(([k]) => (skin[k] ? new THREE.Color(skin[k]) : null)), fade = coat.fade ? new THREE.Color(coat.fade) : null, mix = new THREE.Color();
    for (const { mesh, base, part } of this.dyed) {
      const a = mesh.geometry.attributes.color, p = mesh.geometry.attributes.position, d = a.array as Float32Array;
      d.set(base);
      for (let i = 0; i < part.length; i++) {
        const c = part[i] && to[part[i] - 1];
        if (c) (fade && DYES[part[i] - 1][0] === 'frame' ? mix.copy(c).lerp(fade, smooth(-0.05, 0.75, p.getZ(i))) : c).toArray(d, i * 3);
      }
      a.needsUpdate = true;
    }
    // Matt paint has no lacquer, polished metal reflects like a mirror.
    const L = this.lacquer, gloss = (use.paint ? coat.gloss : b.gloss) ?? 0.4, bare = (use.paint ? coat.metal : b.metal) ?? (gloss > 0.6 ? 0.2 : 0.6);
    L.roughness = gloss; L.metalness = bare; L.clearcoat = gloss > 0.6 ? 0 : 1;
    const E = this.extras;
    E.fender.visible = b.hang === 'fender'; E.basket.visible = b.hang === 'basket';
    E.cross.visible = bar === 1; E.horns.visible = bar === 2; E.tassels.visible = bar === 3; E.lights.visible = bar === 4;
    E.high.visible = bar === 5; E.neon.visible = bar === 6; E.rally.visible = bar === 7;
  }

  /** Reflections fade together with the light outside. */
  dim(k: number) {
    if (Math.abs(k - this.env) < 0.01) return;
    this.env = k;
    this.lacquer.envMapIntensity = 0.75 * k;
    this.metal.envMapIntensity = 1.15 * k;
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
    this.slope = hv;
    this.depth = Math.max(0.72, 0.42 / hh);
    this.drop = -hv * this.depth * 0.56;
  }

  private hand = new THREE.Vector3(); private back = new THREE.Vector3(); private rest = new THREE.Vector3(); private knee = new THREE.Vector3();
  private foot = new THREE.Vector3(); private hip = new THREE.Vector3(); private line = new THREE.Vector3(); private pole = new THREE.Vector3();
  private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private barQ = new THREE.Quaternion(); private footQ = new THREE.Quaternion();
  private e = new THREE.Euler(); private mid = new THREE.Vector3();

  /** How much the rider looks at the legs; on the road they stay below the picture. */
  private legsUp = 0;

  /** `down` is how far the head is bowed, radians. */
  update(p: Pose, dt: number, down = 0) {
    const m = strike(p.fall < 0 && !this.show ? p.pose : -1, p.poseT, p.side, p.turns, this.half * (this.depth + 0.06) - 0.08, this.move);
    const x = p.lean * 0.05, y = this.drop + p.bob + p.tuck * 0.05, z = -this.depth + p.tuck * 0.05, bike = this.bike;
    bike.position.set(x + m.x, y + m.y, z + m.z);
    bike.rotation.set(m.rx, m.ry, m.rz);
    if (m.flip) {
      // Roll about the middle of the frame, not about the bar.
      const c = this.mid.set(0, -0.4, 0.3), before = this.line.copy(c).applyQuaternion(bike.quaternion);
      bike.position.add(before);
      bike.quaternion.multiply(this.q.setFromAxisAngle(AXIS_Z, m.flip));
      bike.position.sub(this.line.copy(c).applyQuaternion(bike.quaternion));
    }
    const base = this.q2.setFromEuler(this.e.set(m.rx, m.ry, m.rz));
    this.bar.rotation.set(0.05 + p.tuck * 0.12, -p.steer * 0.55 + (m.hold ? m.bar : 0), -p.lean * 0.4);
    const barQ = this.barQ.copy(base).multiply(this.q.setFromEuler(this.bar.rotation));
    this.bar.rotation.y = -p.steer * 0.55 + m.bar;
    this.front.rotation.x = this.rear.rotation.x = -p.wheel;
    this.frame.rotation.y = m.whip;
    const turn = this.show === 'shoe' ? this.showT * 2.2 : p.crank + m.crank;
    this.crank.rotation.x = -turn;

    const fall = p.fall >= 0 ? smooth(0.03, 0.16, p.fallT) * (1 - smooth(1.12, 1.46, p.fallT)) : 0, f = p.fallT, open = Math.max(m.w, fall);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, a = this.arms[i], h = m.hands[i];
      // Hands follow the grips unless a trick or a fall takes them away.
      let off = h.off;
      const hand = this.hand.copy(a.grip).applyQuaternion(barQ).add(bike.position), back = this.back.copy(a.elbow).applyQuaternion(barQ).add(bike.position), to = this.rest;
      if (fall > 0) {
        off = fall;
        if (p.fall === BELLY) to.set(s * 0.25 + Math.sin(f * 23 + i) * 0.012, 0.2 + Math.sin(f * 31 + i * 2) * 0.01, -0.12);
        else to.set(s * (0.3 + 0.12 * Math.sin(f * 9 + i * 2.4)), 0.3 + 0.16 * Math.sin(f * 11 + i * 1.7), 0.02 + 0.12 * Math.cos(f * 10 + i));
      } else to.set(h.x, h.y, h.z);
      if (off > 0) hand.lerp(to.add(this.line.set(x, y, z)), off);
      // An open elbow lies between the hand and the shoulder.
      const sx = s * 0.21, sy = y - 0.1 + m.y * 0.45, sz = z + 0.95 + m.z * 0.3;
      if (open > 0) back.lerp(to.set(lerp(hand.x, sx, 0.52) + s * 0.17, lerp(hand.y, sy, 0.5) - 0.07, lerp(hand.z, sz, 0.5)), open);
      const rest = this.footQ.copy(barQ);
      if (off > 0) rest.slerp(IDENT, off);
      if (m.hold && Math.abs(m.bar) > 0.6) rest.multiply(this.q.setFromAxisAngle(UP, -m.bar * 0.55));
      const dir = back.sub(hand).normalize().applyQuaternion(this.q.copy(rest).invert());
      a.group.quaternion.copy(rest).multiply(this.q.setFromUnitVectors(a.dir, dir));
      if (h.roll) a.group.quaternion.multiply(this.q.setFromAxisAngle(a.dir, h.roll * off));
      a.group.position.copy(hand);
      this.stretch(a.upper, this.line.copy(a.bone).applyQuaternion(a.group.quaternion).add(hand), to.set(sx, sy, sz));
    }

    const trick = p.pose >= 0 ? smooth(0, 0.12, p.poseT) * (1 - smooth(0.88, 1, p.poseT)) : 0;
    this.legsUp = this.show || p.fall >= 0 ? 1 : Math.max(trick, smooth(0.02, 0.16, down));
    const sink = (1 - this.legsUp) * 0.45;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, l = this.legs[i], g = m.feet[i];
      l.pedal.rotation.x = turn;
      // The ankle over the pedal axle, carried by the crank, the frame and the bike.
      const foot = this.foot.set(s * PEDAL.side, 0, -s * PEDAL.arm).applyAxisAngle(AXIS_X, -turn).add(CRANK);
      foot.y += 0.1; foot.z += 0.05;
      foot.applyAxisAngle(UP, m.whip).applyQuaternion(bike.quaternion).add(bike.position);
      let off = g.off;
      const to = this.rest.set(g.x, g.y, g.z), hip = this.hip.set(s * 0.1 + m.x * 0.5, y - 0.08 + m.y * 0.85, z + 0.98 + m.z * 0.5);
      if (fall > 0) { off = fall; to.set(s * (0.2 + 0.08 * Math.sin(f * 8 + i)), -0.7 + 0.16 * Math.sin(f * 10 + i * 2.6), 0.2 + 0.24 * Math.cos(f * 9 + i * 2)); }
      if (off > 0) foot.lerp(to.add(this.line.set(x, y, z)), off);
      const line = this.line.copy(foot).sub(hip), d = Math.min(line.length(), LEG * 2 - 0.004);
      line.normalize();
      foot.copy(hip).addScaledVector(line, d);
      hip.y -= sink;
      foot.y -= sink;
      const pole = this.pole.set(s * 0.42, 0.75, -0.9);
      pole.addScaledVector(line, -pole.dot(line)).normalize();
      const knee = this.knee.copy(hip).addScaledVector(line, d / 2).addScaledVector(pole, Math.sqrt(LEG * LEG - (d * d) / 4));
      this.bone(l.thigh, hip, knee, pole);
      this.bone(l.shin, knee, foot, pole);
      l.shoe.position.copy(foot);
      l.shoe.quaternion.copy(bike.quaternion).slerp(IDENT, off).multiply(this.q.setFromEuler(this.e.set(off * g.toe + fall * 0.4 * Math.sin(f * 9), 0, off * g.roll)));
    }
    this.present(dt);
  }

  /** Limb piece from a to b with its front towards the pole. */
  private bone(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, pole: THREE.Vector3) {
    const Y = AX.copy(b).sub(a).normalize(), Z = AZ.copy(pole).negate();
    Z.addScaledVector(Y, -Z.dot(Y)).normalize();
    o.position.copy(a);
    o.quaternion.setFromRotationMatrix(BASIS.makeBasis(AY.crossVectors(Y, Z), Y, Z));
  }
  private stretch(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
    const d = AX.copy(b).sub(a), n = d.length();
    o.position.copy(a);
    o.quaternion.setFromUnitVectors(UP, d.divideScalar(n));
    o.scale.set(1, n, 1);
  }

  /** The garage turns the bike on a podium and looks closely at the part being chosen. */
  private present(dt: number) {
    const v = this.show, body = v === 'glove' || v === 'jacket', r = this.root;
    for (const a of this.arms) a.group.visible = a.upper.visible = !v || body;
    for (const l of this.legs) l.thigh.visible = l.shin.visible = l.shoe.visible = v ? v === 'shoe' : this.legsUp > 0;
    this.podium.visible = !!v && !body;
    this.frame.visible = !body;
    r.position.set(0, 0, 0);
    r.quaternion.identity();
    if (!v) { this.showT = 0; return; }
    this.showT += dt;
    const t = this.showT;
    if (body) {
      // Through the rider's own eyes.
      r.position.set(0, 0.3, -0.24);
      r.rotation.y = Math.sin(t * 0.6) * 0.12;
      return;
    }
    const near = v === 'bar', foot = v === 'shoe';
    // On a low wide screen the panel stands on the right instead of the bottom.
    const beside = innerHeight <= 480 && this.half > this.slope, dist = (beside ? 1.2 : 1) * (near || foot ? Math.max(foot ? 1 : 0.82, (foot ? 0.42 : 0.5) / this.half) : Math.max(1.9, 1.12 / this.half) + 0.35);
    // The panel covers the bottom, so the bike stands above the middle.
    r.rotation.set(near ? 0.72 : 0.2, near ? 2.6 + Math.sin(t * 0.5) * 0.6 : foot ? 1.9 + Math.sin(t * 0.5) * 0.5 : 2.2 + t * 0.45, 0, 'XYZ');
    this.mid.copy(this.bike.position).add(this.line.set(0, near ? -0.02 : foot ? -0.6 : -0.5, near ? 0 : foot ? 0.42 : 0.27)).applyQuaternion(r.quaternion);
    r.position.set(beside ? -dist * this.half * 0.5 : 0, beside ? 0 : dist * this.slope * 0.3, -dist).sub(this.mid);
  }
}
/** Base colours that skins may replace, with the part of the outfit they mark. */
const DYES = (Object.keys(PAINT) as Part[]).flatMap((k) => PAINT[k].map((c) => [k, new THREE.Color(c)] as const));
const IDENT = new THREE.Quaternion(), UP = V(0, 1, 0), AXIS_X = V(1, 0, 0), AXIS_Z = V(0, 0, 1);
const AX = new THREE.Vector3(), AY = new THREE.Vector3(), AZ = new THREE.Vector3(), BASIS = new THREE.Matrix4();
