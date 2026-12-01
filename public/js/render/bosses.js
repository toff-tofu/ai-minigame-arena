// Art for the ten dungeon bosses. Each is built as one whole figure: big,
// chunky, overlapping masses under a single heavy silhouette (see figure()
// in inkkit.js), with a large readable head, limbs rooted in the body, cel
// shadows and a few deliberate details rather than noise. Drawn facing right
// with feet at (0, 0). Bosses rear up while they roar between phases
// (p.roar 0..1) and grow more battered as they weaken (p.phase 0, 1, 2).

import {
  TAU, INK, BONE, P, ell, poly, limb, flat, fill, lines, inside, eye, glowEye, glow,
  teeth, flame, rune, dots, chain, dark, mix, alpha, stitches, talisman, figure, tufted, sheen,
} from './inkkit.js';

const sin = Math.sin, cos = Math.cos;
const bob = (p, f = 1.6, a = 1) => sin(p.t * f) * a;
const BONEC = '#e2d6bc';

// A clawed or rooted hand: three thick fingers fanning from (x, y).
function claws(F, x, y, dir, size, color, spread = 0.5) {
  for (let i = 0; i < 3; i++) {
    const a = dir + (i - 1) * spread;
    F.add(limb([[x, y], [x + cos(a) * size * 0.6, y + sin(a) * size * 0.6], [x + cos(a + 0.25) * size, y + sin(a + 0.25) * size]], size * 0.34, size * 0.12), i === 1 ? color : dark(color, 0.12), { sil: 2.4, ao: 0 });
  }
}

// Point on a cubic bezier.
function bzAt(pts, t) {
  const u = 1 - t;
  return [0, 1].map((k) => u * u * u * pts[0][k] + 3 * u * u * t * pts[1][k] + 3 * u * t * t * pts[2][k] + t * t * t * pts[3][k]);
}

// ================================================================ The Spore Mother

function sporemother(ctx, p, S) {
  const swell = p.k * (p.kind === 'nova' || p.kind === 'slam' ? 1 : 0.45);
  const roar = p.roar || 0;
  const lift = p.kind === 'summon' || p.kind === 'rain' ? p.k : 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.2, 1.5));
  ctx.scale(1 + swell * 0.05, 1 + roar * 0.05);
  const F = figure(ctx, S);

  // Roots splaying from the hem into the floor.
  for (const [x, dx] of [[-40, -22], [-18, -12], [24, 14], [42, 24]]) F.add(limb([[x, -8], [x + dx * 0.5, -2], [x + dx, 2]], 9, 2), '#cdbb98', { ao: 0 });
  // The stem: a bulging, bell-skirted body, wider at the bottom.
  const stem = P((q) => {
    q.moveTo(-46, -2);
    q.bezierCurveTo(-52, -30, -34, -54, -30, -76);
    q.bezierCurveTo(-28, -96, 28, -96, 30, -76);
    q.bezierCurveTo(34, -54, 52, -30, 46, -2);
    q.quadraticCurveTo(0, 8, -46, -2);
    q.closePath();
  });
  F.add(stem, '#e8dcc2', {
    top: -96, bottom: 4, ao: 0.42,
    detail: () => inside(ctx, stem, () => {
      lines(ctx, [[-30, -40, -36, -16, -40, 0], [-14, -36, -16, -16, -18, 2], [6, -36, 8, -16, 10, 2], [24, -40, 30, -18, 34, 0]], alpha('#9a8a70', 0.55), 1.4, S);
      fill(ctx, P((q) => { q.moveTo(-60, 6); for (let i = 0; i <= 12; i++) q.lineTo(-60 + i * 10, -8 - ((i * 7) % 3) * 4 - p.phase * 7); q.lineTo(60, 6); q.closePath(); }), alpha('#6a4a62', 0.32), S);
      dots(ctx, [[-26, -10, 2.4], [-8, -18, 1.8], [20, -12, 2.2], [32, -24, 1.6]], alpha('#6a4a62', 0.5), S);
    }),
  });
  // Root arms, thick at the shoulder, raised when she calls her brood.
  for (const s of [-1, 1]) {
    const hx = s * (54 + swell * 4), hy = -50 - lift * 22 - roar * 14;
    F.add(limb([[s * 26, -70], [s * 44, -72 - lift * 10], [hx, hy - 2], [hx + s * 4, hy + 4]], 18, 10, 14), '#9a7a5c', { top: -80, bottom: -40, ao: 0.25 });
    claws(F, hx + s * 4, hy + 4, s > 0 ? 0.6 : Math.PI - 0.6, 14, '#8a6a4e', 0.45);
  }
  // Her face on the stem under the cap: heavy-lidded and wide-mouthed.
  F.add(ell(2, -70, 26, 16), '#f2e8d2', {
    ao: 0, seam: 0, sil: 0,
    detail: () => {
      // Heavy, drooping lids over dark eyes: watchful, not sweet.
      const sq = p.k > 0.3 ? 0.35 : 0.6;
      eye(ctx, -9, -73, 5, S, { squint: sq });
      eye(ctx, 13, -73, 5, S, { squint: sq });
      for (const x of [-9, 13]) flat(ctx, P((q) => { q.moveTo(x - 7, -74); q.quadraticCurveTo(x, -82, x + 7, -74); q.quadraticCurveTo(x, -77, x - 7, -74); q.closePath(); }), '#d8c8a8', S, 1.2);
      lines(ctx, [[-17, -84, -9, -82, -2, -86], [6, -86, 13, -82, 21, -84]], alpha('#9a8a70', 0.8), 1.4, S);
      lines(ctx, [[-14, -64, -18, -58], [18, -64, 22, -58]], alpha('#9a8a70', 0.7), 1.2, S);
      const open = 4 + swell * 7 + roar * 10;
      flat(ctx, P((q) => { q.moveTo(-8, -60); q.quadraticCurveTo(2, -63, 12, -60); q.quadraticCurveTo(2, -55 + open, -8, -60); }), '#3a1820', S, 1.4);
      if (open > 6) teeth(ctx, -6, -60.5, 10, -60.5, 6, 2.8, 1, S);
    },
  });
  // The underside of the cap: a deep frilled skirt of gills.
  const capY = -98;
  const gills = P((q) => { q.moveTo(-64, capY + 4); q.quadraticCurveTo(0, capY + 26, 64, capY + 4); q.lineTo(54, capY - 4); q.quadraticCurveTo(0, capY + 8, -54, capY - 4); q.closePath(); });
  F.add(gills, '#c8a890', { ao: 0, detail: () => inside(ctx, gills, () => lines(ctx, Array.from({ length: 22 }, (_, i) => [-56 + i * 5.3, capY, -60 + i * 5.7, capY + 20]), alpha('#7a5a50', 0.8), 1.1, S)) });
  // The great dome cap, dusky crimson with raised bone spots.
  const cap = P((q) => {
    q.moveTo(-68, capY + 6);
    q.bezierCurveTo(-74, capY - 30, -40, capY - 62, 0, capY - 62);
    q.bezierCurveTo(40, capY - 62, 74, capY - 30, 68, capY + 6);
    for (let i = 0; i <= 9; i++) { const x0 = 68 - i * 13.6, x = x0 - 13.6; q.quadraticCurveTo((x0 + x) / 2, capY + 13 + (i % 2) * 2, x, capY + 6); }
    q.closePath();
  });
  F.add(cap, '#a8443a', {
    top: capY - 62, bottom: capY + 12, ao: 0.3, sd: 8, ld: 2.4,
    detail: () => {
      sheen(ctx, cap, -28, capY - 40, 26, 12, S, 0.18, -0.4);
      inside(ctx, cap, () => {
        for (const [x, y, r] of [[-40, capY - 18, 8], [-14, capY - 40, 7], [18, capY - 42, 8.5], [44, capY - 20, 7], [-56, capY - 2, 4.5], [2, capY - 18, 5.5], [30, capY - 2, 4.5], [-24, capY - 2, 4]]) {
          flat(ctx, ell(x, y, r, r * 0.82), '#efe2c4', S, 1);
          fill(ctx, ell(x - r * 0.25, y - r * 0.3, r * 0.45, r * 0.3), '#fff8e8', S);
        }
        if (p.phase >= 1) lines(ctx, [[-24, capY - 50, -18, capY - 30, -24, capY - 10]], INK, 1.8, S);
        if (p.phase >= 2) lines(ctx, [[30, capY - 54, 24, capY - 32, 30, capY - 14], [-50, capY - 30, -40, capY - 18]], INK, 1.8, S);
      });
    },
  });
  F.draw();
  // Candles on the crown of her cap.
  for (const [x, y, h] of [[-22, capY - 56, 10], [0, capY - 61, 13], [22, capY - 56, 10]]) {
    flat(ctx, poly([[x - 2.6, y + 2], [x + 2.6, y + 2], [x + 2.6, y - h], [x - 2.6, y - h]]), '#efe4cc', S, 1.4);
    flame(ctx, x, y - h, 0.6, '#f4c56a', p.t + x, S);
  }
  if (!S.flash) for (let i = 0; i < 6; i++) glow(ctx, sin(p.t * 0.8 + i * 1.1) * 64, capY - 30 + cos(p.t * 1.3 + i * 2) * 26, 5, '#9fd06a', 0.55);
  if (swell) glow(ctx, 0, -60, 40 + swell * 34, '#9fd06a', 0.25 * swell);
  ctx.restore();
}

