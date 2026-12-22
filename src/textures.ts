import * as THREE from 'three';
import { clamp, hash2, mulberry32 } from './rng';

// Every texture is drawn by code at start-up; nothing is downloaded.
export const CELLS = {
  spruce: [0, 0, 256, 256], snowSpruce: [256, 0, 256, 256], leaves: [512, 0, 256, 256], grass: [768, 0, 256, 256],
  bark: [0, 256, 256, 256], birch: [256, 256, 256, 256], white: [512, 256, 256, 256], bush: [768, 256, 256, 256],
  spruceTree: [0, 512, 256, 512], snowTree: [256, 512, 256, 512], birchTree: [512, 512, 256, 512], bareTree: [768, 512, 256, 512],
} as const;
export type Cell = keyof typeof CELLS;
export const ATLAS = 1024;

export function foliageAtlas(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = ATLAS;
  const g = cv.getContext('2d')!, R = mulberry32(77);
  const inCell = (c: Cell, draw: (w: number, h: number) => void) => {
    const [x, y, w, h] = CELLS[c];
    g.save();
    g.beginPath(); g.rect(x + 1, y + 1, w - 2, h - 2); g.clip();
    g.translate(x, y);
    draw(w, h);
    g.restore();
  };
  const line = (x: number, y: number, x2: number, y2: number, w: number, c: string) => {
    g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
  };
  const green = (l: number) => `hsl(${98 + R() * 34},${28 + R() * 18}%,${l + R() * 9}%)`;

  // A spruce branch: the stem runs along +u with twigs swept forward.
  const branch = (snow: boolean) => (w: number, h: number) => {
    const twig = (x: number, y: number, a: number, len: number) => {
      for (let i = 0; i < len; i += 2.2) {
        const px = x + Math.cos(a) * i, py = y + Math.sin(a) * i, n = 13 * (1 - (i / len) * 0.45);
        for (const s of [-1, 1]) {
          const na = a + s * (0.75 + R() * 0.35);
          line(px, py, px + Math.cos(na) * n, py + Math.sin(na) * n, 2, green(12 + (i / len) * 16));
        }
      }
      if (snow) for (let i = len * 0.1; i < len; i += 4) {
        if (R() < 0.45) continue;
        g.fillStyle = `rgba(${225 + R() * 30},${232 + R() * 22},255,.95)`;
        g.beginPath();
        g.ellipse(x + Math.cos(a) * i, y + Math.sin(a) * i, 7 + R() * 5, 5 + R() * 4, a, 0, 7);
        g.fill();
      }
    };
    line(0, h / 2, w * 0.9, h / 2, 6, '#3a2a1e');
    for (let i = 0; i < 15; i++) {
      const x = 6 + i * 14, len = (1 - i / 17) * 92 + 14;
      twig(x, h / 2, -0.85, len);
      twig(x + 7, h / 2, 0.85, len);
    }
    twig(w * 0.72, h / 2, 0, 62);
  };
  inCell('spruce', branch(false));
  inCell('snowSpruce', branch(true));

  const leaf = (x: number, y: number, s: number, l: number) => {
    g.fillStyle = `hsl(${38 + R() * 22},${20 + R() * 25}%,${l}%)`;
    g.beginPath(); g.ellipse(x, y, s, s * 0.6, R() * 6.3, 0, 7); g.fill();
  };
  inCell('leaves', (w, h) => {
    for (let i = 0; i < 9; i++) line(w / 2, h / 2, w / 2 + (R() - 0.5) * 190, h / 2 + (R() - 0.5) * 190, 2.5, '#6b5a48');
    for (let i = 0; i < 520; i++) {
      const a = R() * 6.3, r = Math.pow(R(), 0.6) * 116;
      leaf(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 6 + R() * 5, 45 + (i / 520) * 38 + R() * 10);
    }
  });
  const blades = (n: number, spread: number, wide: number) => (w: number, h: number) => {
    for (let i = 0; i < n; i++) {
      const x = w / 2 + (R() - 0.5) * w * 0.55, tall = h * (0.35 + R() * 0.6), lean = (R() - 0.5) * spread + (x - w / 2) * 0.5;
      const l = 38 + (i / n) * 34 + R() * 12;
      const gr = g.createLinearGradient(0, h, 0, h - tall);
      gr.addColorStop(0, `hsl(70,15%,${l * 0.45}%)`);
      gr.addColorStop(1, `hsl(62,22%,${l + 12}%)`);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(x - wide, h);
      g.quadraticCurveTo(x - wide + lean * 0.2, h - tall * 0.6, x + lean, h - tall);
      g.quadraticCurveTo(x + wide + lean * 0.2, h - tall * 0.5, x + wide, h);
      g.fill();
    }
  };
  inCell('grass', blades(70, 90, 5));
  inCell('bush', (w, h) => {
    for (let i = 0; i < 46; i++) line(w / 2 + (R() - 0.5) * 30, h, w / 2 + (R() - 0.5) * w * 0.95, h * (0.08 + R() * 0.6), 2, `hsl(30,20%,${28 + R() * 25}%)`);
    for (let i = 0; i < 420; i++) {
      const a = Math.PI + R() * Math.PI, r = Math.sqrt(R()) * 118;
      leaf(w / 2 + Math.cos(a) * r, h - 14 + Math.sin(a) * r * 1.6, 5 + R() * 4, 38 + R() * 42);
    }
  });
  inCell('bark', (w, h) => {
    g.fillStyle = '#54402f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      const x = R() * w, y = R() * h;
      line(x, y, x + (R() - 0.5) * 8, y + 10 + R() * 40, 1 + R() * 3, `hsl(${22 + R() * 12},${20 + R() * 14}%,${12 + R() * 30}%)`);
    }
  });
  inCell('birch', (w, h) => {
    g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = R() * w, y = R() * h;
      line(x, y, x + 8 + R() * 40, y + (R() - 0.5) * 5, 1 + R() * 4, `rgba(40,34,32,${0.35 + R() * 0.6})`);
    }
  });
  inCell('white', (w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); });

  // Whole-tree cards for the distant level of detail.
  const conifer = (snow: boolean) => (w: number, h: number) => {
    line(w / 2, h, w / 2, h * 0.1, 7, '#3a2a1e');
    for (let t = 0; t < 46; t++) {
      const k = t / 46, y = h * (0.93 - k * 0.9), r = (w / 2) * 0.96 * Math.pow(1 - k, 0.85) * (0.82 + R() * 0.24) + 3;
      for (const s of [-1, 1]) for (let i = 0; i < r; i += 2.6) {
        const px = w / 2 + s * i, py = y + (i / r) * r * 0.32, n = 9 + (1 - i / r) * 11;
        line(px, py, px + s * n * 0.6, py + n * (0.3 + R() * 0.6), 2.4, green(9 + (i / r) * 15 + k * 4));
        if (snow && R() < 0.42) {
          g.fillStyle = `rgba(${222 + R() * 30},${230 + R() * 25},255,.95)`;
          g.beginPath(); g.ellipse(px, py - 1, 5 + R() * 4, 2.6 + R() * 2, s * 0.3, 0, 7); g.fill();
        }
      }
    }
  };
  inCell('spruceTree', conifer(false));
  inCell('snowTree', conifer(true));
  inCell('birchTree', (w, h) => {
    line(w / 2, h, w / 2 + 6, h * 0.2, 10, '#d0c8ba');
    for (let i = 0; i < 9; i++) line(w / 2 + 3, h * (0.65 - i * 0.045), w / 2 + (i % 2 ? 1 : -1) * (30 + R() * 50), h * (0.5 - i * 0.045), 3, '#a89f92');
    for (let i = 0; i < 1500; i++) {
      const a = R() * 6.3, r = Math.sqrt(R()), lobe = 0.86 + 0.14 * Math.sin(a * 5 + 1);
      leaf(w / 2 + Math.cos(a) * r * 112 * lobe, h * 0.36 + Math.sin(a) * r * 172 * lobe, 5 + R() * 4, 32 + (1 - Math.sin(a) * r) * 18 + R() * 18);
    }
  });
  inCell('bareTree', (w, h) => {
    const limb = (x: number, y: number, a: number, len: number, t: number) => {
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      line(x, y, x2, y2, t, `hsl(25,12%,${14 + R() * 12}%)`);
      if (t > 1.2) for (let i = 0; i < 3; i++) limb(x + (x2 - x) * (0.45 + R() * 0.55), y + (y2 - y) * (0.45 + R() * 0.55), a + (R() - 0.5) * 1.7, len * (0.5 + R() * 0.25), t * 0.58);
    };
    limb(w / 2, h, -Math.PI / 2, h * 0.42, 15);
  });

  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Tileable detail noise: R fbm, G pebbles, B fine blades, A cracks. */
