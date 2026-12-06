// Painted ground. Each theme is a small per-pixel shader over fractal noise:
// a height field lit from the upper left (so the ground has real relief),
// domain-warped patches of material (moss over soil, snow over ice, ash over
// basalt), and Voronoi cells for stones, flagstones and cobbles with dark
// joints between them. It runs once per scene at half resolution and is
// drawn up onto the floor canvas; crisp details (grass blades, pebbles,
// leaves, cracks) are stroked on top at full resolution.

import { makeRng } from '../sim/rng.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- noise

function makeNoise(seed) {
  const rng = makeRng(seed);
  const perm = new Uint16Array(512), vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; vals[i] = rng.next(); }
  for (let i = 255; i > 0; i--) { const j = rng.int(i + 1); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < 256; i++) perm[256 + i] = perm[i];
  const h = (x, y) => vals[perm[(x & 255) + perm[y & 255]]];
  function value(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct = 5, lac = 2.03, gain = 0.5) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += a * value(x * f + i * 17.3, y * f - i * 9.1); n += a; a *= gain; f *= lac; }
    return s / n;
  }
  // Jittered-grid Voronoi: distances to the nearest two feature points and the cell's id.
  const cell = { f1: 0, f2: 0, id: 0, cx: 0, cy: 0 };
  function voronoi(x, y, jitter = 0.8) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let f1 = 9, f2 = 9, id = 0, cx = 0, cy = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = xi + i, gy = yi + j;
      const r = h(gx, gy), r2 = h(gx + 71, gy + 13);
      const px = gx + 0.5 + (r - 0.5) * jitter, py = gy + 0.5 + (r2 - 0.5) * jitter;
      const dx = px - x, dy = py - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) { f2 = f1; f1 = d; id = r * 0.6 + r2 * 0.4; cx = px; cy = py; } else if (d < f2) f2 = d;
    }
    cell.f1 = f1; cell.f2 = f2; cell.id = id; cell.cx = cx; cell.cy = cy;
    return cell;
  }
  return { value, fbm, voronoi, hash: h };
}

// ---------------------------------------------------------------- palettes

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const mixc = (a, b, t, out) => { out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t); return out; };

