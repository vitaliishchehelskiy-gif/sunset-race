import * as THREE from 'three';
import { coat } from './models';

type Geo = THREE.BufferGeometry;
type P3 = readonly [number, number, number];

// ---- moulded shapes ----------------------------------------------------------

/** Signed distance to a surface: negative inside. Shapes may understate it, never overstate. */
export interface Solid { (x: number, y: number, z: number): number; near?: Near }
/** The same shape without the pieces that cannot matter within `r` of a point; makes moulding many times faster. */
type Near = (x: number, y: number, z: number, r: number) => Solid;
const local = (f: Solid, near: Near): Solid => { f.near = near; return f; };
const close = (f: Solid, x: number, y: number, z: number, r: number): Solid => (f.near ? f.near(x, y, z, r) : f);

/** Round bar with rounded ends; `wide` stretches the section sideways (across the bike), at least 1. */
export const rod = (a: P3, b: P3, ra: number, rb = ra, wide = 1): Solid => {
  const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, n = 1 / (dx * dx + dy * dy + dz * dz || 1);
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az, t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) * n));
    const u = (px - t * dx) / wide, v = py - t * dy, w = pz - t * dz;
    return Math.sqrt(u * u + v * v + w * w) - ra - (rb - ra) * t;
  };
};
/** Turned part with flat ends. */
export const can = (a: P3, b: P3, ra: number, rb = ra): Solid => {
  const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az, h = (px * dx + py * dy + pz * dz) / len, t = Math.min(1, Math.max(0, h / len));
    const side = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - h * h)) - ra - (rb - ra) * t, end = Math.max(-h, h - len);
    return Math.min(Math.max(side, end), 0) + Math.sqrt(Math.max(side, 0) ** 2 + Math.max(end, 0) ** 2);
  };
};
/** Bent tube through points [z, y, radius, x, wide]. */
export const bend = (pts: readonly (readonly [number, number, number, number?, number?])[], steps = 5): Solid => {
  const c = new THREE.CatmullRomCurve3(pts.map(([z, y, , x = 0]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
  // The radius follows a spline as well, so nothing looks like a chain of cones.
  const w = new THREE.SplineCurve(pts.map(([, , r], i) => new THREE.Vector2(i, r)));
  const n = pts.length - 1, m = n === 1 ? 1 : steps, parts: Solid[] = [], p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < n * m; i++) {
    const at = (k: number) => w.getPoint(k / (n * m)).y;
    c.getPoint(i / (n * m), p); c.getPoint((i + 1) / (n * m), q);
    parts.push(rod([p.x, p.y, p.z], [q.x, q.y, q.z], at(i), at(i + 1), pts[0][4] ?? 1));
  }
  const least = (list: Solid[]): Solid => list.length === 1 ? list[0] : (x, y, z) => { let d = 1e9; for (const f of list) { const e = f(x, y, z); if (e < d) d = e; } return d; };
  return local(least(parts), (x, y, z, r) => { const d = parts.map((f) => f(x, y, z)), m = Math.min(...d) + 2 * r; return least(parts.filter((_, i) => d[i] <= m)); });
};
/** Round off a silhouette. */
export const soft = (pts: readonly (readonly [number, number])[], n = 3): [number, number][] =>
  new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(z, y, 0)), true, 'centripetal').getPoints(pts.length * n).slice(1).map((p) => [p.x, p.y]);
/** Side silhouette [z, y] with half width `w` around `x0`, edges rounded by `r`; `belly` narrows it towards the outline. */
export const slab = (pts: readonly (readonly [number, number])[], w: number, r: number, x0 = 0, belly = 0): Solid => (x, y, z) => {
  let d = 1e9, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [az, ay] = pts[i], [bz, by] = pts[j], ez = bz - az, ey = by - ay, wz = z - az, wy = y - ay;
    const t = Math.min(1, Math.max(0, (wz * ez + wy * ey) / (ez * ez + ey * ey))), qz = wz - ez * t, qy = wy - ey * t;
    d = Math.min(d, qz * qz + qy * qy);
    if (ay > y !== by > y && z < (ez * wy) / ey + az) inside = !inside;
  }
  const s = (inside ? -1 : 1) * Math.sqrt(d) + r, h = Math.abs(x - x0) - w + r + belly * Math.max(0, 1 + s / 0.06) ** 2;
  return (Math.min(Math.max(s, h), 0) + Math.sqrt(Math.max(s, 0) ** 2 + Math.max(h, 0) ** 2) - r) * (belly ? 0.8 : 1);
};
/** Join shapes with a fillet of about `k`. */
export const join = (k: number, ...parts: Solid[]): Solid => parts.length === 1 ? parts[0] : local((x, y, z) => {
  let d = parts[0](x, y, z);
  for (let i = 1; i < parts.length; i++) { const e = parts[i](x, y, z), h = Math.max(k - Math.abs(d - e), 0); d = Math.min(d, e) - (h * h) / (4 * k); }
  return d;
}, (x, y, z, r) => { const d = parts.map((f) => f(x, y, z)), m = Math.min(...d) + 2 * r + k; return join(k, ...parts.filter((_, i) => d[i] <= m).map((f) => close(f, x, y, z, r))); });
/** Cut `b` out of `a` with a soft edge. */
export const cut = (k: number, a: Solid, b: Solid): Solid => local((x, y, z) => {
  const d = a(x, y, z), e = -b(x, y, z), h = Math.max(k - Math.abs(d - e), 0);
  return Math.max(d, e) + (h * h) / (4 * k);
}, (x, y, z, r) => { const c = close(a, x, y, z, r); return a(x, y, z) + b(x, y, z) > 2 * r + k ? c : cut(k, c, close(b, x, y, z, r)); });
/** The same shape on the left and on the right. */
export const both = (f: Solid): Solid => local((x, y, z) => f(Math.abs(x), y, z), (x, y, z, r) => { const g = close(f, Math.abs(x), y, z, r); return (a, b, c) => g(Math.abs(a), b, c); });

