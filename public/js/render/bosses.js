// Art for the ten dungeon bosses: big, detailed and readable from across a
// room. Same rules as the monsters: drawn facing right, feet at (0, 0). Each
// grows more ragged as it weakens (p.phase 0, 1, 2) and rears up while it
// roars between phases (p.roar 0..1).

import {
  TAU, INK, BONE, P, ell, poly, blob, limb, cel, flat, fill, lines, inside, eye, glowEye, glow,
  teeth, flame, rune, dots, chain, dark, lit, mix, alpha, body, fur, ao, rim, stitches, talisman,
} from './inkkit.js';

const sin = Math.sin, cos = Math.cos;
const bob = (p, f = 1.6, a = 1) => sin(p.t * f) * a;
const step = (p, a = 1) => (p.moving ? sin(p.walk) * a : 0);
const BONEC = '#d9cfb8';

// ---------------------------------------------------------------- The Spore Mother

function sporemother(ctx, p, S) {
  const swell = p.k * (p.kind === 'nova' || p.kind === 'slam' ? 1 : 0.4);
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.2, 2));
  ctx.scale(1 + swell * 0.06, 1 - swell * 0.04 + roar * 0.06);
  // Mycelium roots spreading where she stands.
  for (const [a, l] of [[-2.9, 40], [-2.5, 30], [-0.3, 36], [-0.7, 28], [3.0, 26]]) lines(ctx, [[cos(a) * 30, -2, cos(a) * (30 + l * 0.5), 1 + sin(p.t + a) * 1, cos(a) * (30 + l), 2]], '#e3d2ae', 2.2, S);
  // Skirt of gills, frilled at the hem.
  const skirt = P((q) => {
    q.moveTo(-52, -2);
    for (let i = 0; i <= 10; i++) { const x = -52 + i * 10.4; q.quadraticCurveTo(x + 5, 5 + (i % 2) * 3, x + 10.4, -2); }
    q.bezierCurveTo(50, -30, 32, -72, 0, -76);
    q.bezierCurveTo(-32, -72, -50, -30, -52, -2);
    q.closePath();
  });
  body(ctx, skirt, '#d8c4a0', S, { top: -76, bottom: 0, sd: 7, ld: 2.4, aoA: 0.5 });
  inside(ctx, skirt, () => {
    lines(ctx, Array.from({ length: 15 }, (_, i) => [-48 + i * 7, -2, -38 + i * 5.4, -46, -22 + i * 3.2, -72]), dark('#d8c4a0', 0.35), 1.1, S);
    // Bruised rot creeping up from the hem.
    fill(ctx, P((q) => { q.moveTo(-52, 0); for (let i = 0; i <= 12; i++) q.lineTo(-52 + i * 8.7, -10 - (i % 3) * 5 - p.phase * 6); q.lineTo(52, 2); q.closePath(); }), alpha('#6a3d5a', 0.35), S);
  });
  // Sporelings clinging to the hem.
  for (const [x, s] of [[-32, -1], [36, 1], [-6, 1]]) {
    cel(ctx, ell(x, -6, 6, 5), '#e3d2ae', S, 1.4, 0.6);
    cel(ctx, P((q) => { q.moveTo(x - 9, -9); q.quadraticCurveTo(x, -22, x + 9, -9); q.closePath(); }), '#a8443a', S, 1.4, 0.6);
    dots(ctx, [[x - 3, -14, 1.3], [x + 3, -15, 1]], '#ead7b2', S);
    eye(ctx, x + s * 2, -6, 1, S);
  }
  // Bark-and-root arms, holding a bundle of candles and a spore censer.
  for (const s of [-1, 1]) {
    const lift = p.kind === 'summon' || p.kind === 'rain' ? p.k * 20 : 0;
    const hx = s * (54 + swell * 6), hy = -54 - lift - roar * 20;
    const arm = limb([[s * 26, -66], [s * 44, -72 - lift * 0.5], [hx, hy - 4], [hx + s * 4, hy]], 13, 6);
    body(ctx, arm, '#8a6a50', S, { top: -80, bottom: -40, aoA: 0.3 });
    lines(ctx, [[s * 30, -68, s * 40, -70], [s * 44, -66, s * 50, -60]], dark('#8a6a50', 0.5), 1, S);
    for (let i = 0; i < 4; i++) cel(ctx, limb([[hx + s * 4, hy], [hx + s * (10 + i * 2), hy - 8 + i * 5]], 3.4, 1), '#6a5040', S, 0.8, 0.4);
    if (s > 0) { chain(ctx, hx + 6, hy, hx + 10, hy + 16, 4, S); cel(ctx, ell(hx + 10, hy + 20, 6, 6), '#7a6a50', S, 1.4, 0.6); if (!S.flash) glow(ctx, hx + 10, hy + 20, 14, '#9fd06a', 0.6); }
    else for (let i = 0; i < 3; i++) { cel(ctx, poly([[hx - 6 + i * 4, hy - 6], [hx - 4 + i * 4, hy - 6], [hx - 4 + i * 4, hy - 16 - i * 2], [hx - 6 + i * 4, hy - 16 - i * 2]]), '#efe4cc', S, 0.6, 0.3); flame(ctx, hx - 5 + i * 4, hy - 16 - i * 2, 0.45, '#f4c56a', p.t + i, S); }
  }
  // Pale face under the cap, with a mantle of bone beads.
  for (let i = 0; i < 9; i++) flat(ctx, ell(-20 + i * 5, -72 + Math.abs(i - 4) * -1.4, 2, 2.4), BONE, S, 0.7);
  const face = blob([[-18, -78], [-16, -96], [0, -103], [18, -96], [20, -80], [0, -70]]);
  body(ctx, face, '#eadfc4', S, { top: -103, bottom: -70, aoA: 0.35 });
  eye(ctx, 2, -88, 3.4, S, { squint: p.k > 0.3 ? 0.55 : 1 });
  eye(ctx, 13, -87, 2.8, S, { squint: p.k > 0.3 ? 0.55 : 1 });
  dots(ctx, [[-6, -92, 1.4], [8, -95, 1.2], [18, -91, 1.1], [-8, -84, 1]], INK, S);
  lines(ctx, [[-10, -86, -6, -80], [-12, -90, -8, -84]], alpha('#9a7a8a', 0.8), 1, S);
  const open = 2 + swell * 6 + roar * 8;
  flat(ctx, P((q) => { q.moveTo(-2, -78); q.quadraticCurveTo(8, -80, 16, -78); q.quadraticCurveTo(8, -74 + open, -2, -78); }), '#3a1820', S, 1.2);
  if (open > 5) teeth(ctx, 0, -78.4, 15, -78, 6, 2.4, 1, S);
  // Gills on the underside of the cap.
  const capY = -96;
  const gills = P((q) => { q.moveTo(-58, capY + 12); q.quadraticCurveTo(0, capY + 26, 58, capY + 12); q.lineTo(58, capY + 6); q.lineTo(-58, capY + 6); q.closePath(); });
  cel(ctx, gills, '#b89a80', S, 2, 0.8);
  inside(ctx, gills, () => lines(ctx, Array.from({ length: 24 }, (_, i) => [-58 + i * 5, capY + 6, -58 + i * 5 + (i - 12) * 0.3, capY + 22]), dark('#b89a80', 0.5), 1, S));
  // The great frilled cap.
  const cap = P((q) => {
    q.moveTo(-62, capY + 10);
    q.bezierCurveTo(-64, capY - 50, 64, capY - 50, 62, capY + 10);
    for (let i = 0; i <= 12; i++) { const x = 62 - i * 124 / 12; q.quadraticCurveTo(x - 5, capY + 18, x - 124 / 24, capY + 10); }
    q.closePath();
  });
  body(ctx, cap, '#a8443a', S, { top: capY - 40, bottom: capY + 16, sd: 7, ld: 2.6, aoA: 0.45, furOpts: { n: 40, len: 3, dir: 2.4, x0: -60, y0: capY - 40, w: 120, h: 50, seed: 31, w0: 0.8 } });
  inside(ctx, cap, () => {
    dots(ctx, [[-36, capY - 14, 7], [-12, capY - 26, 6], [16, capY - 24, 7.5], [40, capY - 10, 6], [-48, capY + 2, 4], [2, capY - 8, 4.5], [30, capY + 4, 3.5]], '#ead7b2', S);
    dots(ctx, [[-36, capY - 12, 4], [16, capY - 22, 4.5], [40, capY - 8, 3]], alpha('#c9b090', 0.6), S);
    if (p.phase >= 1) lines(ctx, [[-20, capY - 30, -14, capY - 14, -20, capY], [26, capY - 30, 20, capY - 16]], INK, 1.6, S);
    if (p.phase >= 2) lines(ctx, [[0, capY - 32, 6, capY - 10, -2, capY + 6], [-44, capY - 18, -34, capY - 4]], INK, 1.6, S);
  });
  // A crown of tiny candles on her cap.
  for (const [x, y] of [[-20, capY - 34], [0, capY - 38], [20, capY - 34]]) { cel(ctx, poly([[x - 2, y], [x + 2, y], [x + 2, y - 8], [x - 2, y - 8]]), '#efe4cc', S, 0.6, 0.3); flame(ctx, x, y - 8, 0.5, '#f4c56a', p.t + x, S); }
  if (!S.flash) for (let i = 0; i < 6; i++) glow(ctx, sin(p.t * 0.8 + i * 1.1) * 60, capY - 40 + cos(p.t * 1.3 + i * 2) * 20, 6, '#9fd06a', 0.5);
  if (swell) glow(ctx, 0, -60, 40 + swell * 30, '#9fd06a', 0.25 * swell);
  ctx.restore();
}