// ================================================================ Old Bramblehorn

function bramblehorn(ctx, p, S) {
  const charging = p.kind === 'charge';
  const lower = charging ? p.k * 12 + (p.act ? 12 : 0) : p.kind === 'bite' ? p.k * 10 : 0;
  const run = p.act && charging ? 2.6 : 1;
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.6, 1));
  const F = figure(ctx, S);
  const leg = (x, ph, far) => {
    const sw = p.moving || p.act ? sin(p.walk * run + ph) * 8 : 0;
    const col = far ? '#3a261e' : '#4e3428';
    F.add(limb([[x, -56], [x + sw * 0.3 - 2, -32], [x + sw * 0.8, -12], [x + sw, -6]], 16, 8, 12), col, { top: -60, bottom: 0, ao: 0.3 });
    F.add(P((q) => { q.moveTo(x + sw - 6, -8); q.lineTo(x + sw + 6, -8); q.lineTo(x + sw + 7, 0); q.lineTo(x + sw - 6, 0); q.closePath(); }), '#241a1c', { ao: 0, detail: () => lines(ctx, [[x + sw, -7, x + sw, 0]], '#5a4a4a', 1, S) });
  };
  leg(-30, 0, true); leg(30, 1, true);
  F.add(ell(-52, -72, 8, 6, -0.6), '#e3d2ae', { ao: 0 });
  // Barrel body joined to a thick neck that rises to the head.
  const torso = P((q) => {
    q.moveTo(-50, -62);
    q.bezierCurveTo(-56, -86, -30, -94, 0, -92);
    q.bezierCurveTo(22, -92, 32, -98 - lower * 0.2, 42, -114 + lower * 0.8);
    q.lineTo(66, -102 + lower);
    q.bezierCurveTo(62, -82 + lower * 0.5, 54, -62, 40, -50);
    q.bezierCurveTo(10, -42, -30, -42, -44, -48);
    q.quadraticCurveTo(-52, -52, -50, -62);
    q.closePath();
  });
  F.add(torso, '#5a3a2e', {
    top: -114, bottom: -42, ao: 0.4, sd: 7,
    detail: () => inside(ctx, torso, () => {
      sheen(ctx, torso, -20, -86, 30, 8, S, 0.14, -0.1);
      lines(ctx, [[-48, -74, -26, -62, -4, -78, 18, -64, 40, -76], [-40, -54, -18, -62, 6, -52, 30, -60]], '#2a3a24', 5, S);
      lines(ctx, [[-48, -74, -26, -62, -4, -78, 18, -64, 40, -76], [-40, -54, -18, -62, 6, -52, 30, -60]], '#4e6a3c', 2.4, S);
      dots(ctx, [[-30, -66, 2.6], [-2, -76, 2.6], [22, -64, 2.4], [-12, -58, 2.2]], '#c4263d', S);
      fill(ctx, P((q) => { q.moveTo(-40, -48); q.quadraticCurveTo(0, -38, 36, -52); q.lineTo(34, -44); q.quadraticCurveTo(0, -32, -40, -40); q.closePath(); }), alpha('#c8a888', 0.55), S);
    }),
  });
  // A shaggy mane down the throat and along the shoulders.
  F.add(tufted([[20, -98], [44, -118 + lower], [58, -102 + lower], [42, -64], [24, -68]], 2, 4, 5, 6), '#6a4a38', { top: -118, bottom: -62, ao: 0.25 });
  leg(-42, 2, false); leg(38, 3, false);
  // A ritual banner tied over the flank.
  F.add(poly([[-24, -86], [-2, -88], [0, -62], [-11, -68], [-22, -62]]), '#7a1e2a', { ao: 0, detail: () => { rune(ctx, -11, -76, 4.4, BONE, 1, S); stitches(ctx, -23, -84, -2, -86, 6, S); } });
  F.draw();
  // The skull-masked head with its great crown of antlers.
  ctx.save();
  ctx.translate(58, -114 + lower);
  ctx.rotate(lower * 0.014 - roar * 0.35);
  const H = figure(ctx, S);
  H.add(poly([[-4, -10], [-24, -22], [-8, -2]]), '#4e3428', { ao: 0 });
  const antler = (k, col) => {
    H.add(limb([[0, -10], [-8 * k, -34 * k], [0, -58 * k], [-20 * k, -86 * k]], 11, 3.5, 16), col, { top: -90, bottom: -10, ao: 0.2 });
    for (const [bx, by, ex, ey] of [[-6, -28, -30, -38], [-3, -46, 18, -62], [-8, -66, -2, -92], [-14, -76, -40, -84]]) H.add(limb([[bx * k, by * k], [(bx + ex) / 2 * k, (by + ey) / 2 * k - 3], [ex * k, ey * k]], 6, 2), col, { ao: 0, sil: 2.4 });
  };
  antler(0.86, '#9a8262');
  const skull = P((q) => { q.moveTo(-10, -6); q.bezierCurveTo(-8, -20, 10, -22, 22, -16); q.bezierCurveTo(32, -12, 42, -6, 44, 0); q.quadraticCurveTo(40, 6, 30, 6); q.bezierCurveTo(16, 8, 0, 10, -8, 4); q.closePath(); });
  H.add(skull, BONEC, {
    top: -22, bottom: 10, ao: 0.3,
    detail: () => {
      inside(ctx, skull, () => { fill(ctx, ell(-6, 0, 10, 12), alpha('#5a3a2e', 0.5), S); lines(ctx, [[8, -18, 14, -8, 10, 2]], alpha(INK, 0.45), 1, S); });
      fill(ctx, ell(13, -7, 6, 5.4), '#1a1014', S);
      glowEye(ctx, 14, -7, 1.6, '#9fd06a', S, 0.65 + roar * 0.35);
      fill(ctx, ell(42, -1, 2, 1.6), INK, S);
      lines(ctx, [[24, 3, 40, 3]], INK, 1.2, S);
    },
  });
  antler(1, '#d9c7a0');
  H.draw();
  for (const [x, y, s] of [[-14, -40, 1], [-4, -58, 0.9], [-24, -80, 1.1], [10, -62, 0.8]]) {
    flat(ctx, P((q) => { q.moveTo(x, y); q.quadraticCurveTo(x + 7 * s, y - 7 * s, x + 13 * s, y + 1); q.quadraticCurveTo(x + 5 * s, y + 5 * s, x, y); }), '#5d7a3a', S, 1.3);
  }
  talisman(ctx, 8, 6, 12, S, p.t);
  ctx.restore();
  ctx.restore();
}

// ================================================================ The Bone Choir

