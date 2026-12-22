import * as THREE from 'three';
import { CFG } from './config';
import { deer, FAR, massif, SAILS, sails, waterfall, MODELS, type ModelName } from './models';
import { clamp, hash2, lerp, mulberry32, noise2, smooth } from './rng';
import { waterMaterial, worldMaterial } from './shading';

const T = CFG.track, FK = CFG.fork, PL = CFG.places;
const DEG = Math.PI / 180;
const ORIGIN = -300;
const RING = 512;
const POOL = T.ahead + T.behind + 1;
const ROWS = T.segment / T.step;
const COLS = [-85, -72, -60, -50, -42, -35, -29, -24, -20, -16.5, -13.5, -11, -9, -7.4, -6.1, -5.2, -4.5, -3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6, 4.5, 5.2, 6.1, 7.4, 9, 11, 13.5, 16.5, 20, 24, 29, 35, 42, 50, 60, 72, 85];
const NC = COLS.length;
const EDGE = 4.6;

// Instances per segment.
const CAPS: Record<ModelName, number> = {
  spruce: 84, snowSpruce: 84, birch: 74, sakura: 60, rock: 60, pillar: 10, basalt: 18, cactus: 14, deadTree: 22,
  palm: 44, hut: 10, lantern: 12, bale: 26, windmill: 1, log: 12, ramp: 5, sign: 2, grass: 800, flower: 90, pebble: 130, bush: 46, pole: 10, gate: 1, tunnel: 5, rail: 28, crate: 8, shadowDecal: 16,
};
const NAMES = Object.keys(CAPS) as ModelName[];
// Tiny things exist only around the rider.
const SMALL = new Set<ModelName>(['grass', 'flower', 'pebble']);
const MAX_MOVERS = 24, MAX_ORBS = 260;

export interface Frame { x: number; y: number; z: number; heading: number; pitch: number }
export interface Obstacle { s: number; l: number; rs: number; rl: number; h: number; hit: boolean; done: boolean; best: number; kind: number; v: number; go: boolean; yaw: number }
export interface Ramp { s: number; l: number; half: number; mega: boolean; gap: boolean }
export interface Orb { s: number; l: number; y: number; taken: boolean }
export interface Near { obstacles: Obstacle[]; nObs: number; ramps: Ramp[]; nRamps: number; orbs: Orb[]; nOrbs: number }

interface Segment {
  index: number;
  mesh: THREE.Mesh;
  heights: Float32Array;
  /** Lateral position of every terrain vertex. */
  ls: Float32Array;
  obstacles: Obstacle[]; nObs: number;
  ramps: Ramp[]; nRamps: number;
  orbs: Orb[]; nOrbs: number;
  matrices: Record<ModelName, Float32Array>;
  colors: Record<ModelName, Float32Array>;
  counts: Record<ModelName, number>;
  /** Hub of the windmill's sails and its direction. */
  mill: { on: boolean; x: number; y: number; z: number; yaw: number };
}

const C = (h: string) => new THREE.Color(h);
const pal = (road: string, a: string, b: string, c: string, mat: [number, number, number, number]) => ({ road: C(road), a: C(a), b: C(b), c: C(c), mat });
// mat: bare rock, grass, snow, lava.
export const FOREST = 0, CANYON = 1, SNOW = 2, AUTUMN = 3, VOLCANO = 4, SAKURA = 5, TROPIC = 6, BIOME_COUNT = 7;
const BIOMES = [
  pal('#94704e', '#66773a', '#4c6231', '#87864a', [0, 1, 0, 0]),
  pal('#c08659', '#b9683f', '#96492f', '#d38f5c', [1, 0, 0, 0]),
  pal('#c9d2e6', '#e9eefb', '#c6d3ee', '#ffffff', [0, 0, 1, 0]),
  pal('#8a6547', '#a8702f', '#8d5426', '#b98d3c', [0, 0.8, 0, 0]),
  pal('#5d5458', '#3d383f', '#2b272f', '#544a4c', [0.8, 0, 0, 1]),
  pal('#a5806a', '#84984f', '#d08ba2', '#b6b468', [0, 0.85, 0, 0]),
  pal('#d2ac78', '#d9bb84', '#6c9a45', '#9ab452', [0, 0.55, 0, 0]),
];

/** Set pieces; every biome block has one. */
export const BRIDGE = 1, TUNNEL = 2, ROCKFALL = 3, WATERFALL = 4, RIDGE = 5, CHASM = 6, VILLAGE = 7, LANTERNS = 8, CHUTE = 9;
/** Set pieces that suit each biome. */
const SCENES = [
  [BRIDGE, WATERFALL, RIDGE, CHASM, VILLAGE, CHUTE], [TUNNEL, CHASM, ROCKFALL, RIDGE, BRIDGE, CHUTE], [TUNNEL, CHASM, CHUTE, RIDGE, VILLAGE, LANTERNS],
  [BRIDGE, WATERFALL, VILLAGE, CHASM, ROCKFALL, LANTERNS], [TUNNEL, CHASM, ROCKFALL, RIDGE, BRIDGE, CHUTE], [LANTERNS, BRIDGE, WATERFALL, VILLAGE, CHASM], [VILLAGE, WATERFALL, BRIDGE, CHUTE, RIDGE, CHASM],
];
const LENGTH = [0, 60, 52, 64, 26, 66, CFG.mega.rampLength + PL.gap, 70, 66, 72];
/** Character of an ordinary stretch of road. */
const CLASSIC = 0, SLALOM = 1, RHYTHM = 2, THICKET = 3, HERD = 4, RIVER = 5, THEMES = 6;
/** Terrain columns beside a separate lane, relative to its centre; the inner ones fill the island. */
const BESIDE = [-2.2, 0, 2.2, 4.5, 5.2, 6.4, 9, 12, 15, 19, 24, 30, 38, 47, 57, 70];

/** Cross-section of the trail at one distance. */
interface Site { a: number; b: number; edge: number; deep: number; planks: number; chasm: boolean; wall: number; pool: number; yard: number; chute: number }

export class Track {
  readonly group = new THREE.Group();
  readonly weights = [1, 0, 0, 0, 0, 0, 0];
  readonly order = [0, 1, 2, 3, 4, 5, 6];
  realShadows = true;
  private px = new Float64Array(RING);
  private py = new Float64Array(RING);
  private pz = new Float64Array(RING);
  private ph = new Float64Array(RING);
  private pp = new Float64Array(RING);
  private filled = 0;
  private segs: Segment[] = [];
  private inst = {} as Record<ModelName, THREE.InstancedMesh>;
  private far: Partial<Record<ModelName, THREE.InstancedMesh>> = {};
  private sails: THREE.InstancedMesh; private deer: THREE.InstancedMesh; private roller: THREE.InstancedMesh; private orbs: THREE.InstancedMesh;
  private seedOff = 0; private z = { type: 0, a: 0, b: 0 }; private zh = { type: 0, a: 0, b: 0 }; private current = 0;
  private rand = mulberry32(1);
  private phase = [0, 0, 0, 0, 0];
  /** Share of grass, flowers and pebbles that is drawn. */
  private small = 1;
  private noiseOff = 0;
  private nextRow = 0;
  private lastGap = 0;
  private rowsToRamp = 0;
  private opening = 0;
  private lastIndex = 0;
  private fk = { k: -1, on: false, a: 0, b: 0, side: 1 };
  private x: Site = { a: 0, b: 0, edge: EDGE, deep: 0, planks: 0, chasm: false, wall: 0, pool: 0, yard: 0, chute: 0 };
  private off = 0; private calmGap = 0; private calmRow = 0;
  private water: THREE.Group[] = [];
  /** A falling boulder has reached the road. */
  onFall: (s: number, l: number) => void = () => {};
  private sunX = 0;
  private sunZ = -1;

  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private f: Frame = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
  private col = new THREE.Color();
  private col2 = new THREE.Color();
  private w = [1, 0, 0, 0, 0, 0, 0];