// ---------------------------------------------------------------- Old Bramblehorn

function bramblehorn(ctx, p, S) {
  const lower = p.kind === 'charge' ? p.k * 14 + (p.act ? 10 : 0) : p.kind === 'bite' ? p.k * 8 : 0;
  const run = p.act && p.kind === 'charge' ? 2.4 : 1;
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.6, 1));
  // Legs: far pair darker, hooves split.
  for (const [x, ph, far] of [[-30, 0, 1], [26, 1, 1], [-38, 2, 0], [36, 3, 0]]) {
    const sw = p.moving || p.act ? sin(p.walk * run + ph) * 7 : 0;
    const leg = limb([[x, -42], [x + sw * 0.4 - 3, -24], [x + sw, -4]], 10, 6);
    body(ctx, leg, far ? '#2e1e1a' : '#3e2a24', S, { top: -42, bottom: 0, furOpts: { n: 8, len: 4, dir: 1.7, x0: x - 8, y0: -42, w: 16, h: 30, seed: x + 50 } });
    flat(ctx, poly([[x + sw - 5, -4], [x + sw + 5, -4], [x + sw + 5, 0], [x + sw - 5, 0]]), '#1e1418', S, 1);
    lines(ctx, [[x + sw, -4, x + sw, 0]], '#5a4a4a', 1, S);
  }
  // Briar-grown body with shaggy fur.
  const torso = blob([[-48, -44], [-38, -72], [0, -78], [36, -74], [50, -50], [36, -36], [-32, -36]]);
  body(ctx, torso, '#5a3a2e', S, { top: -78, bottom: -34, sd: 7, ld: 2.6, aoA: 0.5, furOpts: { n: 90, len: 6, dir: 2.0, x0: -48, y0: -78, w: 98, h: 44, seed: 37 } });
  inside(ctx, torso, () => {
    lines(ctx, [[-40, -60, -20, -50, 0, -62, 20, -50], [-30, -46, -10, -40, 10, -48, 34, -42]], '#2e4a2a', 5, S);
    lines(ctx, [[-40, -60, -20, -50, 0, -62, 20, -50], [-30, -46, -10, -40, 10, -48, 34, -42]], '#4a6a3a', 2.4, S);
    dots(ctx, [[-28, -54, 2.4], [6, -56, 2.6], [24, -46, 2], [-14, -44, 1.8]], '#c4263d', S);
    for (const [x, y] of [[-34, -62], [-6, -66], [18, -60]]) cel(ctx, P((q) => { q.moveTo(x, y); q.quadraticCurveTo(x + 6, y - 6, x + 11, y); q.quadraticCurveTo(x + 6, y + 3, x, y); }), '#5d7a3a', S, 1, 0.4);
  });
  for (let i = 0; i < 11; i++) {
    const x = -42 + i * 8.5, y = -73 + Math.abs(i - 5) * 1.2;
    flat(ctx, poly([[x - 2, y + 2], [x + 2 * cos(i), y - 10], [x + 2, y + 2]]), BONE, S, 0.8);
  }
  // A stub tail and a ritual banner tied to its flank.
  cel(ctx, ell(-50, -62, 6, 4, -0.5), '#e3d2ae', S, 1.4, 0.6);
  cel(ctx, poly([[-20, -60], [-2, -62], [0, -40], [-10, -46], [-20, -40]]), '#7a1e2a', S, 2, 0.8);
  rune(ctx, -10, -52, 4, BONE, 1, S);
  stitches(ctx, -20, -59, -2, -61, 6, S);
  // Neck and the bone-masked head, crowned with wood.
  ctx.save();
  ctx.translate(40, -70 + lower);
  ctx.rotate(lower * 0.012 - roar * 0.3);
  const neck = limb([[-14, 16], [-2, 0], [6, -10]], 22, 15);
  body(ctx, neck, '#4a3026', S, { top: -14, bottom: 18, furOpts: { n: 18, len: 6, dir: 2.4, x0: -20, y0: -12, w: 28, h: 30, seed: 41 } });
  const skull = blob([[-6, -20], [10, -24], [26, -16], [36, -6], [28, 3], [6, 0], [-6, -8]]);
  body(ctx, skull, BONEC, S, { top: -24, bottom: 3, aoA: 0.3 });
  inside(ctx, skull, () => lines(ctx, [[4, -22, 8, -14, 4, -6], [16, -20, 20, -14]], alpha(INK, 0.6), 1, S));
  eye(ctx, 12, -12, 3.2, S, { angry: 0.35 });
  glowEye(ctx, 12, -12, 1.3, '#9fd06a', S, 0.6 + roar * 0.4);
  lines(ctx, [[22, -6, 33, -4], [26, -2, 30, -1]], INK, 1.2, S);
  flat(ctx, ell(34, -6, 2, 1.6), INK, S, 0.5);
  talisman(ctx, 10, 0, 12, S, p.t);
  // Antlers: thick, thorn-wound, hung with leaves and a bone charm.
  for (const [s, k] of [[-1, 0.85], [1, 1]]) {
    ctx.save(); ctx.translate(s < 0 ? -2 : 4, -20);
    const main = [[0, 0], [-10 * k, -26 * k], [-4 * k, -48 * k], [-24 * k, -66 * k]];
    const col = s < 0 ? '#9a8262' : '#d9c7a0';
    body(ctx, limb(main, 8, 3, 14), col, S, { top: -66, bottom: 0, aoA: 0.25 });
    for (const [bx, by, ex, ey] of [[-7, -20, -26, -28], [-6, -36, 10, -50], [-12, -54, -6, -72], [-18, -60, -38, -66]]) cel(ctx, limb([[bx * k, by * k], [ex * k, ey * k]], 5, 1.6), col, S, 1.4, 0.6);
    lines(ctx, [[-2 * k, -8 * k, -8 * k, -30 * k, -2 * k, -40 * k], [-6 * k, -16 * k, 0, -36 * k]], '#3a5a30', 2.2, S);
    for (const [lx, ly] of [[-12, -30], [-4, -46], [-20, -62], [4, -52]]) cel(ctx, P((q) => { q.moveTo(lx * k, ly * k); q.quadraticCurveTo(lx * k + 8, ly * k - 6, lx * k + 12, ly * k + 2); q.quadraticCurveTo(lx * k + 4, ly * k + 4, lx * k, ly * k); }), '#5d7a3a', S, 1.2, 0.6);
    if (s > 0) talisman(ctx, -20 * k, -62 * k, 10, S, p.t + 2, '#c9a54a');
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------- The Bone Choir

function bonechoir(ctx, p, S) {
  const sing = p.k + (p.act ? 1 : 0);
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1, 1.5));
  // A drift of bones and candle stubs at its base.
  for (const [x, a] of [[-46, 0.3], [40, -0.4], [-20, 1.2], [26, 0.8]]) cel(ctx, limb([[x - cos(a) * 8, -2 - sin(a) * 2], [x + cos(a) * 8, -2 + sin(a) * 2]], 3.4, 3.4), BONEC, S, 0.8, 0.4);
  for (const x of [-52, 50]) { cel(ctx, ell(x, -6, 7, 6), BONEC, S, 1, 0.5); eye(ctx, x + 1, -7, 1.6, S, { ry: 2 }); }
  // Tattered robe at the base, embroidered with runes.
  const robe = P((q) => {
    q.moveTo(-46, 0);
    for (const [x, y] of [[-38, -7], [-30, 2], [-20, -6], [-10, 2], [0, -6], [10, 2], [20, -6], [30, 2], [38, -7], [46, 0]]) q.lineTo(x, y);
    q.bezierCurveTo(42, -30, 32, -56, 22, -66); q.lineTo(-22, -66); q.bezierCurveTo(-32, -56, -42, -30, -46, 0); q.closePath();
  });
  body(ctx, robe, '#4a2a4a', S, { top: -66, bottom: 2, sd: 6, ld: 2.2, aoA: 0.5, furOpts: { n: 14, len: 14, dir: 1.6, x0: -44, y0: -60, w: 88, h: 50, seed: 43, w0: 0.9 } });
  inside(ctx, robe, () => {
    for (let i = 0; i < 5; i++) rune(ctx, -24 + i * 12, -30 + (i % 2) * 8, 3.6, alpha('#f4c56a', 0.7), i, S);
    lines(ctx, [[-44, -10, 44, -10]], alpha('#c9a54a', 0.8), 2, S);
  });
  stitches(ctx, -30, -50, 30, -50, 12, S, alpha('#c9a54a', 0.9));
  // A tower of ribs around a spine.
  for (let i = 0; i < 5; i++) {
    const y = -68 - i * 16, w = 32 - i * 3;
    for (const s of [-1, 1]) body(ctx, limb([[0, y], [s * w * 0.8, y - 2], [s * w, y + 8], [s * (w - 4), y + 15]], 5, 2.6), BONEC, S, { top: y - 4, bottom: y + 15, aoA: 0.3 });
  }
  for (let i = 0; i < 9; i++) cel(ctx, ell(0, -62 - i * 10, 4.6, 4.2), BONEC, S, 1.2, 0.6);
  // Prayer chains and candles stuck to the ribs.
  chain(ctx, -26, -78, -30, -60, 5, S);
  chain(ctx, 26, -94, 30, -74, 5, S);
  for (const [x, y] of [[-24, -70], [22, -86], [-16, -102], [14, -110]]) { cel(ctx, poly([[x - 2, y], [x + 2, y], [x + 2, y - 9], [x - 2, y - 9]]), '#efe4cc', S, 0.8, 0.4); flame(ctx, x, y - 9, 0.55, '#f4c56a', p.t + x, S); }
  // Three singing skulls.
  const skullAt = (x, y, s, jawOpen, ph, horns) => {
    ctx.save(); ctx.translate(x, y + sin(p.t * 2 + ph) * 1.5); ctx.scale(s, s);
    if (horns) for (const h of [-1, 1]) body(ctx, limb([[h * 8, -18], [h * 16, -28], [h * 22, -26], [h * 20, -20]], 5, 1.5), '#c8b48a', S, { top: -30, bottom: -18 });
    const sk = blob([[-12, -2], [-13, -16], [0, -24], [13, -16], [12, -2], [6, 4], [-6, 4]]);
    body(ctx, sk, BONEC, S, { top: -24, bottom: 4, aoA: 0.35 });
    inside(ctx, sk, () => lines(ctx, [[-2, -24, 0, -16, -3, -10]], alpha(INK, 0.5), 0.9, S));
    eye(ctx, -5, -10, 3.4, S, { ry: 4.2 });
    eye(ctx, 5, -10, 3.4, S, { ry: 4.2 });
    glowEye(ctx, -5, -10, 1, '#f4c56a', S, 0.4 + sing * 0.3);
    glowEye(ctx, 5, -10, 1, '#f4c56a', S, 0.4 + sing * 0.3);
    flat(ctx, poly([[-1.6, -4], [0, -7], [1.6, -4]]), INK, S, 0.6);
    const jaw = P((q) => { q.moveTo(-8, 2); q.lineTo(8, 2); q.lineTo(7, 7 + jawOpen * 9); q.lineTo(-7, 7 + jawOpen * 9); q.closePath(); });
    cel(ctx, jaw, '#c8bea4', S, 1.4, 0.6);
    flat(ctx, P((q) => { q.moveTo(-6, 3); q.lineTo(6, 3); q.lineTo(5, 5 + jawOpen * 8); q.lineTo(-5, 5 + jawOpen * 8); q.closePath(); }), '#1a1014', S, 0.6);
    teeth(ctx, -6, 3, 6, 3, 5, 1.8, 1, S);
    ctx.restore();
  };
  const j = 0.2 + sing * 0.5 + roar * 0.4 + Math.abs(sin(p.t * 6)) * 0.15 * (sing ? 1 : 0.4);
  skullAt(-26, -120, 0.85, j * 0.8, 1, false);
  skullAt(26, -122, 0.85, j * 0.8, 2, false);
  skullAt(0, -140, 1.15, j, 0, true);
  if (sing && !S.flash) glow(ctx, 0, -134, 30 + sing * 20, '#f4c56a', 0.3);
  ctx.restore();
}