function bonechoir(ctx, p, S) {
  const sing = Math.min(1.4, p.k + (p.act ? 1 : 0));
  const roar = p.roar || 0;
  const by = -sing * 8;
  ctx.save();
  ctx.translate(0, bob(p, 1, 1.4));
  const F = figure(ctx, S);
  // A heavy tattered choir robe, bell-shaped.
  const robe = P((q) => {
    q.moveTo(-56, 0);
    for (const [x, y] of [[-46, -8], [-36, 2], [-24, -6], [-12, 2], [0, -7], [12, 2], [24, -6], [36, 2], [46, -8], [56, 0]]) q.lineTo(x, y);
    q.bezierCurveTo(54, -40, 44, -80, 34, -104);
    q.lineTo(-34, -104);
    q.bezierCurveTo(-44, -80, -54, -40, -56, 0);
    q.closePath();
  });
  F.add(robe, '#4a2a4a', {
    top: -104, bottom: 2, ao: 0.45, sd: 7,
    detail: () => inside(ctx, robe, () => {
      sheen(ctx, robe, -26, -70, 10, 34, S, 0.12, 0.15);
      lines(ctx, [[-30, -98, -38, -50, -44, -2], [-8, -100, -10, -50, -12, 0], [14, -100, 18, -50, 20, 0], [32, -98, 40, -50, 44, -2]], alpha('#2a1430', 0.8), 1.6, S);
      fill(ctx, poly([[-8, -100], [8, -100], [12, 2], [-12, 2]]), '#8a6a2a', S);
      for (let i = 0; i < 5; i++) rune(ctx, 0, -88 + i * 17, 4, '#f4c56a', i, S);
      lines(ctx, [[-58, -14, 58, -14]], alpha('#c9a54a', 0.85), 2.4, S);
    }),
  });
  // Skeletal arms holding up a hymnal.
  for (const s of [-1, 1]) F.add(limb([[s * 34, -110], [s * 48, -94], [s * 34, -86 + by]], 10, 7), BONEC, { ao: 0.15 });
  // A broad ruff collar.
  const ruff = tufted([[-48, -112], [-28, -126], [28, -126], [48, -112], [30, -100], [-30, -100]], 3, 6, 6, 5);
  F.add(ruff, '#e8dcc6', { top: -126, bottom: -98, ao: 0.3, detail: () => inside(ctx, ruff, () => lines(ctx, Array.from({ length: 9 }, (_, i) => [-36 + i * 9, -122, -40 + i * 10, -100]), alpha('#9a8a7a', 0.7), 1.1, S)) });
  const book = P((q) => { q.moveTo(-32, -98 + by); q.lineTo(0, -92 + by); q.lineTo(32, -98 + by); q.lineTo(32, -76 + by); q.lineTo(0, -70 + by); q.lineTo(-32, -76 + by); q.closePath(); });
  F.add(book, '#5a2a2a', {
    ao: 0, detail: () => {
      fill(ctx, P((q) => { q.moveTo(-28, -96 + by); q.lineTo(0, -90 + by); q.lineTo(28, -96 + by); q.lineTo(28, -80 + by); q.lineTo(0, -74 + by); q.lineTo(-28, -80 + by); q.closePath(); }), '#efe4cc', S);
      lines(ctx, [[0, -90 + by, 0, -74 + by], [-22, -90 + by, -6, -87 + by], [-22, -85 + by, -6, -82 + by], [6, -87 + by, 22, -90 + by], [6, -82 + by, 22, -85 + by]], alpha(INK, 0.6), 1, S);
    },
  });
  for (const s of [-1, 1]) claws(F, s * 34, -86 + by, s > 0 ? -2.4 : -0.7, 10, BONEC, 0.4);
  // Three singing skulls on vertebral necks: two small, one great and horned.
  const skull = (x, y, k, open, horns, ph) => {
    const yy = y + sin(p.t * 2 + ph) * 1.6;
    F.add(limb([[x, yy + 6 * k], [x, yy + 26 * k]], 13 * k, 13 * k), '#cfc2a6', { ao: 0, sil: 2.4, detail: () => lines(ctx, [[x - 6 * k, yy + 14 * k, x + 6 * k, yy + 14 * k], [x - 6 * k, yy + 20 * k, x + 6 * k, yy + 20 * k]], alpha(INK, 0.5), 1, S) });
    if (horns) for (const h of [-1, 1]) F.add(limb([[x + h * 10, yy - 20], [x + h * 22, yy - 34], [x + h * 32, yy - 28], [x + h * 28, yy - 16]], 9, 2.5, 12), '#c8b48a', { ao: 0.2 });
    const sk = P((q) => { q.moveTo(x - 15 * k, yy + 4 * k); q.bezierCurveTo(x - 20 * k, yy - 16 * k, x - 10 * k, yy - 28 * k, x, yy - 28 * k); q.bezierCurveTo(x + 10 * k, yy - 28 * k, x + 20 * k, yy - 16 * k, x + 15 * k, yy + 4 * k); q.quadraticCurveTo(x, yy + 10 * k, x - 15 * k, yy + 4 * k); q.closePath(); });
    F.add(sk, BONEC, {
      top: yy - 28 * k, bottom: yy + 8 * k, ao: 0.3,
      detail: () => {
        sheen(ctx, sk, x - 6 * k, yy - 18 * k, 7 * k, 5 * k, S, 0.3);
        fill(ctx, ell(x - 6 * k, yy - 10 * k, 4.6 * k, 5.4 * k), '#1a1014', S);
        fill(ctx, ell(x + 6 * k, yy - 10 * k, 4.6 * k, 5.4 * k), '#1a1014', S);
        glowEye(ctx, x - 6 * k, yy - 10 * k, 1.3 * k, '#f4c56a', S, 0.5 + sing * 0.3);
        glowEye(ctx, x + 6 * k, yy - 10 * k, 1.3 * k, '#f4c56a', S, 0.5 + sing * 0.3);
        fill(ctx, poly([[x - 2 * k, yy - 2 * k], [x, yy - 6 * k], [x + 2 * k, yy - 2 * k]]), INK, S);
      },
    });
    const jaw = P((q) => { q.moveTo(x - 10 * k, yy + 4 * k); q.lineTo(x + 10 * k, yy + 4 * k); q.lineTo(x + 8 * k, yy + (10 + open * 10) * k); q.lineTo(x - 8 * k, yy + (10 + open * 10) * k); q.closePath(); });
    F.add(jaw, '#d4c8ac', { ao: 0, detail: () => { fill(ctx, P((q) => { q.moveTo(x - 8 * k, yy + 5 * k); q.lineTo(x + 8 * k, yy + 5 * k); q.lineTo(x + 6 * k, yy + (7 + open * 9) * k); q.lineTo(x - 6 * k, yy + (7 + open * 9) * k); q.closePath(); }), '#1a1014', S); teeth(ctx, x - 7 * k, yy + 5 * k, x + 7 * k, yy + 5 * k, 5, 2 * k, 1, S); } });
  };
  const j = 0.2 + sing * 0.45 + roar * 0.5 + Math.abs(sin(p.t * 6)) * 0.12 * (sing ? 1 : 0.3);
  skull(-32, -134, 0.82, j * 0.8, false, 1);
  skull(32, -134, 0.82, j * 0.8, false, 2);
  skull(0, -152, 1.15, j, true, 0);
  F.draw();
  for (const [x, y] of [[-44, -114], [44, -114], [-16, -124], [16, -124]]) { flat(ctx, poly([[x - 2.4, y], [x + 2.4, y], [x + 2.4, y - 10], [x - 2.4, y - 10]]), '#efe4cc', S, 1.4); flame(ctx, x, y - 10, 0.55, '#f4c56a', p.t + x, S); }
  chain(ctx, 0, -70 + by, 0, -56 + by, 4, S);
  flat(ctx, ell(0, -52 + by, 5.4, 5.4), '#8a6a3a', S, 1.6);
  if (!S.flash) glow(ctx, 0, -52 + by, 12, '#f4c56a', 0.5);
  if (sing && !S.flash) glow(ctx, 0, -150, 34 + sing * 18, '#f4c56a', 0.28);
  ctx.restore();
}

// ================================================================ The Gravekeeper