const BLOCK = 4;
/** Turn a solid into a mesh (surface nets); vertices are pulled onto the exact surface, so the shading is clean. */
export function mold(f: Solid, lo: P3, hi: P3, h: number, color: string): Geo {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h / BLOCK) * BLOCK + 1), [nx, ny, nz] = n;
  const v = new Float32Array(nx * ny * nz).fill(NaN), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const live: [number, number, number, Solid][] = [], reach = BLOCK * h * 0.87 + h;
  for (let k = 0; k < nz - 1; k += BLOCK) for (let j = 0; j < ny - 1; j += BLOCK) for (let i = 0; i < nx - 1; i += BLOCK) {
    const m = BLOCK / 2, d = f(lo[0] + (i + m) * h, lo[1] + (j + m) * h, lo[2] + (k + m) * h);
    if (Math.abs(d) > reach) continue;
    const g = close(f, lo[0] + (i + m) * h, lo[1] + (j + m) * h, lo[2] + (k + m) * h, reach + h);
    live.push([i, j, k, g]);
    for (let c = k; c <= k + BLOCK; c++) for (let b = j; b <= j + BLOCK; b++) for (let a = i; a <= i + BLOCK; a++) {
      const o = id(a, b, c);
      if (v[o] !== v[o]) v[o] = g(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h);
    }
  }

  const at = new Int32Array(v.length).fill(-1), pos: number[] = [], nor: number[] = [], index: number[] = [];
  const e = 0.0012, step = [1, nx, nx * ny];
  for (const [bi, bj, bk, f] of live) for (let k = bk; k < bk + BLOCK; k++) for (let j = bj; j < bj + BLOCK; j++) for (let i = bi; i < bi + BLOCK; i++) {
    const o = id(i, j, k);
    let x = 0, y = 0, z = 0, hits = 0;
    for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) {
      if (c & (1 << a)) continue;
      const p = o + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? step[2] : 0), d0 = v[p], d1 = v[p + step[a]];
      if (d0 < 0 === d1 < 0) continue;
      const t = d0 / (d0 - d1);
      x += (c & 1) + (a === 0 ? t : 0); y += ((c >> 1) & 1) + (a === 1 ? t : 0); z += ((c >> 2) & 1) + (a === 2 ? t : 0);
      hits++;
    }
    if (!hits) continue;
    let px = lo[0] + (i + x / hits) * h, py = lo[1] + (j + y / hits) * h, pz = lo[2] + (k + z / hits) * h, gx = 0, gy = 1, gz = 0;
    // Four samples in the corners of a tiny tetrahedron give both the distance and its slope.
    for (let s = 0; s < 2; s++) {
      const a = f(px + e, py - e, pz - e), b = f(px - e, py - e, pz + e), c = f(px - e, py + e, pz - e), d = f(px + e, py + e, pz + e);
      gx = a - b - c + d; gy = c - a - b + d; gz = b - a - c + d;
      const l = 1 / Math.sqrt(gx * gx + gy * gy + gz * gz || 1), w = Math.max(-0.7 * h, Math.min(0.7 * h, (a + b + c + d) / 4 * 4 * e * l));
      gx *= l; gy *= l; gz *= l;
      px -= gx * w; py -= gy * w; pz -= gz * w;
    }
    at[o] = pos.length / 3;
    pos.push(px, py, pz); nor.push(gx, gy, gz);
  }
  for (const [bi, bj, bk] of live) for (let k = bk; k < bk + BLOCK; k++) for (let j = bj; j < bj + BLOCK; j++) for (let i = bi; i < bi + BLOCK; i++) {
    const o = id(i, j, k), ijk = [i, j, k];
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3, c = (a + 2) % 3;
      if (!ijk[b] || !ijk[c] || v[o] < 0 === v[o + step[a]] < 0) continue;
      const p = at[o], q = at[o - step[b]], r = at[o - step[b] - step[c]], s = at[o - step[c]];
      if (p < 0 || q < 0 || r < 0 || s < 0) continue;
      if (v[o] < 0) index.push(p, q, r, p, r, s); else index.push(p, r, q, p, s, r);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return coat(g, color);
}