// ---------------------------------------------------------------- The Gravekeeper

function gravekeeper(ctx, p, S) {
  // A towering, gaunt jackal in a fur mantle, with a lantern and a scythe.
  const reap = p.kind === 'bite' ? (p.act ? 1 : -p.k) : 0;
  const lantern = p.kind === 'slam' ? p.k : 0;
  const slamDown = p.kind === 'slam' && (p.act || p.rec) ? 1 : 0;
  const spin = p.kind === 'spin' && p.act ? p.t * 12 : 0;
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.4, 1));
  if (spin) ctx.scale(cos(spin) >= 0 ? 1 : -1, 1);
  // Bushy tail behind.
  body(ctx, limb([[-18, -40], [-34, -30], [-40, -14 + sin(p.t * 2) * 3], [-34, -4]], 14, 6, 14), '#3a3036', S, { top: -44, bottom: 0, furOpts: { n: 22, len: 6, dir: 1.9, x0: -44, y0: -44, w: 30, h: 42, seed: 47 } });
  // Digitigrade legs with long paws.
  for (const [s, far] of [[-1, 1], [1, 0]]) {
    const sw = step(p, 5) * s;
    const leg = limb([[s * 8, -52], [s * 14 + sw * 0.3, -30], [s * 6 + sw, -14], [s * 10 + sw, -4]], 13, 7);
    body(ctx, leg, far ? '#241c22' : '#2e2630', S, { top: -52, bottom: 0, furOpts: { n: 10, len: 5, dir: 1.6, x0: s * 8 - 12, y0: -52, w: 24, h: 40, seed: 49 + s } });
    flat(ctx, ell(s * 12 + sw, -2.5, 8, 3), '#1a1418', S, 1);
    for (let i = 0; i < 3; i++) lines(ctx, [[s * 12 + sw + 4 + i * 2, -2, s * 12 + sw + 8 + i * 2, 1]], BONE, 1.4, S);
  }
  // Gaunt, furred torso under a ragged burial cloth.
  const torso = blob([[-22, -48], [-28, -76], [-20, -104], [10, -110], [26, -96], [24, -62], [10, -44]]);
  body(ctx, torso, '#3a3036', S, { top: -110, bottom: -44, sd: 6, ld: 2.2, aoA: 0.5, furOpts: { n: 60, len: 6, dir: 1.8, x0: -28, y0: -110, w: 56, h: 66, seed: 53 } });
  inside(ctx, torso, () => lines(ctx, [[-14, -88, -2, -84, 10, -88], [-16, -80, -2, -76, 12, -80], [-14, -72, 0, -68, 12, -72]], alpha(BONEC, 0.5), 1.4, S));
  const cloth = P((q) => { q.moveTo(-26, -100); q.quadraticCurveTo(0, -94, 26, -100); q.lineTo(24, -66); for (const [x, y] of [[18, -58], [12, -66], [6, -56], [0, -64], [-6, -54], [-12, -64], [-18, -56], [-24, -64]]) q.lineTo(x, y); q.closePath(); });
  body(ctx, cloth, '#4a3d50', S, { top: -100, bottom: -54, aoA: 0.45 });
  stitches(ctx, -22, -92, 22, -92, 10, S, alpha(BONE, 0.7));
  for (let i = 0; i < 4; i++) talisman(ctx, -15 + i * 10, -66 + (i % 2) * 4, 8, S, p.t + i, i % 2 ? '#c9a54a' : BONE);
  // A shaggy mantle over the shoulders.
  const mantle = blob([[-30, -100], [-22, -116], [18, -120], [32, -104], [20, -96], [-16, -94]]);
  body(ctx, mantle, '#2a2228', S, { top: -120, bottom: -94, furOpts: { n: 40, len: 7, dir: 1.7, x0: -30, y0: -120, w: 62, h: 26, seed: 59 } });
  // Long jackal skull with tall ears.
  ctx.save(); ctx.translate(14, -116); ctx.rotate(-roar * 0.35);
  for (const [e, c] of [[-1, '#1e181e'], [1, '#2e2630']]) {
    const ear = poly([[-4 + e * 3, -12], [-6 + e * 4, -44], [6 + e * 3, -16]]);
    body(ctx, ear, c, S, { top: -44, bottom: -12 });
    fill(ctx, poly([[-3 + e * 3, -16], [-5 + e * 4, -38], [3 + e * 3, -18]]), '#5a3a40', S);
  }
  const head = blob([[-12, -2], [-12, -16], [2, -22], [20, -16], [40, -8], [40, -2], [18, 4], [-4, 4]]);
  body(ctx, head, BONEC, S, { top: -22, bottom: 4, aoA: 0.35 });
  inside(ctx, head, () => { lines(ctx, [[8, -18, 30, -10], [2, -4, 10, -12]], alpha(INK, 0.5), 1, S); fill(ctx, ell(-6, -8, 7, 9), alpha('#3a3036', 0.5), S); });
  eye(ctx, 6, -10, 3.4, S, { ry: 4 });
  glowEye(ctx, 6, -10, 1.2, '#f4c56a', S, 0.7);
  flat(ctx, ell(40, -6, 2.4, 2), INK, S, 0.5);
  teeth(ctx, 18, 2, 38, -2, 6, 3, 1, S);
  ctx.restore();
  // Lantern arm (back): raised, then smashed down.
  ctx.save(); ctx.translate(-22, -96);
  ctx.rotate(0.9 - lantern * 2.2 + slamDown * 2.4);
  body(ctx, limb([[0, 0], [2, 20], [0, 34]], 11, 7), '#2e2630', S, { top: 0, bottom: 34, furOpts: { n: 10, len: 5, dir: 1.6, x0: -6, y0: 0, w: 12, h: 34, seed: 61 } });
  chain(ctx, 0, 34, 0, 44, 3, S);
  cel(ctx, poly([[-9, 44], [9, 44], [11, 62], [-11, 62]]), '#6a5a40', S, 2, 0.8);
  fill(ctx, poly([[-6, 47], [6, 47], [7, 59], [-7, 59]]), '#ffcf6a', S);
  lines(ctx, [[0, 44, 0, 62], [-10, 53, 10, 53]], '#3a3020', 1.6, S);
  cel(ctx, poly([[-6, 44], [0, 38], [6, 44]]), '#4a3a28', S, 1, 0.4);
  if (!S.flash) glow(ctx, 0, 53, 28, '#f4c56a', 0.65);
  ctx.restore();
  // The great scythe.
  ctx.save(); ctx.translate(30, -80); ctx.rotate(-0.35 + reap * 2.2);
  cel(ctx, limb([[-34, 0], [72, 0]], 6, 5), '#4a3a30', S, 1.4, 0.6);
  for (const x of [-20, 10, 40]) lines(ctx, [[x, -3, x + 4, 3]], '#c9a54a', 1.6, S);
  const blade = P((q) => { q.moveTo(68, -3); q.bezierCurveTo(64, -42, 20, -62, -22, -58); q.bezierCurveTo(16, -50, 52, -32, 60, 3); q.closePath(); });
  body(ctx, blade, '#a8a0b0', S, { top: -62, bottom: 3, aoA: 0.3 });
  inside(ctx, blade, () => { lines(ctx, [[62, -6, 56, -36, 16, -54]], alpha('#ffffff', 0.7), 1.6, S); lines(ctx, [[40, -30, 46, -24], [30, -40, 34, -34]], alpha('#c4263d', 0.7), 1.4, S); });
  ctx.restore();
  // A clawed hand on the haft.
  cel(ctx, ell(32, -80, 6, 5), '#2e2630', S, 1.4, 0.6);
  for (let i = 0; i < 3; i++) lines(ctx, [[34, -82 + i * 3, 39, -81 + i * 3]], BONE, 1.4, S);
  ctx.restore();
}