function gravekeeper(ctx, p, S) {
  const reap = p.kind === 'bite' ? (p.act ? 1 : -p.k * 0.8) : 0;
  const lantern = p.kind === 'slam' ? p.k : 0;
  const slamDown = p.kind === 'slam' && (p.act || p.rec) ? 1 : 0;
  const spin = p.kind === 'spin' && p.act;
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.4, 1));
  if (spin) ctx.scale(cos(p.t * 12) >= 0 ? 1 : -1, 1);
  // The scythe, held upright beside it; it sweeps forward to reap.
  const sa = -0.1 + reap * 1.9;
  ctx.save();
  ctx.translate(36, -96);
  ctx.rotate(sa);
  const G = figure(ctx, S);
  G.add(limb([[0, 96], [0, -70]], 7, 6), '#4a3a30', { ao: 0, detail: () => { for (const y of [70, 30, -10]) lines(ctx, [[-3, y, 3, y + 4]], '#c9a54a', 2, S); } });
  const blade = P((q) => { q.moveTo(2, -68); q.bezierCurveTo(30, -90, 74, -76, 94, -40); q.bezierCurveTo(72, -62, 34, -66, 2, -54); q.closePath(); });
  G.add(blade, '#b8b0c2', { top: -86, bottom: -40, ao: 0.2, detail: () => { lines(ctx, [[8, -64, 44, -78, 88, -44]], alpha('#ffffff', 0.75), 1.6, S); lines(ctx, [[40, -66, 46, -62], [56, -64, 62, -58]], alpha('#c4263d', 0.8), 1.6, S); } });
  G.draw();
  ctx.restore();
  const F = figure(ctx, S);
  // A great bushy tail.
  F.add(tufted([[-24, -60], [-40, -52], [-50, -30], [-46, -6], [-30, -10], [-24, -34]], 1, 4, 4, 6), '#3a3036', { top: -60, bottom: 0, ao: 0.4 });
  // Digitigrade hind legs under the coat.
  for (const [s, far] of [[-1, true], [1, false]]) {
    const sw = p.moving ? sin(p.walk + (far ? 0 : Math.PI)) * 6 : 0;
    F.add(limb([[s * 10, -56], [s * 16 + sw * 0.3, -34], [s * 8 + sw, -16], [s * 12 + sw, -4]], 18, 8, 12), far ? '#241c22' : '#2e2630', { top: -56, bottom: 0, ao: 0.3 });
    F.add(ell(s * 14 + sw, -3, 10, 4), '#1e181e', { ao: 0, detail: () => lines(ctx, [[s * 14 + sw + 6, -2, s * 14 + sw + 11, 1], [s * 14 + sw + 2, -1, s * 14 + sw + 6, 2]], BONE, 1.4, S) });
  }
  // The long burial coat, one mass from hunched shoulders to a ragged hem.
  const coat = P((q) => {
    q.moveTo(-30, -128);
    q.bezierCurveTo(-44, -106, -44, -72, -38, -40);
    for (const [x, y] of [[-30, -46], [-22, -36], [-12, -46], [-2, -34], [8, -46], [18, -36], [28, -46], [36, -40]]) q.lineTo(x, y);
    q.bezierCurveTo(42, -72, 40, -112, 26, -130);
    q.quadraticCurveTo(0, -138, -30, -128);
    q.closePath();
  });
  F.add(coat, '#3a3040', {
    top: -138, bottom: -34, ao: 0.45, sd: 7,
    detail: () => inside(ctx, coat, () => {
      sheen(ctx, coat, -24, -100, 8, 28, S, 0.12, 0.1);
      lines(ctx, [[2, -128, 4, -42], [-22, -112, -28, -48], [20, -112, 24, -48]], alpha('#1e1622', 0.9), 1.6, S);
      dots(ctx, [[8, -116, 2], [8, -102, 2], [8, -88, 2], [8, -74, 2]], '#c9a54a', S);
      for (let i = 0; i < 4; i++) talisman(ctx, -18 + i * 11, -52 + (i % 2) * 4, 8, S, p.t + i, i % 2 ? '#c9a54a' : BONE);
    }),
  });
  // A shaggy fur mantle over the shoulders.
  F.add(tufted([[-38, -124], [-26, -144], [24, -148], [42, -126], [24, -112], [-24, -112]], 3, 6, 7, 5), '#2a2228', { top: -148, bottom: -110, ao: 0.3 });
  // The near arm reaching to the scythe haft.
  const hx = 36 + sin(sa) * 24, hy = -96 - cos(sa) * 24 + 24;
  F.add(limb([[20, -122], [34, -112], [hx, hy]], 15, 11), '#2e2630', { top: -126, bottom: hy, ao: 0.25 });
  claws(F, hx, hy, 0.3, 11, '#2e2630', 0.45);
  F.draw();
  // Lantern arm: raised, then smashed down.
  ctx.save();
  ctx.translate(-28, -124);
  ctx.rotate(0.7 - lantern * 2 + slamDown * 2.2);
  const L = figure(ctx, S);
  L.add(limb([[0, 0], [4, 22], [0, 42]], 15, 10), '#2e2630', { top: 0, bottom: 42, ao: 0.25 });
  L.add(poly([[-10, 52], [10, 52], [12, 72], [-12, 72]]), '#6a5a40', { ao: 0, detail: () => { fill(ctx, poly([[-7, 55], [7, 55], [8, 69], [-8, 69]]), '#ffcf6a', S); lines(ctx, [[0, 54, 0, 70], [-11, 62, 11, 62]], '#3a3020', 1.6, S); } });
  L.add(poly([[-8, 52], [0, 44], [8, 52]]), '#4a3a28', { ao: 0 });
  L.draw();
  chain(ctx, 0, 40, 0, 46, 2, S);
  if (!S.flash) glow(ctx, 0, 62, 30, '#f4c56a', 0.7);
  ctx.restore();
  // The jackal's head: long snout, tall ears, a bone mask over the eyes.
  ctx.save();
  ctx.translate(16, -140);
  ctx.rotate(-roar * 0.35);
  const H = figure(ctx, S);
  for (const [e, c] of [[-5, '#1e181e'], [4, '#2e2630']]) H.add(P((q) => { q.moveTo(e - 7, -10); q.quadraticCurveTo(e - 10, -36, e - 4, -50); q.quadraticCurveTo(e + 7, -32, e + 9, -10); q.closePath(); }), c, { ao: 0, detail: () => fill(ctx, P((q) => { q.moveTo(e - 3, -16); q.quadraticCurveTo(e - 6, -34, e - 3, -42); q.quadraticCurveTo(e + 3, -30, e + 4, -16); q.closePath(); }), '#5a3a40', S) });
  const head = P((q) => { q.moveTo(-16, 4); q.bezierCurveTo(-18, -14, -4, -22, 10, -20); q.bezierCurveTo(24, -18, 40, -12, 52, -6); q.quadraticCurveTo(55, 0, 48, 3); q.bezierCurveTo(30, 8, 10, 12, -6, 12); q.closePath(); });
  H.add(head, '#3a3036', { top: -22, bottom: 12, ao: 0.3 });
  const mask = P((q) => { q.moveTo(-4, -14); q.bezierCurveTo(8, -20, 26, -16, 42, -8); q.lineTo(40, -2); q.bezierCurveTo(24, -6, 10, -4, -2, -2); q.closePath(); });
  H.add(mask, BONEC, { ao: 0, detail: () => { fill(ctx, ell(12, -9, 4.6, 3.8), '#1a1014', S); glowEye(ctx, 12, -9, 1.3, '#f4c56a', S, 0.75); fill(ctx, ell(50, -4, 2.4, 2), INK, S); } });
  H.draw();
  teeth(ctx, 22, 5, 46, 1, 6, 3, 1, S);
  ctx.restore();
  ctx.restore();
}

// ================================================================ The Rime Matriarch