// Each material returns a color into `out` and a height (for lighting).
// x, y are world units.
const MATERIALS = {
  grove(N, x, y, out) {
    const SOIL = this.soil, SOIL2 = this.soil2, MOSS = this.moss, MOSS2 = this.moss2, LEAF = this.leaf, ROOT = this.root;
    const wx = x + (N.fbm(x / 210, y / 210, 3) - 0.5) * 160, wy = y + (N.fbm(x / 210 + 40, y / 210 - 30, 3) - 0.5) * 160;
    const patch = N.fbm(wx / 260, wy / 260, 5);
    const fine = N.fbm(x / 22, y / 22, 3);
    const h = patch * 0.7 + fine * 0.3;
    // Bare trodden soil in the middle of the ring, moss toward the edges.
    const worn = smooth(0.5, 0.0, Math.hypot(x, y) / 300) * 0.35;
    const m = smooth(0.42 + worn, 0.58 + worn, patch + (fine - 0.5) * 0.18);
    mixc(mixc(SOIL, SOIL2, fine, out), mixc(MOSS2, MOSS, fine * 1.2 - 0.1, this.t1), m, out);
    // Fallen leaves and twigs, in clumps.
    const lv = N.fbm(x / 40 + 9, y / 40 - 3, 3);
    if (lv > 0.66 && m < 0.6) mixc(out, LEAF, smooth(0.66, 0.74, lv) * 0.55, out);
    // Pebbles: small Voronoi cells that rise out of the soil.
    const c = N.voronoi(x / 16, y / 16, 0.9);
    let hh = h;
    if (c.id > 0.86 && c.f1 < 0.33 && m < 0.55) { const k = 1 - c.f1 / 0.33; mixc(out, this.stone, 0.75 * k, out); hh += k * 0.35; }
    // Old roots crossing the clearing.
    const rr = Math.abs(N.fbm(x / 130 + 3, y / 130 + 7, 4) - 0.5);
    if (rr < 0.012 && N.value(x / 300, y / 300) > 0.45) { mixc(out, ROOT, 0.7, out); hh += 0.25; }
    return hh;
  },
  crypt(N, x, y, out) {
    // Big worn flagstones laid on a jittered grid, with dark grout and moss in the joints.
    const s = 52;
    const c = N.voronoi(x / s, y / s, 0.55);
    const joint = c.f2 - c.f1;
    const fine = N.fbm(x / 9, y / 9, 3);
    const wear = N.fbm(x / 120, y / 120, 4);
    const tone = 0.75 + c.id * 0.4 + (fine - 0.5) * 0.25;
    mixc(this.flag, this.flag2, c.id, out);
    out[0] *= tone; out[1] *= tone; out[2] *= tone;
    let h = 0.6 + (fine - 0.5) * 0.2 - wear * 0.15;
    // Bevel: stones are higher in the middle, rounder toward the joints.
    h += smooth(0, 0.22, joint) * 0.4;
    if (joint < 0.06) {
      const k = 1 - joint / 0.06;
      mixc(out, N.fbm(x / 30, y / 30, 2) > 0.52 ? this.moss : this.grout, k * 0.9, out);
      h -= k * 0.4;
    }
    // Cracks across some stones.
    const cr = Math.abs(N.fbm(x / 34 + c.id * 50, y / 34, 3) - 0.5);
    if (cr < 0.01 && c.id > 0.5) { mixc(out, this.grout, 0.8, out); h -= 0.15; }
    // Dust and old bone chips in low places.
    if (wear > 0.62) mixc(out, this.dust, smooth(0.62, 0.78, wear) * 0.4, out);
    return h;
  },
  frost(N, x, y, out) {
    const wx = x + (N.fbm(x / 300, y / 300, 3) - 0.5) * 200;
    const drift = N.fbm(wx / 180, y / 140, 5);
    const fine = N.fbm(x / 14, y / 14, 3);
    // Wind-blown snow over a frozen pond: the ice shows where the snow is thin.
    const ice = smooth(0.42, 0.34, drift);
    mixc(this.snow2, this.snow, smooth(0.35, 0.75, drift + (fine - 0.5) * 0.1), out);
    let h = drift * 0.9 + fine * 0.1;
    if (ice > 0) {
      mixc(out, mixc(this.ice, this.ice2, N.fbm(x / 60, y / 60, 3), this.t1), ice, out);
      // Cracks and trapped bubbles in the ice.
      const c = N.voronoi(x / 70, y / 70, 0.9);
      if (c.f2 - c.f1 < 0.025) mixc(out, this.crack, ice * 0.8, out);
      const b = N.voronoi(x / 9, y / 9, 1);
      if (b.id > 0.9 && b.f1 < 0.15) mixc(out, this.snow, ice * 0.5, out);
      h = lerp(h, 0.3, ice);
    }
    return h;
  },
  ember(N, x, y, out) {
    // Basalt cobbles split by glowing seams, under a skin of ash.
    const c = N.voronoi(x / 30, y / 30, 0.95);
    const joint = c.f2 - c.f1;
    const fine = N.fbm(x / 8, y / 8, 3);
    const ash = N.fbm(x / 150 + 5, y / 150, 5);
    const tone = 0.8 + c.id * 0.35 + (fine - 0.5) * 0.3;
    mixc(this.rock, this.rock2, c.id, out);
    out[0] *= tone; out[1] *= tone; out[2] *= tone;
    let h = 0.55 + smooth(0, 0.3, joint) * 0.45 + (fine - 0.5) * 0.2;
    const hot = N.fbm(x / 220 - 9, y / 220 + 4, 3);
    if (joint < 0.07) {
      const k = 1 - joint / 0.07;
      const glow = smooth(0.42, 0.62, hot);
      mixc(out, mixc(this.seam, this.lava, glow, this.t1), k, out);
      h -= k * 0.5;
      this.emit = k * glow;
    } else this.emit = 0;
    if (ash > 0.52) mixc(out, this.ash, smooth(0.52, 0.72, ash) * 0.7 * (1 - this.emit), out);
    return h;
  },
  bog(N, x, y, out) {
    const wx = x + (N.fbm(x / 160, y / 160, 3) - 0.5) * 140, wy = y + (N.fbm(x / 160 + 20, y / 160, 3) - 0.5) * 140;
    const wet = N.fbm(wx / 200, wy / 200, 5);
    const fine = N.fbm(x / 12, y / 12, 3);
    mixc(this.mud, this.mud2, fine, out);
    let h = wet * 0.8 + fine * 0.2;
    // Grass hummocks on the high ground, black water in the low.
    const grass = smooth(0.56, 0.66, wet + (fine - 0.5) * 0.15);
    if (grass > 0) mixc(out, mixc(this.grass2, this.grass, fine, this.t1), grass, out);
    const pool = smooth(0.36, 0.3, wet);
    if (pool > 0) {
      mixc(out, this.water, pool, out);
      h = lerp(h, 0.25, pool);
      // Duckweed and scum on the surface.
      const d = N.voronoi(x / 7, y / 7, 1);
      if (d.id > 0.72 && d.f1 < 0.3) mixc(out, this.weed, pool * 0.7, out);
    }
    return h;
  },
};

