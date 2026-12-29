// Procedural art for vessels, weapons, spells, sigils and tarot frames.
// Style rules: one heavy ink silhouette, thin inner lines, purple-tinted cel
// shadows with a hard edge, a rim of light on the upper left, and small
// glowing occult details. Light always comes from the upper left.

export const INK = '#241628';
export const BONE = '#ead7b2';
export const BLOOD = '#c4263d';
export const CANDLE = '#f0b23a';
export const WISP = '#8fe3c4';
export const MOSS = '#34483f';
export const SIDE = [CANDLE, BLOOD];
export const TILT = 0.62; // how flat the ground looks; 1 = straight down

import { DEFAULT_LOOK, spellKind, weaponArt, cloakArt } from '../sim/constants.js';
import { DEEP_WEAPONS, DEEP_FIT, DEEP_SPELL_ICONS, DEEP_HEMS, DEEP_SIGILS, DEEP_AURAS, DEEP_MATERIALS } from './deep-art.js';
import { ABYSS_WEAPONS, ABYSS_FIT, ABYSS_SPELL_ICONS, ABYSS_HEMS, ABYSS_SIGILS, ABYSS_AURAS, ABYSS_MATERIALS } from './abyss-art.js';

const SHADOW_TINT = '#2b1840';
const LIGHT_TINT = '#fff1d8';
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- color

const hexCache = new Map();
function rgb(hex) {
  let v = hexCache.get(hex);
  if (!v) {
    const h = hex.replace('#', '');
    v = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    hexCache.set(hex, v);
  }
  return v;
}
export function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  const c = (i) => Math.round(x[i] + (y[i] - x[i]) * t).toString(16).padStart(2, '0');
  return `#${c(0)}${c(1)}${c(2)}`;
}
export function alpha(hex, a) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
const lum = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const shade = (c, k = 0.38) => mix(c, SHADOW_TINT, k);
const light = (c, k = 0.3) => mix(c, LIGHT_TINT, k);

const paletteCache = new Map();
function palette(look) {
  const key = `${look.wool}|${look.cloak}`;
  let p = paletteCache.get(key);
  if (!p) {
    const isLight = lum(look.wool) > 0.5;
    const face = isLight ? mix(look.wool, '#8a6670', 0.2) : mix(look.wool, '#e8cfc0', 0.22);
    p = {
      wool: look.wool, woolShade: shade(look.wool, isLight ? 0.3 : 0.45), woolLight: light(look.wool, 0.45), woolCurl: shade(look.wool, isLight ? 0.42 : 0.6),
      face, faceShade: shade(face, 0.3), faceLight: light(face, 0.3),
      cloak: look.cloak, cloakShade: shade(look.cloak, 0.42), cloakLight: light(look.cloak, 0.28), cloakDeep: shade(look.cloak, 0.62),
      hoof: mix(INK, look.wool, 0.16), hoofLight: mix(INK, look.wool, 0.4),
      horn: '#e9dbbd', hornShade: '#b39a74', hornLight: '#fff6e2',
      earIn: mix(look.wool, '#d9667a', 0.45),
      blush: '#e0798a',
    };
    paletteCache.set(key, p);
  }
  return p;
}

// ---------------------------------------------------------------- path helpers

export function ellipsePath(cx, cy, rx, ry, rot = 0) {
  const p = new Path2D();
  p.ellipse(cx, cy, rx, ry, rot, 0, TAU);
  return p;
}

export function bez(p0, p1, p2, p3, n = 14) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

// A filled shape around a center line that tapers from w0 to w1.
export function taper(pts, w0, w1) {
  const n = pts.length, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const d = Math.hypot(tx, ty) || 1;
    tx /= d; ty /= d;
    const w = (w0 + (w1 - w0) * (i / (n - 1))) / 2;
    L.push([pts[i][0] - ty * w, pts[i][1] + tx * w]);
    R.push([pts[i][0] + ty * w, pts[i][1] - tx * w]);
  }
  const p = new Path2D();
  p.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < n; i++) p.lineTo(L[i][0], L[i][1]);
  for (let i = n - 1; i >= 0; i--) p.lineTo(R[i][0], R[i][1]);
  p.closePath();
  return p;
}

// Scalloped wool cloud.
export function cloud(cx, cy, r, n, squash = 0.96, seed = 1) {
  const h = (i) => (Math.sin((i + seed) * 12.9898) * 43758.5453) % 1;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * TAU;
    const rr = r * (0.93 + 0.06 * Math.abs(h(i)));
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * squash, a]);
  }
  const p = new Path2D();
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const a = pts[i][2] + Math.PI / n;
    const bulge = r * (1.16 + 0.07 * Math.abs(h(i + 7)));
    const nx = pts[(i + 1) % n];
    p.quadraticCurveTo(cx + Math.cos(a) * bulge, cy + Math.sin(a) * bulge * squash, nx[0], nx[1]);
  }
  p.closePath();
  return p;
}

// Fill with a hard cel shadow on the lower right and a rim of light upper left.
export function shade3(ctx, path, base, dark, lit, sd = 3, ld = 1.6) {
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = dark;
  ctx.fill(path);
  ctx.translate(-sd, -sd * 0.85);
  ctx.fillStyle = lit;
  ctx.fill(path);
  ctx.translate(ld, ld);
  ctx.fillStyle = base;
  ctx.fill(path);
  ctx.restore();
}

export function glow(ctx, x, y, r, color, a = 0.8) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha('#ffffff', a));
  g.addColorStop(0.3, alpha(color, a * 0.8));
  g.addColorStop(1, alpha(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.restore();
}

export function inkStroke(ctx, path, w) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = w;
  ctx.stroke(path);
}

// ---------------------------------------------------------------- body parts

function robePath(cloak) {
  const p = new Path2D();
  p.moveTo(-9, -32);
  p.bezierCurveTo(-15, -31, -18, -26, -18, -19);
  if (cloak === 'thorn') {
    p.lineTo(-21, -7);
    for (const [x, y] of [[-17, -2], [-13, -7], [-9, -1], [-4, -6], [0, 0], [4, -6], [9, -1], [13, -7], [17, -2], [21, -7]]) p.lineTo(x, y);
  } else if (cloak === 'moth') {
    p.quadraticCurveTo(-22, -12, -26, -6);
    p.quadraticCurveTo(-21, -1, -15, -4);
    p.quadraticCurveTo(-8, 0, -2, -4);
    p.quadraticCurveTo(0, -2, 2, -4);
    p.quadraticCurveTo(8, 0, 15, -4);
    p.quadraticCurveTo(21, -1, 26, -6);
    p.quadraticCurveTo(22, -12, 18, -19);
  } else if (cloak === 'ember') {
    p.quadraticCurveTo(-20, -10, -19, -6);
    for (const [cx, cy, x, y] of [[-17, 0, -13, -4], [-10, -10, -7, -2], [-3, 2, 0, -4], [3, -10, 6, -2], [10, 2, 13, -4], [17, -9, 19, -6]]) p.quadraticCurveTo(cx, cy, x, y);
    p.quadraticCurveTo(20, -10, 18, -19);
  } else if (cloak === 'bell') {
    p.quadraticCurveTo(-23, -10, -22, -6);
    p.quadraticCurveTo(-20, -1, 0, -1.5);
    p.quadraticCurveTo(20, -1, 22, -6);
    p.quadraticCurveTo(23, -10, 18, -19);
  } else if (cloak === 'raven') {
    // A hem of long pointed feathers.
    p.quadraticCurveTo(-21, -12, -23, -4);
    for (const [x, y] of [[-18, -6], [-16, 0], [-12, -5], [-8, 1], [-4, -5], [0, 1.5], [4, -5], [8, 1], [12, -5], [16, 0], [18, -6], [23, -4]]) p.lineTo(x, y);
    p.quadraticCurveTo(21, -12, 18, -19);
  } else if (cloak === 'bone') {
    p.lineTo(-19, -4);
    p.quadraticCurveTo(0, -1, 19, -4);
    p.lineTo(18, -19);
  } else if (cloak === 'tide') {
    p.quadraticCurveTo(-21, -11, -21, -5);
    for (const [cx, cy, x, y] of [[-18, 1, -13, -3], [-9, -7, -6, -1], [-2, 3, 2, -2], [6, -7, 8, -1], [13, 3, 17, -3], [21, -2, 21, -5]]) p.quadraticCurveTo(cx, cy, x, y);
    p.quadraticCurveTo(21, -11, 18, -19);
  } else if (cloak === 'star') {
    p.quadraticCurveTo(-21, -11, -20, -4);
    p.lineTo(-7, -2); p.lineTo(0, 1.5); p.lineTo(7, -2); p.lineTo(20, -4);
    p.quadraticCurveTo(21, -11, 18, -19);
  } else if (cloak === 'ash') {
    // Ragged, singed edges.
    p.lineTo(-20, -6);
    for (const [x, y] of [[-17, -2], [-15, -6], [-11, 0], [-8, -4], [-5, -1], [-1, -5], [2, 0], [6, -3], [9, 1], [12, -4], [15, -1], [18, -5], [20, -3]]) p.lineTo(x, y);
    p.lineTo(18, -19);
  } else if (DEEP_HEMS[cloak]) {
    DEEP_HEMS[cloak](p);
  } else if (ABYSS_HEMS[cloak]) {
    ABYSS_HEMS[cloak](p);
  } else {
    p.lineTo(-18, -5);
    p.lineTo(-10, -3);
    p.lineTo(-2, -5);
    p.lineTo(6, -3);
    p.lineTo(18, -5);
  }
  p.bezierCurveTo(18, -26, 15, -31, 9, -32);
  p.closePath();
  return p;
}

function mantlePath() {
  const p = new Path2D();
  p.moveTo(-10, -33);
  p.bezierCurveTo(-17, -32, -19, -27, -18, -22);
  p.quadraticCurveTo(-14, -18, -9, -21);
  p.quadraticCurveTo(-4, -17, 0, -20);
  p.quadraticCurveTo(4, -17, 9, -21);
  p.quadraticCurveTo(14, -18, 18, -22);
  p.bezierCurveTo(19, -27, 17, -32, 10, -33);
  p.closePath();
  return p;
}

// Head outlines for animals other than the lamb, in head space (centered on
// the lamb's wool cloud). `cheek` pulls out a pointed tuft at each cheek.
function smoothHead(rx, ry, cy, cheek = 0, cheekY = 0.55) {
  const p = new Path2D();
  const top = cy - ry, bot = cy + ry;
  p.moveTo(0, top);
  p.bezierCurveTo(rx * 0.62, top, rx, cy - ry * 0.55, rx, cy);
  if (cheek) {
    p.quadraticCurveTo(rx + cheek * 0.2, cy + ry * cheekY * 0.6, rx + cheek, cy + ry * cheekY);
    p.quadraticCurveTo(rx * 0.7, cy + ry * 0.75, rx * 0.4, bot - 1);
  } else p.bezierCurveTo(rx, cy + ry * 0.6, rx * 0.6, bot, 0, bot);
  if (cheek) {
    p.quadraticCurveTo(0, bot + 0.5, -rx * 0.4, bot - 1);
    p.quadraticCurveTo(-rx * 0.7, cy + ry * 0.75, -rx - cheek, cy + ry * cheekY);
    p.quadraticCurveTo(-rx - cheek * 0.2, cy + ry * cheekY * 0.6, -rx, cy);
  } else p.bezierCurveTo(-rx * 0.6, bot, -rx, cy + ry * 0.6, -rx, cy);
  p.bezierCurveTo(-rx, cy - ry * 0.55, -rx * 0.62, top, 0, top);
  p.closePath();
  return p;
}
const HEADS = {
  fox: () => smoothHead(16, 15, -44.5, 5, 0.62),
  cat: () => smoothHead(16.5, 14.5, -44, 3, 0.5),
  hare: () => smoothHead(15.5, 15.5, -45),
  owl: () => smoothHead(17.5, 16, -45),
  frog: () => smoothHead(20, 13.5, -42.5),
  bat: () => smoothHead(16, 15.5, -45),
};
// Eye placement per animal: height, spacing and size.
const EYES = { lamb: [-40, 5.5, 1], fox: [-42, 6, 0.95], cat: [-42, 6.2, 1.05], hare: [-42, 6, 1], owl: [-44, 7.5, 1.35], frog: [-52, 9, 1.05], bat: [-43, 6, 0.95] };

function facePath(lx) {
  const p = new Path2D();
  p.moveTo(-10 + lx, -46.5);
  p.bezierCurveTo(-12.5 + lx, -38.5, -8.5 + lx, -30.5, 0 + lx, -30);
  p.bezierCurveTo(8.5 + lx, -30.5, 12.5 + lx, -38.5, 10 + lx, -46.5);
  p.quadraticCurveTo(0 + lx, -51.5, -10 + lx, -46.5);
  p.closePath();
  return p;
}

