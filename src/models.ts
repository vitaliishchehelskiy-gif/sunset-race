import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2, noise2 } from './rng';
import { ATLAS, CELLS, type Cell } from './textures';

const tmp = new THREE.Color();
type Geo = THREE.BufferGeometry;

/** Bake colour and atlas UVs; `smooth` keeps rounded normals. */
export function paint(src: Geo, color: string, vary = 0.08, smooth = false, cell: Cell = 'white', tileU = 1): Geo {
  const g = src.index ? src.toNonIndexed() : src;
  if (!smooth) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3), uv = new Float32Array(n * 2), old = g.attributes.uv, [x, y, w, h] = CELLS[cell];
  for (let i = 0; i < n; i += 3) {
    tmp.set(color).multiplyScalar(1 + (hash2(i, n) - 0.5) * 2 * vary);
    for (let k = 0; k < 3; k++) {
      const j = i + k;
      tmp.toArray(c, j * 3);
      const u = old && cell !== 'white' ? old.getX(j) * tileU : 0.5, v = old && cell !== 'white' ? old.getY(j) : 0.5;
      uv[j * 2] = (x + 2 + u * (w - 4)) / ATLAS;
      uv[j * 2 + 1] = 1 - (y + 2 + (1 - v) * (h - 4)) / ATLAS;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export const merge = (parts: Geo[]) => mergeGeometries(parts, false)!;

const n3 = (x: number, y: number, z: number) => (noise2(x + 31, y) + noise2(y + 57, z) + noise2(z + 83, x)) / 1.8;

/** Push vertices along a noise field, then rebuild smooth normals. */
export function sculpt(src: Geo, amount: number, freq: number, seed = 0): Geo {
  for (const a of ['uv', 'normal']) if (src.attributes[a]) src.deleteAttribute(a);
  const g = mergeVertices(src, 1e-3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * freq + seed, y = p.getY(i) * freq + seed, z = p.getZ(i) * freq;
    p.setXYZ(i,
      p.getX(i) + (n3(x, y, z) + n3(x * 2.3, y * 2.3, z * 2.3) * 0.45) * amount,
      p.getY(i) + (n3(y + 9, z, x) + n3(y * 2.3, z * 2.3, x * 2.3) * 0.45) * amount,
      p.getZ(i) + (n3(z, x + 9, y) + n3(z * 2.3, x * 2.3, y * 2.3) * 0.45) * amount);
  }
  g.computeVertexNormals();
  return g;
}

/** Rounded normals around a trunk, so flat cards shade like a volume. */
function roundNormals(g: Geo, cy: number, up = 0.45) {
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), (p.getY(i) - cy) * 0.35 + up, p.getZ(i)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

const trunk = (r0: number, r1: number, h: number, cell: Cell, seg = 7) =>
  paint(new THREE.CylinderGeometry(r1, r0, h, seg, 1, true).translate(0, h / 2 - 0.2, 0), '#ffffff', 0.04, true, cell);

/** A loose patch of wild flowers; the petals take the instance tint. */
function flower() {
  const parts: Geo[] = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.09 + 0.11 * Math.sqrt(i), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.17 + ((i * 7) % 5) * 0.035;
    parts.push(paint(new THREE.PlaneGeometry(0.008, h).rotateY(a).translate(x, h / 2, z), '#4a5a26', 0, true));
    for (let k = 0; k < 5; k++) parts.push(paint(new THREE.CircleGeometry(0.019, 5).scale(0.75, 1, 1).translate(0, 0.02, 0).rotateZ((k / 5) * Math.PI * 2).rotateX(-0.9).rotateY(a).translate(x, h, z), '#ffffff', 0.08, true));
    parts.push(paint(new THREE.CircleGeometry(0.01, 5).rotateX(-0.9).rotateY(a).translate(x, h + 0.004, z + 0.003), '#8a5a10', 0, true));
  }
  return merge(parts);
}

/** Upright crossed cards showing a whole tree. */
function crossed(cell: Cell, w: number, h: number, n: number, color = '#ffffff') {
  const parts: Geo[] = [];
  for (let i = 0; i < n; i++) parts.push(paint(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY((i / n) * Math.PI), color, 0, true, cell));
  return parts;
}

function conifer(branch: Cell, tree: Cell) {
  const parts = crossed(tree, 3, 6.9, 2, '#b8b8b8');
  const tiers = 11;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), r = 1.95 * Math.pow(1 - k, 0.85) + 0.35, y = 0.85 + k * 5.5, n = k > 0.75 ? 4 : 7;
    for (let i = 0; i < n; i++) {
      const c = new THREE.PlaneGeometry(r, r * 0.82).rotateX(-Math.PI / 2).translate(r / 2, 0, 0);
      c.rotateX((hash2(t, i) - 0.5) * 1.1).rotateZ(-0.42 + k * 0.75 + (hash2(i, t) - 0.5) * 0.2);
      c.rotateY((i / n) * Math.PI * 2 + t * 1.1 + hash2(i, t + 40) * 0.4).translate(0, y, 0);
      const l = 0.72 + k * 0.4;
      parts.push(paint(c, `rgb(${l * 230 | 0},${l * 230 | 0},${l * 230 | 0})`, 0.12, true, branch));
    }
  }
  const g = roundNormals(merge(parts), 2.6);
  return merge([trunk(0.2, 0.05, 5.6, 'bark'), g]);
}

