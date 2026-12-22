import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2, lerp, noise2, smooth } from './rng';
import { ATLAS, CELLS, type Cell } from './textures';

const tmp = new THREE.Color();
type Geo = THREE.BufferGeometry;

/** Bake colour and atlas UVs; `smooth` keeps rounded normals. */
export function paint(src: Geo, color: string, vary = 0.08, smooth = false, cell: Cell = 'white', tileU = 1): Geo {
  const g = src.index ? src.toNonIndexed() : src;
  if (!smooth) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3), uv = new Float32Array(n * 2), old = g.attributes.uv, [x, y, w, h] = CELLS[cell];
  const base = new THREE.Color(color);
  for (let i = 0; i < n; i += 3) {
    tmp.copy(base).multiplyScalar(1 + (hash2(i, n) - 0.5) * 2 * vary);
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

/** One even colour on a shape with ready normals; keeps shared vertices, so the GPU has far less to do than after paint(). */
export function coat(g: Geo, color: string): Geo {
  const n = g.attributes.position.count, c = new Float32Array(n * 3), uv = new Float32Array(n * 2), [x, y, w, h] = CELLS.white;
  tmp.set(color);
  for (let i = 0; i < n; i++) { tmp.toArray(c, i * 3); uv[i * 2] = (x + w / 2) / ATLAS; uv[i * 2 + 1] = 1 - (y + h / 2) / ATLAS; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Join shapes; when some of them share vertices, the others get a plain index. */
export const merge = (parts: Geo[]) => {
  if (parts.some((g) => g.index)) for (const g of parts) if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  return mergeGeometries(parts, false)!;
};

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

/** Turn green foliage of a painted part into blossom. */
function bloom(g: Geo, r: number, gr: number, b: number) {
  const c = g.attributes.color.array as Float32Array;
  for (let i = 0; i < c.length; i += 3) { c[i] *= r; c[i + 1] *= gr; c[i + 2] *= b; }
  return g;
}
/** Cherry tree: a dark crooked trunk under a wide pink crown. */
function sakura() {
  const parts: Geo[] = [];
  for (let i = 0; i < 44; i++) {
    const a = i * 2.4, k = i / 43, r = (0.5 + Math.sqrt(hash2(i, 3)) * 2) * Math.sin(0.5 + k * 2.2), s = 1.55 - k * 0.4;
    const c = new THREE.PlaneGeometry(s, s).rotateX((hash2(i, 5) - 0.5) * 1.8).rotateY(hash2(i, 6) * 6.3).translate(Math.cos(a) * r, 2.5 + k * 2.1 + hash2(i, 9) * 0.4, Math.sin(a) * r);
    parts.push(paint(c, i % 3 ? '#ffffff' : '#d9c6cc', 0.12, true, 'leaves'));
  }
  const limb = (r: number, h: number, rz: number, ry: number, y: number) =>
    paint(sculpt(new THREE.CylinderGeometry(r * 0.4, r, h, 7, 4).translate(0, h / 2, 0), r * 0.4, 1.5, h).rotateZ(rz).rotateY(ry).translate(0, y, 0), '#5a4038', 0.05, true);
  return merge([limb(0.26, 2.4, 0.12, 0, -0.2), limb(0.15, 2.2, -0.75, 0.4, 1.6), limb(0.14, 2.1, 0.7, 1.3, 1.7), limb(0.12, 1.9, -0.6, 3.1, 1.9), bloom(roundNormals(merge(parts), 3.4), 1.75, 0.86, 2.5)].map((g) => (g.index ? g.toNonIndexed() : g)));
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

// ---- waterfall ------------------------------------------------------------
// Local space: the curtain falls at z = 0, the rider comes from +Z, the cave runs to -Z.

const HALF = 36, DEEP = -32;
/** Skyline of the massif: a river notch between two shoulders, lower towards the hills. */
const crest = (x: number) => {
  const a = Math.abs(x);
  return 16.4 + smooth(4.6, 10.5, a) * 3.6 - smooth(15, HALF, a) * 9 + (noise2(x * 0.21, 7) * 1.2 + noise2(x * 0.6, 3) * 0.45) * smooth(4, 10, a);
};
/** Front face: ledges on the flanks, an overhanging brow above the cave. */
const face = (x: number, y: number) => {
  const a = Math.abs(x), n = noise2(x * 0.16 + 5, y * 0.13), k = y / 4.6 + n * 0.55 + (x > 0 ? 0.35 : 0), step = Math.floor(k) + smooth(0.62, 1, k - Math.floor(k));
  const flank = -0.6 - step * 1.25 - Math.max(0, a - 15) ** 2 * 0.022, brow = -1.9 + smooth(7, 15.5, y) * 1.3;
  return lerp(brow, flank, smooth(6.2, 10, a)) + n * 0.7 + noise2(x * 0.7, y * 0.5 + 9) * 0.35;
};

/** Rock massif around the cave mouth. */
export function massif() {
  const rim: [number, number][] = [], U = 104, J = 17, pos: number[] = [], index: number[] = [];
  for (let i = 0; i <= U; i++) {
    const d = (i / U) * (2 * HALF + 32) - 16, x = Math.max(-HALF, Math.min(HALF, HALF - d)), side = d < 0 ? d + 16 : d > 2 * HALF ? 2 * HALF + 16 - d : 16;
    rim.push([x, lerp(-5, crest(x), side / 16)]);
  }
  const row = (at: (x: number, y: number, i: number) => [number, number, number]) => { rim.forEach(([x, y], i) => pos.push(...at(x, y, i))); };
  const arch = (x: number, y: number, i: number, t: number): [number, number] => {
    const a = Math.atan2(y - 1, x), r = 6.15 * (1 + noise2(i * 0.35, 11) * 0.06);
    return [lerp(Math.cos(a) * r, x, t), lerp(Math.sin(a) * r, y, t)];
  };
  // Sleeve of the cave mouth, front face, top with the river bed, back face.
  row((x, y, i) => [...arch(x, y, i, 0), -4.2]);
  for (let j = 0; j <= J; j++) row((x, y, i) => { const [u, v] = arch(x, y, i, (j / J) ** 1.25); return [u, v, face(u, v)]; });
  for (let j = 1; j <= 7; j++) row((x, y) => { const z = lerp(face(x, y), DEEP, j / 7); return [x, y + (y > 0 ? noise2(x * 0.18, z * 0.2) * 1.3 * smooth(4.5, 8, Math.abs(x)) : 0), z]; });
  for (let j = 7; j >= 0; j--) row((x, y, i) => { const [u, v] = arch(x, y, i, j / 8); return [u * (j ? 1 : 1.02), v, DEEP + noise2(u * 0.3, v * 0.3) * 0.8]; });
  const W = U + 1, rows = pos.length / 3 / W;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < U; i++) { const a = j * W + i, b = a + W; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Wet dark stone by the water, moss on the ledges and the top.
  const n = g.attributes.normal, c = new Float32Array(pos.length), stone = new THREE.Color('#d2bda6'), soak = new THREE.Color('#74706f'), moss = new THREE.Color('#7f9c45');
  for (let i = 0; i < n.count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], a = Math.abs(x), k = noise2(x * 0.3, y * 0.4);
    tmp.copy(stone).multiplyScalar(0.95 + k * 0.25).lerp(soak, Math.max(1 - smooth(5, 9, a), (1 - smooth(1.5, 4, Math.abs(a - 13))) * 0.8, 1 - smooth(0, 3, y)) * 0.8);
    tmp.lerp(moss, smooth(0.35, 0.7, n.getY(i) + k * 0.25) * smooth(1, 3, y) * 0.9).toArray(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** All water of the fall in one mesh. aW: kind (0 fall, 1 pool, 2 spray, 3 rainbow) and three numbers for the shader. */
export function waterfall() {
  const pos: number[] = [], uv: number[] = [], kind: number[] = [], index: number[] = [];
  const grid = (nu: number, nv: number, at: (u: number, v: number) => { p: number[]; t: number[]; k: number[] }) => {
    const o = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = at(i / nu, j / nv); pos.push(...q.p); uv.push(...q.t); kind.push(...q.k); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, b = a + nu + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  // Pools beside the road and the wash across it.
  for (const s of [-1, 1]) grid(2, 2, (u, v) => { const x = s * (4.7 + u * 17), z = -4 + v * 18; return { p: [x, -0.42, z], t: [x, z], k: [1, 0, 0, 0] }; });
  grid(10, 6, (u, v) => { const x = -6.5 + u * 13, z = -2.5 + v * 6; return { p: [x, 0.06, z], t: [x, z], k: [1, 1, 0, 0] }; });
  /** A stream along a path of [y, z, metres fallen]; it widens on the way down. */
  const stream = (x0: number, w0: number, w1: number, path: [number, number, number][], layer: number) => grid(Math.ceil(w1 * 1.5), path.length - 1, (u, v) => {
    const [y, z, d] = path[Math.round(v * (path.length - 1))], w = lerp(w0, w1, smooth(0, 14, d));
    return { p: [x0 + (u - 0.5) * w, y + noise2(u * 5 + x0, layer * 3) * 0.32 * (1 - smooth(0, 5, d)), z + Math.sin(u * 9 + layer * 2) * 0.16 * Math.min(1, Math.max(0, d) / 4)], t: [u * w1, d], k: [0, u, w1, layer] };
  });
  // Two layers of the main curtain: over the brow in a smooth bend, then straight down.
  for (const layer of [0, 1]) {
    const path: [number, number, number][] = [[16.9, -13, -9], [16.75, -6, -4], [16.6, -2, -1.2]];
    for (let i = 0; i <= 26; i++) { const d = (i / 26) ** 1.5 * 16.6; path.push([16.6 - d, -0.9 + Math.min(1, Math.sqrt(d / 5)) * (0.75 + layer * 0.55), d]); }
    stream(0, 9.6 - layer * 1.6, 11.8 - layer * 1.4, path, layer);
  }
  // Cascades hop down the ledges into the pools.
  for (const [x, w] of [[-12.6, 3.6], [13.2, 2.7], [-18.2, 1.5], [18.6, 1.1]]) {
    const top = crest(x) + 0.12, path: [number, number, number][] = [[top + 0.1, face(x, top) - 3, -3]];
    let z = -1e3;
    for (let i = 0; i <= 44; i++) { const y = lerp(top, -0.45, i / 44); z = Math.max(z, face(x, y) + 0.4, face(x - w * 0.4, y) + 0.15, face(x + w * 0.4, y) + 0.15); path.push([y, z, top - y]); }
    // Round the hops, but never cut into the rock.
    const zs = path.map((p) => p[1]);
    path.forEach((p, i) => { if (i > 1) p[1] = Math.max(p[1], (zs[Math.min(i + 1, 45)] + zs[Math.min(i + 2, 45)] + zs[Math.min(i + 3, 45)]) / 3); });
    stream(x, w * 0.8, w * 1.15, path, 2);
  }
  // Spray: billboards opened up in the shader.
  for (let i = 0; i < 40; i++) {
    const cascade = i % 4 === 3, x = cascade ? (i % 8 === 3 ? -12.6 : 13.2) + (hash2(i, 2) - 0.5) * 4 : (hash2(i, 5) - 0.5) * 15, z = (cascade ? 1 : 0.4) + hash2(i, 9) * 3;
    grid(1, 1, (u, v) => ({ p: [x, 0.3, z], t: [u * 2 - 1, v * 2 - 1], k: [2, hash2(i, 13), 1.5 + hash2(i, 17) * 1.8, 0] }));
  }
  grid(48, 1, (u, v) => { const a = 0.12 + u * (Math.PI - 0.24), r = 9.2 + v * 1.5; return { p: [Math.cos(a) * r, Math.sin(a) * r - 1.2, 5], t: [u, v], k: [3, 0, 0, 0] }; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(kind, 4));
  g.setIndex(index);
  return g;
}

/** A leaning palm with drooping leaves. */
function palm(seg = 6, cut = 3, rows = 4) {
  const parts: Geo[] = [], top = new THREE.Vector3(), curve = new THREE.CatmullRomCurve3([[0, -0.3, 0], [0.2, 1.8, 0], [0.75, 3.8, 0], [1.6, 5.7, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const stem = new THREE.TubeGeometry(curve, seg * 2, 1, seg), p = stem.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / (seg + 1)) / (seg * 2), r = lerp(0.2, 0.11, t) * (1 + (Math.floor(i / (seg + 1)) % 2) * 0.16);
    curve.getPointAt(t, top);
    p.setXYZ(i, top.x + (p.getX(i) - top.x) * r, top.y + (p.getY(i) - top.y) * r, top.z + (p.getZ(i) - top.z) * r);
  }
  stem.computeVertexNormals();
  parts.push(paint(stem, '#9a7a58', 0.05, true));
  curve.getPointAt(1, top);
  for (let i = 0; i < 11; i++) {
    // A folded leaf: high along the middle, pointed at both ends, torn at the rim.
    const L = 2.5 + hash2(i, 4) * 0.7, leaf = new THREE.PlaneGeometry(1, 1, cut * 2, rows), q = leaf.attributes.position, up = 0.75 - (i % 3) * 0.42;
    for (let k = 0; k < q.count; k++) {
      const t = q.getX(k) + 0.5, u = q.getY(k) * 2, w = Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)) ** 0.7 * 0.42 * (Math.abs(u) > 0.9 ? 0.72 + 0.28 * Math.cos(k * 2.1) : 1);
      q.setXYZ(k, t * L * (1 - t * 0.16), up * t * 1.6 - t * t * (1.9 + up * 0.6) - Math.abs(u) * w * 0.55, u * w);
    }
    leaf.computeVertexNormals();
    parts.push(paint(leaf.rotateY(i * 2.4).translate(top.x, top.y, 0), i % 3 ? '#5f9440' : '#7cab4a', 0.12, true));
  }
  if (rows > 2) for (let i = 0; i < 4; i++) parts.push(paint(new THREE.SphereGeometry(0.14, 7, 5).translate(top.x + Math.cos(i * 1.7) * 0.18, top.y - 0.16, Math.sin(i * 1.7) * 0.18), '#6b4a2c', 0.05, true));
  return merge(parts);
}

/** Cottage 5 by 4.4 m, its door towards +Z; the walls take the instance tint. */
function hut() {
  const parts: Geo[] = [block(5, 3, 4.4, 0, 1.1, 0, '#efe2cc', 0.03), block(5.2, 0.5, 4.6, 0, -0.1, 0, '#8d8174')];
  const gable = new THREE.Shape();
  gable.moveTo(-2.2, 0).lineTo(2.2, 0).lineTo(0, 1.9).closePath();
  parts.push(paint(new THREE.ExtrudeGeometry(gable, { depth: 4.9, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-2.45, 2.6, 0), '#e2d2b8', 0.03));
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) parts.push(paint(new THREE.BoxGeometry(5.9, 0.12, 0.6).rotateX(s * 0.72).translate(0, 4.62 - i * 0.375, s * (0.2 + i * 0.43)), i % 2 ? '#a5432e' : '#b8523a', 0.1));
  for (const x of [-2.5, -0.85, 0.85, 2.5]) parts.push(block(0.16, 3, 0.08, x, 1.1, 2.22, '#6b452c'));
  parts.push(block(5, 0.16, 0.08, 0, 2.5, 2.23, '#6b452c'), block(1.1, 2, 0.1, 0, 0.85, 2.24, '#4f7f86'), block(0.09, 0.09, 0.1, 0.38, 0.9, 2.31, '#e8c060'));
  for (const x of [-1.68, 1.68]) {
    parts.push(block(0.96, 0.96, 0.07, x, 1.45, 2.23, '#6b452c'), block(0.8, 0.8, 0.08, x, 1.45, 2.25, 'rgb(255,214,130)', 0), block(0.06, 0.8, 0.1, x, 1.45, 2.26, '#6b452c'), block(0.8, 0.06, 0.1, x, 1.45, 2.26, '#6b452c'), block(1.1, 0.22, 0.3, x, 0.85, 2.38, '#7b563b'));
    (parts[parts.length - 4].attributes.color.array as Float32Array).forEach((_, i, a) => { a[i] *= 2; });
    for (let i = 0; i < 6; i++) parts.push(paint(new THREE.SphereGeometry(0.1, 6, 5).translate(x - 0.42 + i * 0.17, 1.02 + (i % 2) * 0.05, 2.42), ['#e8556a', '#ffd04a', '#f4f0e6'][i % 3], 0.05, true));
  }
  parts.push(block(0.6, 1.5, 0.6, 1.5, 4.5, -0.9, '#9a8878'), block(1.6, 0.16, 0.7, 0, -0.02, 2.6, '#8d8174'));
  return merge(parts);
}

/** Red arch over the road with a string of glowing lanterns. */
function lantern() {
  const parts: Geo[] = [], red = '#b8361f';
  for (const s of [-1, 1]) parts.push(paint(new THREE.CylinderGeometry(0.13, 0.17, 5.4, 12).rotateZ(s * 0.035).translate(s * 5.15, 2.3, 0), red, 0.03, true), block(0.5, 0.45, 0.5, s * 5.2, 0, 0, '#4a4348'), block(0.5, 0.16, 0.34, s * 5.06, 4.05, 0, '#3a2a2c'));
  const beam = new THREE.BoxGeometry(12.6, 0.3, 0.42, 16, 1, 1), p = beam.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (p.getX(i) / 6.3) ** 4 * 0.55);
  parts.push(paint(beam.translate(0, 5.05, 0), '#3a2a2c', 0.03), block(10.4, 0.22, 0.24, 0, 4.35, 0, red, 0.03));
  for (let i = -3; i <= 3; i++) {
    const x = i * 1.35, y = 3.72 - (i % 2 ? 0.28 : 0), lamp = paint(new THREE.SphereGeometry(0.24, 14, 10).scale(1, 1.15, 1).translate(x, y, 0), i % 2 ? '#ff7a34' : '#ffb84a', 0, true);
    (lamp.attributes.color.array as Float32Array).forEach((_, k, a) => { a[k] *= 2.6; });
    parts.push(lamp, block(0.02, 4.25 - y, 0.02, x, (4.25 + y) / 2, 0, '#3a2a2c'), block(0.2, 0.07, 0.2, x, y + 0.28, 0, '#3a2a2c'), block(0.2, 0.07, 0.2, x, y - 0.28, 0, '#3a2a2c'), block(0.05, 0.26, 0.05, x, y - 0.44, 0, '#d8a03a'));
  }
  return merge(parts);
}

/** Round bale lying across the road, 1 m in radius, takes the instance tint. */
function bale() {
  const parts: Geo[] = [paint(sculpt(new THREE.CylinderGeometry(1, 1, 1.5, 26, 5).rotateZ(Math.PI / 2), 0.05, 3).translate(0, 0.92, 0), '#ffffff', 0, true)];
  for (const x of [-0.42, 0, 0.42]) parts.push(paint(new THREE.TorusGeometry(1.03, 0.022, 4, 22).rotateY(Math.PI / 2).translate(x, 0.92, 0), '#b8a888', 0, true));
  for (const s of [-1, 1]) for (let i = 1; i < 4; i++) parts.push(paint(new THREE.TorusGeometry(i * 0.25, 0.03, 3, 14).rotateY(Math.PI / 2).translate(s * 0.77, 0.92, 0), '#c9b48c', 0.1, true));
  return merge(parts);
}

/** Tower of a windmill; the sails are a separate mesh at SAILS. */
export const SAILS = { y: 9.4, z: 2.15 };
function windmill() {
  const parts: Geo[] = [paint(new THREE.CylinderGeometry(1.6, 2.7, 9, 12, 5).translate(0, 4, 0), '#ece0cc', 0.03, true), paint(new THREE.CylinderGeometry(2.75, 3, 1.2, 12).translate(0, 0, 0), '#8d8174', 0.06),
    paint(new THREE.ConeGeometry(2.05, 2.3, 12).translate(0, 9.6, 0), '#a5432e', 0.06), paint(new THREE.CylinderGeometry(2.6, 2.6, 0.12, 12).translate(0, 3.2, 0), '#6b452c', 0.05), block(1.2, 2.2, 0.2, 0, 1.4, 2.42, '#4f7f86'), paint(new THREE.CylinderGeometry(0.17, 0.17, 1.6, 8).rotateX(Math.PI / 2).translate(0, SAILS.y, 1.4), '#4a3324', 0.03, true)];
  for (const y of [4.6, 6.6]) { const w = block(0.7, 0.9, 0.15, 0, y, 2.35 - (y - 4) * 0.12, 'rgb(255,214,130)', 0); (w.attributes.color.array as Float32Array).forEach((_, i, a) => { a[i] *= 1.8; }); parts.push(w); }
  return merge(parts);
}
export function sails() {
  const parts: Geo[] = [paint(new THREE.SphereGeometry(0.34, 10, 8), '#4a3324', 0, true)];
  for (let i = 0; i < 4; i++) {
    const arm: Geo[] = [block(0.14, 5.6, 0.12, 0, 2.8, 0, '#6b452c'), block(1.25, 4.1, 0.03, 0.68, 3.4, 0.02, '#f2e6cc', 0.02)];
    for (let k = 0; k < 6; k++) arm.push(block(1.3, 0.06, 0.08, 0.68, 1.4 + k * 0.8, 0.04, '#7b563b'));
    parts.push(...arm.map((g) => g.rotateZ((i * Math.PI) / 2)));
  }
  return merge(parts);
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
  birch, sakura,
  rock: () => rock(3),
  grass: () => cards('grass', 0.85, 0.62, 3), flower, pebble: () => rock(1),
  bush: () => cards('bush', 1.7, 1.15, 3),
  pillar: () => pillar(), basalt: () => basalt(), cactus: () => cactus(), deadTree: () => deadTree(), palm: () => palm(), hut, lantern, bale, windmill, log, ramp, pole, gate, tunnel, rail, crate, sign, shadowDecal,
};
export type ModelName = keyof typeof MODELS;

/** Cheap stand-ins beyond ~100 m. */
export const FAR: Partial<Record<ModelName, () => Geo>> = {
  spruce: () => cards('spruceTree', 3.4, 7, 2),
  snowSpruce: () => cards('snowTree', 3.4, 7, 2),
  birch: () => cards('birchTree', 3.6, 7, 2),
  sakura: () => bloom(cards('birchTree', 5.4, 5.4, 2), 1.75, 0.86, 2.5),
  rock: () => rock(1),
  pillar: () => pillar(8),
  cactus: () => cactus(1, 6),
  deadTree: () => deadTree(4, 1),
  basalt: () => basalt(6),
  palm: () => palm(4, 2, 2),
  bale: () => paint(new THREE.CylinderGeometry(1, 1, 1.5, 14).rotateZ(Math.PI / 2).translate(0, 0.92, 0), '#ffffff', 0.04, true),
};
export { deer };