function earPaths(kind, droop, animal = 'lamb') {
  const out = [];
  const tri = (a, b, c, bend = 0) => {
    const p = new Path2D();
    p.moveTo(a[0], a[1]); p.quadraticCurveTo((a[0] + b[0]) / 2 - bend, (a[1] + b[1]) / 2, b[0], b[1]); p.quadraticCurveTo((b[0] + c[0]) / 2 + bend, (b[1] + c[1]) / 2, c[0], c[1]); p.closePath();
    return p;
  };
  if (animal !== 'lamb') {
    for (const s of [-1, 1]) {
      if (animal === 'fox' || animal === 'cat') {
        const tall = animal === 'fox' ? 1 : 0.75;
        const tip = kind === 'floppy' ? [s * (24 + droop * 0.4), -62 + droop] : [s * 17, -56 - 18 * tall];
        out.push({ s, path: tri([s * 5, -57], tip, [s * 16, -50], s * 1.5), inner: true });
        if (kind === 'tuft') out.push({ s, path: taper(bez(tip, [tip[0] + s * 1, tip[1] - 3], [tip[0] + s * 2, tip[1] - 5], [tip[0] + s * 3, tip[1] - 8], 6), 2.4, 0.6) });
      } else if (animal === 'hare') {
        if (kind === 'floppy') out.push({ s, path: taper(bez([s * 11, -54], [s * 22, -56], [s * 26, -44 + droop], [s * 23, -28 + droop], 12), 9, 5), inner: true });
        else out.push({ s, path: taper(bez([s * 6, -57], [s * 8, -70], [s * (kind === 'tuft' ? 12 : 10), -80], [s * (kind === 'tuft' ? 17 : 13), -88 + droop * 0.5], 12), 9, 4.5), inner: true });
      } else if (animal === 'owl') {
        const up = kind === 'floppy' ? -64 : kind === 'tuft' ? -66 : -72;
        out.push({ s, path: taper(bez([s * 6, -58], [s * 10, -62], [s * 13, up + 3], [s * 17, up], 8), 7, 1) });
      } else if (animal === 'frog') {
        out.push({ s, path: ellipsePath(s * 9, -52.5, 7.2, 6.4), bump: true });
      } else if (animal === 'bat') {
        const tipY = kind === 'floppy' ? -60 + droop : -74;
        out.push({ s, path: tri([s * 6, -57], [s * (kind === 'floppy' ? 28 : 22), tipY], [s * 16, -45], s * -2), inner: true });
      }
    }
    return out;
  }
  for (const s of [-1, 1]) {
    if (kind === 'floppy') {
      out.push({ s, path: taper(bez([s * 12, -46], [s * 20, -46], [s * 26, -40 + droop], [s * 26, -34 + droop], 10), 8, 4.5) });
    } else if (kind === 'perky') {
      out.push({ s, path: taper(bez([s * 11, -49], [s * 18, -53], [s * 24, -55 + droop * 0.4], [s * 29, -52 + droop * 0.4], 10), 8, 1.5) });
    } else {
      out.push({ s, path: ellipsePath(s * 17.5, -47, 5.4, 5.2) });
    }
  }
  return out;
}

function hornPaths(kind) {
  const out = [];
  for (const s of [-1, 1]) {
    if (kind === 'curl') {
      const pts = bez([s * 6, -57], [s * 19, -68], [s * 31, -54], [s * 22, -45], 16);
      const end = bez([s * 22, -45], [s * 18, -41], [s * 14, -46], [s * 17, -49], 6).slice(1);
      out.push({ s, path: taper([...pts, ...end], 8, 2.5), ridge: pts });
    } else if (kind === 'spike') {
      const pts = bez([s * 6, -56], [s * 8, -68], [s * 13, -76], [s * 22, -80], 14);
      out.push({ s, path: taper(pts, 7, 1), ridge: pts });
    } else if (kind === 'antler') {
      const main = bez([s * 6, -56], [s * 10, -66], [s * 15, -74], [s * 21, -82], 12);
      out.push({ s, path: taper(main, 5, 2) });
      out.push({ s, path: taper(bez([s * 10, -65], [s * 7, -70], [s * 4, -73], [s * 2, -78], 8), 3.6, 1.2) });
      out.push({ s, path: taper(bez([s * 15, -73], [s * 19, -73], [s * 23, -72], [s * 27, -74], 8), 3.4, 1.2) });
    } else if (kind === 'nub') {
      out.push({ s, path: taper(bez([s * 6, -56], [s * 7, -60], [s * 8, -62], [s * 10, -64], 8), 7, 3) });
    } else if (kind === 'moth') {
      out.push({ s, path: taper(bez([s * 3, -58], [s * 4, -66], [s * 8, -74], [s * 14, -77], 12), 2.4, 1.4), thin: true });
    }
  }
  return out;
}

function drawWoolCurls(ctx, pal, lookX, back) {
  ctx.strokeStyle = pal.woolCurl;
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  const spots = back
    ? [[-9, -52], [6, -55], [12, -45], [-13, -41], [0, -46], [-4, -38], [8, -36]]
    : [[-12, -53], [7, -57], [14, -48], [-15, -42], [1, -58.5], [-6, -56]];
  for (const [x, y] of spots) {
    ctx.beginPath();
    ctx.arc(x + (back ? 0 : lookX * 0.3), y, 2.3, 0.4, Math.PI * 1.6);
    ctx.stroke();
  }
}

function drawEyes(ctx, kind, pose, pal, geo = EYES.lamb) {
  const lx = pose.lookX * 1.7, ly = pose.lookY * 1.1;
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  const [EY, EX, K] = geo;
  const ex = [-EX, EX];
  ctx.save();
  // Scale eyes about their own centre for animals with bigger or smaller eyes.
  if (K !== 1) { ctx.translate(lx, EY); ctx.scale(K, K); ctx.translate(-lx, -EY); }
  if (pose.dead || pose.hurt) {
    ctx.lineWidth = 2.2;
    for (const s of [-1, 1]) {
      const x = s * 5.5 + lx * 0.3, y = EY;
      ctx.beginPath();
      if (pose.dead) { ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); }
      else { ctx.moveTo(x - s * 3, y - 3.2); ctx.lineTo(x + s * 2.2, y); ctx.lineTo(x - s * 3, y + 3.2); }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  for (let i = 0; i < 2; i++) {
    const x = ex[i] + lx, y = EY + ly;
    if (pose.blink && kind !== 'glow') {
      ctx.lineWidth = 1.9;
      ctx.beginPath(); ctx.moveTo(x - 3.2, y); ctx.quadraticCurveTo(x, y + 2, x + 3.2, y); ctx.stroke();
      continue;
    }
    if (kind === 'glow') {
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.ellipse(x, y, 4.1, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = WISP;
      ctx.beginPath(); ctx.ellipse(x + lx * 0.15, y + 0.4, 1.4, pose.blink ? 0.4 : 2.1, 0, 0, TAU); ctx.fill();
      glow(ctx, x, y, 6, WISP, 0.3);
      continue;
    }
    if (kind === 'button') {
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(x, y, 3.4, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#cdb68a'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(x - 1.4, y - 1.4); ctx.lineTo(x + 1.4, y + 1.4); ctx.moveTo(x + 1.4, y - 1.4); ctx.lineTo(x - 1.4, y + 1.4); ctx.stroke();
      ctx.strokeStyle = INK;
      continue;
    }
    const big = kind === 'bright' ? 1.14 : 1;
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.ellipse(x, y, 3.3 * big, 4.5 * big, 0, 0, TAU); ctx.fill();
    if (kind === 'sleepy') {
      ctx.fillStyle = pal.face;
      ctx.beginPath(); ctx.ellipse(x, y - 3.6, 4.6, 3.4, 0, Math.PI, TAU); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - 4, y - 1.2); ctx.quadraticCurveTo(x, y - 0.4, x + 4, y - 1.2); ctx.stroke();
    }
  }
  ctx.restore();
}

// The lighter muzzle, nose and other face details for each animal.
function drawMuzzle(ctx, animal, lx, pal, flash) {
  const pale = mix(pal.wool, '#fff4e4', 0.72);
  ctx.lineCap = 'round';
  if (animal === 'fox') {
    const m = new Path2D();
    m.moveTo(lx - 15, -40); m.quadraticCurveTo(lx - 8, -38, lx, -36.5); m.quadraticCurveTo(lx + 8, -38, lx + 15, -40);
    m.quadraticCurveTo(lx + 10, -30, lx, -29.5); m.quadraticCurveTo(lx - 10, -30, lx - 15, -40); m.closePath();
    ctx.fillStyle = flash ? '#fff7ea' : pale; ctx.fill(m);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(lx, -35.8, 2.2, 1.5, 0, 0, TAU); ctx.fill();
  } else if (animal === 'cat' || animal === 'hare' || animal === 'bat') {
    ctx.fillStyle = flash ? '#fff7ea' : pale;
    ctx.beginPath(); ctx.ellipse(lx - 3, -34.5, 4.2, 3.2, 0, 0, TAU); ctx.ellipse(lx + 3, -34.5, 4.2, 3.2, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = animal === 'bat' ? INK : mix(pal.earIn, INK, 0.25);
    ctx.beginPath(); ctx.moveTo(lx - 1.8, -37.2); ctx.lineTo(lx + 1.8, -37.2); ctx.lineTo(lx, -35.4); ctx.closePath(); ctx.fill();
    if (animal === 'cat') {
      ctx.strokeStyle = alpha(INK, 0.7); ctx.lineWidth = 0.7;
      for (const sd of [-1, 1]) for (const dy of [-1, 1]) { ctx.beginPath(); ctx.moveTo(lx + sd * 7, -35 + dy); ctx.lineTo(lx + sd * 14, -35.5 + dy * 2.2); ctx.stroke(); }
    }
    if (animal === 'bat') {
      ctx.fillStyle = BONE;
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(lx + sd * 1.8, -32.6); ctx.lineTo(lx + sd * 3.2, -32.6); ctx.lineTo(lx + sd * 2.5, -30.4); ctx.closePath(); ctx.fill(); }
    }
  } else if (animal === 'owl') {
    // A pale heart-shaped facial disc and a small hooked beak.
    const d = new Path2D();
    d.moveTo(lx, -48); d.bezierCurveTo(lx - 6, -54, lx - 16, -50, lx - 14, -42); d.bezierCurveTo(lx - 12, -35, lx - 5, -33, lx, -31);
    d.bezierCurveTo(lx + 5, -33, lx + 12, -35, lx + 14, -42); d.bezierCurveTo(lx + 16, -50, lx + 6, -54, lx, -48); d.closePath();
    ctx.fillStyle = flash ? '#fff7ea' : pale; ctx.fill(d);
    ctx.strokeStyle = alpha(pal.woolShade, 0.8); ctx.lineWidth = 0.8; ctx.stroke(d);
    const b = new Path2D(); b.moveTo(lx - 2, -40); b.lineTo(lx + 2, -40); b.quadraticCurveTo(lx + 1.2, -36, lx, -35); b.quadraticCurveTo(lx - 1.2, -36, lx - 2, -40); b.closePath();
    ctx.lineWidth = 1.2; ctx.strokeStyle = INK; ctx.stroke(b); ctx.fillStyle = flash ? '#fff7ea' : '#d9a441'; ctx.fill(b);
  } else if (animal === 'frog') {
    ctx.fillStyle = flash ? '#fff7ea' : alpha(pale, 0.85);
    ctx.beginPath(); ctx.ellipse(lx, -34, 13, 4.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(lx - 2.4, -40.5, 0.9, 0, TAU); ctx.arc(lx + 2.4, -40.5, 0.9, 0, TAU); ctx.fill();
  }
}

// Healed cuts across the face, one for each close call a bot has won.
const SCARS = [[7.5, -44, 5.5, -36], [-9, -37.5, -4.5, -33.5], [-3, -46.5, 2.5, -43.5]];
function drawScars(ctx, count, lx) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2] of SCARS.slice(0, count)) {
    const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy), nx = -dy / d * 1.6, ny = dx / d * 1.6;
    ctx.beginPath();
    ctx.moveTo(lx + x1, y1); ctx.lineTo(lx + x2, y2);
    for (const k of [0.3, 0.7]) { ctx.moveTo(lx + x1 + dx * k - nx, y1 + dy * k - ny); ctx.lineTo(lx + x1 + dx * k + nx, y1 + dy * k + ny); }
    ctx.strokeStyle = alpha(INK, 0.55); ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#e58a94'; ctx.lineWidth = 0.9; ctx.stroke();
  }
  ctx.restore();
}