// Base colors per theme (the arena's own palette lives in THEMES; these are the materials).
const COLORS = {
  grove: { soil: '#4a3a2c', soil2: '#5e4a36', moss: '#4f6e45', moss2: '#334a33', leaf: '#7a5a2a', root: '#3a2a20', stone: '#7a7287' },
  crypt: { flag: '#6a6372', flag2: '#57505f', grout: '#1e1824', moss: '#3c4f39', dust: '#8a8070' },
  frost: { snow: '#e6eef4', snow2: '#b9c8d6', ice: '#7fa6c2', ice2: '#a8c8de', crack: '#e8f6ff' },
  ember: { rock: '#3a2a2a', rock2: '#4e3a36', seam: '#1a0e0c', lava: '#ff7a2a', ash: '#6a5e5a' },
  bog: { mud: '#3a3424', mud2: '#4a4230', grass: '#5a7a3e', grass2: '#3e5630', water: '#16211c', weed: '#6a8a3a' },
};

function materialFor(id) {
  const cols = COLORS[id] || COLORS.grove;
  const m = { t1: [0, 0, 0], emit: 0 };
  for (const [k, v] of Object.entries(cols)) m[k] = hex(v);
  m.shade = MATERIALS[id] || MATERIALS.grove;
  return m;
}

/**
 * Paint ground onto a canvas context covering world [-half, half]^2 at `scale` px per unit.
 * opts: { id: theme, seed, inside(x, y) -> 0..1 (1 in the play area, fading to 0 outside),
 *         res: fraction of full resolution to shade at (default 0.5) }
 */