// ---------------------------------------------------------------- The Rime Matriarch

function matriarch(ctx, p, S) {
  const crouch = p.kind === 'leap' ? p.k * 10 : 0;
  const rear = p.kind === 'bolt' || p.kind === 'nova' ? p.k * 0.25 : 0;
  ctx.save();
  ctx.translate(0, crouch + bob(p, 2, 1));
  // Eight jointed legs, far ones first, each crusted with frost.
  const legs = [[1, 0.0], [1, 0.7], [1, 1.4], [1, 2.1], [0, 0.35], [0, 1.05], [0, 1.75], [0, 2.45]];
  for (const [far, ph] of legs) {
    const sw = p.moving ? sin(p.walk * 1.4 + ph * 2) * 6 : 0;
    const kx = (ph - 1.2) * 28 + sw;
    const knee = [kx * 0.7, -76 - crouch * 0.6 + (far ? 4 : 0)];
    const foot = [kx * 1.25 + (far ? -6 : 6), -2];
    const col = far ? '#4a6a8c' : '#7fa6c4';
    body(ctx, limb([[kx * 0.3, -42], knee], 8, 6), col, S, { top: -80, bottom: -40, aoA: 0.3 });
    body(ctx, limb([knee, [knee[0] + (foot[0] - knee[0]) * 0.6, knee[1] + 40], foot], 6, 1.4, 12), col, S, { top: -80, bottom: 0, aoA: 0.3 });
    flat(ctx, ell(knee[0], knee[1], 4, 4), far ? '#6a8aac' : '#bfe6ff', S, 0.8);
    if (!far) cel(ctx, poly([[knee[0] - 2, knee[1] - 2], [knee[0], knee[1] - 10], [knee[0] + 2, knee[1] - 2]]), '#e8f6ff', S, 0.6, 0.3);
  }
  ctx.save(); ctx.rotate(-rear);
  // Silk threads hanging from her abdomen.
  for (const x of [-48, -36]) lines(ctx, [[x, -38, x + sin(p.t + x) * 2, -10]], alpha('#e8f6ff', 0.6), 1, S);
  // Abdomen of ice with a glowing hourglass rune and frost fur.
  const abd = ell(-30, -56, 36, 27, -0.2);
  body(ctx, abd, '#9cc4e0', S, { top: -84, bottom: -28, sd: 6, ld: 2.4, aoA: 0.45, furOpts: { n: 50, len: 4, dir: 2.6, x0: -66, y0: -84, w: 72, h: 56, seed: 67, w0: 0.9 } });
  inside(ctx, abd, () => {
    lines(ctx, [[-56, -62, -36, -52], [-24, -76, -16, -52], [-46, -38, -30, -46], [-60, -48, -50, -40]], '#e8f6ff', 1.6, S);
    fill(ctx, poly([[-37, -68], [-23, -68], [-30, -56], [-23, -44], [-37, -44], [-30, -56]]), p.phase >= 2 ? '#c4263d' : '#7fe8ff', S);
    for (let i = 0; i < 4; i++) rune(ctx, -50 + i * 12, -36, 2.6, alpha('#e8f6ff', 0.6), i, S);
  });
  if (!S.flash) glow(ctx, -30, -56, 20, p.phase >= 2 ? '#c4263d' : '#7fe8ff', 0.5);
  // Thorax and head: many plain ink eyes and a crystal crown.
  body(ctx, ell(8, -52, 21, 17), '#8ab4d4', S, { top: -70, bottom: -34, furOpts: { n: 20, len: 3.5, dir: 2.4, x0: -14, y0: -70, w: 44, h: 36, seed: 71 } });
  const head = blob([[16, -62], [30, -68], [43, -60], [43, -45], [30, -39], [18, -43]]);
  body(ctx, head, '#a8d0e8', S, { top: -68, bottom: -38, aoA: 0.3 });
  for (const [x, y, r] of [[30, -55, 3.2], [37.5, -54, 2.8], [27, -61, 1.9], [34, -61.5, 1.7], [40, -60, 1.4], [24, -51, 1.5], [41, -48, 1.3]]) eye(ctx, x, y, r, S);
  // Pedipalps and fangs.
  for (const s of [0, 1]) {
    cel(ctx, limb([[30 + s * 6, -42], [40 + s * 6, -38], [44 + s * 4, -30]], 4, 2.4), '#7fa6c4', S, 1, 0.4);
    cel(ctx, limb([[36 + s * 4, -42], [38 + s * 6, -32 - p.k * 4]], 4, 1), '#e8f6ff', S, 1, 0.5);
  }
  for (const [x, h] of [[20, 10], [25, 16], [31, 20], [37, 14], [42, 9]]) body(ctx, poly([[x - 3, -65], [x, -65 - h], [x + 3, -65]]), '#e8f6ff', S, { top: -65 - h, bottom: -65, aoA: 0.2 });
  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------- The Hoarfrost Colossus

function colossus(ctx, p, S) {
  const lift = p.kind === 'slam' || p.kind === 'spikes' ? p.k : 0;
  const hit = (p.kind === 'slam' || p.kind === 'spikes') && (p.act || p.rec) ? 1 : 0;
  const breath = p.kind === 'cone' && (p.k || p.act) ? 1 : 0;
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1, 1.2) + hit * 4);
  // Legs like split glacier blocks, with icicles hanging.
  for (const s of [-1, 1]) {
    const leg = poly([[s * 10, -52], [s * 38, -54], [s * 40 + step(p, 4) * s, -2], [s * 8, -2]]);
    body(ctx, leg, s < 0 ? '#6a90b0' : '#7fa6c4', S, { top: -54, bottom: 0, sd: 5, ld: 2, aoA: 0.5 });
    inside(ctx, leg, () => lines(ctx, [[s * 14, -40, s * 30, -30], [s * 20, -20, s * 34, -12]], '#e8f6ff', 1.4, S));
  }
  // Torso: old ice with snowdrifts, moss frozen in, a heart frozen mid-beat.
  const torso = poly([[-48, -50], [-58, -102], [-38, -152], [30, -158], [60, -114], [50, -52], [0, -40]]);
  body(ctx, torso, '#9cc4e0', S, { top: -158, bottom: -40, sd: 8, ld: 3, aoA: 0.5 });
  inside(ctx, torso, () => {
    fill(ctx, poly([[-58, -102], [-30, -112], [-10, -104], [30, -116], [60, -114], [56, -130], [30, -158], [-38, -152]]), alpha('#e8f6ff', 0.25), S);
    lines(ctx, [[-40, -134, -20, -110], [-20, -110, -34, -70], [24, -146, 34, -104], [34, -104, 18, -64], [-50, -90, -30, -86]], '#e8f6ff', 2, S);
    lines(ctx, [[-40, -134, -20, -110], [24, -146, 34, -104]], alpha('#4a6a8c', 0.6), 0.8, S);
    dots(ctx, [[-36, -64, 3], [-28, -60, 2], [36, -70, 2.6]], alpha('#5a7a5a', 0.8), S);
    for (let i = 0; i < 6; i++) rune(ctx, -30 + i * 12, -70, 3, alpha('#7fe8ff', 0.5), i, S);
    if (p.phase >= 1) lines(ctx, [[-8, -150, 4, -120, -6, -96], [40, -128, 24, -112]], INK, 2, S);
    if (p.phase >= 2) lines(ctx, [[-44, -110, -20, -98, -8, -72], [10, -60, 30, -80]], INK, 2, S);
  });
  for (const x of [-40, -24, 20, 40]) body(ctx, poly([[x - 4, -52], [x, -34 - (x % 3) * 4], [x + 4, -52]]), '#e8f6ff', S, { top: -52, bottom: -34, aoA: 0.2 });
  const beat = 1 + sin(p.t * (3 + p.phase * 1.5)) * 0.12 + roar * 0.3;
  if (!S.flash) glow(ctx, -2, -104, 36 * beat, '#7fe8ff', 0.55);
  const heart = blob([[-12, -112], [-2, -120], [10, -112], [8, -98], [-2, -90], [-12, -98]]);
  body(ctx, heart, '#c4263d', S, { top: -120, bottom: -90, aoA: 0.3 });
  lines(ctx, [[-2, -120, -4, -128], [6, -116, 10, -124], [-10, -106, -18, -110]], '#8c1a2a', 2.2, S);
  // A small head sunk between the shoulders.
  const head = poly([[-14, -150], [-16, -172], [14, -176], [18, -152]]);
  body(ctx, head, '#b8dcf0', S, { top: -176, bottom: -150, aoA: 0.35 });
  lines(ctx, [[-8, -162, -2, -160], [6, -162, 12, -161]], INK, 3, S);
  if (breath) { flat(ctx, ell(4, -154, 6, 3), INK, S, 0.6); if (!S.flash) glow(ctx, 12, -154, 30, '#9fe8ff', 0.5); }
  for (const [x, h] of [[-12, 14], [-2, 22], [8, 16]]) body(ctx, poly([[x - 4, -174], [x, -174 - h], [x + 4, -174]]), '#e8f6ff', S, { top: -174 - h, bottom: -174 });
  // Fists, raised overhead then driven down.
  for (const s of [-1, 1]) {
    const fx = s * 66 + s * hit * -10, fy = -110 - lift * 50 - roar * 30 + hit * 90;
    body(ctx, limb([[s * 44, -134], [s * 64, -122], [fx, fy + 10]], 24, 19), s < 0 ? '#7aa0c0' : '#8ab4d4', S, { top: -140, bottom: fy + 10, aoA: 0.35 });
    const fist = poly([[fx - 19, fy - 12], [fx + 19, fy - 16], [fx + 21, fy + 17], [fx - 17, fy + 19]]);
    body(ctx, fist, '#a8d0e8', S, { top: fy - 16, bottom: fy + 19, sd: 5, ld: 2, aoA: 0.4 });
    lines(ctx, [[fx - 8, fy - 12, fx - 6, fy + 18], [fx + 4, fy - 14, fx + 6, fy + 18]], dark('#a8d0e8', 0.4), 1.4, S);
    for (let i = 0; i < 3; i++) cel(ctx, poly([[fx - 12 + i * 10, fy - 12], [fx - 8 + i * 10, fy - 26], [fx - 4 + i * 10, fy - 13]]), '#e8f6ff', S, 1.4, 0.6);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- The Cinder Bishop

function bishop(ctx, p, S) {
  // A towering ram-horned goat in burning vestments.
  const raise = p.k + (p.act ? 1 : 0);
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.4, 1.2));
  // Cloven hooves under the hem.
  for (const s of [-1, 1]) { flat(ctx, ell(s * 14, -3, 8, 4), '#2a1e1e', S, 1.4); lines(ctx, [[s * 14, -6, s * 14, -1]], '#5a4a4a', 1, S); }
  // Long vestments.
  const robe = P((q) => {
    q.moveTo(-18, -112);
    q.bezierCurveTo(-34, -82, -40, -30, -38, -4);
    for (const [x, y] of [[-28, 0], [-18, -6], [-8, 0], [2, -6], [12, 0], [22, -6], [32, 0], [38, -4]]) q.lineTo(x, y);
    q.bezierCurveTo(40, -30, 34, -82, 18, -112);
    q.closePath();
  });
  body(ctx, robe, '#7a1e2a', S, { top: -112, bottom: 0, sd: 6, ld: 2.2, aoA: 0.5, furOpts: { n: 16, len: 16, dir: 1.6, x0: -36, y0: -100, w: 72, h: 90, seed: 73, w0: 0.9 } });
  inside(ctx, robe, () => {
    fill(ctx, poly([[-9, -112], [9, -112], [13, 4], [-13, 4]]), '#c9a54a', S);
    lines(ctx, [[-9, -112, -13, 4], [9, -112, 13, 4]], '#8a6a2a', 1.4, S);
    for (let i = 0; i < 6; i++) rune(ctx, 0, -98 + i * 16, 4, '#7a1e2a', i, S);
    if (p.phase >= 1) fill(ctx, P((q) => { q.moveTo(-40, -10); for (let i = 0; i <= 8; i++) q.lineTo(-40 + i * 10, -10 - (i % 2) * 10 - p.phase * 4); q.lineTo(40, 6); q.lineTo(-40, 6); q.closePath(); }), '#2a1418', S);
  });
  if (p.phase >= 1 && !S.flash) for (const x of [-30, -10, 14, 30]) flame(ctx, x, -6, 0.6, '#ff8a3a', p.t + x, S);
  // Stole with stitched sigils and dangling charms.
  const stole = blob([[-26, -110], [-12, -120], [12, -120], [26, -110], [16, -96], [-16, -96]]);
  body(ctx, stole, '#5a1418', S, { top: -120, bottom: -96 });
  stitches(ctx, -20, -104, 20, -104, 9, S, alpha('#c9a54a', 0.9));
  for (let i = 0; i < 3; i++) talisman(ctx, -10 + i * 10, -98, 9, S, p.t + i, '#c9a54a');
  // Goat head: long face, heavy curled horns, beard.
  ctx.save(); ctx.translate(4, -124); ctx.rotate(-roar * 0.2);
  for (const [s, c] of [[-1, '#8a7a60'], [1, '#bfae8a']]) {
    const horn = limb([[s * 6, -8], [s * 18, -14], [s * 24, -2], [s * 16, 4]], 9, 3, 14);
    body(ctx, horn, c, S, { top: -16, bottom: 4, aoA: 0.3 });
    inside(ctx, horn, () => lines(ctx, Array.from({ length: 5 }, (_, i) => [s * (8 + i * 3), -14 + i * 2, s * (10 + i * 3), -8 + i * 2]), dark(c, 0.4), 1, S));
  }
  const face = blob([[-9, -10], [0, -16], [11, -10], [13, 6], [6, 16], [-2, 12], [-8, 2]]);
  body(ctx, face, '#d8cbb0', S, { top: -16, bottom: 16, aoA: 0.35, furOpts: { n: 18, len: 3.5, dir: 1.7, x0: -10, y0: -14, w: 24, h: 30, seed: 79 } });
  cel(ctx, P((q) => { q.moveTo(0, 12); q.lineTo(8, 12); q.lineTo(5, 26 + raise * 2); q.closePath(); }), '#c8bca0', S, 1.4, 0.6);
  eye(ctx, 2, -3, 2.4, S, { ry: 1.2 });
  eye(ctx, 9, -3, 2.1, S, { ry: 1.1 });
  glowEye(ctx, 2, -3, 0.8, '#ff8a3a', S, 0.7);
  glowEye(ctx, 9, -3, 0.8, '#ff8a3a', S, 0.7);
  flat(ctx, ell(8, 10, 2, 1.4), INK, S, 0.5);
  // The burning mitre.
  const mitre = P((q) => { q.moveTo(-9, -12); q.quadraticCurveTo(-11, -34, 2, -48); q.quadraticCurveTo(15, -34, 13, -12); q.closePath(); });
  body(ctx, mitre, '#e6d6b4', S, { top: -48, bottom: -12, aoA: 0.3 });
  inside(ctx, mitre, () => { fill(ctx, poly([[0, -48], [4, -48], [4, -12], [0, -12]]), '#c9a54a', S); fill(ctx, poly([[-12, -24], [14, -24], [14, -20], [-12, -20]]), '#c9a54a', S); rune(ctx, 2, -32, 3, '#7a1e2a', 3, S); });
  for (const [x, s] of [[-4, 0.9], [2, 1.4 + raise * 0.4 + roar], [8, 0.9]]) flame(ctx, x, -42, s, '#ff8a3a', p.t + x, S);
  ctx.restore();
  // Crozier: a staff ending in a burning crook, gripped in a hoof-hand.
  ctx.save(); ctx.translate(30, -70); ctx.rotate(-0.15 - raise * 0.35);
  body(ctx, limb([[0, 70], [0, -50]], 5, 4.4), '#c9a54a', S, { top: -50, bottom: 70, aoA: 0.25 });
  body(ctx, limb([[0, -50], [0, -68], [17, -72], [17, -56]], 5, 3), '#c9a54a', S, { top: -72, bottom: -50 });
  chain(ctx, 17, -56, 17, -44, 3, S);
  cel(ctx, ell(17, -40, 4, 4), '#8a6a3a', S, 1, 0.5);
  flame(ctx, 17, -68, 1.2 + raise * 0.6, '#ff8a3a', p.t * 1.3, S);
  ctx.restore();
  flat(ctx, ell(30, -80 - raise * 10, 5, 5), '#2a1e1e', S);
  if (raise && !S.flash) glow(ctx, 0, -60, 50 + raise * 30, '#ff6a2a', 0.18 * raise);
  ctx.restore();
}