function drawMark(ctx, mark, lx, pal, t) {
  if (mark === 'moon') {
    ctx.fillStyle = CANDLE;
    ctx.beginPath(); ctx.arc(lx, -47.5, 3.2, 0, TAU); ctx.fill();
    ctx.fillStyle = pal.face;
    ctx.beginPath(); ctx.arc(lx + 1.5, -48.4, 2.8, 0, TAU); ctx.fill();
    glow(ctx, lx, -47.5, 6, CANDLE, 0.25);
  } else if (mark === 'eye') {
    const open = 0.75 + 0.25 * Math.sin(t * 1.3);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(lx, -51.5); ctx.quadraticCurveTo(lx + 3, -47.5, lx, -43.5 + (1 - open)); ctx.quadraticCurveTo(lx - 3, -47.5, lx, -51.5);
    ctx.fill();
    ctx.fillStyle = WISP;
    ctx.beginPath(); ctx.ellipse(lx, -47.5, 1.1, 1.8 * open, 0, 0, TAU); ctx.fill();
    glow(ctx, lx, -47.5, 7, WISP, 0.45);
  } else if (mark === 'runes') {
    ctx.strokeStyle = alpha(BLOOD, 0.85);
    ctx.lineWidth = 1;
    for (const s of [-1, 1]) {
      const x = s * 8 + lx;
      ctx.beginPath();
      ctx.moveTo(x, -37); ctx.lineTo(x, -33.5);
      ctx.moveTo(x - 1.5, -35.5); ctx.lineTo(x + 1.5, -35.5);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(lx - 2, -49); ctx.lineTo(lx, -46.5); ctx.lineTo(lx + 2, -49); ctx.stroke();
  }
}

function drawCloakSigil(ctx, cloak, pal, t) {
  ctx.lineCap = 'round';
  if (cloak === 'moth') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = pal.cloakLight;
      ctx.beginPath(); ctx.ellipse(s * 12, -11, 3.6, 3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(s * 12, -11, 1.6, 0, TAU); ctx.fill();
      ctx.fillStyle = WISP;
      ctx.beginPath(); ctx.arc(s * 12 - 0.5, -11.5, 0.6, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = alpha(BONE, 0.75);
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(0, -8); ctx.moveTo(-3, -14); ctx.lineTo(0, -11); ctx.lineTo(3, -14); ctx.stroke();
  } else if (cloak === 'thorn') {
    ctx.strokeStyle = pal.cloakDeep;
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(0, -12, 4.5, 0, TAU); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 4.5, -12 + Math.sin(a) * 4.5); ctx.lineTo(Math.cos(a) * 7, -12 + Math.sin(a) * 7); ctx.stroke();
    }
    ctx.fillStyle = alpha(BLOOD, 0.9);
    ctx.beginPath(); ctx.arc(0, -12, 1.4, 0, TAU); ctx.fill();
  } else if (cloak === 'ember') {
    const f = 1 + Math.sin(t * 8) * 0.08;
    ctx.fillStyle = CANDLE;
    ctx.beginPath();
    ctx.moveTo(0, -18 * f + 2); ctx.bezierCurveTo(4.5, -14, 3.5, -9, 0, -8); ctx.bezierCurveTo(-3.5, -9, -4.5, -14, 0, -18 * f + 2);
    ctx.fill();
    ctx.fillStyle = '#fff1c9';
    ctx.beginPath(); ctx.ellipse(0, -10.5, 1.3, 2, 0, 0, TAU); ctx.fill();
    glow(ctx, 0, -12, 9, CANDLE, 0.35);
  } else if (cloak === 'bell') {
    ctx.strokeStyle = alpha(BONE, 0.8);
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(0, -12, 5, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -12, 2.2, 0, TAU); ctx.stroke();
  } else if (cloak === 'raven') {
    // A single black feather with a pale quill.
    const f = new Path2D();
    f.moveTo(0, -19); f.quadraticCurveTo(5, -14, 1.5, -7); f.lineTo(0, -6); f.lineTo(-1.5, -7); f.quadraticCurveTo(-5, -14, 0, -19); f.closePath();
    ctx.fillStyle = mix(INK, pal.cloak, 0.25); ctx.fill(f);
    ctx.strokeStyle = alpha(BONE, 0.85); ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, -5); ctx.stroke();
    ctx.strokeStyle = alpha(WISP, 0.7); ctx.lineWidth = 0.6;
    for (const y of [-15, -12, -9]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(-2.5, y - 1.5); ctx.moveTo(0, y); ctx.lineTo(2.5, y - 1.5); ctx.stroke(); }
  } else if (cloak === 'bone') {
    // A little ribcage sewn on the front.
    ctx.strokeStyle = alpha(BONE, 0.9); ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(0, -6); ctx.stroke();
    for (const [y, w] of [[-16, 6], [-13, 7], [-10, 6.5], [-7.5, 5]]) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(-w, y - 1, -w + 1, y + 2.5); ctx.moveTo(0, y); ctx.quadraticCurveTo(w, y - 1, w - 1, y + 2.5); ctx.stroke();
    }
  } else if (cloak === 'tide') {
    ctx.strokeStyle = alpha(WISP, 0.85); ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU * 1.6, r = 1 + i * 0.25; const x = Math.cos(a + t) * r, y = -12 + Math.sin(a + t) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
    glow(ctx, 0, -12, 8, WISP, 0.2);
  } else if (cloak === 'star') {
    const k = 1 + Math.sin(t * 3) * 0.08;
    ctx.fillStyle = CANDLE;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = -Math.PI / 2 + i * Math.PI / 4, r = (i % 2 ? 2 : 6.5) * k; const x = Math.cos(a) * r, y = -12 + Math.sin(a) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fill();
    glow(ctx, 0, -12, 10, CANDLE, 0.35);
    ctx.fillStyle = alpha(BONE, 0.8);
    for (const [x, y] of [[-9, -16], [8, -8], [-7, -6]]) { ctx.beginPath(); ctx.arc(x, y, 0.9, 0, TAU); ctx.fill(); }
  } else if (cloak === 'ash') {
    ctx.fillStyle = alpha(INK, 0.35);
    ctx.beginPath(); ctx.ellipse(-2, -11, 7, 5, 0.4, 0, TAU); ctx.fill();
    for (const [x, y, ph] of [[-5, -14, 0], [3, -9, 1.7], [0, -16, 3.1], [5, -15, 4.4]]) {
      const a = 0.5 + 0.5 * Math.sin(t * 4 + ph);
      ctx.fillStyle = alpha('#ff8a3a', 0.4 + 0.6 * a);
      ctx.beginPath(); ctx.arc(x, y, 1 + a * 0.4, 0, TAU); ctx.fill();
    }
  } else if (DEEP_SIGILS[cloak]) {
    DEEP_SIGILS[cloak](ctx, pal, t);
  } else if (ABYSS_SIGILS[cloak]) {
    ABYSS_SIGILS[cloak](ctx, pal, t);
  } else {
    ctx.strokeStyle = alpha('#3a2a1c', 0.8);
    ctx.lineWidth = 1;
    for (const [x, y] of [[-8, -14], [7, -10], [-3, -8]]) {
      ctx.beginPath(); ctx.moveTo(x - 2, y - 2); ctx.lineTo(x + 2, y + 2); ctx.moveTo(x + 2, y - 2); ctx.lineTo(x - 2, y + 2); ctx.stroke();
    }
  }
}

function drawTalisman(ctx, sway, flash) {
  ctx.save();
  ctx.translate(-11, -14);
  ctx.rotate(sway);
  ctx.scale(0.85, 0.85);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 4); ctx.stroke();
  const p = new Path2D();
  p.moveTo(-2.6, 4); p.lineTo(2.6, 4); p.lineTo(2.6, 13); p.lineTo(0, 11.5); p.lineTo(-2.6, 13); p.closePath();
  inkStroke(ctx, p, 2.2);
  ctx.fillStyle = flash ? '#fff7ea' : '#efe0bd';
  ctx.fill(p);
  if (!flash) {
    ctx.strokeStyle = BLOOD;
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-1.2, 6); ctx.lineTo(1.2, 6); ctx.moveTo(0, 6); ctx.lineTo(0, 10); ctx.moveTo(-1.2, 8.5); ctx.lineTo(1.2, 9.5); ctx.stroke();
  }
  ctx.restore();
}