  constructor(sun: THREE.Vector3) {
    const l = Math.hypot(sun.x, sun.z);
    this.sunX = sun.x / l;
    this.sunZ = sun.z / l;
    const ground = worldMaterial('ground');
    const verts = (ROWS + 1) * NC, index: number[] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < NC - 1; c++) {
      const a = r * NC + c, d = a + NC;
      if ((r + c) & 1) index.push(a, a + 1, d + 1, a, d + 1, d);
      else index.push(a, a + 1, d, a + 1, d + 1, d);
    }
    const shared = new THREE.Uint16BufferAttribute(index, 1);
    for (let i = 0; i < POOL; i++) {
      const g = new THREE.BufferGeometry();
      g.setIndex(shared);
      for (const n of ['position', 'normal', 'color', 'aRoad']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
      for (const n of ['aGround', 'aMat']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(verts * 4), 4));
      g.setAttribute('aLane', new THREE.BufferAttribute(new Float32Array(verts), 1));
      const mesh = new THREE.Mesh(g, ground);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      const matrices = {} as Segment['matrices'], colors = {} as Segment['colors'], counts = {} as Segment['counts'];
      for (const n of NAMES) {
        matrices[n] = new Float32Array(CAPS[n] * 16);
        colors[n] = new Float32Array(CAPS[n] * 3);
        counts[n] = 0;
      }
      this.segs.push({
        index: 0, mesh, heights: new Float32Array((ROWS + 1) * NC), ls: new Float32Array((ROWS + 1) * NC),
        obstacles: Array.from({ length: 48 }, () => ({ s: 0, l: 0, rs: 0, rl: 0, h: 0, hit: false, done: false, best: 99, kind: 0, v: 0, go: false, yaw: 0 })), nObs: 0,
        ramps: Array.from({ length: 4 }, () => ({ s: 0, l: 0, half: 0, mega: false, gap: false })), nRamps: 0,
        orbs: Array.from({ length: 60 }, () => ({ s: 0, l: 0, y: 0, taken: false })), nOrbs: 0,
        matrices, colors, counts, mill: { on: false, x: 0, y: 0, z: 0, yaw: 0 },
      });
    }
    const plain = worldMaterial('plain', { side: THREE.DoubleSide }), leaf = worldMaterial('leaf');
    const stone = worldMaterial('rock', { side: THREE.DoubleSide }), wood = worldMaterial('wood', { side: THREE.DoubleSide });
    const decal = worldMaterial('plain', {
      transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const mats: Record<ModelName, THREE.Material> = {
      spruce: leaf, snowSpruce: leaf, birch: leaf, sakura: leaf, grass: leaf, flower: leaf, bush: leaf, rock: stone, pebble: plain, pillar: stone, basalt: stone, tunnel: stone,
      cactus: plain, palm: plain, hut: plain, lantern: plain, bale: plain, windmill: plain, pole: plain, deadTree: wood, log: wood, ramp: wood, gate: wood, rail: wood, crate: wood, sign: plain, shadowDecal: decal,
    };
    const make = (g: THREE.BufferGeometry, m: THREE.Material, cap: number, cast: boolean) => {
      const im = new THREE.InstancedMesh(g, m, cap);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.castShadow = cast;
      im.receiveShadow = m !== decal;
      this.group.add(im);
      return im;
    };
    for (const n of NAMES) {
      const lod = FAR[n] || SMALL.has(n);
      const im = make(MODELS[n](), mats[n], CAPS[n] * (lod ? 3 : POOL), n !== 'shadowDecal' && !SMALL.has(n));
      // Small details are skipped in the mirror (layer 1 is seen only by the rider).
      if (SMALL.has(n) || n === 'shadowDecal') im.layers.set(1);
      this.inst[n] = im;
      if (FAR[n]) this.far[n] = make(FAR[n]!(), mats[n], CAPS[n] * POOL, false);
    }
    this.sails = make(sails(), plain, POOL, true);
    this.deer = make(deer(), plain, MAX_MOVERS, true);
    this.roller = make(MODELS.rock(), stone, MAX_MOVERS, true);
    this.orbs = make(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 0.46, 0.02) }), MAX_ORBS, false);
    const cliff = massif(), stream = waterfall(), wet = waterMaterial();
    for (let i = 0; i < 2; i++) {
      const w = new THREE.Group(), rock = new THREE.Mesh(cliff, stone), water = new THREE.Mesh(stream, wet);
      rock.castShadow = rock.receiveShadow = true;
      water.renderOrder = 3;
      w.add(rock, water);
      w.matrixAutoUpdate = false;
      w.visible = false;
      this.water.push(w);
      this.group.add(w);
    }
  }

  reset(seed: number) {
    this.rand = mulberry32(seed);
    for (let i = 1; i < BIOME_COUNT; i++) this.order[i] = i;
    // Every run visits the biomes in its own order; the forest always opens.
    for (let i = BIOME_COUNT - 1; i > 1; i--) {
      const j = 1 + Math.floor(this.rand() * i), t = this.order[i];
      this.order[i] = this.order[j];
      this.order[j] = t;
    }
    this.seedOff = seed & 0xffff;
    this.current = 0;
    for (let i = 0; i < this.phase.length; i++) this.phase[i] = this.rand() * Math.PI * 2;
    this.noiseOff = Math.floor(this.rand() * 5000);
    this.filled = 0;
    this.fk.k = -1;
    for (const w of this.water) w.visible = false;
    this.nextRow = 34;
    this.lastGap = 0;
    this.opening = 0;
    this.rowsToRamp = 2;
    this.lastIndex = -T.behind - 1;
    for (let k = -T.behind; k <= T.ahead; k++) this.build(k);
    this.flush();
  }

  /** Recycle passed segments; returns true when something was rebuilt. */
  update(s: number) {
    const want = Math.floor(s / T.segment) + T.ahead;
    let dirty = false;
    const at = Math.floor(s / T.segment);
    if (at !== this.current) { this.current = at; dirty = true; }
    while (this.lastIndex < want) {
      this.build(this.lastIndex + 1);
      dirty = true;
    }
    if (dirty) this.flush();
    this.biome(s, this.weights);
  }

  private segment(index: number) { return this.segs[((index % POOL) + POOL) % POOL]; }

  forEachNear(s: number, fn: (seg: Near) => void) {
    const k = Math.floor(s / T.segment);
    for (let i = k - 1; i <= k + 1; i++) {
      const g = this.segment(i);
      if (g.index === i) fn(g);
    }
  }

  // ---- path ----------------------------------------------------------------

  /** Temper of a block: 0 as usual, 1 serpentine, 2 rollers, 3 a fast straight. */
  private temper(k: number) { return k < 1 ? 0 : Math.floor(hash2(k + 83, this.seedOff) * 4); }
  /** How much of its temper the block shows at s: none near borders and set pieces. */
  private mood(s: number) {
    if (s < T.biomeLength) return 0;
    const x = s % T.biomeLength, z = this.pieceInto(s, this.zh);
    return smooth(10, 60, x) * (1 - smooth(385, 440, x)) * (1 - smooth(z.a - 50, z.a - 12, s) * (1 - smooth(z.b + 8, z.b + 46, s)));
  }

  private headingAt(s: number) {
    const p = this.phase, t = this.temper(Math.floor(s / T.biomeLength)), m = t === 1 || t === 3 ? this.mood(s) : 0;
    const h = (0.52 * Math.sin(s / 86 + p[0]) + 0.24 * Math.sin(s / 41 + p[1])) * smooth(60, 260, s);
    return t === 1 ? h * (1 - m * 0.4) + m * 0.4 * Math.sin(s / 24 + p[1]) : h * (1 - m * 0.75);
  }
  private pitchAt(s: number) {
    const mid = (T.slopeMin + T.slopeMax) / 2, amp = (T.slopeMax - T.slopeMin) / 2, m = this.temper(Math.floor(s / T.biomeLength)) === 2 ? this.mood(s) : 0;
    const usual = amp * (0.65 * Math.sin(s / 72 + this.phase[2]) + 0.35 * Math.sin(s / 33 + this.phase[3]));
    return (mid + lerp(usual, 10.5 * Math.sin(s / 12), m)) * DEG;
  }

  private extend(s: number) {
    const need = Math.ceil((s - ORIGIN) / T.step) + 2;
    while (this.filled < need) {
      const i = this.filled, k = i & (RING - 1), at = ORIGIN + i * T.step;
      const h = this.headingAt(at), p = this.pitchAt(at);
      if (i === 0) {
        this.px[k] = 0; this.py[k] = 0; this.pz[k] = 0;
      } else {
        const j = (i - 1) & (RING - 1), mh = (h + this.ph[j]) / 2, mp = (p + this.pp[j]) / 2;
        this.px[k] = this.px[j] + Math.sin(mh) * Math.cos(mp) * T.step;
        this.py[k] = this.py[j] - Math.sin(mp) * T.step;
        this.pz[k] = this.pz[j] - Math.cos(mh) * Math.cos(mp) * T.step;
      }
      this.ph[k] = h;
      this.pp[k] = p;
      this.filled++;
    }
  }

  /** Centre-line frame at distance s. Heading turns to +X, pitch is positive downhill. */
  frame(s: number, out: Frame): Frame {
    const u = Math.max(0, (s - ORIGIN) / T.step);
    let i = Math.floor(u);
    if (i + 1 >= this.filled) this.extend(s);
    const t = u - i, a = i & (RING - 1), b = (i + 1) & (RING - 1);
    out.x = lerp(this.px[a], this.px[b], t);
    out.y = lerp(this.py[a], this.py[b], t);
    out.z = lerp(this.pz[a], this.pz[b], t);
    out.heading = lerp(this.ph[a], this.ph[b], t);
    out.pitch = lerp(this.pp[a], this.pp[b], t);
    return out;
  }

  biome(s: number, out: number[]) {
    const x = Math.max(0, s) / T.biomeLength, k = Math.floor(x);
    const t = smooth(1 - T.biomeBlend / T.biomeLength, 1, x - k);
    for (let i = 0; i < BIOME_COUNT; i++) out[i] = 0;
    out[this.order[k % BIOME_COUNT]] = 1 - t;
    out[this.order[(k + 1) % BIOME_COUNT]] += t;
    return out;
  }

  biomeAt(s: number) { return this.order[Math.floor(Math.max(0, s) / T.biomeLength) % BIOME_COUNT]; }

  /** The set piece of the biome block containing s. */
  private piece(s: number) { return this.pieceInto(s, this.z); }
  /** Layout of a block: 0 a set piece, then a fork; 1 the other way round; 2 two set pieces and no fork. */
  private layout(k: number) { return k < 1 ? 0 : Math.floor(hash2(k + 19, this.seedOff) * 3); }
  private pieceInto(s: number, z: { type: number; a: number; b: number }) {
    const k = Math.floor(Math.max(0, s) / T.biomeLength), list = SCENES[this.order[k % BIOME_COUNT]], r = Math.floor(hash2(k + 1, this.seedOff) * list.length), way = this.layout(k);
    const second = way === 2 && s - k * T.biomeLength > 235;
    z.type = list[(r + (second ? 1 + Math.floor(hash2(k + 43, this.seedOff) * (list.length - 1)) : 0)) % list.length];
    z.a = k * T.biomeLength + (way === 0 ? T.setPieceAt : way === 1 ? 250 + 10 * Math.floor(hash2(k + 71, this.seedOff) * 4) : second ? 320 : 90);
    z.b = z.a + LENGTH[z.type];
    return z;
  }
  /** Kind of the set piece at s, 0 elsewhere. */
  placeAt(s: number) { return this.inPiece(s, 0) ? this.z.type : 0; }
  private inPiece(s: number, before: number) {
    const z = this.piece(s);
    return s > z.a - before && s < z.b + 3;
  }
  /** Where the curtain of this block falls, or far away. */
  waterAt(s: number) { const z = this.piece(s); return z.type === WATERFALL ? z.a - 2.4 : -1e6; }
  /** The ground is missing here. */
  overGap(s: number) { const z = this.piece(s); return z.type === CHASM && s > z.a + 10 && s < z.a + 37.5; }

  // ---- forks ---------------------------------------------------------------

  private forkOf(s: number) {
    const k = Math.floor(Math.max(0, s) / T.biomeLength), f = this.fk;
    if (f.k !== k) {
      f.k = k;
      f.on = k === 0 || (this.layout(k) < 2 && hash2(k + 31, this.seedOff) < FK.chance);
      f.a = k * T.biomeLength + (this.layout(k) === 1 ? FK.early : FK.at);
      f.b = f.a + FK.length;
      f.side = hash2(k + 57, this.seedOff) < 0.5 ? -1 : 1;
    }
    return f;
  }
  /** Offset of the left (-1) or right (1) road from the centre line. */
  private lane(s: number, side: number) {
    const f = this.forkOf(s);
    if (!f.on || s <= f.a || s >= f.b) return 0;
    const in1 = f.a + FK.split, out = f.b - FK.split, w = smooth(f.a, in1, s) * (1 - smooth(out, f.b, s));
    if (side === f.side) return side * FK.danger * w;
    return side * (FK.calm * w + FK.wiggle * Math.sin(((s - in1) / (out - in1)) * Math.PI * 4) * smooth(in1, in1 + 8, s) * (1 - smooth(out - 8, out, s)));
  }
  /** The step from s0 to s1 passes the middle of a fork on its dangerous road. */
  risked(s0: number, s1: number, l: number) { const f = this.forkOf(s1), m = f.a + FK.length / 2; return f.on && s0 < m && s1 >= m && Math.sign(l) === f.side; }
  /** Extra cruising speed of the steep road. */
  steep(s: number, l: number) { const f = this.forkOf(s), side = l < 0 ? -1 : 1; return f.on && side === f.side && Math.abs(this.lane(s, side)) > 3 ? FK.steep : 0; }
  /** How far the road under the rider moves sideways between s0 and s1. */
  follow(s0: number, s1: number, l: number) {
    const side = l < 0 ? -1 : 1, to = this.lane(s1, side);
    // Beside the centre line the shift fades, so it never carries the rider over to the other road.
    return to ? (to - this.lane(s0, side)) * smooth(2, 5, Math.abs(to)) * Math.min(1, Math.abs(l / to)) : 0;
  }
  /** Angle between the road under the rider and the centre line. */
  bend(s: number, l: number) { return Math.atan(this.follow(s - 0.5, s + 0.5, l)); }
  /** Rideable strip at s for a rider at l. */
  limits(s: number, l: number, out: { min: number; max: number }) {
    const h = Math.min(T.width / 2, this.site(s).edge - 0.45) - CFG.bike.halfWidth, side = l < 0 ? -1 : 1;
    const own = Math.abs(this.lane(s, side)), other = Math.abs(this.lane(s, -side)), inner = Math.max(own, other) > h ? Math.max(0, own - h) : -(other + h);
    out.max = side > 0 ? own + h : -inner;
    out.min = side > 0 ? inner : -(own + h);
  }

  private site(s: number): Site {
    const x = this.x, z = this.piece(s), t = z.type;
    x.a = this.lane(s, -1); x.b = this.lane(s, 1);
    x.edge = EDGE; x.deep = x.planks = x.wall = x.pool = x.yard = x.chute = 0; x.chasm = false;
    if (t === BRIDGE || t === RIDGE) {
      x.deep = smooth(z.a - 6, z.a + 7, s) * (1 - smooth(z.b - 7, z.b + 6, s));
      if (t === BRIDGE) x.planks = x.deep;
      else x.edge = lerp(EDGE, PL.ridgeHalf + CFG.bike.halfWidth + 0.45, x.deep);
    } else if (t === WATERFALL) {
      x.wall = smooth(z.a, z.a + 7, s) * (1 - smooth(z.b - 2, z.b + 26, s));
      x.pool = smooth(z.a - 17, z.a - 12, s) * (1 - smooth(z.a + 4, z.a + 7, s));
    }
    else if (t === CHASM) x.chasm = s > z.a + 11 && s < z.a + 36;
    else if (t === VILLAGE) x.yard = smooth(z.a - 12, z.a, s) * (1 - smooth(z.b, z.b + 14, s));
    else if (t === CHUTE) x.chute = smooth(z.a - 6, z.a + 10, s) * (1 - smooth(z.b - 10, z.b + 6, s));
    return x;
  }
  private aside(l: number, x: Site) { return Math.min(Math.abs(l - x.a), Math.abs(l - x.b)); }

  // ---- terrain -------------------------------------------------------------

  private relief(s: number, l: number, w: number[], x: Site) {
    const e = Math.max(0, this.aside(l, x) - x.edge), bridge = x.deep;
    if (e === 0 && !x.chasm) return 0;
    const o = this.noiseOff;
    const n = noise2(s * 0.035 + o, l * 0.06 + 40), n2 = noise2(s * 0.11 + o, l * 0.17), n4 = noise2(s * 0.31 + o, l * 0.4);
    const cross = l * Math.sin(s / 190 + this.phase[4]) * 0.24 * smooth(0, 14, e);
    const fine = n4 * Math.min(e * 0.12, 0.7);
    let h = fine;
    if (w[FOREST]) h += w[FOREST] * (Math.min(e, 2) * 0.12 + cross + n * Math.min(e * 0.28, 6) + n2 * Math.min(e * 0.1, 1.2) + Math.max(0, e - 34) * 0.2);
    if (w[CANYON]) {
      const c = e + n * 4 + n2 * 1.5;
      h += w[CANYON] * (e * 0.06 + smooth(5, 11, c) * (7 + n * 3) + smooth(15, 21, c) * (9 + n2 * 3) + smooth(32, 42, c) * 14 + fine * 2.2);
    }
    if (w[SNOW]) h += w[SNOW] * (smooth(0, 2.4, e) * 0.65 + cross * 1.15 + n * Math.min(e * 0.34, 8) + Math.max(0, e - 26) * 0.16 - fine * 0.6);
    if (w[AUTUMN]) h += w[AUTUMN] * (Math.min(e, 2) * 0.1 - cross * 0.8 + n * Math.min(e * 0.22, 7) + n2 * Math.min(e * 0.08, 1) + Math.max(0, e - 40) * 0.24);
    if (w[VOLCANO]) {
      const c = e + n * 5;
      h += w[VOLCANO] * (e * 0.05 + smooth(4, 15, c) * (4 + n * 5) + Math.abs(n2) * Math.min(e * 0.22, 4) + smooth(26, 50, c) * 20 + fine * 2.5);
    }
    if (w[SAKURA]) {
      // Terraced gardens step up on one side and down on the other.
      const k = (e * 0.16 + n * 0.8) * smooth(0, 6, e), step = Math.floor(k) + smooth(0.72, 1, k - Math.floor(k));
      h += w[SAKURA] * (step * 1.15 * (l * Math.sin(this.phase[4]) > 0 ? 1 : -0.75) + Math.max(0, e - 36) * 0.22 - fine * 0.6);
    }
    if (w[TROPIC]) h += w[TROPIC] * (smooth(1, 5, e) * (0.5 + n2 * 0.5) + n * Math.min(e * 0.3, 7) - cross * 0.6 + smooth(24, 52, e + n * 9) * 15 - fine * 0.5);
    if (l > x.a && l < x.b) h += Math.min(e, 2.5) * 0.45;
    // Villages stand on level ground; a chute has high rounded banks.
    if (x.yard) h = lerp(h, fine * 0.15, x.yard * (1 - smooth(13, 24, e)));
    if (x.chute) h = lerp(h, 4.6 * smooth(-1.5, 5.5, e) - 4.6 * smooth(-1.5, 5.5, 0) + Math.max(0, e - 6) * 0.12 + n * Math.min(e * 0.15, 3), x.chute * (1 - smooth(9, 22, e)));
    if (x.wall) h += x.wall * smooth(1.4, 7, e) * (11 + n * 2);
    // The fall has dug a pool on either side of the road.
    if (x.pool) h = lerp(h, -1.5 * smooth(0, 2.2, e) + n2 * 0.25, x.pool * (1 - smooth(12, 19, e)));
    // Bridges cross a gorge: the ground drops away right beside the deck.
    if (bridge > 0) h = lerp(h, (-26 + n * 5 + n2 * 2 + smooth(34, 76, e) * 26) * smooth(-0.1, 2.2, e), bridge);
    if (x.chasm) h = -30 + n * 5 + n2 * 3 + smooth(44, 82, Math.abs(l)) * 24;
    return h;
  }

  private build(index: number) {
    const seg = this.segment(index);
    this.lastIndex = index;
    seg.index = index;
    seg.nObs = seg.nRamps = seg.nOrbs = 0;
    seg.mill.on = false;
    for (const n of NAMES) seg.counts[n] = 0;
    const s0 = index * T.segment;
    this.extend(s0 + T.segment + 12);
    this.buildTerrain(seg, s0);
    this.placeRows(seg, s0);
    this.placeDecor(seg, s0);
  }

  private grid = new Float32Array((ROWS + 3) * NC * 3);

  private buildTerrain(seg: Segment, s0: number) {
    const g = this.grid, f = this.f;
    // One extra row on both sides keeps normals continuous across segments.
    for (let r = -1; r <= ROWS + 1; r++) {
      const s = s0 + r * T.step;
      this.frame(s, f);
      this.biome(s, this.w);
      const x = this.site(s), rx = Math.cos(f.heading), rz = Math.sin(f.heading);
      for (let c = 0; c < NC; c++) {
        // Outer vertices shift along the lateral axis to break up the grid.
        const l = this.column(c, s, x), h = this.relief(s, l, this.w, x), i = ((r + 1) * NC + c) * 3;
        if (r >= 0 && r <= ROWS) { seg.heights[r * NC + c] = h; seg.ls[r * NC + c] = l; }
        g[i] = f.x + rx * l;
        g[i + 1] = f.y + h;
        g[i + 2] = f.z + rz * l;
      }
    }
    const geo = seg.mesh.geometry, arr = (n: string) => geo.attributes[n].array as Float32Array;
    const pos = arr('position'), nor = arr('normal'), col = arr('color'), road = arr('aRoad'), gr = arr('aGround'), mat = arr('aMat'), lane = arr('aLane');
    for (let r = 0; r <= ROWS; r++) {
      const s = s0 + r * T.step, w = this.w;
      this.biome(s, w);
      const x = this.site(s), rim = x.chasm || this.overGap(s - 1.8) || this.overGap(s + 1.8), br = Math.max(x.deep, rim ? 1 : 0), wide = EDGE / x.edge;
      const streak = w[FOREST] + w[SNOW] * 0.75 + w[AUTUMN] * 0.9 + w[SAKURA] * 0.9 + w[TROPIC] * 0.4;
      for (let c = 0; c < NC; c++) {
        const v = r * NC + c, o = v * 3, q = v * 4, i = ((r + 1) * NC + c) * 3;
        const a = i - NC * 3, b = i + NC * 3, d = c ? i - 3 : i, e = c < NC - 1 ? i + 3 : i;
        const ux = g[e] - g[d], uy = g[e + 1] - g[d + 1], uz = g[e + 2] - g[d + 2];
        const vx = g[b] - g[a], vy = g[b + 1] - g[a + 1], vz = g[b + 2] - g[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz) || 1;
        for (let k = 0; k < 3; k++) pos[o + k] = g[i + k];
        nor[o] = nx / len; nor[o + 1] = ny / len; nor[o + 2] = nz / len;
        const l = seg.ls[v], n = noise2(s * 0.05 + 9, l * 0.08), m = Math.min(1, Math.abs(n) * 1.5);
        for (let k = 0; k < 3; k++) col[o + k] = road[o + k] = 0;
        for (let k = 0; k < 4; k++) mat[q + k] = 0;
        for (let k = 0; k < BIOME_COUNT; k++) {
          if (!w[k]) continue;
          const p = BIOMES[k], t = n > 0 ? p.c : p.b, W = w[k];
          col[o] += lerp(p.a.r, t.r, m) * W; col[o + 1] += lerp(p.a.g, t.g, m) * W; col[o + 2] += lerp(p.a.b, t.b, m) * W;
          road[o] += p.road.r * W; road[o + 1] += p.road.g * W; road[o + 2] += p.road.b * W;
          for (let j = 0; j < 4; j++) mat[q + j] += p.mat[j] * W;
        }
        // Gorge walls are bare rock.
        if (br > 0 && (rim || this.aside(l, x) > x.edge)) {
          const k = rim ? 1 : br * 0.85, dark = rim ? 0.85 : k * 0.6;
          mat[q] = lerp(mat[q], 1, k); mat[q + 1] *= 1 - k;
          col[o] = lerp(col[o], 0.2, dark); col[o + 1] = lerp(col[o + 1], 0.15, dark); col[o + 2] = lerp(col[o + 2], 0.12, dark);
        }
        gr[q] = streak; gr[q + 1] = (l - x.a) * wide; gr[q + 2] = x.planks > 0.02 ? 1 : x.chasm ? -1 : 0; gr[q + 3] = s;
        lane[v] = (l - x.b) * wide;
      }
    }
    for (const n of ['position', 'normal', 'color', 'aRoad', 'aGround', 'aMat', 'aLane']) geo.attributes[n].needsUpdate = true;
    geo.computeBoundingSphere();
  }

  /** Columns bunch up around every road, so forks keep crisp edges. */
  private column(c: number, s: number, x: Site) {
    const base = COLS[c], i = Math.abs(c - 20), side = c < 20 ? -1 : 1, o = Math.abs(side < 0 ? x.a : x.b);
    if (!o) return Math.abs(base) > 6.5 ? base * (1 + (hash2(Math.round(s * 2) + this.noiseOff, c) - 0.5) * 0.08) : base;
    const at = Math.max(o, 6), to = i === 0 ? 0 : i === 1 ? (at - 5.3) / 2 : i === 2 ? at - 5.2 : i === 3 ? at - 4.5 : at + BESIDE[Math.min(i - 4, 15)] + (i === 20 ? 4 : 0);
    return lerp(base, side * to, Math.min(1, o / 6));
  }

  /** Height of the rendered (piecewise linear) terrain. */
  private meshHeight(seg: Segment, s: number, l: number) {
    const u = clamp((s - seg.index * T.segment) / T.step, 0, ROWS - 0.001), r = Math.floor(u), t = u - r, L = seg.ls, h = seg.heights;
    const at = (c: number) => lerp(L[r * NC + c], L[(r + 1) * NC + c], t);
    let c = 0;
    while (c < NC - 2 && at(c + 1) < l) c++;
    const a = at(c), k = clamp((l - a) / (at(c + 1) - a), 0, 1), i = r * NC + c;
    return lerp(lerp(h[i], h[i + 1], k), lerp(h[i + NC], h[i + NC + 1], k), t);
  }

  // ---- objects -------------------------------------------------------------

  private put(seg: Segment, n: ModelName, s: number, l: number, lift: number, sx: number, sy: number, sz: number, yaw: number, aligned: boolean, tint?: THREE.Color, ground = true) {
    const i = seg.counts[n];
    if (i >= CAPS[n]) return;
    seg.counts[n]++;
    const f = this.frame(s, this.f);
    const x = this.site(s), h = ground && (x.chasm || this.aside(l, x) > x.edge) ? this.meshHeight(seg, s, l) : 0;
    this.v.set(f.x + Math.cos(f.heading) * l, f.y + h + lift, f.z + Math.sin(f.heading) * l);
    this.e.set(aligned ? -f.pitch : 0, -f.heading + (aligned ? 0 : yaw), 0, 'YXZ');
    this.q.setFromEuler(this.e);
    if (aligned && yaw) this.q.multiply(QY.setFromAxisAngle(UP, yaw));
    this.m.compose(this.v, this.q, this.sc.set(sx, sy, sz)).toArray(seg.matrices[n], i * 16);
    (tint ?? WHITE).toArray(seg.colors[n], i * 3);
  }

  private decal(seg: Segment, s: number, l: number, r: number, len: number) {
    // Shadow points away from the sun, expressed in the local track frame.
    const f = this.frame(s, this.f);
    const yaw = Math.atan2(-this.sunX, -this.sunZ) + f.heading;
    this.put(seg, 'shadowDecal', s, l, 0.035, r, 1, len, yaw, true, INK);
  }

  private tint(a: string, b: string, t = this.rand()) { return this.col.set(a).lerp(this.col2.set(b), t); }

  private obstacle(seg: Segment, s: number, l: number, rs: number, rl: number, h: number, kind = 0, v = 0) {
    if (seg.nObs >= seg.obstacles.length) return;
    const o = seg.obstacles[seg.nObs++];
    o.s = s; o.l = l; o.rs = rs; o.rl = rl; o.h = h; o.hit = o.done = o.go = false; o.best = 99;
    o.kind = kind; o.v = v; o.yaw = 0;
  }

  private rockTint(b: number) {
    return b === CANYON ? this.tint('#a8583a', '#cc855a') : b === SNOW ? this.tint('#aebbd8', '#e6ecfa') : b === VOLCANO ? this.tint('#4a444c', '#6a5f62') : this.tint('#9a8d7c', '#746c60');
  }

  private addRock(seg: Segment, s: number, l: number, r: number) {
    this.put(seg, 'rock', s, l, r * 0.3, r * 1.02, r * 1.1, r * 1.02, this.rand() * 6, false, this.rockTint(this.dominant(s)));
    this.decal(seg, s, l, r * 0.9, r * 1.2);
    this.obstacle(seg, s, l, r * 0.85, r, r * 1.2);
  }

  private dominant(s: number) {
    const w = this.biome(s, this.w);
    let b = 0;
    for (let i = 1; i < BIOME_COUNT; i++) if (w[i] > w[b]) b = i;
    return b;
  }

  private addRamp(seg: Segment, s: number, l: number, half: number, mega = false) {
    const r = seg.ramps[seg.nRamps++], J = mega ? CFG.mega : CFG.jump;
    r.s = s; r.l = l; r.half = half; r.mega = mega; r.gap = false;
    this.put(seg, 'ramp', s, l, 0, half * 2, J.rampHeight, J.rampLength, 0, true, mega ? this.tint('#ffd9a0', '#ffc070') : undefined);
    // Sparks trace the flight arc.
    const n = mega ? 7 : 4, time = (2 * J.velocity) / CFG.jump.gravity;
    for (let i = 1; i <= n; i++) {
      const t = (i / (n + 1)) * time;
      this.orb(seg, s + J.rampLength + t * 28, l, J.rampHeight + J.velocity * t - (CFG.jump.gravity / 2) * t * t + 0.9);
    }
  }

  private orb(seg: Segment, s: number, l: number, y = 0.8) {
    if (seg.nOrbs >= seg.orbs.length) return;
    const o = seg.orbs[seg.nOrbs++];
    o.s = s; o.l = l; o.y = y; o.taken = false;
  }

  /** Advance animals and rolling boulders. */
  stepMovers(dt: number, playerS: number, speed: number) {
    for (const g of this.segs) for (let i = 0; i < g.nObs; i++) {
      const o = g.obstacles[i];
      if (!o.kind) continue;
      if (o.kind === 3) {
        // Loose boulders start so that they always land well before the rider.
        if (!o.go && o.s - playerS < speed * PL.fallTrigger + 8) o.go = true;
        if (o.go && o.yaw < PL.fall && (o.yaw += dt) >= PL.fall) this.onFall(o.s, o.l);
        continue;
      }
      if (!o.go && o.s - playerS < CFG.movers.trigger) o.go = true;
      if (!o.go || Math.abs(o.l) > 24) continue;
      o.l += o.v * dt;
      o.yaw += Math.abs(o.v) * dt;
    }
  }

  /** Write moving instances for this frame. */
  animate(playerS: number, time: number) {
    let d = 0, r = 0, n = 0, mills = 0;
    for (const g of this.segs) {
      if (g.mill.on) {
        const M = g.mill;
        this.m.compose(this.v.set(M.x, M.y, M.z), this.q.setFromEuler(this.e.set(0, M.yaw, time * 0.55 + g.index, 'YXZ')), this.sc.setScalar(1.25));
        this.sails.setMatrixAt(mills++, this.m);
      }
      for (let i = 0; i < g.nObs; i++) {
        const o = g.obstacles[i];
        if (!o.kind || d >= MAX_MOVERS || r >= MAX_MOVERS) continue;
        if (o.kind === 3) {
          const f = this.frame(o.s, this.f), t = Math.min(1, o.yaw / PL.fall), l = lerp(o.v, o.l, t), y = lerp(this.meshHeight(g, o.s, o.v) + o.rl * 0.6, o.rl * 0.45, t * t) + Math.sin(t * Math.PI) * 1.6;
          this.v.set(f.x + Math.cos(f.heading) * l, f.y + y, f.z + Math.sin(f.heading) * l);
          this.e.set(o.s + t * 2, -f.heading, Math.sign(o.v) * t * 7, 'YXZ');
          this.m.compose(this.v, this.q.setFromEuler(this.e), this.sc.setScalar(o.rl * 1.05));
          this.roller.setMatrixAt(r, this.m);
          this.roller.setColorAt(r++, this.rockTintFixed(o.s));
          continue;
        }
        const f = this.frame(o.s, this.f), dir = Math.sign(o.v), h = Math.abs(o.l) > EDGE ? this.meshHeight(g, o.s, o.l) : 0;
        const hop = o.kind === 1 && o.go ? Math.abs(Math.sin(o.yaw * 1.15)) * 0.42 : 0;
        this.v.set(f.x + Math.cos(f.heading) * o.l, f.y + h + (o.kind === 1 ? hop : o.rl * 0.8), f.z + Math.sin(f.heading) * o.l);
        if (o.kind === 1) {
          this.e.set(0, -f.heading + (dir > 0 ? 0 : Math.PI), o.go ? Math.cos(o.yaw * 2.3) * 0.16 : 0, 'YXZ');
          this.sc.setScalar(1);
        } else {
          this.e.set(0.4, -f.heading, (-dir * o.yaw) / o.rl, 'YXZ');
          this.sc.setScalar(o.rl * 1.05);
        }
        this.m.compose(this.v, this.q.setFromEuler(this.e), this.sc);
        if (o.kind === 1) this.deer.setMatrixAt(d++, this.m);
        else {
          this.roller.setMatrixAt(r, this.m);
          this.roller.setColorAt(r++, this.rockTintFixed(o.s));
        }
      }
      for (let i = 0; i < g.nOrbs && n < MAX_ORBS; i++) {
        const o = g.orbs[i];
        if (o.taken || o.s < playerS - 30 || o.s > playerS + 260) continue;
        const f = this.frame(o.s, this.f);
        this.v.set(f.x + Math.cos(f.heading) * o.l, f.y + o.y + Math.sin(time * 3 + o.s) * 0.07, f.z + Math.sin(f.heading) * o.l);
        this.m.makeScale(1, 1, 1).setPosition(this.v);
        this.orbs.setMatrixAt(n++, this.m);
      }
    }
    for (const [im, c] of [[this.sails, mills], [this.deer, d], [this.roller, r], [this.orbs, n]] as const) {
      im.count = c;
      im.visible = c > 0;
      im.instanceMatrix.needsUpdate = true;
    }
    this.roller.instanceColor!.needsUpdate = true;
  }
  private rockTintFixed(s: number) {
    const b = this.dominant(s);
    return this.col.set(b === VOLCANO ? '#5a5054' : b === SNOW ? '#dfe7f7' : b === CANYON ? '#b4643f' : '#a39a8e');
  }

  private placeRows(seg: Segment, s0: number) {
    const end = s0 + T.segment;
    while (this.nextRow < end) {
      const s = this.nextRow;
      if (this.opening === 0) {
        this.addRamp(seg, s, 0, 3);
        this.opening = 1;
        this.nextRow = 86;
        continue;
      }
      if (this.opening === 1) {
        this.addRock(seg, s, 1.45, 0.85);
        this.opening = 2;
        this.nextRow = 114;
        continue;
      }
      const b = this.dominant(s);
      const fk = this.forkOf(s), into = fk.a + FK.split + 2, till = fk.b - FK.split - 2;
      if (fk.on && s > fk.a - 8 && s < fk.b + 4) {
        if (s < into) { this.nextRow = into; this.calmRow = into + 10; this.lastGap = this.calmGap = 0; continue; }
        if (s > till) { this.nextRow = fk.b + 5; this.lastGap = this.freshGap(); continue; }
        this.off = this.lane(s, fk.side);
        this.addRow(seg, s);
        for (let i = 1; i < 4; i++) { const at = s + i * 3; this.orb(seg, at, this.lane(at, fk.side) + this.lastGap * (1 - i * 0.25)); }
        if (s >= this.calmRow) {
          const keep = this.lastGap;
          this.lastGap = this.calmGap;
          this.off = this.lane(s, -fk.side);
          this.addRow(seg, s);
          this.calmGap = this.lastGap;
          this.lastGap = keep;
          this.calmRow = s + FK.calmGap;
        }
        this.off = 0;
        this.nextRow = s + FK.dangerGap;
        continue;
      }
      const z = this.piece(s);
      if (z.type === CHASM && s > z.a - 30 && s < z.b) {
        if (s < z.a) { this.nextRow = z.a; continue; }
        // No way around: the whole road is a ramp and the far side is wide open.
        this.addRamp(seg, z.a, 0, T.width / 2, true);
        seg.ramps[seg.nRamps - 1].gap = true;
        this.nextRow = z.b + 48;
        this.lastGap = this.freshGap();
        continue;
      }
      // Set pieces: nothing to dodge in tunnels' mouths, crates and sparks on bridges.
      if (this.inPiece(s, 4)) {
        const type = this.z.type, wave = type === RIDGE ? 1.7 : type === CHUTE ? 3.1 : 2.6, l = Math.sin(s * 0.09) * wave;
        for (let i = 0; i < 4; i++) this.orb(seg, s + i * 2.2, Math.sin((s + i * 2.2) * 0.09) * wave);
        if (type === ROCKFALL) {
          const pair = this.rand() < 0.4, from = this.rand() < 0.5 ? -1 : 1;
          for (const k of pair ? [-1, 1] : [from]) this.obstacle(seg, s + 4, k * (pair ? 2.75 : 0.4 + this.rand() * 1.8), 0.8, 0.8 + this.rand() * 0.25, 1.2, 3, k * (12 + this.rand() * 3));
        } else if ((type === BRIDGE || type === TUNNEL) && this.rand() < 0.6) {
          const side = l > 0 ? -1 : 1, cl = side * (2.2 + this.rand() * 0.9);
          if (type === BRIDGE) {
            this.put(seg, 'crate', s + 3, cl, 0, 1.1, 1.1, 1.1, 0, true);
            if (this.rand() < 0.5) this.put(seg, 'crate', s + 3, cl, 1.08, 0.9, 0.9, 0.9, 0.3, true);
            this.decal(seg, s + 3, cl, 0.6, 0.8);
            this.obstacle(seg, s + 3, cl, 0.55, 0.58, 1.6);
          } else this.addRock(seg, s + 3, cl, 0.7);
        } else if (type === VILLAGE || type === CHUTE || type === LANTERNS) {
          const side = l > 0 ? -1 : 1;
          if (type === VILLAGE) this.addBale(seg, s + 3, side * 2.7, 1);
          else if (type === CHUTE || this.rand() < 0.4) this.addRock(seg, s + 3, side * (2 + this.rand()), 0.75);
        }
        this.lastGap = this.freshGap();
        this.nextRow = s + (type === ROCKFALL ? 13 : 15);
        continue;
      }
      const theme = this.themeAt(s);
      if (theme !== CLASSIC && this.stretch(seg, s, end, theme)) continue;
      if (this.rowsToRamp <= 0 && s + CFG.mega.rampLength < end && seg.nRamps < 4 && this.clear(s, CFG.jump.rampLength + T.landing)) {
        const mega = s > 300 && this.clear(s, CFG.mega.rampLength + CFG.mega.landing) && this.rand() < CFG.mega.chance;
        this.addRamp(seg, s, (this.rand() - 0.5) * (mega ? 2 : 3.6), mega ? 2.2 : 1.7, mega);
        this.rowsToRamp = 2 + Math.floor(this.rand() * 3);
        this.nextRow = s + (mega ? CFG.mega.rampLength + CFG.mega.landing : CFG.jump.rampLength + T.landing);
        this.lastGap = this.freshGap();
        continue;
      }
      this.rowsToRamp--;
      if (s > 160 && this.rand() < 0.2 && this.clear(s, 6)) {
        const dir = this.rand() < 0.5 ? -1 : 1, from = -dir * (6 + this.rand() * 3.5);
        if (b === CANYON || b === VOLCANO) this.obstacle(seg, s, from, 0.75, 0.85, 1.5, 2, dir * CFG.movers.boulder);
        else this.obstacle(seg, s, from, 0.4, 0.85, 1.5, 1, dir * CFG.movers.deer);
      } else {
        this.addRow(seg, s);
        if (this.rand() < 0.45) for (let i = -1; i <= 1; i++) this.orb(seg, s + i * 2.6, this.lastGap);
      }
      const gap = lerp(T.rowStart, T.rowEnd, clamp(s / T.rowEndAt, 0, 1));
      this.nextRow = s + gap * (0.88 + this.rand() * 0.26);
    }
  }

  /** No set piece or fork begins within the next `len` metres. */
  private clear(s: number, len: number) {
    // Blocks and halves of blocks are longer than any stretch asked for, so both ends tell everything.
    for (const at of [s, s + len + 8]) {
      const z = this.piece(at), f = this.forkOf(at);
      if ((z.a > s && z.a - 8 < s + len) || (f.on && f.a > s && f.a - 4 < s + len)) return false;
    }
    return true;
  }

  /** Themes change every hundred metres and never repeat at once. */
  private themeAt(s: number): number {
    const k = Math.floor(s / 105);
    if (k < 2) return CLASSIC;
    const at = (i: number) => Math.floor(hash2(i + 7, this.seedOff + 211) * THEMES), t = at(k), before = at(k - 1);
    return t === before ? (t + 1 + (k % (THEMES - 1))) % THEMES : t;
  }

  /** One step of a themed stretch; false hands over to the usual rows. */
  private stretch(seg: Segment, s: number, end: number, theme: number) {
    if (theme === SLALOM) {
      // Bales from one side, then from the other.
      const g = (this.lastGap > 0 ? -1 : 1) * (1.9 + this.rand() * 0.6);
      this.addWall(seg, s, g);
      this.lastGap = g;
      for (let i = -1; i <= 1; i++) this.orb(seg, s + i * 2.4, g);
      this.nextRow = s + 24;
    } else if (theme === RHYTHM) {
      const J = CFG.jump.rampLength;
      if (s + J >= end) { this.nextRow = end + 0.5; return true; }
      if (seg.nRamps >= 4 || !this.clear(s, J + T.landing)) return false;
      this.addRamp(seg, s, (this.rand() - 0.5) * 1.6, 2.4);
      this.lastGap = this.freshGap();
      this.nextRow = s + J + (this.themeAt(s + 42) === RHYTHM ? 41 : T.landing);
      this.rowsToRamp = 2;
    } else if (theme === THICKET) {
      this.addRow(seg, s, 1);
      if (this.rand() < 0.3) this.orb(seg, s, this.lastGap);
      this.nextRow = s + 19;
    } else if (theme === HERD) {
      if (!this.clear(s, 24)) return false;
      const b = this.dominant(s), dir = this.rand() < 0.5 ? -1 : 1, hard = b === CANYON || b === VOLCANO;
      for (let i = 0; i < 3; i++) this.obstacle(seg, s + i * 8, -dir * (6.2 + i * 0.5 + this.rand()), hard ? 0.75 : 0.4, 0.85, 1.5, hard ? 2 : 1, dir * (hard ? CFG.movers.boulder : CFG.movers.deer));
      // The safe side is where they came from.
      for (let i = 0; i < 6; i++) this.orb(seg, s + i * 4, -dir * 2.9);
      this.lastGap = -dir * 1.8;
      this.nextRow = s + 50;
    } else {
      // A long winding river of sparks with rare rocks on its bends.
      const at = (x: number) => Math.sin(x / 11) * 2.5;
      for (let i = 0; i < 8; i++) this.orb(seg, s + i * 2.6, at(s + i * 2.6));
      if (this.rand() < 0.75) this.addRock(seg, s + 10, at(s + 10) > 0 ? -2.4 : 2.4, 0.8 + this.rand() * 0.25);
      this.lastGap = this.freshGap();
      this.nextRow = s + 21;
    }
    return true;
  }

  private addBale(seg: Segment, s: number, l: number, r: number) {
    const b = this.dominant(s), t = b === SNOW ? this.tint('#dbe4f7', '#ffffff') : b === VOLCANO ? this.tint('#6a5a55', '#80706a') : b === SAKURA ? this.tint('#c9b46a', '#d8a890') : this.tint('#d9a848', '#e8c878');
    this.put(seg, 'bale', s, l, 0, r, r, r, (this.rand() - 0.5) * 0.3, true, t, false);
    this.decal(seg, s, l, r * 0.9, r * 1.4);
    this.obstacle(seg, s, l, r * 0.8, r * 0.78, r * 1.8);
  }
  /** Bales fill the road on both sides of the passage at g. */
  private addWall(seg: Segment, s: number, g: number) {
    for (const side of [-1, 1]) for (let from = T.minGap / 2 + 0.1; T.width / 2 + 0.4 - side * g > from + 1; from += 1.75) this.addBale(seg, s + (this.rand() - 0.5) * 0.5, g + side * (from + 0.8), 0.98);
  }

  /** After a clear stretch the open lane restarts off-centre, so standing still never pays. */
  private freshGap() { return (this.rand() < 0.5 ? -1 : 1) * (1.2 + this.rand() * 1.3); }

  /** One row of obstacles that always leaves a passage of at least minGap metres. */
  private addRow(seg: Segment, s: number, trees = 0) {
    const half = T.width / 2, gh = T.minGap / 2;
    const jump = (1 + this.rand() * 2.4) * (this.rand() < 0.5 + this.lastGap * 0.16 ? -1 : 1);
    let g = clamp(this.lastGap + jump, -half + gh, half - gh);
    // Most lanes run off-centre: riding straight ahead must not work.
    if (Math.abs(g) < 1.4 && this.rand() < 0.85) g = (g || jump) < 0 ? -1.4 - this.rand() : 1.4 + this.rand();
    this.lastGap = g;
    const biome = this.dominant(s), both = this.rand() < 0.72, first = this.rand() < (g > 0 ? 0.9 : 0.1) ? -1 : 1;
    for (let k = 0; k < (both ? 2 : 1); k++) {
      const side = k ? -first : first;
      const edge = g + side * gh, room = half - side * edge;
      if (room < 0.7) continue;
      const roll = trees ? 0.3 : this.rand();
      if (roll < 0.28 && room > 1.6 && biome !== CANYON) {
        const outer = side * (half + 1), len = Math.abs(outer - edge), mid = (outer + edge) / 2;
        const t = biome === SNOW ? this.tint('#cfd9f3', '#ffffff') : biome === VOLCANO ? this.tint('#4a4040', '#6a5a55') : undefined;
        this.put(seg, 'log', s, mid + this.off, 0, len, 1.05, 1.05, 0, true, t, false);
        this.decal(seg, s, mid + this.off, len * 0.5, 0.7);
        this.obstacle(seg, s, mid + this.off, 0.4, len / 2, 0.75);
      } else if (roll < 0.52) {
        const r = 0.36, l = this.off + edge + side * (r + this.rand() * Math.max(0, room - 1));
        const n: ModelName = biome === CANYON ? 'cactus' : biome === VOLCANO ? 'basalt' : 'deadTree';
        const k2 = n === 'basalt' ? 0.24 : 1.05;
        this.put(seg, n, s, l, -0.05, k2, n === 'basalt' ? 0.5 : 1.1, k2, this.rand() * 6, false);
        this.decal(seg, s, l, 0.32, 2.4);
        this.obstacle(seg, s, l, r, r, 2.4);
      } else {
        const r = Math.min(0.6 + this.rand() * 0.55, room / 1.5);
        this.addRock(seg, s, this.off + edge + side * r, r);
        if (room - r * 2 > 1.2) this.addRock(seg, s + 1.2 * (this.rand() - 0.5), this.off + edge + side * (r * 2 + 0.75), 0.6);
      }
    }
  }

  private placeDecor(seg: Segment, s0: number) {
    const R = this.rand, end = s0 + T.segment;
    for (let i = 0; i < 4; i++) {
      const s = s0 + 5 + i * 25;
      if (this.inPiece(s, 4)) continue;
      this.put(seg, 'pole', s, this.lane(s, -1) - 4.95, -0.05, 1, 1, 1, Math.PI * 0.9, false);
      this.put(seg, 'pole', s, this.lane(s, 1) + 4.95, -0.05, 1, 1, 1, 0.3, false);
    }
    // Gates: the start, then the border of every biome.
    const k = Math.ceil(s0 / T.biomeLength), gateS = s0 === 0 ? 20 : k * T.biomeLength;
    if (gateS > 0 && gateS >= s0 && gateS < end) this.put(seg, 'gate', gateS, 0, 0, 1, 1, 1, 0, false);
    for (let s = s0; s < end; s += 5) {
      const z = this.piece(s);
      if (z.type === BRIDGE && s >= z.a && s < z.b) for (const l of [-4.5, 4.5]) this.put(seg, 'rail', s, l, 0, 1, 1, 1, 0, true, undefined, false);
    }
    const z = this.piece(s0 + 50);
    if (z.type === LANTERNS) for (let s = z.a + 2; s < z.b; s += 9) if (s >= s0 && s < end) this.put(seg, 'lantern', s, 0, 0, 1, 1, 1, 0, false, undefined, false);
    if (z.type === VILLAGE) {
      for (const s of [z.a - 3, z.b]) if (s >= s0 && s < end) this.put(seg, 'lantern', s, 0, 0, 1, 1, 1, 0, false, undefined, false);
      const walls = ['#ffffff', '#ffd9b0', '#f6c4b4', '#cfe0dc', '#ffe9a8'];
      for (let i = 0; i < 10; i++) {
        const side = i % 2 ? 1 : -1, s = z.a + 5 + Math.floor(i / 2) * 14.5 + side * 2, h = (j: number) => hash2(i + j * 11, this.seedOff + z.a);
        if (s < s0 || s >= end) continue;
        const l = side * (10 + h(1) * 2.2), k = 0.95 + h(2) * 0.25;
        this.put(seg, 'hut', s, l, 0.05, k, k * (0.95 + h(3) * 0.25), k, -side * (Math.PI / 2 + (h(4) - 0.5) * 0.4), false, this.col.set(walls[Math.floor(h(5) * 5)]));
        this.put(seg, 'bale', s + 7, side * (7 + h(6) * 1.5), 0, 0.75, 0.75, 0.75, h(7) * 6, false, this.col.set('#dcb056'));
        if (h(8) < 0.6) this.put(seg, 'crate', s + 5.4, side * (6.6 + h(9)), 0, 0.8, 0.8, 0.8, h(10), false);
      }
    }
    // A windmill on a hill, away from set pieces.
    const quiet = this.dominant(s0 + 50), mh = hash2(s0 + 5, this.seedOff + 9);
    if (s0 > 0 && mh < 0.3 && (quiet === FOREST || quiet === AUTUMN || quiet === SAKURA) && !this.inPiece(s0 + 50, 30)) {
      const l = (mh < 0.15 ? -1 : 1) * 25, yaw = l > 0 ? -0.75 : 0.75, k = 1.25, f = this.frame(s0 + 50, this.f), h = this.meshHeight(seg, s0 + 50, l), M = seg.mill, turn = -f.heading + yaw;
      this.put(seg, 'windmill', s0 + 50, l, -0.3, k, k, k, yaw, false);
      M.on = true;
      M.yaw = turn;
      M.x = f.x + Math.cos(f.heading) * l + Math.sin(turn) * SAILS.z * k; M.y = f.y + h - 0.3 + SAILS.y * k; M.z = f.z + Math.sin(f.heading) * l + Math.cos(turn) * SAILS.z * k;
    }
    this.piece(s0 + 50);
    for (let s = z.a; (z.type === TUNNEL || z.type === WATERFALL) && s < z.b; s += 13) if (s >= s0 && s < end) {
      const b = this.dominant(s);
      this.put(seg, 'tunnel', s, 0, 0, 1, 1, 1, 0, true, this.tint(b === CANYON ? '#b5623f' : b === SNOW ? '#9fb0d0' : '#4c464e', '#8a7468', 0.12));
    }
    if (z.type === WATERFALL && z.a >= s0 && z.a < end) {
      const w = this.water[Math.floor(z.a / T.biomeLength) % 2], at = z.a - 2.4, f = this.frame(at, this.f), { x, y, z: oz } = f, c = Math.cos(f.heading), n = Math.sin(f.heading);
      // Shear the massif along the slope and the bend of the road, so the cave fits at both ends.
      const g = this.frame(at + 26, this.f), dx = g.x - x, dz = g.z - oz, along = dx * n - dz * c, kx = (dx * c + dz * n) / along, ky = (g.y - y) / along;
      w.matrix.makeRotationY(-Math.atan2(n, c)).multiply(this.m.set(1, 0, -kx, 0, 0, 1, -ky, 0, 0, 0, 1, 0, 0, 0, 0, 1)).setPosition(x, y, oz);
      w.matrixWorldNeedsUpdate = true;
      w.visible = true;
      // Trees on the crest, boulders round the pools; hashes keep the rest of the track as it was.
      const b = this.dominant(z.a);
      for (let i = 0; i < 9; i++) {
        const h = (j: number) => hash2(i + j * 13, this.seedOff + z.a), l = (i % 2 ? 1 : -1) * (8.5 + h(1) * 17), t = 0.55 + h(2) * 0.4;
        this.put(seg, b === FOREST ? 'spruce' : b === TROPIC ? 'palm' : b === SAKURA ? 'sakura' : 'birch', z.a + 5 + h(3) * 14, l, 19.4 - smooth(15, 36, Math.abs(l)) * 9 - 0.6, t, t, t, h(4) * 6, false, undefined, false);
      }
      for (let i = 0; i < 14; i++) {
        const h = (j: number) => hash2(i + j * 17, this.seedOff + z.a + 5), r = 0.5 + h(1) * 1.1, near = i < 6;
        this.put(seg, 'rock', z.a - (near ? 3.2 + h(2) * 2 : 5 + h(2) * 4.5), (i % 2 ? 1 : -1) * (near ? 7 + h(3) * 13 : 15 + h(3) * 6), 0.1, r * 1.2, r * 0.9, r, h(4) * 6, false, this.col.set('#6d675f'));
      }
    }
    // Signs and trees on the island between two roads.
    const fk = this.forkOf(s0 + 50);
    if (fk.on) for (let s = fk.a + 28; s < fk.b - 30; s += 6) if (s >= s0 && s < end) {
      const x = this.site(s), mid = (x.a + x.b) / 2, b = this.dominant(s), n: ModelName = b === SNOW ? 'snowSpruce' : b === CANYON ? 'rock' : b === VOLCANO ? 'basalt' : b === SAKURA ? 'sakura' : b === TROPIC ? 'palm' : 'spruce';
      if (s === fk.a + 28) for (const k of [-1, 1]) this.put(seg, 'sign', s, mid + k * 0.5, 0, 1.15, 1.15, 1.15, k < 0 ? Math.PI : 0, false, this.tint(k === fk.side ? '#e0301c' : '#3fae5a', '#ffffff', 0));
      else this.put(seg, n, s, mid + R() * 1.2 - 0.6, -0.2, n === 'basalt' ? 0.55 : 0.9, 0.7 + R() * 0.4, n === 'basalt' ? 0.55 : 0.9, R() * 6, false, n === 'rock' ? this.rockTint(b) : undefined);
    }
    // Nothing grows on a second road.
    const deco = (n: ModelName, s: number, l: number, ...rest: Rest) => {
      const x = this.site(s);
      if ((x.a !== x.b && this.aside(l, x) < (SMALL.has(n) ? 4.4 : 6)) || (x.wall > 0 && Math.abs(l) < 13)) return;
      // Leave the massif bare and the view of the fall open.
      if (z.type === WATERFALL && s > z.a - 20 && s < z.b + 6 && Math.abs(l) < (SMALL.has(n) ? 24 : 38) && (s > z.a - 4 || x.pool > 0 || !SMALL.has(n))) return;
      this.put(seg, n, s, l, ...rest);
    };
    for (let i = 0; i < 96; i++) {
      const s = s0 + R() * T.segment, side = R() < 0.5 ? -1 : 1, pick = R(), size = 0.8 + R() * 0.9;
      const l = side * (7 + Math.pow(R(), 1.6) * 68), yaw = R() * 6.28, k = R(), w = this.biome(s, this.w);
      let b = 0;
      for (let acc = w[0]; b < BIOME_COUNT - 1 && pick > acc; acc += w[b]) b++;
      if (this.inPiece(s, 3) && Math.abs(l) < (this.z.type === VILLAGE ? 17 : 15)) continue;
      if (seg.mill.on && Math.abs(s - s0 - 50) < 14 && Math.abs(l) < 32) continue;
      const tall = size * (1 + R() * 0.45);
      if (b === FOREST) {
        if (k < 0.76) deco('spruce', s, l, -0.25, size, tall, size, yaw, false, this.tint('#ffffff', '#e8d8a8'));
        else if (k < 0.9) deco('birch', s, l, -0.15, size, size, size, yaw, false, this.tint('#a4bf5a', '#c9c76a'));
        else deco('rock', s, l, 0, size, size * 0.8, size, yaw, false, this.rockTint(b));
      } else if (b === AUTUMN) {
        if (k < 0.78) deco('birch', s, l, -0.15, size * 1.05, tall, size * 1.05, yaw, false, R() < 0.5 ? this.tint('#ffb53d', '#f08a2c') : this.tint('#e2602a', '#c23f25'));
        else if (k < 0.88) deco('spruce', s, l, -0.25, size, tall, size, yaw, false);
        else deco('rock', s, l, 0, size, size * 0.8, size, yaw, false, this.rockTint(b));
      } else if (b === CANYON) {
        if (k < 0.1) deco('pillar', s, side * (17 + R() * 26), -1.5, size * 1.1, size * (0.9 + R()), size * 1.1, yaw, false);
        else if (k < 0.27) deco('cactus', s, side * (6.8 + R() * 4), -0.1, size, size, size, yaw, false);
        else if (k < 0.8) deco('rock', s, l, 0, size * 1.25, size, size * 1.25, yaw, false, this.rockTint(b));
      } else if (b === SNOW) {
        if (k < 0.76) deco('snowSpruce', s, l, -0.2, size, tall, size, yaw, false);
        else if (k < 0.9) deco('rock', s, l, -0.1, size * 1.3, size, size * 1.3, yaw, false, this.rockTint(b));
      } else if (b === SAKURA) {
        if (k < 0.72) deco('sakura', s, l, -0.15, size, size, size, yaw, false, this.tint('#ffffff', '#ffc4d4'));
        else if (k < 0.82) deco('spruce', s, l, -0.25, size * 0.8, size * 0.8, size * 0.8, yaw, false);
        else deco('rock', s, l, 0, size, size * 0.7, size, yaw, false, this.rockTint(b));
      } else if (b === TROPIC) {
        if (k < 0.62) deco('palm', s, l, -0.15, size, tall, size, yaw, false, this.tint('#ffffff', '#e6e6b0'));
        else if (k < 0.8) deco('bush', s, l, -0.1, size * 1.9, size * 1.7, size * 1.9, yaw, false, this.tint('#7fb04a', '#b4c85a'));
        else deco('rock', s, l, 0, size * 1.2, size * 1.1, size * 1.2, yaw, false, this.rockTint(b));
      } else if (k < 0.17) deco('basalt', s, side * (9 + R() * 34), -0.6, size, size * (0.8 + R() * 0.9), size, yaw, false);
      else if (k < 0.38) deco('deadTree', s, l, -0.1, size * 1.3, size * 1.7, size * 1.3, yaw, false, this.tint('#3c3436', '#5a4c48'));
      else if (k < 0.85) deco('rock', s, l, 0, size * 1.3, size * 1.1, size * 1.3, yaw, false, this.rockTint(b));
    }
    for (let i = 0; i < CAPS.bush; i++) {
      const s = s0 + R() * T.segment, l = (R() < 0.5 ? -1 : 1) * (5.9 + Math.pow(R(), 1.5) * 26), w = this.biome(s, this.w), size = 0.6 + R() * 0.7;
      if (this.inPiece(s, 3) || R() > w[FOREST] + w[AUTUMN] + w[CANYON] * 0.4 + w[SNOW] * 0.1 + w[SAKURA] * 0.8 + w[TROPIC]) continue;
      const t = w[SAKURA] > 0.5 ? this.tint('#ffb3cc', '#a8b85a') : w[TROPIC] > 0.5 ? this.tint('#6fae48', '#a9c455') : w[FOREST] > 0.5 ? this.tint('#8fae4e', '#b9b557') : w[AUTUMN] > 0.5 ? this.tint('#d9762b', '#c9a03c') : this.tint('#b99a62', '#8f7f58');
      deco('bush', s, l, -0.08, size, size, size, R() * 6.28, false, t);
    }
    for (let i = 0; i < CAPS.grass; i++) {
      const s = s0 + R() * T.segment, l = (R() < 0.5 ? -1 : 1) * (4.5 + Math.pow(R(), 1.8) * 17), w = this.biome(s, this.w), size = 0.7 + R() * 0.8;
      if (this.inPiece(s, 3) || R() > w[FOREST] + w[AUTUMN] * 0.9 + w[CANYON] * 0.16 + w[SNOW] * 0.06 + w[SAKURA] * 0.9 + w[TROPIC] * 0.55) continue;
      const t = w[SAKURA] > 0.5 ? this.tint('#a9b860', '#d9b0a0') : w[TROPIC] > 0.5 ? this.tint('#8fb552', '#cdbf6a') : w[FOREST] > 0.5 ? this.tint('#8fa651', '#b8ae5c') : w[AUTUMN] > 0.5 ? this.tint('#c08a3e', '#d9b45c') : this.tint('#c79a55', '#d8b878');
      deco('grass', s, l, -0.04, size, size, size, R() * 6.28, false, t);
    }
    // Flowers grow in drifts, pebbles lie along the edge of the trail.
    for (let i = 0; i < CAPS.flower; i++) {
      const s = s0 + R() * T.segment, l = (R() < 0.5 ? -1 : 1) * (4.6 + Math.pow(R(), 1.7) * 8), w = this.biome(s, this.w), size = 1.3 + R() * 0.9;
      if (this.inPiece(s, 3) || noise2(s * 0.12 + 7, l * 0.12) < -0.2 || R() > w[FOREST] + w[AUTUMN] * 0.4 + w[SAKURA] + w[TROPIC] * 0.7) continue;
      const k = noise2(s * 0.05 + 31, l * 0.05);
      deco('flower', s, l, -0.02, size, size, size, R() * 6.28, false, w[TROPIC] > 0.5 ? (k < 0 ? this.tint('#ff5a4a', '#ff8a3c') : this.tint('#ff7ab8', '#ffd23c')) : k < -0.15 ? this.tint('#ffe9f2', '#ffffff') : k < 0.2 ? this.tint('#ffcf3d', '#ffb02e') : this.tint('#b58cff', '#e07bd0'));
    }
    for (let i = 0; i < CAPS.pebble; i++) {
      const s = s0 + R() * T.segment, l = (R() < 0.5 ? -1 : 1) * (3.3 + Math.pow(R(), 1.5) * 5), size = 0.025 + Math.pow(R(), 3) * 0.13, b = this.biomeAt(s);
      if (this.inPiece(s, 4)) continue;
      deco('pebble', s, l, 0, size * 1.3, size * 0.75, size, R() * 6.28, false, this.rockTint(b).lerp(BIOMES[b].road, 0.45).multiplyScalar(1.35));
    }
  }

  /** Pack live instances into GPU buffers, splitting near and far detail. */
  private flush() {
    for (const n of NAMES) {
      const far = this.far[n], lod = far || SMALL.has(n);
      this.pack(this.inst[n], n, lod ? 1 : 0);
      if (far) this.pack(far, n, 2);
    }
    this.inst.shadowDecal.visible = !this.realShadows;
  }

  private pack(im: THREE.InstancedMesh, n: ModelName, mode: number) {
    const ma = im.instanceMatrix.array as Float32Array, ca = im.instanceColor!.array as Float32Array;
    let o = 0;
    for (const g of this.segs) {
      const near = g.index >= this.current && g.index <= this.current + 1;
      if (mode && near !== (mode === 1)) continue;
      // Small plants are placed in random order, so any part of the list covers the ground evenly.
      const c = SMALL.has(n) ? Math.ceil(g.counts[n] * this.small) : g.counts[n];
      ma.set(c * 16 === g.matrices[n].length ? g.matrices[n] : g.matrices[n].subarray(0, c * 16), o * 16);
      ca.set(g.colors[n].subarray(0, c * 3), o * 3);
      o += c;
    }
    im.count = o;
    im.visible = o > 0;
    // Only the live part of the buffers travels to the GPU.
    for (const [a, k] of [[im.instanceMatrix, 16], [im.instanceColor!, 3]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, o * k);
      a.needsUpdate = o > 0;
    }
  }

  setDetail(shadows: boolean, small: number) { this.realShadows = shadows; this.small = small; this.flush(); }
}

type Rest = [lift: number, sx: number, sy: number, sz: number, yaw: number, aligned: boolean, tint?: THREE.Color, ground?: boolean];
const WHITE = new THREE.Color(1, 1, 1);
const INK = new THREE.Color('#2a1a3a');
const UP = new THREE.Vector3(0, 1, 0);
const QY = new THREE.Quaternion();