function matriarch(ctx, p, S) {
  const crouch = p.kind === 'leap' ? p.k * 10 : 0;
  const rear = p.kind === 'bolt' || p.kind === 'nova' ? p.k * 0.22 : 0;
  ctx.save();
  ctx.translate(0, crouch + bob(p, 2, 1));
  const F = figure(ctx, S);
  // Eight jointed legs: the far four first and darker, the near four last.
  const leg = (i, far) => {
    const ph = i * 0.9 + (far ? 0.4 : 0);
    const sw = p.moving ? sin(p.walk * 1.4 + ph * 2) * 7 : 0;
    const bx = -8 + i * 12, base = [bx, -56];
    const reach = (i - 1.5) * 40 + sw;
    const knee = [bx + reach * 0.55, -104 - crouch * 0.6 + Math.abs(i - 1.5) * 7 + (far ? 6 : 0)];
    const foot = [bx + reach * 1.05 + (far ? -8 : 8), -2];
    const col = far ? '#4e6e90' : '#7fa6c4';
    F.add(limb([base, [(base[0] + knee[0]) / 2, knee[1] + 12], knee], 17, 11, 10), col, { ao: 0.2, top: -110, bottom: -50 });
    F.add(limb([knee, [knee[0] + (foot[0] - knee[0]) * 0.4, knee[1] + 32], foot], 12, 3, 12), mix(col, '#ffffff', 0.08), { ao: 0.25, top: -100, bottom: 0 });
    F.add(ell(knee[0], knee[1], 8, 7.4), far ? '#6a8aac' : '#bfe6ff', { ao: 0 });
  };
  for (let i = 0; i < 4; i++) leg(i, true);
  // The abdomen: a great frosted orb with a glowing hourglass.
  const abd = P((q) => q.ellipse(-42, -72, 46, 36, -0.22 - rear, 0, TAU));
  F.add(abd, '#9cc4e0', {
    top: -108, bottom: -36, ao: 0.42, sd: 8,
    detail: () => inside(ctx, abd, () => {
      sheen(ctx, abd, -60, -92, 18, 9, S, 0.28, -0.5);
      fill(ctx, P((q) => { q.moveTo(-90, -62); q.quadraticCurveTo(-42, -44, 4, -68); q.lineTo(4, -30); q.lineTo(-90, -30); q.closePath(); }), alpha('#4e6e90', 0.35), S);
      const hg = p.phase >= 2 ? '#c4263d' : '#7fe8ff';
      fill(ctx, poly([[-50, -90], [-34, -90], [-42, -74], [-34, -58], [-50, -58], [-42, -74]]), hg, S);
      glow(ctx, -42, -74, 22, hg, 0.55);
      for (let i = 0; i < 5; i++) dots(ctx, [[-72 + i * 12, -46 + (i % 2) * 4, 2]], '#e8f6ff', S);
    }),
  });
  F.add(ell(10, -70, 26, 22), '#8ab4d4', { top: -92, bottom: -48, ao: 0.32 });
  const head = P((q) => { q.moveTo(20, -80); q.bezierCurveTo(28, -100, 54, -100, 60, -80); q.bezierCurveTo(64, -64, 54, -52, 40, -52); q.bezierCurveTo(26, -52, 18, -62, 20, -80); q.closePath(); });
  F.add(head, '#a8d0e8', {
    top: -100, bottom: -52, ao: 0.3,
    detail: () => {
      sheen(ctx, head, 32, -88, 10, 6, S, 0.3);
      for (const [x, y, r] of [[42, -76, 4.4], [52, -75, 3.8], [37, -84, 2.8], [46, -86, 2.6], [55, -84, 2.1], [33, -71, 2.2]]) eye(ctx, x, y, r, S);
    },
  });
  for (const s of [0, 1]) F.add(limb([[46 + s * 6, -56], [56 + s * 6, -50], [58 + s * 4, -40 - p.k * 4]], 6, 2), '#e8f6ff', { ao: 0, sil: 2.4 });
  for (let i = 0; i < 4; i++) leg(i, false);
  F.draw();
  if (!S.flash) lines(ctx, [[-84, -60, -84 + sin(p.t) * 2, -4]], alpha('#e8f6ff', 0.6), 1.2, S);
  // A crown of icicle crystals on her head.
  for (const [x, h] of [[28, 12], [36, 20], [44, 24], [52, 16], [58, 9]]) {
    const c = poly([[x - 4, -92 + (x > 50 ? 4 : 0)], [x, -92 - h], [x + 4, -92 + (x > 50 ? 4 : 0)]]);
    flat(ctx, c, '#e8f6ff', S, 1.8);
    inside(ctx, c, () => fill(ctx, poly([[x, -92 - h], [x + 4, -92], [x, -92]]), '#bfe6ff', S));
  }
  ctx.restore();
}

// ================================================================ The Hoarfrost Colossus

function colossus(ctx, p, S) {
  const lift = p.kind === 'slam' || p.kind === 'spikes' ? p.k : 0;
  const hit = (p.kind === 'slam' || p.kind === 'spikes') && (p.act || p.rec) ? 1 : 0;
  const breath = p.kind === 'cone' && (p.k || p.act);
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1, 1.2) + hit * 4);
  const F = figure(ctx, S);
  // Short, heavy legs.
  for (const s of [-1, 1]) {
    const sw = p.moving ? sin(p.walk + (s > 0 ? Math.PI : 0)) * 4 : 0;
    F.add(P((q) => { q.moveTo(s * 8, -58); q.lineTo(s * 40, -62); q.quadraticCurveTo(s * 46 + sw, -30, s * 44 + sw, 0); q.lineTo(s * 8 + sw, 0); q.quadraticCurveTo(s * 6, -30, s * 8, -58); q.closePath(); }), s < 0 ? '#6a90b0' : '#7fa6c4', { top: -62, bottom: 0, ao: 0.45 });
  }
  // Long arms that hang to the ground like a great ape's.
  const arm = (s, col) => {
    const fx = s * 70 + (hit ? -s * 10 : 0), fy = -18 - lift * 118 - roar * 40 + hit * 18;
    F.add(limb([[s * 48, -156], [s * 72, -134], [s * 76, -90 + (fy + 18) * 0.5], [fx, fy - 12]], 36, 26, 14), col, { top: -166, bottom: fy, ao: 0.35 });
    const fist = P((q) => { q.moveTo(fx - 24, fy - 18); q.bezierCurveTo(fx - 28, fy - 36, fx + 24, fy - 38, fx + 26, fy - 18); q.bezierCurveTo(fx + 30, fy + 4, fx + 22, fy + 16, fx, fy + 16); q.bezierCurveTo(fx - 24, fy + 16, fx - 30, fy + 2, fx - 24, fy - 18); q.closePath(); });
    F.add(fist, mix(col, '#ffffff', 0.15), {
      top: fy - 36, bottom: fy + 16, ao: 0.4,
      detail: () => { lines(ctx, [[fx - 10, fy - 26, fx - 8, fy + 12], [fx + 4, fy - 28, fx + 6, fy + 12]], dark(col, 0.45), 1.6, S); for (let i = 0; i < 3; i++) flat(ctx, poly([[fx - 14 + i * 10, fy - 26], [fx - 10 + i * 10, fy - 42], [fx - 6 + i * 10, fy - 27]]), '#e8f6ff', S, 1.6); },
    });
  };
  arm(-1, '#6a90b0');
  // A hulking torso of old ice: rounded shoulders, a cavity holding the heart.
  const torso = P((q) => {
    q.moveTo(-40, -54);
    q.bezierCurveTo(-64, -82, -76, -140, -56, -168);
    q.bezierCurveTo(-32, -194, 32, -196, 58, -172);
    q.bezierCurveTo(80, -142, 66, -82, 42, -54);
    q.quadraticCurveTo(0, -40, -40, -54);
    q.closePath();
  });
  F.add(torso, '#9cc4e0', {
    top: -194, bottom: -42, ao: 0.48, sd: 9, ld: 3,
    detail: () => inside(ctx, torso, () => {
      fill(ctx, P((q) => { q.moveTo(-74, -152); q.bezierCurveTo(-52, -192, 52, -196, 74, -152); q.bezierCurveTo(42, -166, 20, -152, 0, -162); q.bezierCurveTo(-24, -152, -46, -166, -74, -152); q.closePath(); }), '#f0f8ff', S);
      lines(ctx, [[-52, -142, -34, -114, -46, -76], [44, -148, 30, -114, 42, -72], [-34, -114, -14, -112], [30, -114, 14, -116]], alpha('#ffffff', 0.7), 2, S);
      lines(ctx, [[-52, -142, -34, -114, -46, -76], [44, -148, 30, -114, 42, -72]], alpha('#4a6a8c', 0.45), 1, S);
      fill(ctx, ell(0, -112, 27, 31), '#2a3a5a', S);
      if (p.phase >= 1) lines(ctx, [[-18, -174, -6, -144, -16, -126], [50, -130, 36, -114]], INK, 2.2, S);
      if (p.phase >= 2) lines(ctx, [[-60, -112, -40, -100, -30, -72], [20, -68, 44, -88]], INK, 2.2, S);
    }),
  });
  // The frozen heart, still beating.
  const beat = 1 + sin(p.t * (3 + p.phase * 1.5)) * 0.1 + roar * 0.3;
  const heart = P((q) => { q.moveTo(0, -94); q.bezierCurveTo(-20 * beat, -106, -14 * beat, -130, 0, -122); q.bezierCurveTo(14 * beat, -130, 20 * beat, -106, 0, -94); q.closePath(); });
  F.add(heart, '#c4263d', { ao: 0, detail: () => { lines(ctx, [[-4, -124, -8, -134], [4, -122, 10, -132]], '#8c1a2a', 2.6, S); glow(ctx, 0, -112, 40 * beat, '#7fe8ff', 0.4); } });
  // A head sunk between the shoulders.
  const head = P((q) => { q.moveTo(-28, -166); q.bezierCurveTo(-34, -210, 34, -214, 34, -168); q.quadraticCurveTo(2, -156, -28, -166); q.closePath(); });
  F.add(head, '#b8dcf0', {
    top: -204, bottom: -166, ao: 0.35,
    detail: () => {
      fill(ctx, P((q) => { q.moveTo(-26, -192); q.quadraticCurveTo(2, -202, 32, -192); q.lineTo(30, -186); q.quadraticCurveTo(2, -194, -24, -186); q.closePath(); }), '#f0f8ff', S);
      fill(ctx, ell(-8, -180, 6, 3.6), '#1a2a40', S); fill(ctx, ell(14, -180, 6, 3.6), '#1a2a40', S);
      glowEye(ctx, -8, -180, 1.8, '#7fe8ff', S, 0.85); glowEye(ctx, 14, -180, 1.8, '#7fe8ff', S, 0.85);
      lines(ctx, [[-4, -168, 4, -170, 12, -168]], alpha(INK, 0.7), 1.6, S);
      if (breath) { fill(ctx, ell(4, -168, 8, 4), INK, S); glow(ctx, 16, -168, 34, '#9fe8ff', 0.5); }
    },
  });
  arm(1, '#8ab4d4');
  F.draw();
  for (const [x, h] of [[-14, 16], [2, 26], [18, 18]]) flat(ctx, poly([[x - 6, -202], [x, -202 - h], [x + 6, -202]]), '#e8f6ff', S, 1.8);
  for (const [x, h] of [[-44, 14], [-26, 18], [24, 16], [44, 12]]) flat(ctx, poly([[x - 3, -54], [x, -54 + h], [x + 3, -54]]), '#e8f6ff', S, 1.6);
  ctx.restore();
}