function drawHalo(ctx, t, flash, ol) {
  const y = -70 + Math.sin(t * 2) * 1.5;
  ctx.save();
  if (!flash) glow(ctx, 0, y, 18, WISP, 0.25);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.8 + ol;
  ctx.beginPath(); ctx.ellipse(0, y, 13, 4, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = flash ? '#fff7ea' : '#3a2436';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.fillStyle = flash ? '#fff7ea' : '#3a2436';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + t * 0.6;
    const x = Math.cos(a) * 13, yy = y + Math.sin(a) * 4;
    if (Math.sin(a) > 0.2) continue;
    ctx.beginPath(); ctx.moveTo(x - 1.6, yy); ctx.lineTo(x, yy - 5); ctx.lineTo(x + 1.6, yy); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (!flash) {
    ctx.strokeStyle = alpha(WISP, 0.85);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, y, 13, 4, 0, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- higher-level weapons
// Each draws along +x from the grip at the origin, like the five originals.
function paintParts(ctx, parts, ol, F) {
  for (const [p] of parts) inkStroke(ctx, p, ol * 2);
  for (const [p, c] of parts) { ctx.fillStyle = F(c); ctx.fill(p); }
}
const NEW_WEAPONS = {
  flail(ctx, ol, flash, F) {
    const grip = new Path2D(); grip.roundRect(-6, -2.4, 16, 4.8, 2);
    const cap = new Path2D(); cap.roundRect(9, -3.4, 4, 6.8, 1.2);
    const links = [];
    for (let i = 0; i < 5; i++) links.push(ellipsePath(16 + i * 4.6, Math.sin(i * 0.9) * 1.5, 2.6, 1.6, i % 2 ? 1.2 : 0));
    const ball = new Path2D();
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? 6.5 : 9.5; const x = 42 + Math.cos(a) * r, y = Math.sin(a) * r; if (i) ball.lineTo(x, y); else ball.moveTo(x, y); }
    ball.closePath();
    const core = ellipsePath(42, 0, 6.6, 6.6);
    paintParts(ctx, [[grip, '#5b3d36'], [cap, CANDLE], ...links.map((l) => [l, '#9d95a6']), [ball, '#6a6374'], [core, '#5f5869']], ol, F);
    if (!flash) { glow(ctx, 42, 0, 7, BLOOD, 0.25); ctx.fillStyle = alpha(BONE, 0.7); ctx.beginPath(); ctx.arc(40, -2, 1.6, 0, TAU); ctx.fill(); }
  },
  sickles(ctx, ol, flash, F) {
    const grip = new Path2D(); grip.roundRect(-5, -2, 12, 4, 2);
    const blade = new Path2D();
    blade.moveTo(6, -1.5); blade.bezierCurveTo(14, -3, 22, -12, 18, -22); blade.bezierCurveTo(22, -14, 18, -4, 7, 2); blade.closePath();
    const ring = new Path2D(); ring.arc(-6.5, 0, 2.6, 0, TAU);
    paintParts(ctx, [[grip, '#3a2436'], [blade, '#d8d2c8'], [ring, CANDLE]], ol, F);
    if (!flash) { ctx.strokeStyle = alpha(BLOOD, 0.9); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(16, -8); ctx.quadraticCurveTo(19, -13, 18, -19); ctx.stroke(); }
  },
  whip(ctx, ol, flash, F) {
    const grip = new Path2D(); grip.roundRect(-6, -2.6, 14, 5.2, 2.4);
    const lash = taper(bez([8, 0], [22, -10], [30, 12], [52, -2], 18), 3.6, 0.8);
    const knot = ellipsePath(9, 0, 3, 3);
    paintParts(ctx, [[grip, '#4e3546'], [lash, '#6e4d33'], [knot, CANDLE]], ol, F);
    if (!flash) { ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 0.8; for (const x of [-3, 1, 5]) { ctx.beginPath(); ctx.moveTo(x, -2.6); ctx.lineTo(x + 1.5, 2.6); ctx.stroke(); } }
  },
  bow(ctx, ol, flash, F) {
    // Held across the aim: the stave curves around the grip.
    const stave = taper(bez([2, -26], [16, -16], [16, 16], [2, 26], 18), 2.2, 2.2);
    const grip = new Path2D(); grip.roundRect(10, -4, 5, 8, 1.6);
    paintParts(ctx, [[stave, '#5a3f2c'], [grip, BLOOD]], ol, F);
    ctx.strokeStyle = F(BONE); ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(2, -26); ctx.lineTo(-2, 0); ctx.lineTo(2, 26); ctx.stroke();
    if (!flash) {
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(30, 0); ctx.stroke();
      ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = BONE; ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(29, -2.5); ctx.lineTo(29, 2.5); ctx.closePath(); ctx.fill();
      glow(ctx, 9, -14, 5, WISP, 0.25);
    }
  },
  chakram(ctx, ol, flash, F) {
    const ring = new Path2D();
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? 11 : 14.5; const x = 14 + Math.cos(a) * r, y = Math.sin(a) * r; if (i) ring.lineTo(x, y); else ring.moveTo(x, y); }
    ring.closePath();
    ring.moveTo(14 + 6.5, 0); ring.arc(14, 0, 6.5, 0, TAU, true);
    inkStroke(ctx, ring, ol * 2);
    ctx.fillStyle = F('#d8d2c8'); ctx.fill(ring, 'evenodd');
    if (!flash) { ctx.strokeStyle = alpha(WISP, 0.9); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(14, 0, 9, 0, TAU); ctx.stroke(); }
    ctx.strokeStyle = F(CANDLE); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(7.5, 0); ctx.stroke();
  },
  lantern(ctx, ol, flash, F) {
    const pole = new Path2D(); pole.roundRect(-8, -2, 40, 4, 2);
    const hook = new Path2D(); hook.arc(32, 4, 4, -Math.PI / 2, Math.PI / 2, false); hook.lineTo(32, 6); hook.arc(32, 4, 2, Math.PI / 2, -Math.PI / 2, true); hook.closePath();
    const cage = new Path2D(); cage.moveTo(28, 8); cage.lineTo(40, 8); cage.lineTo(38, 24); cage.lineTo(30, 24); cage.closePath();
    const roof = new Path2D(); roof.moveTo(26, 9); roof.lineTo(34, 3); roof.lineTo(42, 9); roof.closePath();
    paintParts(ctx, [[pole, '#4a3426'], [hook, '#6a6374'], [cage, '#3a3346'], [roof, '#5f5869']], ol, F);
    if (!flash) {
      glow(ctx, 34, 16, 14, '#7fe0a0', 0.55);
      ctx.fillStyle = '#c8ffd8'; ctx.beginPath(); ctx.ellipse(34, 17, 2.6, 4.2, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(34, 8); ctx.lineTo(34, 24); ctx.stroke();
    }
  },
  rapier(ctx, ol, flash, F) {
    const blade = new Path2D(); blade.moveTo(7, -1.4); blade.lineTo(50, -0.4); blade.lineTo(54, 0); blade.lineTo(50, 0.4); blade.lineTo(7, 1.4); blade.closePath();
    const cup = new Path2D(); cup.arc(6, 0, 6, -Math.PI / 2 - 0.3, Math.PI / 2 + 0.3); cup.closePath();
    const swept = new Path2D(); swept.moveTo(6, -6); swept.bezierCurveTo(-2, -9, -6, -2, -4, 2.5); swept.lineTo(-2.5, 2); swept.bezierCurveTo(-3.5, -1, -1, -6, 6, -4); swept.closePath();
    const grip = new Path2D(); grip.roundRect(-6, -1.8, 9, 3.6, 1.6);
    const pommel = ellipsePath(-7, 0, 2.4, 2.4);
    paintParts(ctx, [[grip, '#3a2436'], [pommel, CANDLE], [blade, '#e6e0d4'], [cup, '#c08a2b'], [swept, CANDLE]], ol, F);
  },
  anchor(ctx, ol, flash, F) {
    const shank = new Path2D(); shank.roundRect(-8, -2.6, 42, 5.2, 2);
    const ring = new Path2D(); ring.arc(-10, 0, 4.5, 0, TAU); ring.arc(-10, 0, 2.2, 0, TAU, true);
    const stock = new Path2D(); stock.roundRect(0, -9, 3.6, 18, 1.2);
    const arms = new Path2D();
    arms.moveTo(34, -3); arms.bezierCurveTo(40, -6, 40, -16, 32, -20); arms.lineTo(36, -13); arms.bezierCurveTo(36, -9, 34, -6, 31, -5);
    arms.lineTo(31, 5); arms.bezierCurveTo(34, 6, 36, 9, 36, 13); arms.lineTo(32, 20); arms.bezierCurveTo(40, 16, 40, 6, 34, 3); arms.closePath();
    paintParts(ctx, [[shank, '#5f5869'], [stock, '#6e4d33'], [arms, '#5f5869']], ol, F);
    inkStroke(ctx, ring, ol * 2); ctx.fillStyle = F('#8a8290'); ctx.fill(ring, 'evenodd');
    if (!flash) { ctx.fillStyle = alpha('#c8875f', 0.6); for (const [x, y] of [[14, 1], [24, -1], [35, 10]]) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, TAU); ctx.fill(); } }
  },
  mirror(ctx, ol, flash, F) {
    const blade = new Path2D(); blade.moveTo(6, -4); blade.lineTo(34, -3.4); blade.lineTo(42, 0); blade.lineTo(34, 3.4); blade.lineTo(6, 4); blade.closePath();
    const guard = new Path2D(); guard.moveTo(4, -8); guard.lineTo(7, -8); guard.lineTo(7, 8); guard.lineTo(4, 8); guard.closePath();
    const grip = new Path2D(); grip.roundRect(-6, -2, 10, 4, 2);
    paintParts(ctx, [[grip, '#2f2934'], [blade, '#cfe2f5'], [guard, '#9d95a6']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(blade); ctx.fillStyle = alpha('#ffffff', 0.55); ctx.beginPath(); ctx.moveTo(12, -4); ctx.lineTo(18, -4); ctx.lineTo(10, 4); ctx.lineTo(4, 4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(24, -4); ctx.lineTo(27, -4); ctx.lineTo(21, 4); ctx.lineTo(18, 4); ctx.closePath(); ctx.fill(); ctx.restore();
      glow(ctx, 30, 0, 10, '#d8e8ff', 0.3);
    }
  },
  maul(ctx, ol, flash, F) {
    const handle = new Path2D(); handle.roundRect(-6, -2.5, 34, 5, 2.2);
    const head = new Path2D();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + Math.PI / 8, r = 13; const x = 34 + Math.cos(a) * r * 0.75, y = Math.sin(a) * r; if (i) head.lineTo(x, y); else head.moveTo(x, y); }
    head.closePath();
    paintParts(ctx, [[handle, '#2f2934'], [head, '#241a2e']], ol, F);
    if (!flash) {
      const g = ctx.createRadialGradient(34, 0, 0, 34, 0, 7);
      g.addColorStop(0, '#000000'); g.addColorStop(0.6, '#3d2160'); g.addColorStop(1, alpha('#7b4fb8', 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(34, 0, 7, 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha('#b89be8', 0.9); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(34, 0, 7.5, 0.3, 2.4); ctx.stroke();
      glow(ctx, 34, 0, 12, '#7b4fb8', 0.35);
    }
  },
};

// ---------------------------------------------------------------- weapons

export function drawWeapon(ctx, weapon, ol, flash) {
  weapon = weaponArt(weapon);
  const F = (c) => (flash ? '#fff7ea' : c);
  const parts = [];
  if (weapon === 'sword') {
    const blade = new Path2D();
    blade.moveTo(6, -3.6); blade.lineTo(32, -3); blade.lineTo(40, 0); blade.lineTo(32, 3); blade.lineTo(6, 3.6); blade.closePath();
    const guard = new Path2D();
    guard.moveTo(4, -2); guard.bezierCurveTo(3, -6, 7, -9, 8.5, -6.5); guard.bezierCurveTo(7, -6, 6, -4, 6.5, -2);
    guard.lineTo(6.5, 2); guard.bezierCurveTo(6, 4, 7, 6, 8.5, 6.5); guard.bezierCurveTo(7, 9, 3, 6, 4, 2); guard.closePath();
    const grip = new Path2D(); grip.roundRect(-6, -2.1, 10.5, 4.2, 2);
    const pommel = ellipsePath(-7.5, 0, 2.8, 2.8);
    parts.push([grip, '#5b3d36'], [pommel, WISP], [blade, '#e6e0d4'], [guard, CANDLE]);
    for (const [p] of parts) inkStroke(ctx, p, ol * 2);
    for (const [p, c] of parts) { ctx.fillStyle = F(c); ctx.fill(p); }
    if (!flash) {
      ctx.save(); ctx.clip(blade); ctx.fillStyle = '#b8afc0'; ctx.fillRect(6, 0, 36, 5); ctx.restore();
      ctx.strokeStyle = alpha(WISP, 0.9); ctx.lineWidth = 0.9; ctx.lineCap = 'round';
      for (const x of [12, 18, 24]) { ctx.beginPath(); ctx.moveTo(x, -1.2); ctx.lineTo(x + 2, 0); ctx.lineTo(x, 1.2); ctx.stroke(); }
      ctx.strokeStyle = '#5b3d36'; ctx.lineWidth = 0.8;
      for (const x of [-4, -1, 2]) { ctx.beginPath(); ctx.moveTo(x, -2); ctx.lineTo(x + 1.5, 2); ctx.stroke(); }
    }
  } else if (weapon === 'hammer') {
    const handle = new Path2D(); handle.roundRect(-6, -2.5, 33, 5, 2.2);
    const head = new Path2D();
    head.moveTo(24, -11); head.quadraticCurveTo(31, -14, 39, -11); head.lineTo(40, 11); head.quadraticCurveTo(31, 14, 23, 11); head.closePath();
    const band = new Path2D(); band.roundRect(21, -6, 3.5, 12, 1);
    parts.push([handle, '#6e4d33'], [head, '#5f5869'], [band, CANDLE]);
    for (const [p] of parts) inkStroke(ctx, p, ol * 2);
    for (const [p, c] of parts) { ctx.fillStyle = F(c); ctx.fill(p); }
    if (!flash) {
      ctx.save(); ctx.clip(head); ctx.fillStyle = '#463f52'; ctx.fillRect(33, -14, 10, 28); ctx.fillStyle = '#7f788b'; ctx.fillRect(23, -14, 4, 28); ctx.restore();
      ctx.strokeStyle = alpha(WISP, 0.95); ctx.lineWidth = 1.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(29, -5); ctx.lineTo(31.5, 0); ctx.lineTo(29, 5); ctx.moveTo(33, -4); ctx.lineTo(33, 4); ctx.stroke();
      glow(ctx, 31, 0, 8, WISP, 0.25);
      ctx.strokeStyle = '#4a3222'; ctx.lineWidth = 0.9;
      for (const x of [-3, 1, 5, 9]) { ctx.beginPath(); ctx.moveTo(x, -2.5); ctx.lineTo(x + 2, 2.5); ctx.stroke(); }
    }
  } else if (weapon === 'scythe') {
    const handle = new Path2D(); handle.roundRect(-8, -2, 46, 4, 2);
    const blade = new Path2D();
    blade.moveTo(36, -2); blade.bezierCurveTo(32, -16, 20, -24, 6, -24); blade.bezierCurveTo(18, -19, 27, -12, 31, -1); blade.closePath();
    const collar = new Path2D(); collar.roundRect(33, -4.5, 6, 9, 1.5);
    parts.push([handle, '#4a3426'], [blade, '#d8d2c8'], [collar, CANDLE]);
    for (const [p] of parts) inkStroke(ctx, p, ol * 2);
    for (const [p, c] of parts) { ctx.fillStyle = F(c); ctx.fill(p); }
    if (!flash) {
      ctx.save(); ctx.clip(blade); ctx.fillStyle = '#9d95a6'; ctx.beginPath(); ctx.ellipse(22, -9, 14, 5, -0.5, 0, TAU); ctx.fill(); ctx.restore();
      ctx.strokeStyle = alpha(WISP, 0.9); ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(14, -20); ctx.quadraticCurveTo(24, -17, 29, -8); ctx.stroke();
      ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 0.8;
      for (const x of [-5, -1, 3]) { ctx.beginPath(); ctx.moveTo(x, -2); ctx.lineTo(x + 1.5, 2); ctx.stroke(); }
    }
  } else if (weapon === 'spear') {
    const shaft = new Path2D(); shaft.roundRect(-12, -1.8, 52, 3.6, 1.8);
    const head = new Path2D();
    head.moveTo(38, 0); head.quadraticCurveTo(44, -6, 58, 0); head.quadraticCurveTo(44, 6, 38, 0); head.closePath();
    const tassel = taper(bez([36, 1], [34, 5], [32, 8], [31, 12], 6), 4, 1.5);
    const band = new Path2D(); band.roundRect(34, -3, 4, 6, 1);
    parts.push([shaft, '#5a3f2c'], [tassel, BLOOD], [head, '#e6e0d4'], [band, CANDLE]);
    for (const [p] of parts) inkStroke(ctx, p, ol * 2);
    for (const [p, c] of parts) { ctx.fillStyle = F(c); ctx.fill(p); }
    if (!flash) {
      ctx.save(); ctx.clip(head); ctx.fillStyle = '#b8afc0'; ctx.fillRect(38, 0, 22, 6); ctx.restore();
      ctx.strokeStyle = alpha(WISP, 0.9); ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(41, 0); ctx.lineTo(54, 0); ctx.stroke();
    }
  } else if (NEW_WEAPONS[weapon]) {
    NEW_WEAPONS[weapon](ctx, ol, flash, F);
  } else if (DEEP_WEAPONS[weapon]) {
    DEEP_WEAPONS[weapon](ctx, ol, flash, F);
  } else if (ABYSS_WEAPONS[weapon]) {
    ABYSS_WEAPONS[weapon](ctx, ol, flash, F);
  } else {
    const blade = new Path2D();
    blade.moveTo(4, -2.4); blade.bezierCurveTo(12, -6, 19, -5, 24, 1); blade.bezierCurveTo(17, -1, 11, 1, 4, 2.6); blade.closePath();
    const guard = new Path2D(); guard.arc(3, 0, 5, -Math.PI / 2, Math.PI / 2); guard.arc(1.5, 0, 3.6, Math.PI / 2, -Math.PI / 2, true); guard.closePath();
    const grip = new Path2D(); grip.roundRect(-5, -1.7, 7, 3.4, 1.7);
    const ring = new Path2D(); ring.arc(-6.5, 0, 2.4, 0, TAU);
    parts.push([grip, '#4e3546'], [blade, '#e6e0d4'], [guard, BLOOD]);
    inkStroke(ctx, ring, ol * 2);
    ctx.strokeStyle = F(CANDLE); ctx.lineWidth = 1.4; ctx.stroke(ring);
    for (const [p] of parts) inkStroke(ctx, p, ol * 2);
    for (const [p, c] of parts) { ctx.fillStyle = F(c); ctx.fill(p); }
    if (!flash) {
      ctx.save(); ctx.clip(blade); ctx.fillStyle = '#b8afc0'; ctx.beginPath(); ctx.ellipse(16, 2, 10, 2.5, 0.15, 0, TAU); ctx.fill(); ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- vessel

// Proportions. Parts are authored at a taller scale and then squashed into a
// compact, round body with a big head that sits low, chibi style.
const BODY_SX = 1.1, BODY_SY = 0.7;
const HEAD_K = 1.04, HEAD_SRC_Y = -45.5, HEAD_Y = -35.5;
const HEAD_TY = HEAD_Y - HEAD_SRC_Y * HEAD_K;
const BODY_M = new DOMMatrix([BODY_SX, 0, 0, BODY_SY, 0, 0]);
const HEAD_M = new DOMMatrix([HEAD_K, 0, 0, HEAD_K, 0, HEAD_TY]);
const xf = (p, m) => { const q = new Path2D(); q.addPath(p, m); return q; };
const B = (x, y) => [x * BODY_SX, y * BODY_SY];
// hats.js paints the boss hats. It needs the creature art, which needs this file.
let drawHat = null;
export const setHatArt = (fn) => { drawHat = fn; };
export const VESSEL_TOP = -58; // height of the head top above the feet

/**
 * Draw a vessel with its feet at (0, 0) in the current transform.
 * pose: { look, loadout, facing (+1/-1), back, t, walk, hop, tilt, sx, sy, sway,
 *   flash, hurt, dead, deadT, blink, lookX, lookY, weaponAngle, showWeapon,
 *   weaponFront, cast, castColor, roll, mouth, glow, alpha }
 */
export function drawVessel(ctx, pose, ol = 1.6) {
  const look = pose.look;
  const pal = palette(look);
  const cloak = cloakArt(pose.loadout?.cloak || 'none');
  const flash = pose.flash;
  const W = (c) => (flash ? '#fff7ea' : c);
  ctx.save();
  if (pose.alpha !== undefined) ctx.globalAlpha *= pose.alpha;
  if (cloak === 'ghost' && !flash) ctx.globalAlpha *= 0.72;
  if (pose.dead) {
    ctx.translate(pose.facing * 6, -4);
    ctx.rotate(pose.facing * -Math.PI / 2 * Math.min(1, pose.deadT * 4));
  }
  ctx.translate(0, -pose.hop);
  ctx.rotate(pose.tilt);
  if (pose.roll) {
    ctx.translate(0, -24);
    ctx.rotate(pose.roll);
    ctx.translate(0, 24);
  }
  ctx.scale(pose.sx * pose.facing, pose.sy);
  const aura = !flash && !pose.dead ? DEEP_AURAS[cloak] || ABYSS_AURAS[cloak] : null;
  if (aura?.back) { ctx.save(); aura.back(ctx, pose); ctx.restore(); }

  const [handX, handY] = B(12, pose.cast ? -30 : -18);
  const weaponDraw = () => {
    if (!pose.showWeapon) return;
    ctx.save();
    ctx.translate(handX, handY + 1);
    ctx.scale(pose.facing * 0.88, 0.88);
    ctx.rotate(pose.weaponAngle);
    drawWeapon(ctx, pose.loadout.weapon, ol, flash);
    ctx.restore();
  };

  const lx = pose.back ? 0 : pose.lookX * 0.9;
  const droop = pose.hurt ? 4 : Math.sin(pose.t * 2.2) * 1.2;
  const step = Math.sin(pose.walk) * 2.6;
  // Little hoof nubs that peek out under the robe.
  const feet = [
    ellipsePath(-6.5 + step * 0.6, -2.4 - Math.max(0, step) * 0.9, 5.4, 3.7),
    ellipsePath(6.5 - step * 0.6, -2.4 - Math.max(0, -step) * 0.9, 5.4, 3.7),
  ];
  const robe = xf(robePath(cloak), BODY_M);
  const mantle = xf(mantlePath(), BODY_M);
  const armY = pose.cast ? -31 : -18;
  const sleeve = xf(taper(bez([8, -27], [11, -25], [12, armY - 2], [12, armY], 6), 7, 6), BODY_M);
  const hand = ellipsePath(handX + 0.4, handY + 1, 3.7, 3.5);
  const backSleeve = pose.cast ? xf(taper(bez([-8, -27], [-11, -25], [-12, armY - 2], [-12, armY], 6), 7, 6), BODY_M) : null;
  const backHand = pose.cast ? ellipsePath(-handX - 0.4, handY + 1, 3.7, 3.5) : null;
  const animal = HEADS[look.kind] ? look.kind : 'lamb';
  const headSrc = animal === 'lamb' ? cloud(0, HEAD_SRC_Y, 17, 12, 0.95, look.wool.length) : HEADS[animal]();
  const head = xf(headSrc, HEAD_M);
  const ears = earPaths(look.ears, droop, animal);
  const horns = look.horns !== 'none' && look.horns !== 'halo' ? hornPaths(look.horns) : [];

  // Silhouette pass: one heavy ink outline around everything.
  const sil = [...feet, robe, mantle, sleeve, hand, head, ...ears.map((e) => xf(e.path, HEAD_M)), ...horns.map((h) => xf(h.path, HEAD_M))];
  if (backSleeve) sil.push(backSleeve, backHand);
  for (const p of sil) inkStroke(ctx, p, ol * 2 + 0.6);

  if (pose.showWeapon && !pose.weaponFront) weaponDraw();

  // Feet.
  for (const p of feet) {
    inkStroke(ctx, p, 1.8);
    if (flash) { ctx.fillStyle = W(''); ctx.fill(p); } else shade3(ctx, p, pal.hoof, mix(pal.hoof, INK, 0.5), pal.hoofLight, 2, 1.4);
  }

  // Head-space drawing helpers (ears, horns) use the head's own coordinates.
  const inHead = (fn) => { ctx.save(); ctx.transform(HEAD_K, 0, 0, HEAD_K, 0, HEAD_TY); fn(); ctx.restore(); };
  const drawEars = () => inHead(() => {
    for (const e of ears) {
      inkStroke(ctx, e.path, 1.8);
      if (flash) { ctx.fillStyle = W(''); ctx.fill(e.path); continue; }
      shade3(ctx, e.path, pal.wool, pal.woolShade, pal.woolLight, 2.4, 1.2);
      if (e.inner && !pose.back) {
        ctx.save(); ctx.clip(e.path);
        ctx.fillStyle = pal.earIn;
        ctx.translate(e.s * 1.5, 2.5);
        ctx.fill(e.path);
        ctx.restore();
      } else if (animal === 'lamb' && look.ears !== 'tuft' && !pose.back) {
        ctx.save(); ctx.clip(e.path);
        ctx.fillStyle = pal.earIn;
        ctx.translate(0, 1.6);
        ctx.scale(0.62, 0.6);
        ctx.translate(e.s * 14, -30);
        ctx.fill(e.path);
        ctx.restore();
      }
    }
  });
  const drawHorns = () => inHead(() => {
    for (const h of horns) {
      inkStroke(ctx, h.path, 1.8);
      if (flash) { ctx.fillStyle = W(''); ctx.fill(h.path); continue; }
      shade3(ctx, h.path, pal.horn, pal.hornShade, pal.hornLight, 2.2, 1.1);
      if (h.ridge) {
        ctx.save(); ctx.clip(h.path);
        ctx.strokeStyle = alpha(pal.hornShade, 0.9);
        ctx.lineWidth = 1;
        for (let i = 2; i < h.ridge.length - 2; i += 2) {
          const [x, y] = h.ridge[i], [x2, y2] = h.ridge[i + 1];
          const tx = x2 - x, ty = y2 - y, d = Math.hypot(tx, ty) || 1;
          ctx.beginPath(); ctx.moveTo(x - ty / d * 4, y + tx / d * 4); ctx.lineTo(x + ty / d * 4, y - tx / d * 4); ctx.stroke();
        }
        ctx.restore();
      }
      if (h.thin) {
        const s = h.s;
        const leaf = new Path2D();
        leaf.moveTo(s * 9, -76); leaf.quadraticCurveTo(s * 16, -84, s * 22, -76); leaf.quadraticCurveTo(s * 16, -70, s * 9, -76); leaf.closePath();
        inkStroke(ctx, leaf, ol * 2);
        shade3(ctx, leaf, '#dcc59a', '#a88d63', '#fff3d6', 1.6, 1);
        ctx.strokeStyle = alpha('#8a7150', 0.9); ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(s * 10, -76); ctx.lineTo(s * 21, -76);
        for (const x of [12, 15, 18]) { ctx.moveTo(s * x, -76); ctx.lineTo(s * (x + 1.5), -79); ctx.moveTo(s * x, -76); ctx.lineTo(s * (x + 1.5), -73); }
        ctx.stroke();
      }
    }
  });
  const frogBumps = animal === 'frog';
  if (pose.back) drawHorns();
  if (!pose.back && !frogBumps) drawEars();

  // Back arm, raised when casting.
  if (backSleeve) {
    inkStroke(ctx, backSleeve, 1.8);
    if (flash) { ctx.fillStyle = W(''); ctx.fill(backSleeve); } else shade3(ctx, backSleeve, pal.cloakShade, pal.cloakDeep, pal.cloak, 2, 1);
    inkStroke(ctx, backHand, 1.8);
    ctx.fillStyle = W(pal.wool); ctx.fill(backHand);
  }

  // Robe: a round little dumpling with folds and its cloak sigil.
  inkStroke(ctx, robe, 2);
  if (flash) { ctx.fillStyle = W(''); ctx.fill(robe); } else {
    shade3(ctx, robe, pal.cloak, pal.cloakShade, pal.cloakLight, 4.5, 1.8);
    ctx.save(); ctx.clip(robe);
    if (DEEP_MATERIALS[cloak]) DEEP_MATERIALS[cloak](ctx, pal, pose.t);
    else if (ABYSS_MATERIALS[cloak]) ABYSS_MATERIALS[cloak](ctx, pal, pose.t);
    ctx.strokeStyle = alpha(pal.cloakDeep, 0.85);
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, c, e] of [[[-7, -21], [-10, -13], [-9, -5]], [[4, -21], [7, -12], [6, -4]]]) {
      ctx.moveTo(...B(...a)); ctx.quadraticCurveTo(...B(...c), ...B(...e));
    }
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.translate(0, -12 * BODY_SY + 0.5);
    ctx.scale(0.82, 0.82);
    ctx.translate(0, 12);
    drawCloakSigil(ctx, cloak, pal, pose.t);
    ctx.restore();
  }

  // Mantle over the shoulders, trimmed with stitches.
  inkStroke(ctx, mantle, 1.8);
  if (flash) { ctx.fillStyle = W(''); ctx.fill(mantle); } else {
    shade3(ctx, mantle, pal.cloakShade, pal.cloakDeep, pal.cloak, 2.2, 1.3);
    ctx.save(); ctx.clip(mantle);
    ctx.strokeStyle = alpha(BONE, 0.7);
    ctx.lineWidth = 0.9;
    ctx.setLineDash([1.6, 2.2]);
    ctx.beginPath();
    ctx.moveTo(...B(-17, -24));
    for (const [c, e] of [[[-13, -20.5], [-9, -23]], [[-4, -19.5], [0, -22]], [[4, -19.5], [9, -23]], [[13, -20.5], [17, -24]]]) ctx.quadraticCurveTo(...B(...c), ...B(...e));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  if (!flash) drawTalisman(ctx, pose.sway ?? Math.sin(pose.t * 2.6) * 0.15, flash);

  // Front arm and hand.
  inkStroke(ctx, sleeve, 1.8);
  if (flash) { ctx.fillStyle = W(''); ctx.fill(sleeve); } else shade3(ctx, sleeve, pal.cloak, pal.cloakShade, pal.cloakLight, 2, 1);
  inkStroke(ctx, hand, 1.8);
  if (flash) { ctx.fillStyle = W(''); ctx.fill(hand); } else shade3(ctx, hand, pal.wool, pal.woolShade, pal.woolLight, 1.6, 0.9);

  if (pose.back) drawEars();

  // Head: a big wool cloud with curls (or a smooth animal head), then the face.
  inkStroke(ctx, head, 1.6);
  if (flash) { ctx.fillStyle = W(''); ctx.fill(head); } else shade3(ctx, head, pal.wool, pal.woolShade, pal.woolLight, 5, 2);
  if (frogBumps && !pose.back) drawEars();
  inHead(() => {
    if (!flash) {
      if (animal === 'lamb') drawWoolCurls(ctx, pal, lx, pose.back);
      else if (!pose.back) {
        // A few fur strokes so the smooth heads aren't flat.
        ctx.strokeStyle = alpha(pal.woolShade, 0.8); ctx.lineWidth = 1; ctx.lineCap = 'round';
        for (const [x, y] of [[-9, -55], [-5, -57.5], [8, -54]]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 1.5, y + 3); ctx.stroke(); }
      }
      if (look.mark === 'spots') {
        ctx.fillStyle = pal.woolCurl;
        for (const [x, y, r] of [[-9, -56, 2.6], [-3, -59, 1.8], [10, -54, 2.2]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
      }
    }
    if (!pose.back) {
      const face = facePath(lx);
      if (animal === 'lamb') inkStroke(ctx, face, 1.4);
      if (flash) { ctx.fillStyle = W(''); if (animal === 'lamb') ctx.fill(face); else drawMuzzle(ctx, animal, lx, pal, true); } else {
        if (animal === 'lamb') shade3(ctx, face, pal.face, pal.faceShade, pal.faceLight, 2.4, 1.2);
        else drawMuzzle(ctx, animal, lx, pal, false);
        if (animal === 'lamb' || animal === 'owl') drawMark(ctx, look.mark, lx, animal === 'owl' ? { ...pal, face: mix(pal.wool, '#fff4e4', 0.72) } : pal, pose.t);
        else { ctx.save(); ctx.translate(0, -8); drawMark(ctx, look.mark, lx, { ...pal, face: pal.wool }, pose.t); ctx.restore(); }
        drawEyes(ctx, look.eyes, pose, pal, EYES[animal]);
        if (look.scars) drawScars(ctx, look.scars, lx);
        ctx.strokeStyle = INK;
        ctx.fillStyle = INK;
        ctx.lineCap = 'round';
        if (pose.mouth) {
          // A small snarl when it strikes.
          ctx.beginPath();
          ctx.moveTo(lx - 2.6, -34); ctx.quadraticCurveTo(lx, -35, lx + 2.6, -34); ctx.quadraticCurveTo(lx, -30.4 - pose.mouth, lx - 2.6, -34);
          ctx.fill();
        }
      }
    }
    if (look.horns === 'halo') drawHalo(ctx, pose.t, flash, ol);
  });
  if (!pose.back) drawHorns();
  if (look.hat && look.hat !== 'none' && drawHat) {
    ctx.save();
    ctx.translate(0, VESSEL_TOP + 5);
    drawHat(ctx, look.hat, pose.t, flash);
    ctx.restore();
  }

  if (pose.showWeapon && pose.weaponFront) weaponDraw();
  if (pose.cast && !flash) {
    glow(ctx, handX, handY - 1, 13, pose.castColor || WISP, 0.95);
    glow(ctx, -handX, handY - 1, 10, pose.castColor || WISP, 0.7);
  }
  if (aura?.front) { ctx.save(); aura.front(ctx, pose); ctx.restore(); }
  ctx.restore();
}

export function idlePose(look, loadout, t = 0, facing = 1) {
  return {
    look, loadout, facing, back: false, t, walk: 0, hop: Math.abs(Math.sin(t * 2.4)) * 0.8, tilt: 0,
    sx: 1 + Math.sin(t * 2.4) * 0.015, sy: 1 - Math.sin(t * 2.4) * 0.015, sway: Math.sin(t * 2.6) * 0.15,
    flash: false, hurt: false, dead: false, deadT: 0, blink: (t % 3.7) < 0.12, lookX: 0.6, lookY: 0.2,
    weaponAngle: -0.5, showWeapon: true, weaponFront: true, cast: false, roll: 0, mouth: 0, glow: false,
  };
}

// ---------------------------------------------------------------- tarot art

// The cloth on each cloak's card. The vessel's own dye would make them all alike.
const CLOAK_CLOTH = {
  moth: '#c9b48a', thorn: '#4a6b39', ember: '#c2491d', bell: '#b8862f', raven: '#3a4358', bone: '#d8cdb4', tide: '#2a7f8f', star: '#3a3f8f', ash: '#6f686c',
  mirror: '#7f93b0', hourglass: '#b98a4a', wisp: '#4f9c86', plague: '#5f6b33', glass: '#b7d3e0', phoenix: '#e0702a', vampire: '#8e1730', wolf: '#8b8794', shell: '#a8764a',
  dice: '#8f2f5c', storm: '#4b5a86', ghost: '#cfd6e6', echo: '#7a4fa0', lodestone: '#565a66', hoarfrost: '#a9d4ea', banner: '#b3263a', oak: '#6b4a2c', candle: '#e0b566', martyr: '#e6ded0', void: '#241d4a',
  aurora: '#3fa58c', lich: '#46604f', bloodmoon: '#a01c2c', tempestc: '#2f6fa8', crypt: '#5d5a52', sphinx: '#d0a24a', tortoise: '#5c7f3c', seraph: '#f1e6c4',
  shard: '#8f7fc4', magnet: '#b03a3a', wraith: '#39404f', gilded: '#d9a627', ironbark: '#54483a', beacon: '#e08b2c', saint: '#efe6d8', rimeglass: '#86bcd8', echoveil: '#5b8fa0', warlord: '#6e1f24', nocturne: '#2c2a5c', eclipse: '#2a2230',
};

// A hanging cloak: its hem, cloth and a large sigil, with whatever floats around it.
export function drawCloakIcon(ctx, id, size) {
  const cloak = cloakArt(id);
  const pal = palette({ ...DEFAULT_LOOK, cloak: CLOAK_CLOTH[cloak] || DEFAULT_LOOK.cloak });
  const pose = idlePose(DEFAULT_LOOK, { cloak: id }, 0.5, 1);
  const aura = DEEP_AURAS[cloak] || ABYSS_AURAS[cloak];
  const robe = robePath(cloak), mantle = mantlePath();
  const around = (draw) => { if (draw) { ctx.save(); ctx.translate(0, -6); draw(ctx, pose); ctx.restore(); } };
  ctx.save();
  ctx.translate(0, size * 0.46);
  ctx.scale(size / 38, size / 38);
  around(aura?.back);
  for (const p of [robe, mantle]) inkStroke(ctx, p, 3);
  shade3(ctx, robe, pal.cloak, pal.cloakShade, pal.cloakLight, 4.5, 1.8);
  ctx.save(); ctx.clip(robe);
  (DEEP_MATERIALS[cloak] || ABYSS_MATERIALS[cloak])?.(ctx, pal, pose.t);
  ctx.restore();
  shade3(ctx, mantle, pal.cloakShade, pal.cloakDeep, pal.cloak, 2.2, 1.3);
  ctx.save();
  ctx.translate(0, -12);
  ctx.scale(1.35, 1.35);
  ctx.translate(0, 12);
  drawCloakSigil(ctx, cloak, pal, pose.t);
  ctx.restore();
  around(aura?.front);
  ctx.restore();
}

// The card frame: dark stock, double bone border, an arched window with rays,
// stars in the corners and a moon at the crown.
export function drawTarotFrame(ctx, w, h, accent = BONE, selected = false) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2c2036');
  g.addColorStop(1, '#1b1322');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(1, 1, w - 2, h - 2, 6); ctx.fill();
  ctx.strokeStyle = selected ? accent : alpha(BONE, 0.85);
  ctx.lineWidth = selected ? 2 : 1.2;
  ctx.beginPath(); ctx.roundRect(1.5, 1.5, w - 3, h - 3, 6); ctx.stroke();
  ctx.strokeStyle = alpha(selected ? accent : BONE, 0.45);
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.roundRect(5, 5, w - 10, h - 10, 3); ctx.stroke();
  // Arched window.
  const ax = 10, ay = 14, aw = w - 20, ah = h * 0.66;
  const win = new Path2D();
  win.moveTo(ax, ay + ah);
  win.lineTo(ax, ay + aw / 2);
  win.arc(ax + aw / 2, ay + aw / 2, aw / 2, Math.PI, 0);
  win.lineTo(ax + aw, ay + ah);
  win.closePath();
  ctx.save();
  ctx.clip(win);
  const wg = ctx.createRadialGradient(w / 2, ay + ah * 0.5, 2, w / 2, ay + ah * 0.5, ah * 0.75);
  wg.addColorStop(0, alpha(accent, selected ? 0.32 : 0.18));
  wg.addColorStop(1, 'rgba(20,12,26,0.2)');
  ctx.fillStyle = wg;
  ctx.fill(win);
  ctx.strokeStyle = alpha(accent, 0.16);
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    ctx.beginPath(); ctx.moveTo(w / 2 + Math.cos(a) * 10, ay + ah * 0.5 + Math.sin(a) * 10); ctx.lineTo(w / 2 + Math.cos(a) * 90, ay + ah * 0.5 + Math.sin(a) * 90); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = alpha(BONE, 0.6);
  ctx.lineWidth = 1;
  ctx.stroke(win);
  // Moon at the crown, stars at the corners.
  ctx.fillStyle = alpha(BONE, 0.8);
  ctx.beginPath(); ctx.arc(w / 2, 6.5, 2.6, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2c2036';
  ctx.beginPath(); ctx.arc(w / 2 + 1.2, 6, 2.2, 0, TAU); ctx.fill();
  const star = (x, y, r) => {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.fill();
  };
  ctx.fillStyle = alpha(accent, 0.8);
  star(10, h - 10, 3); star(w - 10, h - 10, 3);
  ctx.fillStyle = alpha(BONE, 0.5);
  for (const [x, y] of [[ax + 6, ay + aw / 2 + 4], [ax + aw - 6, ay + aw / 2 + 4]]) { ctx.beginPath(); ctx.arc(x, y, 1, 0, TAU); ctx.fill(); }
  return { cx: w / 2, cy: ay + ah * 0.56, size: Math.min(aw, ah) * 0.82 };
}

function rays(ctx, r0, r1, n, color, a = 0.5) {
  ctx.strokeStyle = alpha(color, a);
  ctx.lineWidth = 1.2;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * TAU;
    const l = i % 2 ? r1 * 0.8 : r1;
    ctx.beginPath(); ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0); ctx.lineTo(Math.cos(ang) * l, Math.sin(ang) * l); ctx.stroke();
  }
}

export function drawWeaponIcon(ctx, weapon, s, color = CANDLE) {
  weapon = weaponArt(weapon);
  ctx.save();
  ctx.scale(s / 64, s / 64);
  rays(ctx, 18, 30, 16, color, 0.45);
  ctx.strokeStyle = alpha(color, 0.6); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.stroke();
  ctx.rotate(-Math.PI / 4 - (weapon === 'hammer' ? 0.1 : 0));
  const fit = { dagger: [1.55, -9, 0], hammer: [1.05, -18, 0], scythe: [0.92, -16, 8], spear: [0.74, -23, 0], flail: [0.82, -19, 0], sickles: [1.45, -11, 12], whip: [0.92, -24, 0], bow: [1.0, -14, 0], chakram: [1.5, -14, 0], lantern: [1.0, -16, -14], rapier: [0.76, -22, 0], anchor: [0.95, -14, 0], mirror: [1.05, -17, 0], maul: [1.0, -17, 0], ...DEEP_FIT, ...ABYSS_FIT }[weapon] || [1.08, -16, 0];
  ctx.scale(fit[0], fit[0]);
  ctx.translate(fit[1], fit[2]);
  drawWeapon(ctx, weapon, 1.6, false);
  ctx.restore();
}

// Tarot art for the higher-level spells, in the same 64-unit box.
const NEW_SPELL_ICONS = {
  frost(ctx, color) {
    // A six-armed frost star breathing a cone.
    ctx.fillStyle = alpha('#a9dcf2', 0.25);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 30, -0.55 - Math.PI / 2, 0.55 - Math.PI / 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 5;
    const arm = () => { for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(Math.cos(a) * 18, 6 + Math.sin(a) * 18); ctx.stroke(); } };
    arm();
    ctx.strokeStyle = '#d8f0ff'; ctx.lineWidth = 2.4; arm();
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, x = Math.cos(a) * 11, y = 6 + Math.sin(a) * 11; ctx.beginPath(); ctx.moveTo(x + Math.cos(a + 1) * 5, y + Math.sin(a + 1) * 5); ctx.lineTo(x, y); ctx.lineTo(x + Math.cos(a - 1) * 5, y + Math.sin(a - 1) * 5); ctx.stroke(); }
    glow(ctx, 0, 6, 14, color, 0.4);
  },
  swap(ctx, color) {
    // Two crescent arrows chasing each other around a pair of eyes.
    for (const s of [1, -1]) {
      const p = taper(bez([s * -22, s * 8], [s * -24, s * -18], [s * 4, s * -28], [s * 20, s * -12], 16), 2, 6);
      inkStroke(ctx, p, 3);
      ctx.fillStyle = s > 0 ? color : CANDLE; ctx.fill(p);
      const tx = s * 20, ty = s * -12;
      const head = new Path2D(); head.moveTo(tx + s * 8, ty + s * 6); head.lineTo(tx - s * 6, ty - s * 6); head.lineTo(tx + s * 6, ty - s * 10); head.closePath();
      inkStroke(ctx, head, 3); ctx.fillStyle = s > 0 ? color : CANDLE; ctx.fill(head);
    }
    for (const x of [-7, 7]) { const e = ellipsePath(x, 0, 4.5, 6); inkStroke(ctx, e, 2.6); ctx.fillStyle = BONE; ctx.fill(e); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x + (x < 0 ? 1.5 : -1.5), 0.5, 2, 0, TAU); ctx.fill(); }
  },
  totem(ctx, color) {
    const post = new Path2D(); post.roundRect(-3, -28, 6, 56, 2);
    inkStroke(ctx, post, 3); ctx.fillStyle = '#5a3f2c'; ctx.fill(post);
    for (let i = 0; i < 3; i++) {
      const y = 14 - i * 15, rx = 13 - i * 1.5;
      const m = ellipsePath(0, y, rx, 8);
      inkStroke(ctx, m, 3);
      shade3(ctx, m, i === 2 ? BONE : '#d8c7a6', '#a8957a', '#fff6e2', 2, 1);
      ctx.fillStyle = i === 2 ? color : INK;
      ctx.beginPath(); ctx.arc(-4.5, y - 1, 2, 0, TAU); ctx.arc(4.5, y - 1, 2, 0, TAU); ctx.fill();
    }
    glow(ctx, 0, -17, 12, color, 0.35);
    ctx.strokeStyle = alpha(color, 0.8); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(14, -17); ctx.lineTo(28, -24); ctx.moveTo(14, -15); ctx.lineTo(28, -10); ctx.stroke();
  },
  hush(ctx, color) {
    // A pale moth with a sealed mouth-rune on its back.
    for (const s of [-1, 1]) {
      const up = ellipsePath(s * 13, -8, 13, 10, s * 0.5);
      const low = ellipsePath(s * 10, 10, 9, 8, -s * 0.4);
      for (const w of [up, low]) { inkStroke(ctx, w, 3); shade3(ctx, w, '#c9b8ff', '#8a74c8', '#f0e8ff', 2, 1); }
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(s * 15, -9, 3, 0, TAU); ctx.fill();
    }
    const body = ellipsePath(0, 0, 3.6, 13);
    inkStroke(ctx, body, 3); ctx.fillStyle = '#3a2f4a'; ctx.fill(body);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-1, -12); ctx.quadraticCurveTo(-6, -22, -10, -24); ctx.moveTo(1, -12); ctx.quadraticCurveTo(6, -22, 10, -24); ctx.stroke();
    glow(ctx, 0, 0, 20, color, 0.3);
  },
  well(ctx, color) {
    const g = ctx.createRadialGradient(0, 4, 0, 0, 4, 28);
    g.addColorStop(0, '#000000'); g.addColorStop(0.4, '#3d2160'); g.addColorStop(1, alpha('#7b4fb8', 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 4, 28, 20, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = alpha(color, 0.9); ctx.lineWidth = 2;
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) { const u = i / 18, r = 26 * (1 - u), a = arm * TAU / 3 + u * 3.4; const x = Math.cos(a) * r, y = 4 + Math.sin(a) * r * 0.7; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    }
    ctx.fillStyle = BONE;
    for (const [x, y] of [[-20, -16], [18, -20], [24, 14]]) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill(); }
  },
  rewind(ctx, color) {
    const glass = new Path2D(); glass.moveTo(-12, -20); glass.lineTo(12, -20); glass.lineTo(0, 0); glass.lineTo(12, 20); glass.lineTo(-12, 20); glass.lineTo(0, 0); glass.closePath();
    inkStroke(ctx, glass, 3.2); ctx.fillStyle = alpha(BONE, 0.55); ctx.fill(glass);
    ctx.fillStyle = CANDLE;
    ctx.beginPath(); ctx.moveTo(-6, -11); ctx.lineTo(6, -11); ctx.lineTo(0, -1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-9, 19); ctx.lineTo(9, 19); ctx.lineTo(0, 10); ctx.closePath(); ctx.fill();
    const frame = new Path2D(); frame.roundRect(-16, -24, 32, 4, 1.5); frame.roundRect(-16, 20, 32, 4, 1.5);
    inkStroke(ctx, frame, 2.6); ctx.fillStyle = '#5a3f2c'; ctx.fill(frame);
    ctx.strokeStyle = alpha(color, 0.9); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 28, -2.4, 1.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-28 * Math.cos(0.75) + 1, -28 * Math.sin(0.75) - 6); ctx.lineTo(Math.cos(-2.4) * 28, Math.sin(-2.4) * 28); ctx.lineTo(Math.cos(-2.4) * 28 + 7, Math.sin(-2.4) * 28 + 1); ctx.stroke();
  },
  ricochet(ctx, color) {
    // A spark zig-zagging between two stone faces.
    for (const x of [-26, 26]) { const st = new Path2D(); st.roundRect(x - 4, -26, 8, 52, 2); inkStroke(ctx, st, 3); shade3(ctx, st, '#6d657a', '#443d52', '#9a92a8', 2, 1); }
    const pts = [[-20, 22], [20, 8], [-20, -6], [14, -20]];
    ctx.strokeStyle = alpha(color, 0.5); ctx.lineWidth = 5; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.stroke();
    const [x, y] = pts[pts.length - 1];
    const orb = ellipsePath(x, y, 5.5, 5.5);
    inkStroke(ctx, orb, 3); shade3(ctx, orb, color, mix(color, INK, 0.35), '#ffffff', 1.4, 0.8);
    glow(ctx, x, y, 12, color, 0.5);
    for (const [px, py] of pts.slice(1, -1)) { ctx.fillStyle = BONE; ctx.beginPath(); ctx.arc(px, py, 2, 0, TAU); ctx.fill(); }
  },
  leech(ctx, color) {
    const p = taper(bez([-24, 18], [-10, -20], [10, 24], [24, -16], 18), 3, 3);
    inkStroke(ctx, p, 3.6); ctx.fillStyle = BLOOD; ctx.fill(p);
    const body = ellipsePath(-22, 18, 8, 5.5, -0.5);
    inkStroke(ctx, body, 3); shade3(ctx, body, '#5a2a3a', '#341622', '#8a4a5a', 2, 1);
    const mouth = ellipsePath(24, -16, 6, 6);
    inkStroke(ctx, mouth, 3); ctx.fillStyle = '#5a2a3a'; ctx.fill(mouth);
    ctx.strokeStyle = BONE; ctx.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; ctx.beginPath(); ctx.moveTo(24 + Math.cos(a) * 2, -16 + Math.sin(a) * 2); ctx.lineTo(24 + Math.cos(a) * 5, -16 + Math.sin(a) * 5); ctx.stroke(); }
    ctx.fillStyle = '#ff7a8a';
    for (const [x, y] of [[-6, -2], [4, 6], [12, -2]]) { ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill(); }
    glow(ctx, -22, 18, 10, color, 0.3);
  },
  cage(ctx, color) {
    ctx.strokeStyle = alpha(color, 0.8); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(0, 18, 27, 9, 0, 0, TAU); ctx.stroke();
    const n = 9;
    const stalks = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; stalks.push([Math.cos(a) * 25, 18 + Math.sin(a) * 8.5, Math.sin(a)]); }
    stalks.sort((p, q) => p[2] - q[2]);
    for (const [x, y, d] of stalks) {
      const h = 30 + d * 4;
      const t = new Path2D(); t.moveTo(x - 4, y); t.quadraticCurveTo(x - 1, y - h * 0.6, x + (x > 0 ? -3 : 3), y - h); t.quadraticCurveTo(x + 1, y - h * 0.4, x + 4, y); t.closePath();
      inkStroke(ctx, t, 2.6); ctx.fillStyle = d < 0 ? '#3a2232' : '#2a1726'; ctx.fill(t);
      ctx.fillStyle = BLOOD; ctx.beginPath(); ctx.arc(x + (x > 0 ? -3 : 3), y - h, 1.6, 0, TAU); ctx.fill();
    }
    const e = ellipsePath(0, 4, 4, 5); inkStroke(ctx, e, 2.4); ctx.fillStyle = BONE; ctx.fill(e);
  },
  pact(ctx, color) {
    // A bleeding heart pierced by a ritual knife over a circle.
    ctx.strokeStyle = alpha(color, 0.7); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, 27, 0, TAU); ctx.stroke();
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * TAU * 2) / 5, b = -Math.PI / 2 + ((i + 1) * TAU * 2) / 5; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 27, Math.sin(a) * 27); ctx.lineTo(Math.cos(b) * 27, Math.sin(b) * 27); ctx.stroke(); }
    const heart = new Path2D();
    heart.moveTo(0, 16); heart.bezierCurveTo(-22, 2, -14, -18, 0, -8); heart.bezierCurveTo(14, -18, 22, 2, 0, 16); heart.closePath();
    inkStroke(ctx, heart, 3.4); shade3(ctx, heart, BLOOD, '#7a1424', '#ff7a8a', 2.4, 1.2);
    ctx.save(); ctx.translate(4, -4); ctx.rotate(-0.8);
    const knife = new Path2D(); knife.moveTo(-4, -1.6); knife.lineTo(22, -1); knife.lineTo(26, 0); knife.lineTo(22, 1); knife.lineTo(-4, 1.6); knife.closePath();
    const hilt = new Path2D(); hilt.roundRect(-12, -2, 8, 4, 1.5);
    inkStroke(ctx, knife, 2.6); ctx.fillStyle = '#e6e0d4'; ctx.fill(knife);
    inkStroke(ctx, hilt, 2.6); ctx.fillStyle = CANDLE; ctx.fill(hilt);
    ctx.restore();
    ctx.fillStyle = BLOOD;
    for (const [x, y] of [[-2, 20], [2, 25], [-1, 29]]) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill(); }
  },
};

