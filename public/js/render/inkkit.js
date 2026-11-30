// Shared drawing kit for monsters and bosses, in the same hand as the
// vessels: one heavy ink outline per part, a hard purple cel shadow on the
// lower right, a warm rim of light on the upper left, and small glowing
// occult details. Eyes are plain solid ink, never sparkly.

import { INK, BONE, shade3, mix, alpha, bez, taper } from './art.js';

export { INK, BONE, mix, alpha, bez, taper };
export const TAU = Math.PI * 2;
const SH = '#2b1840', LT = '#fff1d8';
export const dark = (c, k = 0.42) => mix(c, SH, k);
export const lit = (c, k = 0.32) => mix(c, LT, k);

// A Path2D from a builder function.
export function P(fn) { const p = new Path2D(); fn(p); return p; }
export const ell = (x, y, rx, ry, rot = 0) => P((p) => p.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU));
export function poly(pts) {
  return P((p) => { p.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]); p.closePath(); });
}
// Smooth closed shape through points (Catmull-Rom turned into curves).
export function blob(pts, tension = 1) {
  const n = pts.length;
  return P((p) => {
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const k = tension / 6;
      p.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k, p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k, p2[0], p2[1]);
    }
    p.closePath();
  });
}
// An open smooth stroke shape: a tapered limb along points.
export function limb(pts, w0, w1, n = 10) {
  if (pts.length === 4) return taper(bez(pts[0], pts[1], pts[2], pts[3], n), w0, w1);
  return taper(pts, w0, w1);
}

// The style state for one drawing: outline width, flash and shadow size.
export function style(ol, flash, size = 1) {
  return { ol, flash, sd: 3 * size, ld: 1.5 * size };
}

// Outline then cel-shade a part.
export function cel(ctx, path, base, S, sd = S.sd, ld = S.ld) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = S.ol * 2;
  ctx.stroke(path);
  if (S.flash) { ctx.fillStyle = '#fff7ea'; ctx.fill(path); return; }
  shade3(ctx, path, base, dark(base), lit(base), sd, ld);
}
// Flat fill with an outline, no shading (small details).
export function flat(ctx, path, color, S, line = 1) {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = S.ol * line;
  ctx.stroke(path);
  ctx.fillStyle = S.flash ? '#fff7ea' : color;
  ctx.fill(path);
}
// Fill only.
export function fill(ctx, path, color, S) {
  ctx.fillStyle = S.flash ? '#fff7ea' : color;
  ctx.fill(path);
}
// Thin inner line work (folds, cracks, stitches).
export function lines(ctx, segs, color, w, S, dash) {
  if (S.flash) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  for (const s of segs) {
    ctx.moveTo(s[0], s[1]);
    if (s.length === 4) ctx.lineTo(s[2], s[3]);
    else if (s.length === 6) ctx.quadraticCurveTo(s[2], s[3], s[4], s[5]);
    else ctx.bezierCurveTo(s[2], s[3], s[4], s[5], s[6], s[7]);
  }
  ctx.stroke();
  if (dash) ctx.setLineDash([]);
}
// Clip to a part and draw inside it.
export function inside(ctx, path, fn) { ctx.save(); ctx.clip(path); fn(); ctx.restore(); }