// ---------------------------------------------------------------- The Kiln Salamander

function salamander(ctx, p, S) {
  const breath = p.kind === 'cone' ? p.k + (p.act ? 1 : 0) : 0;
  const lunge = p.kind === 'charge' && p.act ? 1 : 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.6, 1));
  // Tail with a ridge of spines, swishing.
  const tail = limb([[-40, -24], [-64, -20 + sin(p.t * 2) * 6], [-80, -8], [-94, -12 + sin(p.t * 2.4) * 8]], 24, 4, 16);
  body(ctx, tail, '#8c3a22', S, { top: -34, bottom: -4, aoA: 0.4 });
  for (let i = 0; i < 6; i++) { const x = -48 - i * 8; cel(ctx, poly([[x - 3, -30 + i * 2], [x, -38 + i * 2.6], [x + 3, -30 + i * 2]]), '#3a1a14', S, 0.8, 0.4); }
  // Stubby splayed legs.
  for (const [x, ph, far] of [[-28, 0, 1], [20, 1, 1], [-14, 2, 0], [36, 3, 0]]) {
    const sw = p.moving ? sin(p.walk * 1.2 + ph) * 6 : 0;
    body(ctx, limb([[x, -24], [x + sw - 6, -12], [x + sw, -2]], 13, 10), far ? '#5a2014' : '#7a2e1e', S, { top: -24, bottom: 0, aoA: 0.35 });
    for (let i = 0; i < 3; i++) lines(ctx, [[x + sw - 4 + i * 4, -2, x + sw - 6 + i * 5, 2]], INK, 2.2, S);
  }
  // Scaled body with a molten belly.
  const torso = blob([[-48, -26], [-38, -56], [10, -62], [44, -50], [52, -28], [30, -14], [-36, -14]]);
  body(ctx, torso, '#a8442a', S, { top: -62, bottom: -14, sd: 6, ld: 2.4, aoA: 0.4 });
  inside(ctx, torso, () => {
    fill(ctx, ell(0, -14, 46, 11), '#ff8a3a', S);
    fill(ctx, ell(0, -12, 38, 6), '#ffcf6a', S);
    for (let r = 0; r < 3; r++) lines(ctx, Array.from({ length: 9 }, (_, i) => [-40 + i * 10 + (r % 2) * 5, -48 + r * 8, -36 + i * 10 + (r % 2) * 5, -44 + r * 8, -32 + i * 10 + (r % 2) * 5, -48 + r * 8]), dark('#a8442a', 0.4), 1.1, S);
    dots(ctx, [[-24, -42, 3.4], [-10, -50, 2.8], [6, -52, 3.4], [22, -46, 2.6], [36, -38, 2]], '#3a1a14', S);
    if (!S.flash) lines(ctx, [[-30, -22, -20, -30, -10, -24], [10, -24, 20, -32, 30, -26]], '#ff8a3a', 1.6, S);
  });
  // The brick kiln grown into its back, belching fire.
  const kiln = poly([[-24, -52], [-26, -88], [-8, -98], [8, -96], [12, -56]]);
  body(ctx, kiln, '#6a3a30', S, { top: -98, bottom: -52, aoA: 0.45 });
  inside(ctx, kiln, () => {
    for (let r = 0; r < 6; r++) lines(ctx, [[-28, -58 - r * 7, 14, -58 - r * 7]], dark('#6a3a30', 0.55), 1.3, S);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) lines(ctx, [[-22 + c * 10 + (r % 2) * 5, -58 - r * 7, -22 + c * 10 + (r % 2) * 5, -65 - r * 7]], dark('#6a3a30', 0.55), 1.3, S);
    fill(ctx, P((q) => { q.moveTo(-15, -60); q.lineTo(-15, -72); q.quadraticCurveTo(-8, -79, -1, -72); q.lineTo(-1, -60); q.closePath(); }), '#ffcf6a', S);
    fill(ctx, P((q) => { q.moveTo(-12, -60); q.lineTo(-12, -70); q.quadraticCurveTo(-8, -74, -4, -70); q.lineTo(-4, -60); q.closePath(); }), '#fff3d6', S);
  });
  if (!S.flash) glow(ctx, -8, -66, 18, '#ff8a3a', 0.6);
  body(ctx, poly([[-13, -96], [-13, -114], [3, -114], [3, -96]]), '#5a2e28', S, { top: -114, bottom: -96 });
  for (let i = 0; i < 2; i++) flame(ctx, -6 + i * 3, -114, 1.3 + i * 0.4 + breath * 0.3, '#ff8a3a', p.t + i, S);
  if (!S.flash) for (let i = 0; i < 3; i++) glow(ctx, -6 + sin(p.t * 2 + i) * 8, -128 - ((p.t * 30 + i * 20) % 40), 4, '#ffcf6a', 0.6);
  // Head, jaw opening to breathe.
  ctx.save(); ctx.translate(48 + lunge * 6, -40);
  const head = blob([[-10, -14], [10, -18], [32, -12], [38, -4], [20, 0], [-8, 2]]);
  body(ctx, head, '#b44e30', S, { top: -18, bottom: 2, aoA: 0.3 });
  const jaw = Math.min(1, breath) * 10 + lunge * 8;
  const lower = P((q) => { q.moveTo(-4, 2); q.lineTo(36, -2 + jaw); q.lineTo(32, 4 + jaw); q.lineTo(-6, 8); q.closePath(); });
  cel(ctx, lower, '#943a24', S, 2, 0.8);
  if (jaw > 2 && !S.flash) { glow(ctx, 30, -2 + jaw * 0.5, 16 + jaw, '#ff8a3a', 0.7); teeth(ctx, 12, 0, 34, -2, 6, 3, 1, S); }
  cel(ctx, ell(14, -12, 6, 5), '#c45a38', S, 1.4, 0.6);
  eye(ctx, 15, -11, 2.6, S, { angry: 0.3 });
  glowEye(ctx, 15, -11, 0.9, '#ffcf6a', S, 0.6);
  flat(ctx, ell(36, -8, 1.6, 1.2), INK, S, 0.4);
  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------- The Silt Mother