export function paintTerrain(g, size, half, scale, opts) {
  const res = opts.res ?? 0.5;
  const w = Math.max(16, Math.round(size * res));
  const N = makeNoise(opts.seed ?? 7);
  const M = materialFor(opts.id);
  const sampleX = opts.sampleX ?? 0, sampleY = opts.sampleY ?? 0;
  const unit = (half * 2) / w; // world units per shaded pixel
  // Heights first, then light them with their neighbors' slopes.
  const H = new Float32Array(w * w), C = new Float32Array(w * w * 3), E = new Float32Array(w * w), K = new Float32Array(w * w);
  const out = [0, 0, 0];
  for (let j = 0; j < w; j++) {
    const y = -half + (j + 0.5) * unit;
    for (let i = 0; i < w; i++) {
      const x = -half + (i + 0.5) * unit;
      const p = j * w + i;
      const inside = opts.inside(x, y);
      K[p] = inside;
      if (inside <= 0.001) { H[p] = 0; continue; }
      M.emit = 0;
      H[p] = M.shade(N, x + sampleX, y + sampleY, out);
      C[p * 3] = out[0]; C[p * 3 + 1] = out[1]; C[p * 3 + 2] = out[2];
      E[p] = M.emit || 0;
    }
  }
  const img = new ImageData(w, w);
  const d = img.data;
  const lx = -0.55, ly = -0.62, lz = 0.56; // light from the upper left
  const relief = (opts.relief ?? 2.6) / unit;
  const dark = hex(opts.dark || '#17121c');
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const p = j * w + i, q = p * 4, k = K[p];
    if (k <= 0.001) { d[q] = dark[0]; d[q + 1] = dark[1]; d[q + 2] = dark[2]; d[q + 3] = 255; continue; }
    const hl = H[j * w + Math.max(0, i - 1)], hr = H[j * w + Math.min(w - 1, i + 1)];
    const hu = H[Math.max(0, j - 1) * w + i], hd = H[Math.min(w - 1, j + 1) * w + i];
    const nx = (hl - hr) * relief * unit, ny = (hu - hd) * relief * unit, nz = 1;
    const nl = Math.hypot(nx, ny, nz);
    const lit = clamp((nx * lx + ny * ly + nz * lz) / nl, 0, 1);
    // Ambient occlusion from cavities: lower than the neighbors is darker.
    const cav = clamp((H[p] - (hl + hr + hu + hd) / 4) * 6, -0.25, 0.25);
    let s = 0.45 + lit * 0.75 + cav;
    // Cool shadows, warm light.
    let r = C[p * 3] * s, gg = C[p * 3 + 1] * s, b = C[p * 3 + 2] * (s * 0.92 + 0.08);
    if (s < 0.8) { b += (0.8 - s) * 22; r -= (0.8 - s) * 6; }
    const e = E[p];
    if (e > 0) { r += e * 210; gg += e * 90; b += e * 20; }
    // Fade into the dark outside the play area.
    r = lerp(dark[0], r, k); gg = lerp(dark[1], gg, k); b = lerp(dark[2], b, k);
    d[q] = clamp(r, 0, 255); d[q + 1] = clamp(gg, 0, 255); d[q + 2] = clamp(b, 0, 255); d[q + 3] = 255;
  }
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = w;
  tmp.getContext('2d').putImageData(img, 0, 0);
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(tmp, 0, 0, size, size);
  g.restore();
  return N;
}