// ================================================================ The Cinder Bishop

function bishop(ctx, p, S) {
  const raise = Math.min(1.4, p.k + (p.act ? 1 : 0));
  const roar = p.roar || 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.4, 1.2));
  // Crozier behind the near arm.
  ctx.save();
  ctx.translate(42, -72);
  ctx.rotate(-0.12 - raise * 0.3);
  const C = figure(ctx, S);
  C.add(limb([[0, 74], [0, -62]], 6, 5), '#c9a54a', { ao: 0 });
  C.add(limb([[0, -62], [0, -80], [18, -86], [20, -68]], 6, 3.5), '#c9a54a', { ao: 0 });
  C.draw();
  chain(ctx, 20, -68, 20, -56, 3, S);
  flat(ctx, ell(20, -52, 5, 5), '#8a6a3a', S, 1.6);
  flame(ctx, 20, -84, 1.3 + raise * 0.5, '#ff8a3a', p.t * 1.3, S);
  ctx.restore();
  const F = figure(ctx, S);
  for (const s of [-1, 1]) F.add(ell(s * 16, -3, 10, 5), '#2a1e1e', { ao: 0 });
  // Long vestments, flaring at the hem.
  const robe = P((q) => {
    q.moveTo(-24, -124);
    q.bezierCurveTo(-40, -90, -50, -30, -46, -4);
    for (const [x, y] of [[-34, 1], [-22, -6], [-10, 1], [2, -6], [14, 1], [26, -6], [38, 1], [46, -4]]) q.lineTo(x, y);
    q.bezierCurveTo(50, -30, 40, -90, 24, -124);
    q.quadraticCurveTo(0, -132, -24, -124);
    q.closePath();
  });
  F.add(robe, '#7a1e2a', {
    top: -132, bottom: 2, ao: 0.45, sd: 7,
    detail: () => inside(ctx, robe, () => {
      sheen(ctx, robe, -28, -80, 8, 34, S, 0.14, 0.12);
      lines(ctx, [[-30, -100, -38, -40, -40, 0], [26, -100, 34, -40, 38, 0]], alpha('#3a0a14', 0.85), 1.6, S);
      fill(ctx, poly([[-10, -124], [10, -124], [15, 4], [-15, 4]]), '#c9a54a', S);
      lines(ctx, [[-10, -124, -15, 4], [10, -124, 15, 4]], '#7a5a1a', 1.4, S);
      for (let i = 0; i < 6; i++) rune(ctx, 0, -110 + i * 18, 4.4, '#7a1e2a', i, S);
      if (p.phase >= 1) fill(ctx, P((q) => { q.moveTo(-60, -8); for (let i = 0; i <= 12; i++) q.lineTo(-60 + i * 10, -10 - (i % 2) * 10 - p.phase * 6); q.lineTo(60, 8); q.lineTo(-60, 8); q.closePath(); }), '#2a1418', S);
    }),
  });
  // A heavy stole with charms.
  F.add(P((q) => { q.moveTo(-30, -122); q.quadraticCurveTo(0, -140, 30, -122); q.lineTo(22, -100); q.quadraticCurveTo(0, -110, -22, -100); q.closePath(); }), '#5a1418', {
    ao: 0, detail: () => { stitches(ctx, -24, -116, 24, -116, 10, S, alpha('#c9a54a', 0.9)); for (let i = 0; i < 3; i++) talisman(ctx, -12 + i * 12, -104, 9, S, p.t + i, '#c9a54a'); },
  });
  // Arms in wide sleeves, the near one gripping the crozier.
  for (const s of [-1, 1]) {
    const hx = s > 0 ? 42 : -36, hy = s > 0 ? -88 - raise * 10 : -78 - raise * 16;
    F.add(limb([[s * 22, -118], [s * 36, -104], [hx, hy]], 19, 14), s > 0 ? '#8a2432' : '#6a1824', { top: -120, bottom: -80, ao: 0.25 });
    F.add(ell(hx + s * 2, hy - 2, 7, 6), '#2a1e1e', { ao: 0 });
  }
  F.draw();
  // The goat's head: long face, heavy ram horns curling out under the mitre.
  ctx.save();
  ctx.translate(6, -138);
  ctx.rotate(-roar * 0.2);
  const H = figure(ctx, S);
  const horn = (s, c) => H.add(limb([[s * 6, -14], [s * 22, -22], [s * 32, -6], [s * 22, 6], [s * 14, -2]], 14, 4, 18), c, { top: -24, bottom: 8, ao: 0.25, detail: () => lines(ctx, Array.from({ length: 5 }, (_, i) => [s * (10 + i * 4), -20 + i * 2, s * (12 + i * 4), -12 + i * 2]), alpha('#5a4a30', 0.6), 1.1, S) });
  horn(-1, '#8a7a60');
  const face = P((q) => { q.moveTo(-12, -14); q.bezierCurveTo(-6, -24, 10, -24, 16, -14); q.bezierCurveTo(20, 0, 16, 16, 10, 22); q.quadraticCurveTo(2, 26, -4, 18); q.bezierCurveTo(-12, 6, -14, -4, -12, -14); q.closePath(); });
  H.add(face, '#d8cbb0', {
    top: -24, bottom: 24, ao: 0.32,
    detail: () => {
      sheen(ctx, face, -2, -10, 6, 8, S, 0.3);
      fill(ctx, ell(-1, -6, 3.6, 2), '#1a1014', S); fill(ctx, ell(10, -6, 3.2, 1.8), '#1a1014', S);
      glowEye(ctx, -1, -6, 1, '#ff8a3a', S, 0.8); glowEye(ctx, 10, -6, 1, '#ff8a3a', S, 0.8);
      fill(ctx, ell(8, 16, 2.4, 1.6), INK, S);
    },
  });
  H.add(P((q) => { q.moveTo(0, 18); q.lineTo(12, 18); q.lineTo(6, 34 + raise * 3); q.closePath(); }), '#c8bca0', { ao: 0 });
  horn(1, '#bfae8a');
  const mitre = P((q) => { q.moveTo(-12, -18); q.quadraticCurveTo(-14, -44, 3, -60); q.quadraticCurveTo(20, -44, 18, -18); q.quadraticCurveTo(3, -22, -12, -18); q.closePath(); });
  H.add(mitre, '#e6d6b4', {
    top: -60, bottom: -18, ao: 0.3,
    detail: () => inside(ctx, mitre, () => { fill(ctx, poly([[1, -60], [5, -60], [5, -18], [1, -18]]), '#c9a54a', S); fill(ctx, poly([[-16, -30], [20, -30], [20, -25], [-16, -25]]), '#c9a54a', S); rune(ctx, 3, -42, 3.6, '#7a1e2a', 3, S); }),
  });
  H.draw();
  for (const [x, s] of [[-5, 0.9], [3, 1.5 + raise * 0.4 + roar], [11, 0.9]]) flame(ctx, x, -54, s, '#ff8a3a', p.t + x, S);
  ctx.restore();
  if (raise && !S.flash) glow(ctx, 0, -70, 54 + raise * 30, '#ff6a2a', 0.16 * raise);
  ctx.restore();
}

// ================================================================ The Kiln Salamander