function siltmother(ctx, p, S) {
  const gulp = p.kind === 'bite' ? p.k + (p.act ? 1 : 0) : 0;
  const roar = p.roar || 0;
  const sway = sin(p.t * 1.3) * 6;
  ctx.save();
  // Black water where her body breaks the surface, with reeds and foam.
  cel(ctx, ell(0, -4, 56, 19), '#1a2620', S, 2, 1);
  if (!S.flash) { ctx.strokeStyle = alpha('#c6f07a', 0.3); ctx.lineWidth = 2; for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.ellipse(0, -4, 62 + i * 14 + sin(p.t * 2 + i) * 4, (62 + i * 14) * 0.34, 0, 0, TAU); ctx.stroke(); } }
  for (const [x, h] of [[-50, 26], [-44, 34], [48, 30], [54, 22]]) { lines(ctx, [[x, -2, x + 2, -h]], '#5c7a48', 2.4, S); flat(ctx, ell(x + 2, -h - 3, 1.8, 4.5), '#6a4a2a', S, 0.8); }
  // A long ringed body rising and arching forward, barnacled and slick.
  const lean = gulp * 18 + roar * -10;
  const pts = [[-10, -6], [-20 + sway * 0.3, -60], [10 + sway, -120], [34 + lean, -132 + lean * 0.6]];
  const trunk = limb(pts, 58, 40, 18);
  body(ctx, trunk, '#5a2a36', S, { top: -140, bottom: 0, sd: 7, ld: 2.6, aoA: 0.45 });
  inside(ctx, trunk, () => {
    for (let i = 1; i < 10; i++) {
      const t = i / 10, u = 1 - t;
      const x = u * u * u * pts[0][0] + 3 * u * u * t * pts[1][0] + 3 * u * t * t * pts[2][0] + t * t * t * pts[3][0];
      const y = u * u * u * pts[0][1] + 3 * u * u * t * pts[1][1] + 3 * u * t * t * pts[2][1] + t * t * t * pts[3][1];
      lines(ctx, [[x - 28, y + 4, x, y - 4, x + 28, y + 4]], dark('#5a2a36', 0.5), 2.2, S);
    }
    fill(ctx, P((q) => { q.moveTo(-28, -6); q.bezierCurveTo(-34, -60, -10, -110, 20, -128); q.lineTo(26, -120); q.bezierCurveTo(0, -104, -20, -60, -12, -6); q.closePath(); }), alpha('#b07a80', 0.5), S);
    lines(ctx, [[-26, -40, -24, -90, 0, -126]], alpha('#ffd8e0', 0.6), 3, S);
    dots(ctx, [[-6, -30, 3], [-2, -36, 2], [8, -70, 2.6], [12, -64, 1.8], [-14, -96, 2.2]], '#b8b4a0', S);
    dots(ctx, [[-6, -30, 1.4], [8, -70, 1.2]], INK, S);
  });
  // Gill slits and a row of small eyes.
  for (let i = 0; i < 5; i++) lines(ctx, [[-16 + i * 3 + sway * 0.4, -84 - i * 8, -6 + i * 3 + sway * 0.4, -80 - i * 8]], INK, 2, S);
  // The great ring mouth.
  ctx.save(); ctx.translate(40 + lean, -138 + lean * 0.6); ctx.rotate(0.5);
  const open = 0.4 + gulp * 0.6 + roar * 0.5;
  body(ctx, ell(0, 0, 15 + open * 6, 23 + open * 8), '#7a3a46', S, { top: -30, bottom: 30, aoA: 0.3 });
  flat(ctx, ell(2, 0, 9 + open * 6, 15 + open * 8), '#200a12', S, 0.8);
  if (!S.flash) for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + ring * 0.26, rr = [0.85, 0.6, 0.38][ring];
    const tx = 2 + cos(a) * (9 + open * 6) * rr, ty = sin(a) * (15 + open * 8) * rr;
    ctx.fillStyle = ring === 2 ? '#c8bea4' : BONE;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - cos(a) * 3.8 - sin(a) * 1.4, ty - sin(a) * 3.8 + cos(a) * 1.4); ctx.lineTo(tx - cos(a) * 3.8 + sin(a) * 1.4, ty - sin(a) * 3.8 - cos(a) * 1.4); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  for (const [x, y] of [[18 + lean * 0.8, -136 + lean * 0.4], [12 + lean * 0.7, -128 + lean * 0.4], [22 + lean * 0.8, -124 + lean * 0.4], [8 + lean * 0.7, -138 + lean * 0.4]]) eye(ctx, x, y, 2.1, S);
  ctx.restore();
}