function birch() {
  const parts: Geo[] = [];
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4, k = i / 33, y = 2.1 + k * 3.9, r = Math.sin(0.35 + k * 2.6) * 1.25 * (0.45 + hash2(i, 3) * 0.6), s = 1.35 - k * 0.45;
    const c = new THREE.PlaneGeometry(s, s).rotateX((hash2(i, 5) - 0.5) * 1.6).rotateY(hash2(i, 6) * 6.3).translate(Math.cos(a) * r, y, Math.sin(a) * r);
    parts.push(paint(c, i % 3 ? '#ffffff' : '#c9b9a6', 0.14, true, 'leaves'));
  }
  const g = roundNormals(merge(parts), 4);
  const limbs = [0.5, 2.6, 4.4].map((a, i) =>
    paint(new THREE.CylinderGeometry(0.02, 0.05, 1.7, 5, 1, true).translate(0, 0.85, 0).rotateZ(-0.7).rotateY(a).translate(0, 2 + i * 0.7, 0), '#cfc8bc', 0.05, true, 'birch'));
  return merge([trunk(0.16, 0.04, 5.2, 'birch'), ...limbs, g]);
}

const cards = (cell: Cell, w: number, h: number, n: number) => roundNormals(merge(crossed(cell, w, h, n)), 0, 1.4);

const rock = (detail: number) => paint(sculpt(new THREE.IcosahedronGeometry(1, detail), 0.3, 1.15, 4).scale(1, 0.84, 1), '#ffffff', 0, true);

function pillar(n = 14) {
  const g = new THREE.CylinderGeometry(1.15, 2.1, 11, n, n, false), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), k = 1 + 0.2 * noise2(y * 0.9, 3) + 0.1 * Math.sign(Math.sin(y * 2.3));
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  return paint(sculpt(g.translate(0, 5, 0), 0.38, 0.55, 2), '#c96a42', 0.03, true);
}

/** Basalt columns for the volcanic biome. */
function basalt(n = 9) {
  const parts: Geo[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, r = Math.sqrt(i) * 0.62, h = 5.2 - r * 1.5 + hash2(i, 8) * 1.6;
    parts.push(paint(new THREE.CylinderGeometry(0.58, 0.62, h, 6).translate(Math.cos(a) * r, h / 2 - 0.6, Math.sin(a) * r), '#5a5560', 0.1));
  }
  return merge(parts);
}

function cactus(cap = 3, seg = 14) {
  const rib = (r: number, h: number, x: number, y: number, rz = 0) => {
    const g = new THREE.CapsuleGeometry(r, h, cap, seg), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.1 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 7);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return paint(g.rotateZ(rz).translate(x, y, 0), '#5d7c46', 0.05, true);
  };
  return merge([rib(0.25, 2.7, 0, 1.4), rib(0.15, 0.5, 0.42, 1.3, 1.57), rib(0.15, 0.9, 0.74, 1.78), rib(0.14, 0.4, -0.38, 1.75, 1.57), rib(0.14, 0.6, -0.64, 2.05)]);
}