function salamander(ctx, p, S) {
  const breath = p.kind === 'cone' ? Math.min(1, p.k + (p.act ? 1 : 0)) : 0;
  const lunge = p.kind === 'charge' && p.act ? 1 : 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.6, 1));
  const F = figure(ctx, S);
  const leg = (x, ph, far) => {
    const sw = p.moving ? sin(p.walk * 1.2 + ph) * 7 : 0;
    const col = far ? '#5a2014' : '#8a3420';
    F.add(limb([[x, -34], [x + sw - 10, -20], [x + sw - 4, -4]], 19, 12), col, { top: -36, bottom: 0, ao: 0.35 });
    claws(F, x + sw - 2, -4, 0.2, 10, col, 0.5);
  };
  leg(-30, 0, true); leg(22, 1, true);
  // One continuous body from tail tip to snout.
  const sw = sin(p.t * 2) * 6, lx = lunge * 8;
  const torso = P((q) => {
    q.moveTo(-104, -14 + sw);
    q.bezierCurveTo(-90, -24 + sw, -70, -34, -50, -44);
    q.bezierCurveTo(-36, -66, 20, -70, 44, -58);
    q.bezierCurveTo(58, -62, 74 + lx, -60, 94 + lx, -46);
    q.quadraticCurveTo(100 + lx, -38, 90 + lx, -32);
    q.bezierCurveTo(70, -26, 56, -22, 44, -18);
    q.bezierCurveTo(20, -10, -30, -10, -48, -18);
    q.bezierCurveTo(-68, -12, -88, -8, -104, -14 + sw);
    q.closePath();
  });
  F.add(torso, '#b0482c', {
    top: -70, bottom: -10, ao: 0.4, sd: 7,
    detail: () => inside(ctx, torso, () => {
      sheen(ctx, torso, -10, -60, 40, 6, S, 0.16, 0);
      fill(ctx, P((q) => { q.moveTo(-60, -16); q.bezierCurveTo(-20, -6, 40, -8, 70, -26); q.lineTo(70, -10); q.lineTo(-60, -4); q.closePath(); }), '#ff8a3a', S);
      fill(ctx, P((q) => { q.moveTo(-46, -12); q.bezierCurveTo(-10, -4, 30, -6, 56, -18); q.lineTo(56, -8); q.lineTo(-46, -4); q.closePath(); }), '#ffcf6a', S);
      dots(ctx, [[-30, -50, 3.6], [-14, -58, 3], [4, -60, 3.6], [24, -56, 3], [-70, -30, 2.6], [-84, -22, 2.2], [60, -50, 2.4]], '#3a1a14', S);
      lines(ctx, [[-40, -30, -26, -40, -12, -30], [8, -32, 22, -42, 36, -32]], '#ff8a3a', 1.6, S);
    }),
  });
  // The kiln grown out of its back.
  const kiln = P((q) => { q.moveTo(-34, -58); q.lineTo(-36, -100); q.quadraticCurveTo(-16, -116, 4, -102); q.lineTo(8, -62); q.closePath(); });
  F.add(kiln, '#7a4236', {
    top: -116, bottom: -58, ao: 0.4,
    detail: () => inside(ctx, kiln, () => {
      for (let r = 0; r < 7; r++) lines(ctx, [[-40, -64 - r * 7, 12, -64 - r * 7]], alpha('#3a1a14', 0.7), 1.3, S);
      for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) lines(ctx, [[-36 + c * 10 + (r % 2) * 5, -64 - r * 7, -36 + c * 10 + (r % 2) * 5, -71 - r * 7]], alpha('#3a1a14', 0.7), 1.3, S);
      fill(ctx, P((q) => { q.moveTo(-24, -64); q.lineTo(-24, -78); q.quadraticCurveTo(-16, -88, -8, -78); q.lineTo(-8, -64); q.closePath(); }), '#ffcf6a', S);
      fill(ctx, P((q) => { q.moveTo(-20, -64); q.lineTo(-20, -76); q.quadraticCurveTo(-16, -80, -12, -76); q.lineTo(-12, -64); q.closePath(); }), '#fff3d6', S);
    }),
  });
  F.add(poly([[-24, -106], [-24, -124], [-6, -124], [-6, -106]]), '#5a2e28', { ao: 0.3, top: -124, bottom: -106 });
  for (let i = 0; i < 7; i++) { const x = 16 + i * 6, y = -64 + i * 0.5; F.add(poly([[x - 4, y + 4], [x, y - 8], [x + 4, y + 4]]), '#3a1a14', { ao: 0, sil: 2.2 }); }
  // Lower jaw.
  const jaw = breath * 12 + lunge * 10;
  F.add(P((q) => { q.moveTo(46, -26); q.lineTo(94 + lx, -30 + jaw); q.lineTo(88 + lx, -22 + jaw); q.lineTo(46, -18); q.closePath(); }), '#943a24', { ao: 0 });
  leg(-44, 2, false); leg(36, 3, false);
  F.draw();
  const hx = 70 + lx;
  if (jaw > 2 && !S.flash) { glow(ctx, 92, -30 + jaw * 0.5, 18 + jaw, '#ff8a3a', 0.75); teeth(ctx, 62, -31, 92 + lx, -34, 6, 3, 1, S); }
  flat(ctx, ell(hx - 4, -52, 7, 6), '#c45a38', S, 1.8);
  eye(ctx, hx - 3, -52, 3, S, { angry: 0.3 });
  glowEye(ctx, hx - 3, -52, 1, '#ffcf6a', S, 0.6);
  fill(ctx, ell(hx + 20, -46, 1.6, 1.2), INK, S);
  for (let i = 0; i < 2; i++) flame(ctx, -16 + i * 3, -124, 1.4 + i * 0.4 + breath * 0.4, '#ff8a3a', p.t + i, S);
  if (!S.flash) for (let i = 0; i < 3; i++) glow(ctx, -15 + sin(p.t * 2 + i) * 8, -138 - ((p.t * 30 + i * 20) % 40), 4, '#ffcf6a', 0.6);
  ctx.restore();
}

// ================================================================ The Silt Mother

function siltmother(ctx, p, S) {
  const gulp = p.kind === 'bite' ? Math.min(1, p.k + (p.act ? 1 : 0)) : 0;
  const roar = p.roar || 0;
  const sway = sin(p.t * 1.3) * 6;
  const lean = gulp * 16 - roar * 10;
  ctx.save();
  // Black water and foam where she breaks the surface.
  const W = figure(ctx, S);
  W.add(ell(0, -4, 62, 20), '#1a2620', { ao: 0, seam: 0 });
  W.draw();
  if (!S.flash) { ctx.strokeStyle = alpha('#c6f07a', 0.3); ctx.lineWidth = 2; for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.ellipse(0, -4, 68 + i * 14 + sin(p.t * 2 + i) * 4, (68 + i * 14) * 0.34, 0, 0, TAU); ctx.stroke(); } }
  for (const [x, h] of [[-56, 28], [-48, 36], [52, 32], [60, 24]]) { lines(ctx, [[x, -2, x + 2, -h]], INK, 4, S); lines(ctx, [[x, -2, x + 2, -h]], '#5c7a48', 2, S); flat(ctx, ell(x + 2, -h - 3, 2, 5), '#6a4a2a', S, 1.2); }
  const F = figure(ctx, S);
  // A thick ringed body rising in an S-curve, broad at the water.
  const spine = [[-6, -4], [-32 + sway * 0.3, -62], [4 + sway, -124], [38 + lean, -150 + lean * 0.4]];
  // A ragged fin running up her back.
  F.add(tufted([[-40, -36], [-54, -70], [-34, -116], [-10, -146], [-6, -132], [-26, -98], [-32, -58]], 0, 3, 5, 7), '#7a3a4a', { top: -146, bottom: -36, ao: 0.25 });
  const trunk = limb(spine, 76, 52, 20);
  F.add(trunk, '#5a2a36', {
    top: -160, bottom: 0, ao: 0.4, sd: 8,
    detail: () => inside(ctx, trunk, () => {
      fill(ctx, limb([[20, -4], [-6 + sway * 0.3, -62], [26 + sway, -120], [52 + lean, -142 + lean * 0.4]], 34, 22, 20), alpha('#b07a80', 0.55), S);
      for (let i = 1; i < 11; i++) {
        const [x, y] = bzAt(spine, i / 11);
        lines(ctx, [[x - 42, y + 6, x, y - 4, x + 42, y + 6]], alpha('#2a0a14', 0.55), 2.2, S);
      }
      sheen(ctx, trunk, -26, -70, 8, 40, S, 0.2, 0.3);
      dots(ctx, [[-20, -30, 3.4], [-14, -38, 2.4], [-32, -88, 3], [-6, -112, 2.6]], '#b8b4a0', S);
    }),
  });
  // The head end: a round sucker disc turned toward you.
  const hx = 48 + lean, hy = -156 + lean * 0.4;
  const open = 0.45 + gulp * 0.55 + roar * 0.5;
  F.add(P((q) => q.ellipse(hx, hy, 23 + open * 6, 31 + open * 8, 0.45, 0, TAU)), '#8a4a56', {
    ao: 0.2,
    detail: () => {
      flat(ctx, P((q) => q.ellipse(hx + 2, hy, 15 + open * 6, 22 + open * 8, 0.45, 0, TAU)), '#200a12', S, 1.4);
      for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + ring * 0.22, rr = [0.88, 0.62, 0.38][ring];
        const ex = cos(a) * (15 + open * 6) * rr, ey = sin(a) * (22 + open * 8) * rr;
        const tx = hx + 2 + ex * cos(0.45) - ey * sin(0.45), ty = hy + ex * sin(0.45) + ey * cos(0.45);
        const ia = Math.atan2(hy - ty, hx + 2 - tx);
        ctx.fillStyle = ring === 2 ? '#c8bea4' : BONE;
        ctx.beginPath(); ctx.moveTo(tx - cos(ia + 1.57) * 1.6, ty - sin(ia + 1.57) * 1.6); ctx.lineTo(tx + cos(ia) * 4.4, ty + sin(ia) * 4.4); ctx.lineTo(tx + cos(ia + 1.57) * 1.6, ty + sin(ia + 1.57) * 1.6); ctx.closePath(); ctx.fill();
      }
    },
  });
  F.draw();
  for (const [dx, dy] of [[-24, 14], [-28, 24], [-20, 4], [-32, 34]]) eye(ctx, hx + dx, hy + dy, 2.4, S);
  for (let i = 0; i < 5; i++) lines(ctx, [[-14 + i * 4 + sway * 0.5, -96 - i * 7, -4 + i * 4 + sway * 0.5, -92 - i * 7]], INK, 2.4, S);
  ctx.restore();
}