export function drawSpellIcon(ctx, spell, s, color = WISP) {
  spell = spellKind(spell);
  ctx.save();
  ctx.scale(s / 64, s / 64);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (spell === 'blast') {
    // An all-seeing eye pours light downward.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, -2, 0, 30);
    g.addColorStop(0, alpha(color, 0.85)); g.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.lineTo(13, 30); ctx.lineTo(-13, 30); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(0, -8); rays(ctx, 17, 27, 14, color, 0.55); ctx.restore();
    const eye = new Path2D();
    eye.moveTo(-17, -8); eye.quadraticCurveTo(0, -24, 17, -8); eye.quadraticCurveTo(0, 8, -17, -8); eye.closePath();
    inkStroke(ctx, eye, 3.4);
    ctx.fillStyle = BONE; ctx.fill(eye);
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, -8, 6.5, 0, TAU); ctx.fill();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, -8, 2, 5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-2.4, -10.5, 1.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
    for (const x of [-10, -4, 4, 10]) { ctx.beginPath(); ctx.moveTo(x, -16 + Math.abs(x) * 0.25); ctx.lineTo(x * 1.15, -20 + Math.abs(x) * 0.3); ctx.stroke(); }
  } else if (spell === 'bloom') {
    ctx.strokeStyle = alpha(color, 0.85); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(0, 16, 26, 9, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 16, 20, 6.5, 0, 0, TAU); ctx.stroke();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 20, 16 + Math.sin(a) * 6.5); ctx.lineTo(Math.cos(a) * 26, 16 + Math.sin(a) * 9); ctx.stroke(); }
    const tendrils = [
      [[-12, 16], [-18, 4], [-6, -6], [-14, -18]],
      [[0, 18], [6, 2], [-6, -10], [3, -26]],
      [[12, 16], [19, 6], [8, -4], [16, -14]],
    ];
    for (const t of tendrils) {
      const pts = bez(t[0], t[1], t[2], t[3], 16);
      const p = taper(pts, 7.5, 1.2);
      inkStroke(ctx, p, 3.2);
      shade3(ctx, p, '#4a2640', '#2b1428', '#7a3a5e', 2, 1);
      const tip = pts[pts.length - 1];
      ctx.fillStyle = BLOOD; ctx.beginPath(); ctx.arc(tip[0], tip[1], 2, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#2b1428'; ctx.lineWidth = 1;
      for (let i = 3; i < pts.length - 3; i += 3) { const [x, y] = pts[i]; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 3, y - 2); ctx.stroke(); }
    }
    ctx.fillStyle = color;
    for (const [x, y] of [[-22, -10], [21, -20], [-4, -30]]) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, TAU); ctx.fill(); }
  } else if (spell === 'wall') {
    ctx.fillStyle = alpha(BONE, 0.8);
    ctx.beginPath(); ctx.arc(0, -24, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2c2036'; ctx.beginPath(); ctx.arc(2.2, -25, 4.3, 0, TAU); ctx.fill();
    const stones = [[-20, 22, 12, 34, -0.08], [0, 22, 14, 44, 0], [20, 22, 12, 32, 0.08]];
    for (const [x, y, w, h, r] of stones) {
      const p = new Path2D();
      p.moveTo(x - w / 2, y); p.lineTo(x - w * 0.42 + r * 20, y - h * 0.85); p.quadraticCurveTo(x + r * 20, y - h * 1.04, x + w * 0.42 + r * 20, y - h * 0.85); p.lineTo(x + w / 2, y); p.closePath();
      inkStroke(ctx, p, 3.2);
      shade3(ctx, p, '#6d657a', '#443d52', '#9a92a8', 3, 1.4);
      ctx.strokeStyle = alpha(color, 0.95); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x - 2.5 + r * 10, y - h * 0.55); ctx.lineTo(x + r * 10, y - h * 0.4); ctx.lineTo(x + 2.5 + r * 10, y - h * 0.55); ctx.moveTo(x + r * 10, y - h * 0.62); ctx.lineTo(x + r * 10, y - h * 0.25); ctx.stroke();
      glow(ctx, x + r * 10, y - h * 0.45, 7, color, 0.3);
    }
    ctx.strokeStyle = alpha(BONE, 0.6); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-30, 22.5); ctx.lineTo(30, 22.5); ctx.stroke();
  } else if (spell === 'seeker') {
    // Three wisps curling in on a target.
    ctx.strokeStyle = alpha(color, 0.6); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(14, 0, 7, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, -11); ctx.lineTo(14, -9); ctx.moveTo(14, 9); ctx.lineTo(14, 11); ctx.moveTo(3, 0); ctx.lineTo(5, 0); ctx.moveTo(23, 0); ctx.lineTo(25, 0); ctx.stroke();
    for (const [p0, p1, p2] of [[[-26, -18], [-10, -26], [4, -8]], [[-28, 2], [-12, 10], [3, 1]], [[-24, 22], [-8, 26], [4, 9]]]) {
      const pts = bez(p0, p1, [p1[0] + 6, p1[1] / 2], p2, 14);
      ctx.fillStyle = alpha(color, 0.45);
      ctx.fill(taper(pts, 0.5, 6));
      const [x, y] = pts[pts.length - 1];
      const orb = ellipsePath(x, y, 4.6, 4.6);
      inkStroke(ctx, orb, 3);
      shade3(ctx, orb, color, mix(color, INK, 0.35), '#ffffff', 1.4, 0.8);
      glow(ctx, x, y, 10, color, 0.45);
    }
  } else if (spell === 'grasp') {
    // A tendril lashing out from a rune and curling into a hook.
    ctx.strokeStyle = alpha(color, 0.75); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(-16, 20, 12, 4.5, 0, 0, TAU); ctx.stroke();
    const pts = [...bez([-16, 20], [-24, -4], [8, 6], [14, -14], 16), ...bez([14, -14], [18, -26], [4, -30], [2, -20], 8).slice(1)];
    const t = taper(pts, 9, 1.5);
    inkStroke(ctx, t, 3.2);
    shade3(ctx, t, '#4a2640', '#2b1428', '#7a3a5e', 2, 1);
    ctx.fillStyle = color;
    for (let i = 3; i < 18; i += 4) { const [x, y] = pts[i]; ctx.beginPath(); ctx.arc(x + 1.5, y - 1, 1.3, 0, TAU); ctx.fill(); }
    glow(ctx, -16, 20, 12, color, 0.35);
  } else if (spell === 'mend') {
    // A sprouting seed cupped in a glowing bowl.
    const bowl = new Path2D();
    bowl.moveTo(-20, 6); bowl.quadraticCurveTo(0, 30, 20, 6); bowl.quadraticCurveTo(0, 12, -20, 6); bowl.closePath();
    inkStroke(ctx, bowl, 3.2);
    shade3(ctx, bowl, '#6d657a', '#443d52', '#9a92a8', 2.4, 1.2);
    glow(ctx, 0, 0, 22, color, 0.5);
    ctx.strokeStyle = INK; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(-2, -6, 2, -16); ctx.stroke();
    ctx.strokeStyle = '#7fbf6a'; ctx.lineWidth = 1.8; ctx.stroke();
    for (const sd of [-1, 1]) {
      const leaf = new Path2D();
      leaf.moveTo(1, -8); leaf.quadraticCurveTo(sd * 10, -18, sd * 16, -12); leaf.quadraticCurveTo(sd * 8, -4, 1, -8); leaf.closePath();
      inkStroke(ctx, leaf, 2.6);
      shade3(ctx, leaf, '#8fd17a', '#4f8a44', '#d6f5c4', 1.4, 0.8);
    }
    ctx.fillStyle = BONE;
    for (const [x, y] of [[-14, -18], [15, -24], [-4, -28]]) { ctx.beginPath(); ctx.arc(x, y, 1.3, 0, TAU); ctx.fill(); }
  } else if (NEW_SPELL_ICONS[spell]) {
    NEW_SPELL_ICONS[spell](ctx, color);
  } else if (DEEP_SPELL_ICONS[spell]) {
    DEEP_SPELL_ICONS[spell](ctx, color);
  } else if (ABYSS_SPELL_ICONS[spell]) {
    ABYSS_SPELL_ICONS[spell](ctx, color);
  } else {
    // A comet with a feathered tail.
    for (let i = 0; i < 5; i++) {
      const y = -12 + i * 6;
      const p = taper(bez([-28 + i * 2, y + 8], [-12, y + 4], [0, y + 1], [12, -2 + i * 0.4], 10), 0.6, 4 - Math.abs(i - 2) * 0.6);
      ctx.fillStyle = alpha(color, 0.35 + 0.12 * (2 - Math.abs(i - 2)));
      ctx.fill(p);
    }
    const head = new Path2D();
    head.moveTo(8, -9); head.quadraticCurveTo(24, -6, 26, 0); head.quadraticCurveTo(24, 6, 8, 9); head.quadraticCurveTo(14, 0, 8, -9); head.closePath();
    inkStroke(ctx, head, 3.2);
    shade3(ctx, head, color, mix(color, INK, 0.35), '#ffffff', 2, 1);
    glow(ctx, 20, 0, 14, color, 0.6);
    ctx.fillStyle = BONE;
    for (const [x, y, r] of [[-20, -20, 1.6], [16, -22, 1.2], [-6, 24, 1.3]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

export function drawSigil(ctx, sigil, s, color = BONE) {
  ctx.save();
  ctx.scale(s / 64, s / 64);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.6;
  // Every sigil sits in a thin ring with four studs.
  ctx.save();
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, 29, 0, TAU); ctx.stroke();
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.beginPath(); ctx.arc(Math.cos(a) * 29, Math.sin(a) * 29, 1.6, 0, TAU); ctx.fill(); }
  ctx.restore();
  if (sigil === 'usual') {
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
  } else if (sigil === 'fang') {
    ctx.beginPath(); ctx.moveTo(-22, -14); ctx.quadraticCurveTo(0, -24, 22, -14); ctx.stroke();
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(sx * 15, -16); ctx.bezierCurveTo(sx * 15, 0, sx * 9, 12, sx * 3, 21); ctx.bezierCurveTo(sx * 6, 6, sx * 5, -4, sx * 4, -18); ctx.closePath(); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(0, -4, 1.6, 0, TAU); ctx.fill();
  } else if (sigil === 'eye') {
    ctx.beginPath(); ctx.moveTo(-23, 0); ctx.quadraticCurveTo(0, -22, 23, 0); ctx.quadraticCurveTo(0, 22, -23, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
    for (const a of [-1.15, -1.57, -1.99]) { ctx.beginPath(); ctx.moveTo(Math.cos(a) * 17, Math.sin(a) * 17); ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, 13); ctx.lineTo(0, 22); ctx.moveTo(-3, 19); ctx.lineTo(3, 19); ctx.stroke();
  } else if (sigil === 'star') {
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 7; i++) {
      const a = -Math.PI / 2 + (i * TAU * 3) / 7;
      const x = Math.cos(a) * 22, y = Math.sin(a) * 22;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
    for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i * TAU) / 7; ctx.beginPath(); ctx.arc(Math.cos(a) * 22, Math.sin(a) * 22, 1.6, 0, TAU); ctx.fill(); }
  } else if (sigil === 'moon') {
    ctx.beginPath(); ctx.arc(-2, 0, 19, 0.75, TAU - 0.75); ctx.arc(7, 0, 14, TAU - 1.05, 1.05, true); ctx.closePath(); ctx.fill();
    for (const [x, y, r] of [[15, -14, 2.2], [20, 2, 1.4], [13, 14, 1.8]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
  } else if (sigil === 'flame') {
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.bezierCurveTo(16, -6, 15, 14, 0, 22); ctx.bezierCurveTo(-15, 14, -16, -6, 0, -24); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.bezierCurveTo(8, 2, 6, 13, 0, 16); ctx.bezierCurveTo(-6, 13, -8, 2, 0, -6); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-14, 24); ctx.lineTo(14, 24); ctx.stroke();
  } else if (sigil === 'pin') {
    // Two arrowheads closing on a mark: getting to striking distance.
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(sx * 24, 0); ctx.lineTo(sx * 9, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx * 15, -8); ctx.lineTo(sx * 7, 0); ctx.lineTo(sx * 15, 8); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(0, -10); ctx.moveTo(0, 10); ctx.lineTo(0, 16); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.ellipse(-7, 0, 13, 8.5, 0.6, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(7, 0, 13, 8.5, -0.6, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- canvases for the UI

export function iconCanvas(w, h, draw) {
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  c.style.width = `${w}px`;
  c.style.height = `${h}px`;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  draw(ctx, w, h);
  return c;
}

export function portrait(look, loadout, w = 56, h = 56, opts = {}) {
  return iconCanvas(w, h, (ctx) => {
    const s = opts.scale ?? (h / 78);
    ctx.translate(w / 2, h - (opts.feet ?? 4));
    ctx.scale(s, s);
    const pose = idlePose(look, loadout, opts.t ?? 0.4, 1);
    pose.showWeapon = opts.weapon ?? true;
    pose.blink = false;
    drawVessel(ctx, pose, 1.7);
  });
}

// A whole tarot card: frame plus the illustration drawn by `art(ctx, size)`.
export function tarotCanvas(w, h, accent, selected, art) {
  return iconCanvas(w, h, (ctx) => {
    const win = drawTarotFrame(ctx, w, h, accent, selected);
    ctx.save();
    ctx.translate(win.cx, win.cy);
    art(ctx, win.size);
    ctx.restore();
  });
}