function deadTree(seg = 7, rows = 4) {
  const limb = (r: number, h: number, rz: number, ry: number, y: number) =>
    paint(sculpt(new THREE.CylinderGeometry(r * 0.35, r, h, seg, rows).translate(0, h / 2, 0), r * 0.35, 1.7, h).rotateZ(rz).rotateY(ry).translate(0, y, 0), '#7d6654', 0.05, true);
  return merge([limb(0.34, 3.1, 0.06, 0, -0.2), limb(0.14, 1.5, -0.9, 0, 1.5), limb(0.12, 1.3, 0.85, 1, 1.9), limb(0.09, 1.1, -0.6, 2.6, 2.3), limb(0.08, 0.8, 0.7, 4, 2.5)]);
}

/** Log along X, unit length, scaled per instance. */
function log() {
  return merge([
    paint(sculpt(new THREE.CylinderGeometry(0.36, 0.39, 1, 14, 6, true).rotateZ(Math.PI / 2), 0.035, 3).translate(0, 0.34, 0), '#7f5a3e', 0.04, true),
    paint(new THREE.CircleGeometry(0.375, 14).rotateY(Math.PI / 2).translate(0.5, 0.34, 0), '#d8ae7c', 0.02),
    paint(new THREE.CircleGeometry(0.375, 14).rotateY(-Math.PI / 2).translate(-0.5, 0.34, 0), '#d8ae7c', 0.02),
  ]);
}

export const rampProfile = (t: number) => Math.pow(t, 1.6);
const block = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, v = 0.08) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c, v);

/** Ramp of unit width/height/length: starts at z=0 and rises towards -z. */
function ramp() {
  const parts: Geo[] = [], N = 12;
  for (let i = 0; i < N; i++) {
    const a = i / N, b = (i + 0.95) / N, ya = rampProfile(a) + 0.02, yb = rampProfile(b) + 0.02;
    const g = new THREE.BufferGeometry();
    const quad = (p: number[][]) => [...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]];
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      ...quad([[-0.5, ya, -a], [0.5, ya, -a], [0.5, yb, -b], [-0.5, yb, -b]]),
      ...quad([[-0.5, -0.3, -b], [-0.5, -0.3, -a], [-0.5, ya, -a], [-0.5, yb, -b]]),
      ...quad([[0.5, -0.3, -a], [0.5, -0.3, -b], [0.5, yb, -b], [0.5, ya, -a]]),
    ], 3));
    parts.push(paint(g, i >= N - 2 ? '#e0452c' : i % 2 ? '#b98a58' : '#a5774a', 0.03));
  }
  parts.push(paint(new THREE.PlaneGeometry(1, 1.3).rotateY(Math.PI).translate(0, 0.35, -0.99), '#6d4b30'));
  return merge(parts);
}

function pole() {
  const flag = new THREE.PlaneGeometry(0.62, 0.42, 5, 1).translate(0.31, 1.42, 0), p = flag.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setY(i, 1.42 + (p.getY(i) - 1.42) * (1 - x * 0.9));
    p.setZ(i, Math.sin(x * 9) * 0.05);
  }
  flag.computeVertexNormals();
  return merge([
    paint(new THREE.CylinderGeometry(0.022, 0.03, 1.75, 7, 1, true).translate(0, 0.8, 0), '#e9ddc8', 0.02, true),
    paint(flag, '#e8452e', 0.03, true),
  ]);
}

function gate() {
  const parts: Geo[] = [];
  for (const s of [-1, 1]) parts.push(
    paint(sculpt(new THREE.CylinderGeometry(0.17, 0.24, 6.4, 9, 5), 0.05, 1).translate(s * 5.2, 2.7, 0), '#7b563b', 0.03, true),
    paint(sculpt(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 7, 2), 0.03, 1).rotateZ(s * 0.8).translate(s * 4.4, 5, 0), '#7b563b', 0.03, true));
  parts.push(paint(sculpt(new THREE.CylinderGeometry(0.17, 0.17, 12, 9, 8).rotateZ(Math.PI / 2), 0.05, 1).translate(0, 5.6, 0), '#7b563b', 0.03, true));
  const cloth = new THREE.PlaneGeometry(7.6, 1.05, 22, 2), p = cloth.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 1.7) * 0.07 * (0.6 - p.getY(i)));
  cloth.computeVertexNormals();
  parts.push(paint(cloth.translate(0, 4.95, 0.03), '#e4502f', 0, true));
  parts.push(paint(new THREE.CircleGeometry(0.36, 24).translate(0, 4.95, 0.16), '#ffe2ad', 0, true));
  for (let i = -3; i <= 3; i++) if (i) parts.push(block(0.09, 0.62, 0.02, i * 0.95, 4.95, 0.15, '#ffe2ad', 0));
  return merge(parts);
}