// Plain ink eyes. `squint` narrows them, `angry` slants the top.
export function eye(ctx, x, y, r, S, { squint = 1, angry = 0, ry } = {}) {
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(x, y, r, (ry ?? r * 1.15) * squint, angry, 0, TAU);
  ctx.fill();
}
// A glowing eye for spirits and occult things: a soft halo, solid core.
export function glowEye(ctx, x, y, r, color, S, a = 0.9) {
  if (!S.flash) glow(ctx, x, y, r * 3.2, color, a * 0.7);
  ctx.fillStyle = S.flash ? '#fff7ea' : color;
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.1, 0, 0, TAU); ctx.fill();
}
export function glow(ctx, x, y, r, color, a = 0.8) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha('#ffffff', a * 0.9));
  g.addColorStop(0.25, alpha(color, a * 0.8));
  g.addColorStop(1, alpha(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.restore();
}
// A row of teeth along a line from (x0, y0) to (x1, y1), pointing `dir` (+1 down, -1 up).
export function teeth(ctx, x0, y0, x1, y1, n, h, dir, S, color = BONE) {
  const p = new Path2D();
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, m = (a + b) / 2;
    const ax = x0 + (x1 - x0) * a, ay = y0 + (y1 - y0) * a, bx = x0 + (x1 - x0) * b, by = y0 + (y1 - y0) * b;
    const mx = x0 + (x1 - x0) * m, my = y0 + (y1 - y0) * m;
    p.moveTo(ax, ay); p.lineTo(mx, my + h * dir); p.lineTo(bx, by); p.closePath();
  }
  flat(ctx, p, color, S, 0.8);
}
// Small flame shape, flickering with t.
export function flame(ctx, x, y, s, color, t, S, core = '#fff3d6') {
  const fl = Math.sin(t * 13 + x) * 0.18;
  if (!S.flash) glow(ctx, x, y - 6 * s, 22 * s, color, 0.55);
  const p = P((q) => {
    q.moveTo(x, y - 14 * s * (1 + fl));
    q.quadraticCurveTo(x + 6 * s, y - 5 * s, x + 4 * s, y);
    q.quadraticCurveTo(x, y + 2 * s, x - 4 * s, y);
    q.quadraticCurveTo(x - 6 * s, y - 5 * s, x, y - 14 * s * (1 + fl));
  });
  fill(ctx, p, color, S);
  const c = P((q) => { q.moveTo(x, y - 7 * s * (1 + fl)); q.quadraticCurveTo(x + 2.6 * s, y - 2 * s, x, y); q.quadraticCurveTo(x - 2.6 * s, y - 2 * s, x, y - 7 * s * (1 + fl)); });
  fill(ctx, c, core, S);
}
// A tiny rune glyph, drawn as glowing strokes.
export function rune(ctx, x, y, s, color, kind, S) {
  if (S.flash) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, s * 0.18);
  ctx.lineCap = 'round';
  ctx.beginPath();
  switch (kind % 4) {
    case 0: ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.moveTo(-s * 0.6, -s * 0.3); ctx.lineTo(s * 0.6, s * 0.3); break;
    case 1: ctx.arc(0, 0, s * 0.7, 0, TAU); ctx.moveTo(0, -s); ctx.lineTo(0, s); break;
    case 2: ctx.moveTo(-s * 0.7, s); ctx.lineTo(0, -s); ctx.lineTo(s * 0.7, s); ctx.moveTo(-s * 0.4, s * 0.2); ctx.lineTo(s * 0.4, s * 0.2); break;
    default: ctx.moveTo(-s * 0.7, -s * 0.7); ctx.lineTo(s * 0.7, s * 0.7); ctx.moveTo(s * 0.7, -s * 0.7); ctx.lineTo(-s * 0.7, s * 0.7); ctx.moveTo(0, -s); ctx.lineTo(0, s);
  }
  ctx.stroke();
  ctx.restore();
}
// Spots, warts, specks: small filled circles.
export function dots(ctx, list, color, S) {
  if (S.flash) return;
  ctx.fillStyle = color;
  for (const [x, y, r] of list) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
}
// A hanging chain of links between two points.
export function chain(ctx, x0, y0, x1, y1, n, S, color = '#8a8290') {
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k + Math.sin(k * Math.PI) * 4;
    flat(ctx, ell(x, y, 2.2, 1.6, Math.atan2(y1 - y0, x1 - x0) + (i % 2 ? 1.57 : 0)), color, S, 0.7);
  }
}

// ---------------------------------------------------------------- texture and depth

// Deterministic pseudo-random numbers for texture placement.
function prand(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

// Short fur, feather or scale strokes, clipped inside a part. `dir` is the
// lie of the fur in radians; strokes are drawn in a darker and a lighter tone
// so the surface reads as tufted rather than flat.
export function fur(ctx, path, base, S, { n = 30, len = 5, dir = 1.9, x0 = -40, y0 = -80, w = 80, h = 80, seed = 1, w0 = 1.1 } = {}) {
  if (S.flash) return;
  ctx.save();
  ctx.clip(path);
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass ? alpha(mix(base, '#fff1d8', 0.45), 0.55) : alpha(mix(base, '#2b1840', 0.55), 0.8);
    ctx.lineWidth = w0 * (pass ? 0.8 : 1);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = x0 + prand(seed + i * 3) * w, y = y0 + prand(seed + i * 3 + 1) * h;
      const a = dir + (prand(seed + i * 3 + 2) - 0.5) * 0.6, l = len * (0.6 + prand(seed + i) * 0.7);
      const ox = pass ? -0.9 : 0, oy = pass ? -0.9 : 0;
      ctx.moveTo(x + ox, y + oy);
      ctx.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 + 1, y + oy + Math.sin(a) * l * 0.5, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// Ambient occlusion: a soft purple darkening toward the bottom of a part,
// so big bodies sit heavily instead of floating.
export function ao(ctx, path, top, bottom, S, a = 0.45) {
  if (S.flash) return;
  ctx.save();
  ctx.clip(path);
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, 'rgba(43,24,64,0)');
  g.addColorStop(1, `rgba(43,24,64,${a})`);
  ctx.fillStyle = g;
  ctx.fill(path);
  ctx.restore();
}

// A bright rim on the upper left edge of a part.
export function rim(ctx, path, S, color = '#fff1d8', w = 2, a = 0.55) {
  if (S.flash) return;
  ctx.save();
  ctx.clip(path);
  ctx.translate(2.2, 2.2);
  ctx.strokeStyle = alpha(color, a);
  ctx.lineWidth = w;
  ctx.stroke(path);
  ctx.restore();
}

// cel() plus ambient occlusion, rim light and optional fur in one call.
export function body(ctx, path, base, S, { top = -80, bottom = 0, furOpts = null, sd, ld, aoA = 0.4 } = {}) {
  cel(ctx, path, base, S, sd, ld);
  ao(ctx, path, top, bottom, S, aoA);
  if (furOpts) fur(ctx, path, base, S, furOpts);
  rim(ctx, path, S);
}

// Stitch marks along a line (sewn cloth, sutures).
export function stitches(ctx, x0, y0, x1, y1, n, S, color = '#ead7b2') {
  if (S.flash) return;
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L * 2.2, ny = dx / L * 2.2;
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= n; i++) { const x = x0 + dx * i / n, y = y0 + dy * i / n; ctx.moveTo(x - nx, y - ny); ctx.lineTo(x + nx, y + ny); }
  ctx.stroke();
}