// ---------------------------------------------------------------- The Heron Witch

function heronwitch(ctx, p, S) {
  const stab = p.kind === 'lance' ? (p.act ? 1 : -p.k * 0.6) : 0;
  const spin = p.kind === 'spin' && p.act;
  const wings = p.kind === 'bolt' || spin ? Math.max(p.k, p.act ? 1 : 0) : 0;
  const roar = p.roar || 0;
  ctx.save();
  if (spin) ctx.scale(cos(p.t * 14) >= 0 ? 1 : -1, 1);
  ctx.translate(0, bob(p, 1.4, 1.2));
  // Stilt legs with knobbed knees and splayed toes.
  for (const [s, ph] of [[-1, 0], [1, Math.PI]]) {
    const sw = p.moving ? sin(p.walk + ph) * 8 : 0;
    const leg = limb([[s * 6, -78], [s * 10 + sw * 0.3, -40], [s * 6 + sw, -2]], 5, 4);
    body(ctx, leg, s < 0 ? '#a88a54' : '#c9a86a', S, { top: -78, bottom: 0, aoA: 0.25 });
    flat(ctx, ell(s * 10 + sw * 0.3, -40, 3.6, 3.6), '#a88a54', S, 0.8);
    lines(ctx, [[s * 6 + sw, -2, s * 6 + sw + 9, 0], [s * 6 + sw, -2, s * 6 + sw - 6, 0], [s * 6 + sw, -2, s * 6 + sw + 3, 1]], INK, 2.4, S);
  }
  // Ragged wings, opened to throw feathers.
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(0, -102);
    const spread = 22 + wings * 40;
    const wing = P((q) => { q.moveTo(0, 0); q.quadraticCurveTo(s * spread, -20 - wings * 20, s * (spread + 20), 10); for (let i = 0; i < 6; i++) q.lineTo(s * (spread + 16 - i * 7), 32 + (i % 2) * 10 - wings * 10); q.closePath(); });
    body(ctx, wing, s < 0 ? '#2a2636' : '#3e3a4c', S, { top: -30, bottom: 40, aoA: 0.4, furOpts: { n: 18, len: 10, dir: 1.6 + s * 0.3, x0: s < 0 ? -spread - 30 : 0, y0: -30, w: spread + 30, h: 70, seed: 83 + s, w0: 0.9 } });
    ctx.restore();
  }
  // Feather-cloak body.
  const torso = P((q) => {
    q.moveTo(-18, -130); q.bezierCurveTo(-36, -110, -34, -86, -22, -70);
    for (const [x, y] of [[-16, -62], [-10, -72], [-4, -60], [2, -72], [8, -60], [14, -72], [22, -64]]) q.lineTo(x, y);
    q.bezierCurveTo(30, -90, 26, -116, 14, -130); q.closePath();
  });
  body(ctx, torso, '#4a4458', S, { top: -130, bottom: -60, sd: 5, ld: 2, aoA: 0.45 });
  inside(ctx, torso, () => {
    for (let r = 0; r < 5; r++) lines(ctx, Array.from({ length: 6 }, (_, i) => [-22 + i * 9 + (r % 2) * 4, -122 + r * 12, -20 + i * 9 + (r % 2) * 4, -112 + r * 12, -16 + i * 9 + (r % 2) * 4, -118 + r * 12]), dark('#4a4458', 0.45), 1.4, S);
    lines(ctx, [[-14, -120, -18, -80], [12, -120, 16, -80]], alpha('#9a96a8', 0.5), 1.2, S);
  });
  // Purple shawl, a necklace of little bones, and a hanging fish skull.
  const shawl = blob([[-22, -128], [-8, -136], [16, -134], [24, -120], [0, -110]]);
  body(ctx, shawl, '#6a3d7c', S, { top: -136, bottom: -110 });
  stitches(ctx, -16, -122, 18, -124, 8, S, alpha('#c6f07a', 0.8));
  for (let i = 0; i < 6; i++) flat(ctx, ell(-12 + i * 5.4, -114 + Math.abs(i - 2.5) * -1.4, 1.6, 3), BONE, S, 0.6);
  talisman(ctx, 2, -112, 14, S, p.t, BONE);
  // Long neck and crone head with a spear beak.
  ctx.save(); ctx.translate(4, -132);
  body(ctx, limb([[0, 4], [-6, -14], [4, -30]], 10, 7), '#d8d0c4', S, { top: -30, bottom: 4, furOpts: { n: 10, len: 4, dir: 1.6, x0: -10, y0: -30, w: 18, h: 34, seed: 89 } });
  ctx.translate(4, -34); ctx.rotate(-roar * 0.6);
  const head = blob([[-10, 4], [-12, -8], [0, -14], [10, -8], [10, 4]]);
  body(ctx, head, '#e8e2d6', S, { top: -14, bottom: 4, aoA: 0.25 });
  fill(ctx, P((q) => { q.moveTo(-10, -6); q.lineTo(8, -10); q.lineTo(8, -6); q.lineTo(-10, -2); q.closePath(); }), '#2a2430', S);
  // Wild grey crest and a crown of reeds.
  for (let i = 0; i < 5; i++) cel(ctx, limb([[-4 - i * 2, -10], [-14 - i * 4, -18 - i * 3 + sin(p.t * 3 + i) * 2]], 3, 0.8), '#9a96a8', S, 1, 0.4);
  for (const x of [-4, 0, 4]) { lines(ctx, [[x, -13, x + 1, -24]], '#5c7a48', 1.6, S); flat(ctx, ell(x + 1, -26, 1.4, 3), '#6a4a2a', S, 0.6); }
  const reach = 32 + stab * 26;
  const beak = poly([[8, -6], [8 + reach, -1], [8, 3]]);
  body(ctx, beak, '#c9a54a', S, { top: -6, bottom: 3, aoA: 0.3 });
  lines(ctx, [[8, -1, 8 + reach * 0.9, -1]], dark('#c9a54a', 0.5), 1, S);
  eye(ctx, 3, -4, 2.1, S);
  ctx.restore();
  ctx.restore();
}

export const BOSS_ART = { sporemother, bramblehorn, bonechoir, gravekeeper, matriarch, colossus, bishop, salamander, siltmother, heronwitch };
// How tall each boss stands, for name plates and the camera.
export const BOSS_HEIGHT = { sporemother: 140, bramblehorn: 170, bonechoir: 170, gravekeeper: 160, matriarch: 110, colossus: 190, bishop: 175, salamander: 115, siltmother: 170, heronwitch: 180 };