/** Rocky vault piece, 13 m long, open along Z. */
function tunnel() {
  const loop = [[6.3, 0], [6.1, -4.4], [6.5, -8.8], [6.3, -13.2], [9.6, -12.8], [10.6, -6.6], [9.6, 0.2], [6.3, 0]], A = 20, pos: number[] = [];
  const at = (i: number, j: number) => {
    const a = (i / A) * (Math.PI + 0.5) - 0.25, [r, z] = loop[j], k = r * (1 + 0.09 * noise2(i * 0.9, j * 1.7 + 5));
    return [Math.cos(a) * k, Math.sin(a) * k * 1.02, z + noise2(i * 0.7, j + 20) * 0.5];
  };
  for (let j = 0; j < loop.length - 1; j++) for (let i = 0; i < A; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return paint(g, '#ffffff', 0.05);
}

/** Five metres of handrail along -Z. */
function rail() {
  const parts: Geo[] = [];
  for (let i = 0; i < 2; i++) parts.push(block(0.13, 1.35, 0.13, 0, 0.5, -i * 2.5 - 0.1, '#6f4e35'));
  parts.push(block(0.08, 0.12, 5.05, 0, 1.05, -2.5, '#8a6444'), block(0.06, 0.1, 5.05, 0, 0.55, -2.5, '#8a6444'));
  return merge(parts);
}

function crate() {
  const parts = [block(0.96, 0.96, 0.96, 0, 0.5, 0, '#a37a4c')];
  for (const z of [-0.49, 0.49]) for (const o of [0.06, 0.94]) {
    parts.push(block(1.02, 0.12, 0.05, 0, o, z, '#7c5836'), block(0.12, 1, 0.05, o - 0.5, 0.5, z, '#7c5836'));
  }
  return merge(parts);
}

/** Deer galloping towards +X. */
function deer() {
  const ball = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: string, rz = 0) =>
    paint(new THREE.SphereGeometry(1, 12, 9).scale(sx, sy, sz).rotateZ(rz).translate(x, y, z), c, 0.02, true);
  const bone = (x: number, y: number, z: number, x2: number, y2: number, z2: number, r: number, c: string) => {
    const a = new THREE.Vector3(x, y, z), b = new THREE.Vector3(x2, y2, z2), d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r * 0.6, r, d.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    return paint(g.translate((x + x2) / 2, (y + y2) / 2, (z + z2) / 2), c, 0.02, true);
  };
  const F = '#9a6a42', D = '#5b4030', parts = [
    ball(0, 1.12, 0, 0.62, 0.27, 0.22, F), ball(0.42, 1.18, 0, 0.27, 0.31, 0.2, F), ball(-0.45, 1.16, 0, 0.27, 0.28, 0.21, F),
    ball(-0.7, 1.26, 0, 0.09, 0.1, 0.07, '#f2e6d6'), bone(0.55, 1.25, 0, 0.92, 1.78, 0, 0.14, F),
    ball(1.02, 1.84, 0, 0.2, 0.1, 0.09, F, -0.35), ball(1.17, 1.78, 0, 0.07, 0.06, 0.06, D),
  ];
  for (const s of [-1, 1]) {
    parts.push(
      bone(0.45, 1, s * 0.12, 0.82, 0.62, s * 0.12, 0.075, F), bone(0.82, 0.62, s * 0.12, 1.02, 0.2, s * 0.12, 0.04, D),
      bone(-0.5, 1.05, s * 0.13, -0.82, 0.6, s * 0.13, 0.09, F), bone(-0.82, 0.6, s * 0.13, -1.12, 0.22, s * 0.13, 0.045, D),
      ball(0.9, 1.94, s * 0.12, 0.09, 0.035, 0.05, F, 0.5),
      bone(0.94, 1.9, s * 0.05, 0.8, 2.3, s * 0.24, 0.028, '#d8c3a0'), bone(0.8, 2.3, s * 0.24, 0.96, 2.6, s * 0.3, 0.02, '#d8c3a0'), bone(0.84, 2.2, s * 0.2, 1.06, 2.34, s * 0.24, 0.018, '#d8c3a0'));
  }
  return merge(parts);
}