// ================================================================ The Heron Witch

function heronwitch(ctx, p, S) {
  const stab = p.kind === 'lance' ? (p.act ? 1 : -p.k * 0.6) : 0;
  const spin = p.kind === 'spin' && p.act;
  const wings = p.kind === 'bolt' || spin ? Math.max(p.k, p.act ? 1 : 0) : 0;
  const roar = p.roar || 0;
  ctx.save();
  if (spin) ctx.scale(cos(p.t * 14) >= 0 ? 1 : -1, 1);
  ctx.translate(0, bob(p, 1.4, 1.2));
  const F = figure(ctx, S);
  // Stilt legs with knobbed knees.
  for (const [s, ph] of [[-1, 0], [1, Math.PI]]) {
    const sw = p.moving ? sin(p.walk + ph) * 8 : 0;
    F.add(limb([[s * 8, -84], [s * 12 + sw * 0.3, -44], [s * 6 + sw, -4]], 8, 6), s < 0 ? '#a88a54' : '#c9a86a', { ao: 0.2, top: -84, bottom: 0 });
    F.add(ell(s * 12 + sw * 0.3, -44, 5, 5), '#a88a54', { ao: 0 });
    claws(F, s * 6 + sw, -4, 0, 10, '#a88a54', 0.6);
  }
  // Wings, folded like a cloak or flung wide to throw feathers.
  const wing = (s, col) => {
    const spread = wings * 40;
    const pts = [[s * 6, -140], [s * (34 + spread), -134 - wings * 24], [s * (46 + spread * 1.1), -98], [s * (36 + spread * 0.6), -62], [s * 12, -66]];
    const path = tufted(pts, 2, 4, 4, 7);
    F.add(path, col, { top: -150, bottom: -58, ao: 0.4, detail: () => inside(ctx, path, () => lines(ctx, [[s * 12, -130, s * (28 + spread), -102], [s * 12, -114, s * (26 + spread * 0.8), -82]], alpha('#9a96a8', 0.5), 1.4, S)) });
  };
  wing(-1, '#2a2636');
  // The feathered body: a heavy, rounded cloak of grey feathers.
  const torso = P((q) => {
    q.moveTo(-24, -136);
    q.bezierCurveTo(-42, -114, -40, -86, -26, -68);
    for (const [x, y] of [[-18, -60], [-10, -70], [-2, -58], [6, -70], [14, -58], [22, -68], [30, -62]]) q.lineTo(x, y);
    q.bezierCurveTo(40, -84, 36, -118, 20, -138);
    q.quadraticCurveTo(-2, -146, -24, -136);
    q.closePath();
  });
  F.add(torso, '#4a4458', {
    top: -146, bottom: -58, ao: 0.42, sd: 7,
    detail: () => inside(ctx, torso, () => {
      sheen(ctx, torso, -22, -114, 8, 18, S, 0.14, 0.2);
      for (let r = 0; r < 5; r++) lines(ctx, Array.from({ length: 6 }, (_, i) => [-26 + i * 10 + (r % 2) * 5, -126 + r * 12, -24 + i * 10 + (r % 2) * 5, -118 + r * 12, -20 + i * 10 + (r % 2) * 5, -124 + r * 12]), alpha('#2a2436', 0.8), 1.4, S);
    }),
  });
  // A purple shawl with a necklace of bones.
  F.add(tufted([[-28, -134], [-10, -146], [20, -144], [32, -128], [0, -116]], 3, 5, 5, 4), '#6a3d7c', {
    ao: 0.25, detail: () => { stitches(ctx, -18, -132, 20, -134, 8, S, alpha('#c6f07a', 0.8)); for (let i = 0; i < 6; i++) flat(ctx, ell(-12 + i * 5.4, -120 + Math.abs(i - 2.5) * -1.6, 1.8, 3.4), BONE, S, 0.9); talisman(ctx, 2, -116, 14, S, p.t, BONE); },
  });
  wing(1, '#3e3a4c');
  // The long S-curved neck.
  F.add(limb([[6, -140], [-6, -158], [2, -178], [12, -188]], 15, 10, 14), '#d8d0c4', { top: -192, bottom: -136, ao: 0.25 });
  F.draw();
  // Crone head with a spear beak, a black crest and a crown of reeds.
  ctx.save();
  ctx.translate(14, -192);
  ctx.rotate(-roar * 0.6);
  const H = figure(ctx, S);
  for (let i = 0; i < 4; i++) H.add(limb([[-4 - i * 2, -8], [-16 - i * 5, -14 - i * 3 + sin(p.t * 3 + i) * 2], [-22 - i * 6, -10 - i * 3]], 5, 1), '#2a2430', { ao: 0, sil: 2.2 });
  const reach = 40 + stab * 30;
  H.add(P((q) => { q.moveTo(8, -6); q.lineTo(8 + reach, 0); q.lineTo(8, 5); q.closePath(); }), '#d4ac54', { ao: 0, detail: () => lines(ctx, [[10, 0, 8 + reach * 0.9, 0]], alpha('#6a4a1a', 0.7), 1.2, S) });
  H.add(P((q) => q.ellipse(0, -2, 14, 11, -0.1, 0, TAU)), '#eee8dc', {
    ao: 0.25, detail: () => {
      fill(ctx, P((q) => { q.moveTo(-14, -6); q.quadraticCurveTo(0, -12, 12, -6); q.lineTo(12, -2); q.quadraticCurveTo(0, -6, -14, -2); q.closePath(); }), '#2a2430', S);
      fill(ctx, ell(4, -2, 3, 3.2), '#e8c84a', S);
      eye(ctx, 4.6, -2, 1.8, S);
    },
  });
  H.draw();
  for (const x of [-6, -1, 4]) { lines(ctx, [[x, -11, x + 1, -24]], INK, 3, S); lines(ctx, [[x, -11, x + 1, -24]], '#5c7a48', 1.6, S); flat(ctx, ell(x + 1, -26, 1.6, 3.4), '#6a4a2a', S, 1); }
  ctx.restore();
  ctx.restore();
}

export const BOSS_ART = { sporemother, bramblehorn, bonechoir, gravekeeper, matriarch, colossus, bishop, salamander, siltmother, heronwitch };
// How tall each boss stands, for name plates and the camera.
export const BOSS_HEIGHT = { sporemother: 170, bramblehorn: 200, bonechoir: 190, gravekeeper: 190, matriarch: 120, colossus: 210, bishop: 200, salamander: 130, siltmother: 190, heronwitch: 220 };