// Crisp details over the painted ground (full resolution). W and S map world
// to floor pixels; inside(x, y) gives the play-area factor.
export function paintDetails(g, W, S, id, rng, inside, area = 520) {
  const pick = () => { for (let t = 0; t < 8; t++) { const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * area; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (inside(x, y) > 0.5) return [x, y]; } return null; };
  g.lineCap = 'round';
  if (id === 'grove' || id === 'bog') {
    // Grass blades in little clumps.
    const blades = id === 'grove' ? ['#5c7d4c', '#6f9459', '#3f5a3a'] : ['#5a7a3e', '#71924c', '#3a4a2a'];
    for (let n = 0; n < 520; n++) {
      const p = pick(); if (!p) continue;
      const [x, y] = p;
      if (id === 'grove' && Math.hypot(x, y) < 150 && rng.chance(0.75)) continue;
      const k = rng.int(5) + 3;
      for (let i = 0; i < k; i++) {
        const bx = x + rng.range(-5, 5), by = y + rng.range(-2, 2), h = rng.range(5, 11), lean = rng.range(-3, 3);
        g.strokeStyle = rng.pick(blades); g.lineWidth = S(rng.range(0.8, 1.4));
        g.beginPath(); g.moveTo(W(bx), W(by)); g.quadraticCurveTo(W(bx + lean * 0.4), W(by - h * 0.6), W(bx + lean), W(by - h)); g.stroke();
      }
    }
  }
  if (id === 'grove') {
    // Fallen leaves with a midrib.
    for (let n = 0; n < 260; n++) {
      const p = pick(); if (!p) continue;
      const [x, y] = p, a = rng.range(0, TAU), L = rng.range(3, 5.5);
      g.save(); g.translate(W(x), W(y)); g.rotate(a);
      g.fillStyle = rng.pick(['#8a5a2a', '#a06a2a', '#6a4a2a', '#7a6a2a']);
      g.beginPath(); g.ellipse(0, 0, S(L), S(L * 0.45), 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(40,24,16,0.5)'; g.lineWidth = S(0.5);
      g.beginPath(); g.moveTo(S(-L), 0); g.lineTo(S(L), 0); g.stroke();
      g.restore();
    }
    // Clover and tiny flowers.
    for (let n = 0; n < 70; n++) {
      const p = pick(); if (!p) continue;
      const [x, y] = p;
      g.fillStyle = rng.pick(['#d8c7e8', '#efe0bd', '#c8e0a8']);
      for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(W(x + rng.range(-6, 6)), W(y + rng.range(-3, 3)), S(1.1), 0, TAU); g.fill(); }
    }
  }
  if (id === 'crypt') {
    // Bone chips and wax drips on the flagstones.
    for (let n = 0; n < 140; n++) {
      const p = pick(); if (!p) continue;
      const [x, y] = p;
      g.fillStyle = rng.chance(0.6) ? 'rgba(220,208,186,0.7)' : 'rgba(240,226,200,0.55)';
      g.beginPath(); g.ellipse(W(x), W(y), S(rng.range(1.2, 3)), S(rng.range(0.7, 1.4)), rng.range(0, TAU), 0, TAU); g.fill();
    }
  }
  if (id === 'frost') {
    // Sparkles and footprints in the snow.
    for (let n = 0; n < 500; n++) {
      const p = pick(); if (!p) continue;
      g.fillStyle = `rgba(255,255,255,${rng.range(0.35, 0.9)})`;
      g.fillRect(W(p[0]), W(p[1]), S(rng.range(0.6, 1.4)), S(rng.range(0.6, 1.4)));
    }
    for (let t = 0; t < 4; t++) {
      let [x, y] = pick() || [0, 0]; let a = rng.range(0, TAU);
      for (let i = 0; i < 14; i++) {
        a += rng.range(-0.3, 0.3); x += Math.cos(a) * 12; y += Math.sin(a) * 12;
        const side = i % 2 ? 1 : -1;
        g.fillStyle = 'rgba(120,150,180,0.28)';
        g.beginPath(); g.ellipse(W(x - Math.sin(a) * 3 * side), W(y + Math.cos(a) * 3 * side), S(2.6), S(1.6), a, 0, TAU); g.fill();
      }
    }
  }
  if (id === 'ember') {
    // Cinders still glowing in the ash.
    for (let n = 0; n < 220; n++) {
      const p = pick(); if (!p) continue;
      const hot = rng.chance(0.35);
      g.fillStyle = hot ? `rgba(255,${rng.int(80) + 110},60,${rng.range(0.5, 0.9)})` : 'rgba(30,20,20,0.7)';
      g.beginPath(); g.arc(W(p[0]), W(p[1]), S(rng.range(0.7, 1.8)), 0, TAU); g.fill();
    }
  }
  if (id === 'bog') {
    // Rings on the water and reed stubs.
    for (let n = 0; n < 90; n++) {
      const p = pick(); if (!p) continue;
      g.strokeStyle = 'rgba(200,230,190,0.16)'; g.lineWidth = S(0.8);
      g.beginPath(); g.ellipse(W(p[0]), W(p[1]), S(rng.range(4, 9)), S(rng.range(2, 4)), 0, 0, TAU); g.stroke();
    }
  }
}