export function noiseTextures() {
  const N = 256, hF = new Float32Array(N * N), hP = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
  const tile = (x: number, y: number, p: number, seed: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const h = (a: number, b: number) => hash2((((a % p) + p) % p) + seed * 911, ((b % p) + p) % p);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), e = h(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + e) * fx * fy;
  };
  const cells = 22, cx = new Float32Array(cells * cells), cy = new Float32Array(cells * cells), cr = new Float32Array(cells * cells);
  for (let i = 0; i < cx.length; i++) { cx[i] = hash2(i, 71); cy[i] = hash2(i, 72); cr[i] = 0.05 + hash2(i, 73) ** 1.7 * 0.75; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = (y * N + x) * 4;
    let f = 0, amp = 0.5;
    for (let o = 0; o < 6; o++) { const p = 4 << o; f += tile(u * p, v * p, p, o + 1) * amp; amp *= 0.5; }
    let peb = 0;
    const gx = u * cells, gy = v * cells, ix = Math.floor(gx), iy = Math.floor(gy);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const jx = (ix + a + cells) % cells, jy = (iy + b + cells) % cells, k = jy * cells + jx;
      const dd = Math.hypot(ix + a + cx[k] - gx, iy + b + cy[k] - gy);
      peb = Math.max(peb, 1 - dd / cr[k]);
    }
    const blades = tile(u * 128, v * 32, 32, 21) * 0.5 + tile(u * 64, v * 128, 64, 22) * 0.5;
    const warp = f * 1.6;
    const crack = Math.abs(tile(u * 8 + warp, v * 8, 8, 31) - 0.5) * 2;
    d[i] = clamp((f - 0.5) * 1.7 + 0.5, 0, 1) * 255;
    const pb = Math.sqrt(clamp(peb, 0, 1));
    hF[y * N + x] = f;
    hP[y * N + x] = pb * pb * (3 - 2 * pb);
    d[i + 1] = pb * 255;
    d[i + 2] = blades * 255;
    d[i + 3] = clamp(crack * 2.2, 0, 1) * 255;
  }
  // Slopes of the fbm (RG) and pebble (BA) heights: smooth normals without screen-space derivatives.
  const e = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const xa = (x + N - 1) % N, xb = (x + 1) % N, ya = ((y + N - 1) % N) * N, yb = ((y + 1) % N) * N, r = y * N, i = (r + x) * 4;
    const enc = (v: number, k: number) => clamp(v * k * 0.5 + 0.5, 0, 1) * 255;
    e[i] = enc(hF[r + xb] - hF[r + xa], 9); e[i + 1] = enc(hF[yb + x] - hF[ya + x], 9);
    e[i + 2] = enc(hP[r + xb] - hP[r + xa], 2.2); e[i + 3] = enc(hP[yb + x] - hP[ya + x], 2.2);
  }
  return { noise: tiled(d, N), slope: tiled(e, N) };
}

function tiled(d: Uint8Array<ArrayBuffer>, N: number) {
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