// ---- machined shapes ---------------------------------------------------------

const UP = new THREE.Vector3(0, 1, 0);
/** Outline [radius, distance along the axis] with a small bevel on every sharp corner, so edges catch the light. */
function bevel(pts: readonly (readonly [number, number])[], r: number) {
  if (!r) return pts.map(([x, y]) => new THREE.Vector2(x, y));
  const out: THREE.Vector2[] = [];
  pts.forEach(([x, y], i) => {
    const a = pts[i - 1], b = pts[i + 1], p = new THREE.Vector2(x, y);
    if (!a || !b) { out.push(p); return; }
    const u = new THREE.Vector2(a[0] - x, a[1] - y), w = new THREE.Vector2(b[0] - x, b[1] - y), lu = u.length(), lw = w.length();
    if (u.dot(w) / (lu * lw) < -0.9) { out.push(p); return; }
    out.push(p.clone().addScaledVector(u, Math.min(r, lu * 0.4) / lu), p.clone().addScaledVector(w, Math.min(r, lw * 0.4) / lw));
  });
  return out;
}
/** Turn an outline on a lathe around the axis from `o` along `dir`. */
export function spin(pts: readonly (readonly [number, number])[], o: THREE.Vector3, dir: THREE.Vector3, color: string, seg = 28, r = 0.0012, from = 0, sweep = Math.PI * 2): Geo {
  // Outlines run counter-clockwise, which makes the normals point outwards.
  const turn = pts.reduce((a, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return a + x * v - u * y; }, 0);
  const g = new THREE.LatheGeometry(bevel(turn < 0 ? [...pts].reverse() : pts, r), seg, from, sweep), i = g.index!.array;
  const n = g.attributes.normal, p = g.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
  // Faces must look the same way as the normals.
  let agree = 0;
  for (let k = 0; k < i.length; k += 3) {
    a.fromBufferAttribute(p, i[k]); b.fromBufferAttribute(p, i[k + 1]).sub(a); c.fromBufferAttribute(p, i[k + 2]).sub(a);
    agree += Math.sign(b.cross(c).dot(m.fromBufferAttribute(n, i[k])));
  }
  if (agree < 0) for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; }
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize())).translate(o.x, o.y, o.z);
  return coat(g, color);
}
/** Solid cylinder from a to b with bevelled edges. */
export const peg = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: string, seg = 24, r1 = r): Geo => {
  const d = b.clone().sub(a), l = d.length();
  return spin([[0, 0], [r, 0], [r1, l], [0, l]], a, d, color, seg, seg > 8 ? 0.0012 : 0);
};
/** Bent pipe whose radius may change along the way. */
export function tube(pts: THREE.Vector3[], r: number | number[], c: string, n = 30, seg = 12): Geo {
  const curve = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(curve, n, 1, seg), p = g.attributes.position, o = new THREE.Vector3();
  const rs = typeof r === 'number' ? [r, r] : r;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * (rs.length - 1), k = Math.min(rs.length - 2, Math.floor(t)), w = rs[k] + (rs[k + 1] - rs[k]) * (t - k);
    curve.getPointAt(i / n, o);
    for (let j = i * (seg + 1); j < (i + 1) * (seg + 1); j++) p.setXYZ(j, o.x + (p.getX(j) - o.x) * w, o.y + (p.getY(j) - o.y) * w, o.z + (p.getZ(j) - o.z) * w);
  }
  return coat(g, c);
}
/** Flat plate cut from a sheet: an outline with holes in the plane across the axle, `t` thick, at `x`. */
export function sheet(outline: THREE.Vector2[], holes: THREE.Vector2[][], t: number, x: number, c: string): Geo {
  const s = new THREE.Shape(outline);
  for (const h of holes) s.holes.push(new THREE.Path(h));
  return coat(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2).rotateY(Math.PI / 2).translate(x, 0, 0), c);
}
/** Points of a circle, `teeth` make it a sprocket. */
export function ring(r: number, n: number, teeth = 0, depth = 0.005): THREE.Vector2[] {
  if (!teeth) return Array.from({ length: n }, (_, i) => new THREE.Vector2(Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r));
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < teeth; i++) for (const [k, d] of [[0.05, -depth], [0.36, 0], [0.6, 0], [0.91, -depth]]) { const a = ((i + k) / teeth) * Math.PI * 2; out.push(new THREE.Vector2(Math.cos(a) * (r + d), Math.sin(a) * (r + d))); }
  return out;
}