// A dangling talisman: a cord and a small bone or brass charm.
export function talisman(ctx, x, y, len, S, t, color = '#ead7b2') {
  const sw = Math.sin(t * 2.6 + x) * 2;
  lines(ctx, [[x, y, x + sw * 0.5, y + len * 0.6, x + sw, y + len]], '#241628', 1.2, S);
  flat(ctx, poly([[x + sw - 2.2, y + len], [x + sw, y + len - 2], [x + sw + 2.2, y + len], [x + sw, y + len + 5]]), color, S, 0.8);
}

// ---------------------------------------------------------------- whole figures

// Builds a creature out of overlapping parts that read as ONE body: every
// part's outline is first stroked heavy (the silhouette), then each part is
// filled and shaded in order with only a thin seam line, so where parts meet
// you see a soft crease instead of two cut-outs stacked on each other.
// Parts are added back to front. `detail` draws on top of a part before the
// parts in front of it are filled, so markings get covered correctly.
export function figure(ctx, S) {
  const parts = [];
  return {
    add(path, color, o = {}) { parts.push({ path, color, ...o }); return path; },
    draw() {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      for (const p of parts) if (p.sil !== 0) { ctx.lineWidth = S.ol * (p.sil ?? 2.8); ctx.stroke(p.path); }
      for (const p of parts) {
        if (S.flash) { ctx.fillStyle = '#fff7ea'; ctx.fill(p.path); }
        else {
          shade3(ctx, p.path, p.color, p.dark ?? dark(p.color, 0.45), p.lit ?? lit(p.color, 0.3), p.sd ?? S.sd * 1.4, p.ld ?? S.ld);
          if (p.ao !== 0) ao(ctx, p.path, p.top ?? -220, p.bottom ?? 0, S, p.ao ?? 0.32);
        }
        if (p.seam !== 0) { ctx.strokeStyle = INK; ctx.lineWidth = S.ol * (p.seam ?? 1.05); ctx.stroke(p.path); }
        if (p.detail && !S.flash) p.detail();
      }
    },
  };
}

// A closed shape whose outer edge is a row of soft tufts (manes, ruffs,
// shaggy hems). `pts` is the outline as a polyline; the edge from point `a`
// to point `b` (indices) is broken into `n` rounded tufts bulging outward.
export function tufted(pts, a, b, n, depth = 6) {
  return P((q) => {
    q.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= pts.length; i++) {
      const p0 = pts[i - 1], p1 = pts[i % pts.length];
      if (i - 1 >= a && i - 1 < b) {
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 1) / n, tm = (t0 + t1) / 2;
          const x1 = p0[0] + (p1[0] - p0[0]) * t1, y1 = p0[1] + (p1[1] - p0[1]) * t1;
          const xm = p0[0] + (p1[0] - p0[0]) * tm, ym = p0[1] + (p1[1] - p0[1]) * tm;
          const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy) || 1;
          q.quadraticCurveTo(xm + dy / L * depth, ym - dx / L * depth, x1, y1);
        }
      } else q.lineTo(p1[0], p1[1]);
    }
    q.closePath();
  });
}

// Soft highlight sheen: a pale crescent hugging the upper left inside a part.
export function sheen(ctx, path, x, y, rx, ry, S, a = 0.22, rot = -0.5) {
  if (S.flash) return;
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = `rgba(255,241,216,${a})`;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); ctx.fill();
  ctx.restore();
}