/** Arrow board pointing to +X; the board takes the instance tint. */
function sign() {
  const a = new THREE.Shape();
  a.moveTo(0, -0.24).lineTo(1.1, -0.24).lineTo(1.5, 0).lineTo(1.1, 0.24).lineTo(0, 0.24).closePath();
  const mark = new THREE.Shape();
  mark.moveTo(0.25, -0.06).lineTo(0.85, -0.06).lineTo(0.85, -0.15).lineTo(1.2, 0).lineTo(0.85, 0.15).lineTo(0.85, 0.06).lineTo(0.25, 0.06).closePath();
  const parts = [paint(new THREE.CylinderGeometry(0.05, 0.06, 2.1, 8).translate(0.1, 0.9, 0), '#6a4a34', 0.05, true), paint(new THREE.ExtrudeGeometry(a, { depth: 0.05, bevelEnabled: false }).translate(0, 1.6, -0.025), '#ffffff', 0.03)];
  for (const z of [-0.035, 0.035]) parts.push(paint(new THREE.ShapeGeometry(mark).toNonIndexed().translate(0, 1.6, z), 'rgb(255,255,255)', 0));
  // The mark stays bright on any board colour.
  const c = parts[2].attributes.color, d = parts[3].attributes.color;
  for (const m of [c, d]) (m.array as Float32Array).fill(4);
  return merge(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/** Falling sheet across the arch and the foam it makes on the road; uv.y < 0 marks the foam. */
export function waterfall() {
  const sheet = new THREE.PlaneGeometry(13.4, 11, 24, 10).translate(0, 5.3, 0), p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.cos(p.getX(i) * 0.9) * 0.22 + p.getY(i) * -0.05);
  const foam = new THREE.PlaneGeometry(15, 7, 8, 4).rotateX(-Math.PI / 2).translate(0, 0.07, 0), u = foam.attributes.uv;
  for (let i = 0; i < u.count; i++) u.setY(i, -1 - u.getY(i));
  return mergeGeometries([sheet, foam], false)!;
}

/** Soft long shadow decal used when real shadows are off. */
function shadowDecal() {
  const s = new THREE.Shape();
  s.absellipse(0, 1.2, 1, 2.1, 0, Math.PI * 2, false, 0);
  return paint(new THREE.ShapeGeometry(s, 7).rotateX(Math.PI / 2), '#ffffff', 0);
}

export const MODELS = {
  spruce: () => conifer('spruce', 'spruceTree'),
  snowSpruce: () => conifer('snowSpruce', 'snowTree'),
  birch,
  rock: () => rock(3),
  grass: () => cards('grass', 0.85, 0.62, 3), flower, pebble: () => rock(1),
  bush: () => cards('bush', 1.7, 1.15, 3),
  pillar: () => pillar(), basalt: () => basalt(), cactus: () => cactus(), deadTree: () => deadTree(), log, ramp, pole, gate, tunnel, rail, crate, sign, shadowDecal,
};
export type ModelName = keyof typeof MODELS;

/** Cheap stand-ins beyond ~100 m. */
export const FAR: Partial<Record<ModelName, () => Geo>> = {
  spruce: () => cards('spruceTree', 3.4, 7, 2),
  snowSpruce: () => cards('snowTree', 3.4, 7, 2),
  birch: () => cards('birchTree', 3.6, 7, 2),
  rock: () => rock(1),
  pillar: () => pillar(8),
  cactus: () => cactus(1, 6),
  deadTree: () => deadTree(4, 1),
  basalt: () => basalt(6),
};
export { deer };
