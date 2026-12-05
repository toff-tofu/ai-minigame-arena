// Art for the abyss kit (levels 92 to 200): twenty-three weapons, twenty spell
// tarots, twenty cloaks, and everything they leave in the world. Weapons draw
// along +x from the grip like the rest; spell icons fill the 64-unit tarot
// window; cloaks give a hem, a sigil and, for some, a material or something
// that hangs around the vessel.

import { INK, BONE, BLOOD, CANDLE, WISP, TILT, alpha, mix, ellipsePath, bez, taper, shade3, glow, inkStroke, drawVessel } from './art.js';
import { SPELLS, WEAPONS, spellKind } from '../sim/constants.js';
import { starPoints } from '../sim/abyss.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
function paint(ctx, parts, ol, F) {
  for (const [p] of parts) inkStroke(ctx, p, ol * 2);
  for (const [p, c] of parts) { ctx.fillStyle = F(c); ctx.fill(p); }
}
const poly = (pts) => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
const rr = (x, y, w, h, r) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };
const star = (cx, cy, r0, r1, n = 5, rot = -Math.PI / 2) => {
  const p = new Path2D();
  for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, r = i % 2 ? r0 : r1; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (i) p.lineTo(x, y); else p.moveTo(x, y); }
  p.closePath();
  return p;
};
const dot = (ctx, x, y, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
const line = (ctx, pts, c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
const wrap = (ctx, x0, x1, c = '#2e2018') => { ctx.strokeStyle = c; ctx.lineWidth = 0.8; for (let x = x0; x < x1; x += 3.6) { ctx.beginPath(); ctx.moveTo(x, -2.2); ctx.lineTo(x + 1.6, 2.2); ctx.stroke(); } };

export const TAR = '#2a2230';
export const ICE = '#bfe8ff';
export const GOLD = '#f2c450';
export const HEX = '#8cf08a';
export const MOON = '#d9e2f5';
export const SUN = '#ffd25a';
export const STATIC = '#bfe6ff';

// ---------------------------------------------------------------- weapons

export const ABYSS_WEAPONS = {
  bonesaw(ctx, ol, flash, F) {
    const grip = rr(-9, -3, 14, 6, 2.6);
    const knuckle = new Path2D(); knuckle.moveTo(-6, 3); knuckle.quadraticCurveTo(-2, 11, 6, 6); knuckle.lineTo(6, 3.5); knuckle.quadraticCurveTo(-1, 7, -3, 3); knuckle.closePath();
    const blade = new Path2D();
    blade.moveTo(4, -6); blade.lineTo(50, -7); blade.quadraticCurveTo(54, -6, 54, -2);
    for (let x = 52; x >= 6; x -= 4) { blade.lineTo(x, 7); blade.lineTo(x - 2, 4); }
    blade.lineTo(4, 5); blade.closePath();
    const spine = rr(4, -8, 46, 3.4, 1.2);
    paint(ctx, [[grip, '#d9c9a8'], [knuckle, '#b8a684'], [blade, '#cfc8bd'], [spine, '#6a6374']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(blade); ctx.fillStyle = '#9d95a6'; ctx.fillRect(4, 1, 52, 8); ctx.restore();
      ctx.fillStyle = alpha(BLOOD, 0.8);
      for (const [x, l] of [[14, 4], [27, 6], [40, 3]]) { ctx.beginPath(); ctx.ellipse(x, 5 + l / 3, 1.1, l / 2, 0, 0, TAU); ctx.fill(); }
      dot(ctx, 46, -1.5, 2.2, INK); dot(ctx, 46, -1.5, 0.9, '#5a5262');
      ctx.strokeStyle = '#8a7a5c'; ctx.lineWidth = 0.8;
      for (const x of [-6, -2, 2]) { ctx.beginPath(); ctx.moveTo(x, -3); ctx.quadraticCurveTo(x + 1.4, 0, x, 3); ctx.stroke(); }
    }
  },
  gaff(ctx, ol, flash, F) {
    const shaft = rr(-12, -1.9, 50, 3.8, 1.9);
    const hook = new Path2D();
    hook.moveTo(36, -2.6); hook.lineTo(48, -3); hook.bezierCurveTo(62, -4, 64, 16, 50, 17); hook.bezierCurveTo(44, 17, 41, 12, 43, 8);
    hook.lineTo(46, 10); hook.bezierCurveTo(46, 13, 50, 13.5, 53, 12); hook.bezierCurveTo(58, 9, 56, 1, 48, 2.6); hook.lineTo(36, 2.6); hook.closePath();
    const barb = poly([[43, 8], [39, 6], [45, 5.6]]);
    const coil = ellipsePath(0, 5, 6.4, 3.4);
    paint(ctx, [[shaft, '#5a3f2c'], [coil, '#a08458'], [hook, '#e8dfcc'], [barb, '#e8dfcc']], ol, F);
    if (!flash) {
      ctx.strokeStyle = '#b8ab92'; ctx.lineWidth = 0.8;
      for (const x of [39, 44]) { ctx.beginPath(); ctx.moveTo(x, -2.4); ctx.lineTo(x, 2.4); ctx.stroke(); }
      ctx.strokeStyle = '#6a5038'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(0, 5, 6.4 - i * 1.7, 3.4 - i * 0.8, 0, 0, TAU); ctx.stroke(); }
      line(ctx, [[5, 5], [20, 9], [34, 2]], alpha('#a08458', 0.9), 1);
    }
  },
  thurible(ctx, ol, flash, F) {
    const grip = rr(-7, -2.2, 12, 4.4, 2);
    const ring = ellipsePath(6, 0, 3, 3);
    const links = []; for (let i = 0; i < 4; i++) links.push(ellipsePath(11 + i * 4.4, Math.sin(i) * 1.2, 2.4, 1.4, i % 2 ? 1.3 : 0));
    const bowl = new Path2D(); bowl.moveTo(26, -1); bowl.quadraticCurveTo(26, 13, 37, 13); bowl.quadraticCurveTo(48, 13, 48, -1); bowl.closePath();
    const rim = rr(24.5, -3, 25, 4, 1.6);
    const foot = poly([[33, 13], [41, 13], [43, 16], [31, 16]]);
    paint(ctx, [[grip, '#4a2a26'], [ring, '#8a6a3a'], ...links.map((l) => [l, '#8a6a3a']), [foot, '#5a3a22'], [bowl, '#7a4426'], [rim, '#b07d2a']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(bowl);
      for (const [x, y, r] of [[30, 4, 3.2], [36, 3, 3.6], [42, 4, 3], [33, 8, 2.6], [39, 8, 2.8]]) { glow(ctx, x, y, r * 2.2, '#ff7a2a', 0.35); dot(ctx, x, y, r * 0.55, '#ffb04a'); }
      ctx.restore();
      for (const [x, y] of [[31, -6], [37, -9], [43, -5]]) { dot(ctx, x, y, 1.3, '#ffcf6a'); glow(ctx, x, y, 4, '#ff7a2a', 0.4); }
      ctx.strokeStyle = alpha('#3a2420', 0.6); ctx.lineWidth = 0.8;
      for (const x of [30, 37, 44]) { ctx.beginPath(); ctx.moveTo(x, 1); ctx.lineTo(x - 1, 11); ctx.stroke(); }
    }
  },
  starsling(ctx, ol, flash, F) {
    const grip = rr(-6, -2, 10, 4, 2);
    const strap1 = taper(bez([3, -1], [10, -8], [18, -10], [24, -6], 10), 1.6, 1.2);
    const strap2 = taper(bez([3, 1], [10, 8], [18, 10], [24, 6], 10), 1.6, 1.2);
    const pouch = ellipsePath(27, 0, 7, 8.6);
    const s = star(29, 0, 4, 9.5);
    paint(ctx, [[grip, '#3a2a46'], [strap1, '#6a4a7a'], [strap2, '#6a4a7a'], [pouch, '#4a3260'], [s, GOLD]], ol, F);
    if (!flash) {
      glow(ctx, 29, 0, 14, SUN, 0.45);
      dot(ctx, 27, -2.5, 1.4, '#fff8dc');
      ctx.fillStyle = alpha(BONE, 0.85);
      for (const [x, y] of [[40, -10], [42, 8], [36, 13]]) dot(ctx, x, y, 0.9, alpha(BONE, 0.85));
    }
  },
  wardrum(ctx, ol, flash, F) {
    const stick = rr(-8, -2.2, 34, 4.4, 2);
    const body = new Path2D(); body.moveTo(26, -13); body.lineTo(46, -13); body.lineTo(46, 13); body.lineTo(26, 13); body.closePath();
    const skin1 = ellipsePath(26, 0, 3.4, 13), skin2 = ellipsePath(46, 0, 3.4, 13);
    paint(ctx, [[stick, '#5a3a26'], [body, '#8c2f2f'], [skin2, '#d8c7a6'], [skin1, BONE]], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(body); ctx.fillStyle = '#6a2222'; ctx.fillRect(26, 4, 22, 10); ctx.restore();
      line(ctx, [[27, -12], [32, 12], [36, -12], [41, 12], [45, -12]], BONE, 1.1);
      for (const y of [-12, 12]) line(ctx, [[26, y], [46, y]], CANDLE, 1.6);
      dot(ctx, -8, 0, 3.2, '#d8c7a6');
      ctx.strokeStyle = alpha(BLOOD, 0.9); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(26, 0, 5, -1, 1); ctx.stroke();
    }
  },
  trident(ctx, ol, flash, F) {
    const shaft = rr(-12, -1.8, 46, 3.6, 1.8);
    const fork = new Path2D(); fork.moveTo(32, -3); fork.lineTo(36, -11); fork.lineTo(38, -11); fork.lineTo(36, -3); fork.lineTo(36, 3); fork.lineTo(38, 11); fork.lineTo(36, 11); fork.lineTo(32, 3); fork.closePath();
    const mid = poly([[34, -2.2], [56, -1.2], [62, 0], [56, 1.2], [34, 2.2]]);
    const top = poly([[37, -11], [52, -11], [56, -10], [50, -8.4], [37, -8.6]]);
    const bot = poly([[37, 11], [52, 11], [56, 10], [50, 8.4], [37, 8.6]]);
    paint(ctx, [[shaft, '#3a3448'], [fork, '#7f8fa8'], [top, '#9fb8d8'], [bot, '#9fb8d8'], [mid, '#c8dcf0']], ol, F);
    if (!flash) {
      glow(ctx, 48, 0, 12, STATIC, 0.35);
      line(ctx, [[40, -8], [43, -4], [41, -2], [45, 2], [43, 4], [46, 8]], '#ffffff', 1.1);
      line(ctx, [[-8, -1.6], [-4, 1.6], [0, -1.6], [4, 1.6], [8, -1.6]], CANDLE, 0.8);
    }
  },
  scorpion(ctx, ol, flash, F) {
    const cuff = rr(-8, -5, 13, 10, 3);
    const segs = [];
    const pts = [[9, 0, 6], [17, -3, 5.6], [24, -8, 5], [29, -14, 4.4], [32, -21, 3.8]];
    for (const [x, y, r] of pts) segs.push(ellipsePath(x, y, r, r * 0.86));
    const sting = new Path2D(); sting.moveTo(30, -24); sting.quadraticCurveTo(40, -30, 44, -20); sting.quadraticCurveTo(39, -23, 35, -19); sting.closePath();
    paint(ctx, [[cuff, '#4a3a22'], ...segs.map((s, i) => [s, i % 2 ? '#7a5a2a' : '#8c6a30']), [sting, '#2a2016']], ol, F);
    if (!flash) {
      for (const [x, y, r] of pts) { ctx.fillStyle = alpha('#c8a050', 0.6); ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.35, r * 0.4, r * 0.24, -0.4, 0, TAU); ctx.fill(); }
      dot(ctx, 44.5, -18.5, 1.8, '#8fe35a'); glow(ctx, 44.5, -18.5, 6, '#8fe35a', 0.5);
      for (const x of [-5, -1, 3]) line(ctx, [[x, -5], [x, 5]], '#2e2018', 0.8);
    }
  },
  sunglaive(ctx, ol, flash, F) {
    const shaft = rr(-12, -1.8, 40, 3.6, 1.8);
    const rays = star(42, 0, 11, 17, 12, 0);
    const disc = ellipsePath(42, 0, 10.5, 10.5);
    const hole = ellipsePath(42, 0, 3.6, 3.6);
    paint(ctx, [[shaft, '#5a3f2c'], [rays, '#e8a838'], [disc, GOLD]], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(disc); ctx.fillStyle = '#d89a2a'; ctx.beginPath(); ctx.arc(46, 4, 10, 0, TAU); ctx.fill(); ctx.restore();
      inkStroke(ctx, hole, 1.6); ctx.fillStyle = '#5a2a1a'; ctx.fill(hole);
      glow(ctx, 42, 0, 20, SUN, 0.35);
      ctx.strokeStyle = alpha('#fff4c0', 0.9); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(42, 0, 7, -2.4, -0.8); ctx.stroke();
    }
  },
  tombdoor(ctx, ol, flash, F) {
    const grip = rr(-6, -2.4, 12, 4.8, 2);
    const slab = new Path2D(); slab.moveTo(6, -14); slab.lineTo(40, -15); slab.quadraticCurveTo(46, -10, 46, 0); slab.quadraticCurveTo(46, 10, 40, 15); slab.lineTo(6, 14); slab.closePath();
    const hinge1 = rr(4, -11, 9, 3.4, 1), hinge2 = rr(4, 7.6, 9, 3.4, 1);
    paint(ctx, [[grip, '#4a3226'], [slab, '#8a8494'], [hinge1, '#3a3440'], [hinge2, '#3a3440']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(slab); ctx.fillStyle = '#6a6474'; ctx.fillRect(6, 4, 42, 12);
      ctx.strokeStyle = alpha(INK, 0.45); ctx.lineWidth = 0.8;
      line(ctx, [[18, -15], [21, -6], [17, 2]], alpha(INK, 0.45), 0.8);
      ctx.restore();
      line(ctx, [[30, -9], [30, 9]], alpha(BONE, 0.85), 2); line(ctx, [[24, -3], [36, -3]], alpha(BONE, 0.85), 2);
      for (const [x, y] of [[9, -9.3], [9, 9.3]]) dot(ctx, x, y, 1, '#8a8290');
      ctx.fillStyle = alpha('#5a7a4a', 0.7); ctx.beginPath(); ctx.ellipse(42, 9, 4, 2.4, -0.6, 0, TAU); ctx.fill();
    }
  },
  moonchain(ctx, ol, flash, F) {
    const grip = rr(-6, -2.2, 11, 4.4, 2);
    const links = []; for (let i = 0; i < 5; i++) links.push(ellipsePath(9 + i * 4.4, Math.sin(i * 1.3) * 1.4, 2.5, 1.5, i % 2 ? 1.2 : 0));
    const moon = new Path2D(); moon.arc(40, 0, 13, -Math.PI * 0.62, Math.PI * 0.62); moon.arc(45, 0, 10.5, Math.PI * 0.5, -Math.PI * 0.5, true); moon.closePath();
    paint(ctx, [[grip, '#2a2a40'], ...links.map((l) => [l, '#a8b0c8']), [moon, MOON]], ol, F);
    if (!flash) {
      glow(ctx, 36, 0, 16, '#cfe0ff', 0.35);
      ctx.save(); ctx.clip(moon); ctx.fillStyle = '#a8b4d0'; ctx.beginPath(); ctx.arc(34, 6, 9, 0, TAU); ctx.fill(); ctx.restore();
      for (const [x, y] of [[32, -6], [30, 3]]) dot(ctx, x, y, 1.1, alpha('#7a86a8', 0.9));
    }
  },
  nightmaul(ctx, ol, flash, F) {
    const handle = rr(-7, -2.6, 34, 5.2, 2.2);
    const head = new Path2D();
    head.moveTo(22, -14); head.lineTo(34, -17); head.lineTo(45, -12); head.lineTo(47, 0); head.lineTo(45, 12); head.lineTo(34, 17); head.lineTo(22, 14); head.lineTo(20, 0); head.closePath();
    const wingL = poly([[26, -14], [22, -24], [32, -16]]), wingR = poly([[26, 14], [22, 24], [32, 16]]);
    paint(ctx, [[handle, '#2a2234'], [wingL, '#3a2a54'], [wingR, '#3a2a54'], [head, '#2e2640']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(head);
      ctx.fillStyle = '#463a62'; ctx.fillRect(20, -18, 10, 36);
      for (const [x, y, r] of [[30, -6, 1.2], [38, 4, 1.5], [35, -10, 0.8], [41, -3, 0.9], [28, 8, 0.9]]) { dot(ctx, x, y, r, '#efe4ff'); glow(ctx, x, y, r * 4, '#a88cff', 0.4); }
      ctx.restore();
      line(ctx, [[33, -12], [36, 0], [33, 12]], alpha('#a88cff', 0.8), 1.2);
      for (const x of [-4, 0, 4, 8]) line(ctx, [[x, -2.6], [x + 2, 2.6]], '#5a4a70', 0.9);
    }
  },
  hexlantern(ctx, ol, flash, F) {
    const pole = rr(-10, -1.8, 34, 3.6, 1.8);
    const hookP = new Path2D(); hookP.moveTo(22, -1.8); hookP.quadraticCurveTo(30, -4, 30, 4); hookP.lineTo(28, 4); hookP.quadraticCurveTo(28, -1, 22, 1.8); hookP.closePath();
    const cage = new Path2D(); cage.moveTo(23, 6); cage.lineTo(37, 6); cage.lineTo(39, 24); cage.lineTo(21, 24); cage.closePath();
    const cap = poly([[21, 6], [30, 1], [39, 6]]);
    const base = rr(20, 23, 20, 3.4, 1);
    paint(ctx, [[pole, '#3a2a2a'], [hookP, '#5a5262'], [cage, '#1e2a1e'], [cap, '#4a5a3a'], [base, '#4a5a3a']], ol, F);
    if (!flash) {
      glow(ctx, 30, 16, 16, HEX, 0.55);
      const fl = new Path2D(); fl.moveTo(30, 9); fl.bezierCurveTo(35, 14, 34, 21, 30, 22); fl.bezierCurveTo(26, 21, 25, 14, 30, 9); fl.closePath();
      ctx.fillStyle = HEX; ctx.fill(fl);
      dot(ctx, 30, 18, 1.6, '#eaffd8');
      line(ctx, [[25, 6], [24, 24]], INK, 1); line(ctx, [[35, 6], [36, 24]], INK, 1);
      ctx.strokeStyle = alpha(HEX, 0.8); ctx.lineWidth = 0.7;
      const h = star(30, 15, 2.5, 5, 3, Math.PI / 2); ctx.stroke(h);
    }
  },
  bonebow(ctx, ol, flash, F) {
    const beads = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, y = -24 + u * 48, x = 4 + Math.sin(u * Math.PI) * 14;
      beads.push(ellipsePath(x, y, 2.8, 2.2, Math.atan2(48, Math.cos(u * Math.PI) * 14 * Math.PI)));
    }
    const grip = rr(15, -4, 5, 8, 2);
    for (const b of beads) inkStroke(ctx, b, ol * 2);
    inkStroke(ctx, grip, ol * 2);
    for (const b of beads) { ctx.fillStyle = F('#e6dcc4'); ctx.fill(b); }
    ctx.fillStyle = F('#5a3a2a'); ctx.fill(grip);
    if (!flash) {
      line(ctx, [[3, -24], [3, 24]], alpha(BONE, 0.9), 0.9);
      for (let i = 0; i <= 10; i += 2) { const u = i / 10; dot(ctx, 4 + Math.sin(u * Math.PI) * 14, -24 + u * 48, 0.8, '#9a8a6a'); }
      const head = poly([[18, -1.6], [30, 0], [18, 1.6]]); inkStroke(ctx, head, 2); ctx.fillStyle = BONE; ctx.fill(head);
      line(ctx, [[3, 0], [18, 0]], '#8a6a4a', 1.4);
    }
  },
  twinmoon(ctx, ol, flash, F) {
    const grip = rr(-4, -2.4, 10, 4.8, 2);
    const m1 = new Path2D(); m1.arc(22, -6, 14, -Math.PI * 0.9, Math.PI * 0.15); m1.arc(20, -10, 11, Math.PI * 0.05, -Math.PI * 0.8, true); m1.closePath();
    const m2 = new Path2D(); m2.arc(22, 6, 14, -Math.PI * 0.15, Math.PI * 0.9); m2.arc(20, 10, 11, Math.PI * 0.8, -Math.PI * 0.05, true); m2.closePath();
    paint(ctx, [[grip, '#3a2a3a'], [m1, GOLD], [m2, MOON]], ol, F);
    if (!flash) {
      glow(ctx, 26, 0, 14, '#fff0c0', 0.3);
      dot(ctx, 28, 0, 3, INK); dot(ctx, 28, 0, 2, '#ffe8a0');
      for (const [x, y] of [[30, -14], [30, 14]]) dot(ctx, x, y, 1, alpha('#ffffff', 0.9));
    }
  },
  graveanchor(ctx, ol, flash, F) {
    const links = []; for (let i = 0; i < 4; i++) links.push(ellipsePath(-2 + i * 4.6, 0, 2.6, 1.6, i % 2 ? 1.3 : 0));
    const shank = rr(15, -3, 24, 6, 1.6);
    const cross = rr(33, -12, 5, 24, 1.4);
    const fluke = new Path2D(); fluke.moveTo(15, -2); fluke.quadraticCurveTo(10, -16, 22, -20); fluke.lineTo(20, -15); fluke.quadraticCurveTo(16, -10, 20, -2); fluke.closePath();
    const fluke2 = new Path2D(); fluke2.moveTo(15, 2); fluke2.quadraticCurveTo(10, 16, 22, 20); fluke2.lineTo(20, 15); fluke2.quadraticCurveTo(16, 10, 20, 2); fluke2.closePath();
    const ring = ellipsePath(42, 0, 4.4, 4.4);
    paint(ctx, [...links.map((l) => [l, '#6a6374']), [fluke, '#7a7484'], [fluke2, '#7a7484'], [shank, '#8a8494'], [cross, '#8a8494'], [ring, '#5a5464']], ol, F);
    if (!flash) {
      dot(ctx, 42, 0, 2, INK);
      ctx.fillStyle = alpha('#5a7a4a', 0.75); ctx.beginPath(); ctx.ellipse(26, 3, 5, 2, 0.2, 0, TAU); ctx.fill();
      line(ctx, [[23, -1], [30, -1]], alpha(BONE, 0.7), 0.9);
      line(ctx, [[35.5, -8], [35.5, -2]], alpha(INK, 0.6), 0.9); line(ctx, [[33.6, -6], [37.4, -6]], alpha(INK, 0.6), 0.9);
    }
  },
  estoc(ctx, ol, flash, F) {
    const grip = rr(-6, -1.9, 10, 3.8, 1.8);
    const pommel = ellipsePath(-7.5, 0, 2.6, 2.6);
    const cup = new Path2D(); cup.moveTo(4, -8); cup.quadraticCurveTo(12, -9, 11, 0); cup.quadraticCurveTo(12, 9, 4, 8); cup.quadraticCurveTo(8, 0, 4, -8); cup.closePath();
    const blade = poly([[10, -1.4], [60, -0.5], [66, 0], [60, 0.5], [10, 1.4]]);
    paint(ctx, [[grip, '#4a2a3a'], [pommel, GOLD], [blade, '#e6e0d4'], [cup, '#c08a2b']], ol, F);
    if (!flash) {
      ctx.strokeStyle = alpha('#ffe6a0', 0.9); ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(7, 0, 5, -1.4, 1.4); ctx.stroke();
      line(ctx, [[14, 0], [58, 0]], alpha('#b8afc0', 0.9), 0.6);
      line(ctx, [[4, -8], [-2, -5], [-4, 0]], '#c08a2b', 1.2);
    }
  },
  widow(ctx, ol, flash, F) {
    const grip = rr(-6, -2, 12, 4, 2);
    const blade = new Path2D(); blade.moveTo(5, -2.6); blade.bezierCurveTo(18, -6, 34, -2, 36, 12); blade.bezierCurveTo(32, 4, 20, 2, 5, 2.6); blade.closePath();
    const spur = poly([[6, -2.4], [3, -8], [9, -2.4]]);
    paint(ctx, [[grip, '#2a1a2a'], [spur, '#2e2434'], [blade, '#2e2434']], ol, F);
    if (!flash) {
      ctx.strokeStyle = alpha('#d8d0e8', 0.75); ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(8, -2.4); ctx.bezierCurveTo(20, -5, 32, -1, 35, 10); ctx.stroke();
      const hg = poly([[18, -2.6], [22, -2.6], [20, 0], [22, 2.6], [18, 2.6], [20, 0]]); ctx.fillStyle = BLOOD; ctx.fill(hg);
      ctx.strokeStyle = alpha('#e8e0f0', 0.5); ctx.lineWidth = 0.5;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-6, -2 + i * 1.3); ctx.lineTo(4, -6 + i * 3.6); ctx.stroke(); }
    }
  },
  briar(ctx, ol, flash, F) {
    const grip = rr(-6, -2.4, 11, 4.8, 2.2);
    const vine = taper(bez([5, 0], [22, -12], [36, 8], [58, -4], 18), 3.4, 1);
    const rose = new Path2D(); for (let i = 0; i < 5; i++) { const a = i * TAU / 5; rose.moveTo(-6, 0); rose.arc(-6 + Math.cos(a) * 2.6, Math.sin(a) * 2.6, 2.4, 0, TAU); }
    paint(ctx, [[grip, '#3a2a1a'], [vine, '#4a6a34']], ol, F);
    if (!flash) {
      const pts = bez([5, 0], [22, -12], [36, 8], [58, -4], 12);
      ctx.fillStyle = '#c8b87a'; ctx.strokeStyle = INK; ctx.lineWidth = 0.7;
      pts.forEach(([x, y], i) => { if (i % 2 || i === 0) return; const s = i % 4 ? -1 : 1; const t = poly([[x - 1.5, y], [x + 1.5, y], [x + 0.4, y + s * 4.6]]); ctx.fill(t); ctx.stroke(t); });
      inkStroke(ctx, rose, 2.2); ctx.fillStyle = '#a8243a'; ctx.fill(rose); dot(ctx, -6, 0, 1.4, '#5a1018');
      ctx.fillStyle = '#6a8a44'; ctx.beginPath(); ctx.ellipse(20, -9, 3.4, 1.6, -0.6, 0, TAU); ctx.fill();
    }
  },
  morningstar(ctx, ol, flash, F) {
    const handle = rr(-8, -2.6, 36, 5.2, 2.2);
    const collar = rr(25, -4.2, 5, 8.4, 1.4);
    const spikes = star(40, 0, 8, 15, 8, 0.2);
    const ball = ellipsePath(40, 0, 9, 9);
    paint(ctx, [[handle, '#4a3226'], [spikes, '#c8c0d0'], [collar, CANDLE], [ball, '#5a5266']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(ball); ctx.fillStyle = '#463e52'; ctx.beginPath(); ctx.arc(44, 4, 8, 0, TAU); ctx.fill(); ctx.restore();
      dot(ctx, 37, -3, 2, alpha(BONE, 0.6));
      glow(ctx, 40, 0, 12, GOLD, 0.25);
      for (const x of [-5, -1, 3, 7]) line(ctx, [[x, -2.6], [x + 2, 2.6]], '#2e2018', 0.9);
    }
  },
  prism(ctx, ol, flash, F) {
    const grip = rr(-6, -2.2, 11, 4.4, 2);
    const guard = poly([[4, -7], [8, -4], [8, 4], [4, 7], [6, 0]]);
    const blade = poly([[7, -4], [30, -6.5], [52, 0], [30, 6.5], [7, 4]]);
    paint(ctx, [[grip, '#3a2a4a'], [blade, '#e8f2ff'], [guard, '#9a7ad8']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(blade);
      const cols = ['#ff8a9a', '#ffd27a', '#9ff08a', '#8acfff', '#c39aff'];
      cols.forEach((c, i) => { ctx.fillStyle = alpha(c, 0.55); ctx.beginPath(); ctx.moveTo(7 + i * 9, -8); ctx.lineTo(16 + i * 9, -8); ctx.lineTo(12 + i * 9, 8); ctx.lineTo(3 + i * 9, 8); ctx.fill(); });
      ctx.restore();
      line(ctx, [[8, 0], [50, 0]], alpha('#ffffff', 0.9), 0.8);
      line(ctx, [[30, -6.5], [24, 0], [30, 6.5]], alpha(INK, 0.35), 0.7);
      glow(ctx, 30, 0, 14, '#e8f2ff', 0.3);
    }
  },
  frogjar(ctx, ol, flash, F) {
    const strap = taper(bez([-6, 0], [2, -6], [8, -8], [14, -6], 8), 1.6, 1.4);
    const jar = new Path2D(); jar.moveTo(14, -8); jar.quadraticCurveTo(10, 0, 14, 12); jar.quadraticCurveTo(24, 17, 34, 12); jar.quadraticCurveTo(38, 0, 34, -8); jar.closePath();
    const neck = rr(16, -11, 16, 4, 1.4);
    const frog = new Path2D(); frog.ellipse(24, -14, 8, 5, 0, Math.PI, TAU); frog.closePath();
    const eyeL = ellipsePath(20, -18, 2.6, 2.6), eyeR = ellipsePath(28, -18, 2.6, 2.6);
    paint(ctx, [[strap, '#6a4a2a'], [jar, '#9a6a3a'], [neck, '#7a5230'], [frog, '#5aa84a'], [eyeL, '#5aa84a'], [eyeR, '#5aa84a']], ol, F);
    if (!flash) {
      dot(ctx, 20, -18, 1.3, INK); dot(ctx, 28, -18, 1.3, INK);
      ctx.save(); ctx.clip(jar); ctx.fillStyle = '#7a4e2a'; ctx.fillRect(24, -10, 14, 26); ctx.restore();
      line(ctx, [[18, 1], [22, -3], [24, 3], [28, -2], [30, 4]], STATIC, 1.4);
      glow(ctx, 24, 1, 10, STATIC, 0.35);
    }
  },
  tarpot(ctx, ol, flash, F) {
    const strap = taper(bez([-6, 0], [2, -5], [8, -7], [13, -5], 8), 1.6, 1.4);
    const pot = new Path2D(); pot.moveTo(14, -7); pot.quadraticCurveTo(8, 6, 18, 13); pot.quadraticCurveTo(26, 16, 34, 13); pot.quadraticCurveTo(42, 6, 36, -7); pot.closePath();
    const lip = ellipsePath(25, -7, 12, 3.4);
    const fuse = taper(bez([25, -9], [27, -14], [22, -17], [26, -21], 8), 1.6, 1);
    paint(ctx, [[strap, '#4a3a2a'], [pot, '#3a3238'], [lip, '#5a5058'], [fuse, '#a08458']], ol, F);
    if (!flash) {
      ctx.fillStyle = TAR; ctx.beginPath(); ctx.ellipse(25, -7, 9.6, 2.2, 0, 0, TAU); ctx.fill();
      for (const [x, l] of [[16, 6], [30, 9], [36, 4]]) { ctx.fillStyle = TAR; ctx.beginPath(); ctx.moveTo(x - 1.6, -6); ctx.lineTo(x + 1.6, -6); ctx.lineTo(x + 1, -6 + l); ctx.arc(x, -6 + l, 1.3, 0, Math.PI); ctx.closePath(); ctx.fill(); }
      dot(ctx, 26, -21, 1.6, '#ffcf6a'); glow(ctx, 26, -21, 5, '#ff8a3a', 0.6);
      dot(ctx, 20, -3, 1.4, alpha('#ffffff', 0.35));
    }
  },
  antnest(ctx, ol, flash, F) {
    const strap = taper(bez([-6, 0], [2, -5], [8, -7], [13, -5], 8), 1.6, 1.4);
    const nest = new Path2D();
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, r = 12 + Math.sin(i * 2.3) * 1.8; const x = 26 + Math.cos(a) * r, y = 2 + Math.sin(a) * r * 0.92; if (i) nest.lineTo(x, y); else nest.moveTo(x, y); }
    nest.closePath();
    paint(ctx, [[strap, '#4a3a2a'], [nest, '#8a6a42']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(nest); ctx.fillStyle = '#6a4e30'; ctx.beginPath(); ctx.arc(31, 8, 11, 0, TAU); ctx.fill(); ctx.restore();
      for (const [x, y] of [[22, -2], [30, 0], [25, 7], [32, -6]]) { dot(ctx, x, y, 2, INK); }
      for (const [x, y, a] of [[18, -10, 0.4], [36, 10, 2.4], [38, -4, -1]]) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        for (const dx of [-2, 0, 2]) dot(ctx, dx, 0, dx ? 1.1 : 0.9, '#2a1a14');
        line(ctx, [[-1, -2], [1, 2]], '#2a1a14', 0.5); line(ctx, [[1, -2], [-1, 2]], '#2a1a14', 0.5);
        ctx.restore();
      }
    }
  },
};
export const ABYSS_FIT = {
  bonesaw: [0.95, -20, 0], gaff: [0.8, -22, -6], thurible: [1.0, -20, -4], starsling: [1.25, -14, 0], wardrum: [1.0, -18, 0],
  trident: [0.74, -24, 0], scorpion: [1.1, -16, 10], sunglaive: [0.92, -20, 0], tombdoor: [1.05, -18, 0], moonchain: [1.0, -18, 0],
  nightmaul: [0.98, -18, 0], hexlantern: [1.0, -14, -14], bonebow: [1.0, -10, 0], twinmoon: [1.2, -14, 0], graveanchor: [1.05, -18, 0],
  estoc: [0.72, -24, 0], widow: [1.25, -14, -4], briar: [0.82, -24, 0], morningstar: [0.95, -18, 0], prism: [0.9, -20, 0],
  frogjar: [1.15, -18, 4], tarpot: [1.15, -18, 4], antnest: [1.15, -18, 0],
};

// ---------------------------------------------------------------- spell tarots

const ink = (ctx, p, fill, w = 3) => { inkStroke(ctx, p, w); ctx.fillStyle = fill; ctx.fill(p); };
const sparkle = (ctx, pts, c = BONE) => { for (const [x, y, r = 1.3] of pts) dot(ctx, x, y, r, c); };

export const ABYSS_SPELL_ICONS = {
  sunbeam(ctx, color) {
    // A noon sun pours a slanted beam down onto a planted pair of feet.
    const beam = poly([[-6, -14], [6, -14], [26, 26], [6, 26]]);
    const g = ctx.createLinearGradient(0, -14, 14, 26); g.addColorStop(0, alpha(SUN, 0.85)); g.addColorStop(1, alpha(SUN, 0.1));
    ctx.fillStyle = g; ctx.fill(beam);
    ink(ctx, star(0, -16, 9, 15, 12, 0), '#e8a838');
    ink(ctx, ellipsePath(0, -16, 9, 9), SUN, 2.4);
    dot(ctx, -2, -18, 2.6, '#fff8dc');
    for (const x of [-14, -6]) ink(ctx, ellipsePath(x, 22, 4, 2.6), '#5a3f2c', 2);
    sparkle(ctx, [[-22, -22], [22, -10], [-20, 6]]);
  },
  rootburst(ctx, color) {
    // A crack running across the ground, and a root bursting up through it.
    ctx.strokeStyle = INK; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-28, 20); ctx.lineTo(-16, 16); ctx.lineTo(-10, 20); ctx.lineTo(0, 14); ctx.lineTo(8, 18); ctx.stroke();
    ctx.strokeStyle = alpha(color, 0.8); ctx.lineWidth = 1.2; ctx.stroke();
    const root = taper(bez([10, 22], [6, 6], [18, -4], [10, -24], 14), 7, 1.4);
    ink(ctx, root, '#7a5a34');
    for (const [a, b, c2, d] of [[[12, 4], [20, 0], [24, -6], [26, -12]], [[9, -6], [2, -10], [-2, -16], [-4, -22]]]) ink(ctx, taper(bez(a, b, c2, d, 8), 3, 0.8), '#7a5a34', 2.4);
    for (const [x, y] of [[-6, 22], [16, 24], [20, 18]]) ink(ctx, ellipsePath(x, y, 3, 2), '#6a6374', 2);
    glow(ctx, 10, 20, 14, color, 0.4);
  },
  bastion(ctx, color) {
    // A little square fort of stone seen from above, its walls leaning out.
    const walls = [poly([[-18, -20], [18, -20], [14, -12], [-14, -12]]), poly([[18, -20], [18, 20], [12, 16], [12, -16]]), poly([[18, 20], [-18, 20], [-14, 12], [14, 12]]), poly([[-18, 20], [-18, -20], [-12, -16], [-12, 16]])];
    walls.forEach((w, i) => ink(ctx, w, i % 2 ? '#7a7484' : '#8a8494', 2.6));
    for (const [x, y, a] of [[0, -26, -Math.PI / 2], [26, 0, 0], [0, 26, Math.PI / 2], [-26, 0, Math.PI]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      line(ctx, [[-4, -3], [2, 0], [-4, 3]], alpha(color, 0.9), 1.6);
      ctx.restore();
    }
    dot(ctx, 0, 0, 4, alpha(color, 0.6)); glow(ctx, 0, 0, 12, color, 0.4);
  },
  comet(ctx, color) {
    // A comet circling its caster twice before it flies off.
    ctx.strokeStyle = alpha(color, 0.6); ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.ellipse(-4, 4, 18, 18, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ink(ctx, ellipsePath(-4, 4, 6, 6), '#3a2a4a', 2.4);
    const tail = taper(bez([-22, 4], [-20, -14], [-6, -20], [16, -16], 12), 0.6, 7);
    ctx.fillStyle = alpha(color, 0.55); ctx.fill(tail);
    ink(ctx, ellipsePath(18, -16, 6.4, 6.4), '#ffe8a0', 2.6);
    glow(ctx, 18, -16, 14, color, 0.6);
    line(ctx, [[22, -20], [30, -28]], alpha(BONE, 0.8), 1.4);
    sparkle(ctx, [[-24, -22], [24, 18], [6, 26]]);
  },
  swarm(ctx, color) {
    // A cloud of moths following an outstretched hand.
    ctx.fillStyle = alpha(color, 0.16); ctx.beginPath(); ctx.ellipse(4, -6, 22, 16, 0, 0, TAU); ctx.fill();
    for (const [x, y, s] of [[-8, -14, 1], [6, -18, 0.8], [14, -6, 1.1], [-2, -2, 0.9], [18, -20, 0.7], [-14, -2, 0.75], [8, 4, 0.8]]) {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      for (const d of [-1, 1]) { const w = new Path2D(); w.ellipse(d * 3.4, 0, 3.8, 2.8, d * 0.5, 0, TAU); inkStroke(ctx, w, 1.6); ctx.fillStyle = '#cfc4b0'; ctx.fill(w); }
      dot(ctx, 0, 0, 1.4, INK);
      ctx.restore();
    }
    ink(ctx, taper(bez([-26, 26], [-18, 18], [-12, 14], [-6, 12], 8), 5, 3), '#d9c9a8', 2.4);
  },
  chainsnare(ctx, color) {
    // A chain lying across the ground, staked to an iron post.
    ink(ctx, rr(-26, -24, 6, 30, 1.6), '#5a5464', 2.6);
    ink(ctx, ellipsePath(-23, -24, 5, 2.4), '#7a7484', 2.2);
    for (let i = 0; i < 8; i++) {
      const x = -18 + i * 6, y = 6 + Math.sin(i * 0.8) * 2;
      const l = ellipsePath(x, y, 3.6, 2.2, i % 2 ? 0 : 0.3);
      inkStroke(ctx, l, 2); ctx.strokeStyle = '#a8a0b4'; ctx.lineWidth = 1.6; ctx.stroke(l);
    }
    ctx.strokeStyle = alpha(BLOOD, 0.8); ctx.lineWidth = 1.4; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(26, -20); ctx.lineTo(26, 24); ctx.stroke(); ctx.setLineDash([]);
    line(ctx, [[18, -12], [26, -6], [18, 0]], alpha(color, 0.9), 1.6);
  },
  sanctuary(ctx, color) {
    // A bell hung inside a ring of hush; the toll is held back.
    ctx.strokeStyle = alpha(color, 0.7); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 2, 24, 0, TAU); ctx.stroke();
    ctx.strokeStyle = alpha(color, 0.35); ctx.lineWidth = 6; ctx.stroke();
    const bell = new Path2D(); bell.moveTo(-10, 10); bell.quadraticCurveTo(-10, -14, 0, -14); bell.quadraticCurveTo(10, -14, 10, 10); bell.quadraticCurveTo(0, 13, -10, 10); bell.closePath();
    ink(ctx, bell, '#c08a2b');
    ink(ctx, ellipsePath(0, 12, 3, 3), '#8a6a3a', 2);
    line(ctx, [[-4, -6], [-5, 4]], alpha('#ffe6a0', 0.9), 1.4);
    for (const x of [-18, 18]) line(ctx, [[x, -2], [x * 0.85, 2], [x, 6]], alpha(BONE, 0.7), 1.2);
  },
  glacier(ctx, color) {
    // A strip of glare ice with a skater's long slide marks.
    const sheet = poly([[-28, 10], [20, -22], [28, -12], [-20, 22]]);
    const g = ctx.createLinearGradient(-20, 20, 20, -20); g.addColorStop(0, '#dff4ff'); g.addColorStop(1, '#8ecbe8');
    inkStroke(ctx, sheet, 3); ctx.fillStyle = g; ctx.fill(sheet);
    ctx.strokeStyle = alpha('#ffffff', 0.9); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-18, 12); ctx.quadraticCurveTo(0, 4, 16, -12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-14, 16); ctx.quadraticCurveTo(4, 8, 20, -8); ctx.stroke();
    for (const [x, y] of [[-6, -6], [10, 6]]) ink(ctx, star(x, y, 1.6, 4.6, 4, 0), '#ffffff', 1.4);
  },
  shadowswap(ctx, color) {
    // You and your shadow, and the turn that trades you.
    const fig = (x, c) => { const p = new Path2D(); p.ellipse(x, -10, 6, 6, 0, 0, TAU); p.moveTo(x - 8, 14); p.quadraticCurveTo(x - 8, -4, x, -4); p.quadraticCurveTo(x + 8, -4, x + 8, 14); p.closePath(); ink(ctx, p, c, 2.6); };
    fig(-14, BONE); fig(14, '#1a1222');
    dot(ctx, 16, -11, 1.4, color); dot(ctx, 12, -11, 1.4, color);
    ctx.strokeStyle = alpha(color, 0.9); ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(0, -2, 22, -2.6, -0.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -2, 22, 0.5, 2.6); ctx.stroke();
    line(ctx, [[16, -16], [19, -12], [14, -12]], alpha(color, 0.9), 1.8);
    line(ctx, [[-16, 12], [-19, 8], [-14, 8]], alpha(color, 0.9), 1.8);
  },
  idol(ctx, color) {
    // A squat grinning idol with a single staring eye.
    const body = new Path2D(); body.moveTo(-14, 24); body.lineTo(-16, -8); body.quadraticCurveTo(-14, -26, 0, -26); body.quadraticCurveTo(14, -26, 16, -8); body.lineTo(14, 24); body.closePath();
    ink(ctx, body, '#7a7484');
    ctx.save(); ctx.clip(body); ctx.fillStyle = '#5a5464'; ctx.fillRect(4, -28, 14, 54); ctx.restore();
    ink(ctx, ellipsePath(0, -10, 7, 5.4), '#efe4ff', 2.2);
    dot(ctx, 1, -10, 3, INK); dot(ctx, 0, -11, 1, '#ffffff');
    glow(ctx, 0, -10, 14, color, 0.45);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-9, 6); ctx.quadraticCurveTo(0, 14, 9, 6); ctx.stroke();
    for (let x = -6; x <= 6; x += 3) line(ctx, [[x, 7 + Math.abs(x) * -0.2], [x, 10]], INK, 1);
    for (const [x, y] of [[-22, -16], [22, -18]]) line(ctx, [[x, y], [x * 0.7, y + 4]], alpha(color, 0.9), 1.4);
  },
  silence(ctx, color) {
    // A dome of dead air over a sealed mouth.
    const dome = new Path2D(); dome.moveTo(-26, 18); dome.quadraticCurveTo(-26, -24, 0, -24); dome.quadraticCurveTo(26, -24, 26, 18); dome.closePath();
    ctx.fillStyle = alpha(color, 0.14); ctx.fill(dome);
    ctx.strokeStyle = alpha(color, 0.8); ctx.lineWidth = 2; ctx.stroke(dome);
    line(ctx, [[-28, 18], [28, 18]], INK, 2.4);
    const lips = new Path2D(); lips.moveTo(-12, 0); lips.quadraticCurveTo(0, -8, 12, 0); lips.quadraticCurveTo(0, 8, -12, 0); lips.closePath();
    ink(ctx, lips, '#a8243a', 2.6);
    for (const x of [-7, -2, 3, 8]) line(ctx, [[x, -4], [x + 1, 4]], BONE, 1.4);
    for (const [x, y] of [[-14, -14], [14, -14]]) { line(ctx, [[x - 3, y - 3], [x + 3, y + 3]], alpha(BONE, 0.7), 1.2); line(ctx, [[x + 3, y - 3], [x - 3, y + 3]], alpha(BONE, 0.7), 1.2); }
  },
  blackhole(ctx, color) {
    // A swirling hole eating three arrows.
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
    g.addColorStop(0, '#000000'); g.addColorStop(0.45, '#1a0f2e'); g.addColorStop(1, alpha('#7b4fb8', 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();
    ctx.strokeStyle = alpha(color, 0.75); ctx.lineWidth = 1.6;
    for (let arm = 0; arm < 3; arm++) { ctx.beginPath(); for (let i = 0; i <= 16; i++) { const a = arm * TAU / 3 + i * 0.3, r = 22 - i * 1.2; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
    for (const [a, d] of [[-2.4, 16], [0.4, 12], [2.2, 20]]) {
      ctx.save(); ctx.rotate(a); ctx.translate(d, 0);
      line(ctx, [[0, 0], [12, 0]], '#8a6a4a', 1.6); line(ctx, [[0, 0], [4, -2.4]], BONE, 1.2); line(ctx, [[0, 0], [4, 2.4]], BONE, 1.2);
      ctx.restore();
    }
    dot(ctx, 0, 0, 5, INK);
  },
  timeloop(ctx, color) {
    // An hourglass ringed by a looping arrow, and a ghost walking it again.
    ctx.strokeStyle = alpha(color, 0.85); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 0, 24, -Math.PI * 0.35, Math.PI * 1.45); ctx.stroke();
    line(ctx, [[18, -20], [14, -14], [21, -12]], alpha(color, 0.85), 2.2);
    const g = poly([[-9, -16], [9, -16], [0, 0], [9, 16], [-9, 16], [0, 0]]);
    ink(ctx, g, alpha(BONE, 0.85), 2.6);
    ctx.fillStyle = CANDLE; ctx.beginPath(); ctx.moveTo(-5, 12); ctx.lineTo(5, 12); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
    for (const y of [-16, 16]) ink(ctx, rr(-12, y - 2, 24, 4, 1.4), '#5a3f2c', 2);
    ctx.globalAlpha = 0.45; ink(ctx, ellipsePath(-24, 20, 5, 7), color, 1.6); ctx.globalAlpha = 1;
  },
  starburst(ctx, color) {
    // Three stars pinned in a triangle, their lines locked.
    const P = [[0, -22], [20, 14], [-20, 14]];
    ctx.fillStyle = alpha(color, 0.14); ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = alpha(color, 0.9); ctx.lineWidth = 1.6; ctx.stroke();
    for (const [x, y] of P) { glow(ctx, x, y, 10, color, 0.5); ink(ctx, star(x, y, 2.4, 7, 4, 0), '#fff4d0', 2); }
    sparkle(ctx, [[-24, -20], [24, -14], [0, 26]]);
  },
  bloodtie(ctx, color) {
    // Two hearts on a scale beam, tied by one red thread.
    line(ctx, [[-22, -6], [22, 6]], INK, 2.6); line(ctx, [[-22, -6], [22, 6]], '#8a6a4a', 1.4);
    ink(ctx, poly([[0, 0], [-5, 18], [5, 18]]), '#5a3f2c', 2.2);
    const heart = (x, y, s, c) => { const p = new Path2D(); p.moveTo(x, y + 5 * s); p.bezierCurveTo(x - 9 * s, y - 2 * s, x - 5 * s, y - 9 * s, x, y - 4 * s); p.bezierCurveTo(x + 5 * s, y - 9 * s, x + 9 * s, y - 2 * s, x, y + 5 * s); p.closePath(); ink(ctx, p, c, 2.2); };
    heart(-20, -14, 1, '#7a1a2a'); heart(20, 0, 1.2, BLOOD);
    ctx.strokeStyle = BLOOD; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-18, -12); ctx.bezierCurveTo(-6, -28, 10, -20, 18, -2); ctx.stroke();
    for (const u of [0.3, 0.6]) dot(ctx, -18 + 36 * u, -22 + 14 * u, 1.6, '#ff7a8a');
  },
  bramble(ctx, color) {
    // Footprints leaving a hedge of thorns behind them.
    for (const [x, y] of [[14, -18], [20, -8], [12, 0]]) ink(ctx, ellipsePath(x, y, 3, 4.4, 0.3), '#5a3f2c', 1.8);
    const vine = taper(bez([-26, 22], [-16, 8], [-6, 16], [4, 4], 14), 5, 2);
    ink(ctx, vine, '#4a6a34');
    const pts = bez([-26, 22], [-16, 8], [-6, 16], [4, 4], 10);
    ctx.fillStyle = '#c8b87a'; ctx.strokeStyle = INK; ctx.lineWidth = 0.8;
    pts.forEach(([x, y], i) => { if (!i) return; const s = i % 2 ? -1 : 1; const t = poly([[x - 2, y], [x + 2, y], [x + s, y + s * 6]]); ctx.fill(t); ctx.stroke(t); });
    for (const [x, y] of [[-20, 12], [-8, 12]]) ink(ctx, ellipsePath(x, y, 3.4, 1.8, -0.5), '#6a8a44', 1.6);
  },
  oath(ctx, color) {
    // A black seal on a scroll, with five unbroken ticks.
    const scroll = new Path2D(); scroll.moveTo(-20, -18); scroll.lineTo(20, -18); scroll.quadraticCurveTo(16, 0, 20, 20); scroll.lineTo(-20, 20); scroll.quadraticCurveTo(-16, 0, -20, -18); scroll.closePath();
    ink(ctx, scroll, '#e8dcc0');
    for (let i = 0; i < 5; i++) line(ctx, [[-12 + i * 5, -10], [-10 + i * 5, -2]], i < 3 ? INK : alpha(INK, 0.35), 1.6);
    ink(ctx, star(4, 10, 6, 8.6, 9, 0), '#1a1020', 2.2);
    ink(ctx, ellipsePath(4, 10, 5, 5), '#2a1a30', 1.4);
    line(ctx, [[2, 8], [6, 12]], color, 1.4); line(ctx, [[6, 8], [2, 12]], color, 1.4);
    glow(ctx, 4, 10, 12, BLOOD, 0.35);
  },
  phase(ctx, color) {
    // A figure half gone, slipping through a wall, its path a dashed tear.
    ink(ctx, rr(-4, -26, 8, 52, 1.4), '#7a7484', 2.4);
    for (let y = -22; y < 26; y += 8) line(ctx, [[-4, y], [4, y]], alpha(INK, 0.5), 0.8);
    ctx.save(); ctx.globalAlpha = 0.55;
    const fig = new Path2D(); fig.ellipse(10, -8, 6, 6, 0, 0, TAU); fig.moveTo(2, 16); fig.quadraticCurveTo(2, -2, 10, -2); fig.quadraticCurveTo(18, -2, 18, 16); fig.closePath();
    ink(ctx, fig, color, 2.2); ctx.restore();
    ctx.strokeStyle = alpha(color, 0.9); ctx.lineWidth = 1.8; ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(-28, 20); ctx.quadraticCurveTo(-14, 6, 0, 8); ctx.quadraticCurveTo(14, 10, 26, -4); ctx.stroke(); ctx.setLineDash([]);
  },
  starfall(ctx, color) {
    // A marching line of stars, each falling onto its own red mark.
    for (let i = 0; i < 4; i++) {
      const x = -22 + i * 14, y = 20 - i * 4;
      ctx.strokeStyle = alpha(BLOOD, 0.8); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(x, y, 6, 2.4, 0, 0, TAU); ctx.stroke();
      const sy = y - 14 - i * 4;
      ctx.fillStyle = alpha(color, 0.4); ctx.fill(taper(bez([x - 8, sy - 14], [x - 5, sy - 8], [x - 2, sy - 4], [x, sy], 6), 0.5, 3));
      ink(ctx, star(x, sy, 2, 5, 5), '#fff0b0', 1.8);
    }
  },
  tempest(ctx, color) {
    // A funnel of wind with a small body caught spinning inside.
    for (let i = 0; i < 6; i++) {
      const y = -22 + i * 8, w = 24 - i * 3.6;
      ctx.strokeStyle = alpha(i % 2 ? color : '#d8e8f0', 0.85); ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(i * 1.6, y, w, 3.4, 0, 0.3, Math.PI * 1.85); ctx.stroke();
    }
    ink(ctx, ellipsePath(14, -12, 4, 4), BONE, 2);
    line(ctx, [[20, -18], [26, -24]], alpha('#d8e8f0', 0.8), 1.4);
    for (const [x, y] of [[-24, 10], [22, 18]]) line(ctx, [[x, y], [x + 6, y - 2]], alpha(color, 0.7), 1.4);
  },
};

// ---------------------------------------------------------------- cloaks

// Hems run from (-18, -19) on the left around the bottom to (18, -19) on the right.
const zig = (p, pts) => { for (const [x, y] of pts) p.lineTo(x, y); };
const qs = (p, list) => { for (const [cx, cy, x, y] of list) p.quadraticCurveTo(cx, cy, x, y); };
export const ABYSS_HEMS = {
  aurora(p) { p.quadraticCurveTo(-22, -10, -22, -4); qs(p, [[-16, -10, -11, -2], [-6, 5, 0, -2], [6, -9, 11, -1], [16, 5, 22, -4]]); p.quadraticCurveTo(22, -10, 18, -19); },
  lich(p) { p.lineTo(-21, -5); zig(p, [[-19, 4], [-16, -3], [-14, 6], [-10, -4], [-7, 7], [-3, -3], [0, 8], [3, -3], [7, 6], [10, -4], [13, 5], [16, -3], [19, 4], [21, -5]]); p.lineTo(18, -19); },
  bloodmoon(p) { p.quadraticCurveTo(-21, -11, -21, -4); for (let i = 0; i < 6; i++) { const x0 = -21 + i * 7; p.arc(x0 + 3.5, -4, 3.5, Math.PI, 0, true); } p.quadraticCurveTo(21, -11, 18, -19); },
  tempestc(p) { p.lineTo(-21, -6); zig(p, [[-15, -1], [-17, -4], [-9, 2], [-11, -2], [-2, 4], [-4, 0], [5, 3], [3, -1], [12, 2], [10, -2], [21, -6]]); p.lineTo(18, -19); },
  crypt(p) { p.lineTo(-19, -3); zig(p, [[-13, -3], [-13, 1], [-7, 1], [-7, -2], [-1, -2], [-1, 2], [5, 2], [5, -2], [11, -2], [11, 1], [19, 1], [19, -3]]); p.lineTo(18, -19); },
  sphinx(p) { p.lineTo(-20, -3); for (let i = 0; i <= 10; i++) p.lineTo(-20 + i * 4, i % 2 ? 1 : -3); p.lineTo(18, -19); },
  tortoise(p) { p.bezierCurveTo(-24, -10, -20, 2, -10, 1); p.lineTo(-6, -2); p.lineTo(6, -2); p.lineTo(10, 1); p.bezierCurveTo(20, 2, 24, -10, 18, -19); },
  seraph(p) { p.quadraticCurveTo(-22, -11, -24, -6); qs(p, [[-20, 2, -16, -4], [-12, 4, -8, -3], [-4, 5, 0, -2], [4, 5, 8, -3], [12, 4, 16, -4], [20, 2, 24, -6]]); p.quadraticCurveTo(22, -11, 18, -19); },
  shard(p) { p.lineTo(-21, -8); zig(p, [[-17, 1], [-14, -5], [-9, 4], [-5, -6], [-1, 2], [3, -7], [7, 3], [11, -4], [15, 5], [21, -7]]); p.lineTo(18, -19); },
  magnet(p) { p.lineTo(-20, -4); p.quadraticCurveTo(-20, 3, -12, 3); p.lineTo(-8, 3); p.lineTo(-8, -2); p.lineTo(8, -2); p.lineTo(8, 3); p.lineTo(12, 3); p.quadraticCurveTo(20, 3, 20, -4); p.lineTo(18, -19); },
  wraith(p) { p.quadraticCurveTo(-23, -4, -24, 6); p.quadraticCurveTo(-18, -2, -14, 8); p.quadraticCurveTo(-8, -3, -4, 10); p.quadraticCurveTo(0, -2, 4, 10); p.quadraticCurveTo(8, -3, 14, 8); p.quadraticCurveTo(18, -2, 24, 6); p.quadraticCurveTo(23, -4, 18, -19); },
  gilded(p) { p.quadraticCurveTo(-21, -11, -21, -4); for (let i = 0; i < 7; i++) { const x0 = -21 + i * 6; p.arc(x0 + 3, -3.4, 3, Math.PI, 0, true); } p.quadraticCurveTo(21, -11, 18, -19); },
  ironbark(p) { p.quadraticCurveTo(-21, -10, -22, -3); qs(p, [[-18, 4, -15, -1], [-13, 5, -9, 3], [-6, -2, -2, 2], [1, 6, 4, 2], [8, -1, 11, 4], [15, 6, 17, 0], [20, 3, 22, -3]]); p.quadraticCurveTo(21, -10, 18, -19); },
  beacon(p) { p.lineTo(-19, -4); zig(p, [[-12, -4], [-8, 4], [-4, -4], [4, -4], [8, 4], [12, -4], [19, -4]]); p.lineTo(18, -19); },
  saint(p) { p.quadraticCurveTo(-22, -12, -22, -5); p.quadraticCurveTo(0, 4, 22, -5); p.quadraticCurveTo(22, -12, 18, -19); },
  rimeglass(p) { p.lineTo(-20, -6); zig(p, [[-18, 3], [-16, -4], [-14, 6], [-12, -4], [-9, 2], [-6, -5], [-3, 8], [0, -4], [3, 4], [6, -5], [9, 7], [12, -4], [15, 3], [18, -5], [20, -6]]); p.lineTo(18, -19); },
  echoveil(p) { p.quadraticCurveTo(-21, -11, -21, -5); for (let i = 1; i <= 6; i++) { const x = -21 + i * 7; p.quadraticCurveTo(x - 3.5, i % 2 ? 2 : -6, x, -3); } p.quadraticCurveTo(21, -11, 18, -19); },
  warlord(p) { p.lineTo(-20, -4); zig(p, [[-16, 3], [-12, -4], [-8, 3], [-4, -4], [0, 6], [4, -4], [8, 3], [12, -4], [16, 3], [20, -4]]); p.lineTo(18, -19); },
  nocturne(p) { p.lineTo(-22, -6); qs(p, [[-18, -2, -16, 3], [-14, -3, -10, 0], [-7, -4, -5, 4], [-2, -2, 0, 0], [2, -2, 5, 4], [7, -4, 10, 0], [14, -3, 16, 3], [18, -2, 22, -6]]); p.lineTo(18, -19); },
  eclipse(p) { p.quadraticCurveTo(-23, -10, -21, -3); p.quadraticCurveTo(-10, 2, 0, -3); p.quadraticCurveTo(10, 2, 21, -3); p.quadraticCurveTo(23, -10, 18, -19); },
};

// Sigils sewn on the robe's front, centered near (0, -12), about 18 units tall.
export const ABYSS_SIGILS = {
  aurora(ctx, pal, t) {
    ['#8fe3c4', '#9ac8ff', '#d8a8ff'].forEach((c, i) => {
      ctx.strokeStyle = c; ctx.lineWidth = 1.3;
      ctx.beginPath(); for (let k = 0; k <= 10; k++) { const x = -7 + k * 1.4, y = -16 + i * 3 + Math.sin(k * 0.8 + t * 3 + i) * 1.4; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke();
    });
    glow(ctx, 0, -12, 10, '#8fe3c4', 0.25);
  },
  lich(ctx, pal, t) {
    const s = new Path2D(); s.moveTo(-5, -12); s.quadraticCurveTo(-5, -19, 0, -19); s.quadraticCurveTo(5, -19, 5, -12); s.lineTo(3, -9); s.lineTo(3, -6); s.lineTo(-3, -6); s.lineTo(-3, -9); s.closePath();
    ctx.fillStyle = BONE; ctx.fill(s); ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke(s);
    for (const x of [-2.2, 2.2]) { dot(ctx, x, -13, 1.4, INK); dot(ctx, x, -13, 0.6, '#7ad8ff'); }
    glow(ctx, 0, -20, 6 + Math.sin(t * 5), '#7ad8ff', 0.5);
  },
  bloodmoon(ctx, pal, t) {
    const g = ctx.createRadialGradient(-1.5, -13.5, 1, 0, -12, 6.5); g.addColorStop(0, '#ff8a7a'); g.addColorStop(1, '#8c1a24');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -12, 6.5, 0, TAU); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
    dot(ctx, 2, -10, 1.2, alpha('#5a0a14', 0.7)); dot(ctx, -2, -14, 0.8, alpha('#5a0a14', 0.7));
    glow(ctx, 0, -12, 11, BLOOD, 0.25 + 0.1 * Math.sin(t * 2));
  },
  tempestc(ctx, pal, t) {
    const b = poly([[1, -20], [-4, -11], [0, -11], [-2, -4], [5, -14], [1, -14], [3, -20]]);
    ctx.fillStyle = STATIC; ctx.fill(b); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(b);
    if (Math.sin(t * 13) > 0.6) glow(ctx, 0, -12, 10, STATIC, 0.5);
  },
  crypt(ctx) {
    const g = new Path2D(); g.moveTo(-5, -5); g.lineTo(-5, -15); g.quadraticCurveTo(-5, -20, 0, -20); g.quadraticCurveTo(5, -20, 5, -15); g.lineTo(5, -5); g.closePath();
    ctx.fillStyle = '#8a8494'; ctx.fill(g); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(g);
    line(ctx, [[0, -17], [0, -9]], INK, 1); line(ctx, [[-2.6, -14.5], [2.6, -14.5]], INK, 1);
    ctx.fillStyle = alpha('#5a7a4a', 0.8); ctx.beginPath(); ctx.ellipse(-3, -5.5, 3, 1.2, 0, 0, TAU); ctx.fill();
  },
  sphinx(ctx, pal, t) {
    const e = new Path2D(); e.moveTo(-7, -12); e.quadraticCurveTo(0, -18, 7, -12); e.quadraticCurveTo(0, -6, -7, -12); e.closePath();
    ctx.fillStyle = BONE; ctx.fill(e); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(e);
    dot(ctx, 0, -12, 2.6, '#2a6a8c'); dot(ctx, 0, -12, 1.2, INK);
    line(ctx, [[-2, -7], [-3, -3], [1, -4]], INK, 0.9);
    ctx.strokeStyle = alpha(CANDLE, 0.85); ctx.lineWidth = 0.8;
    for (let i = 0; i < 5; i++) { const a = -Math.PI * 0.8 + i * 0.4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 8, -12 + Math.sin(a) * 8); ctx.lineTo(Math.cos(a) * 10.5, -12 + Math.sin(a) * 10.5); ctx.stroke(); }
  },
  tortoise(ctx) {
    ctx.strokeStyle = alpha(BONE, 0.85); ctx.lineWidth = 1;
    const hex = (cx, cy, r) => { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); ctx.stroke(); };
    hex(0, -12, 4); hex(-6.5, -15.5, 3); hex(6.5, -15.5, 3); hex(-6.5, -8.5, 3); hex(6.5, -8.5, 3);
  },
  seraph(ctx, pal, t) {
    const f = new Path2D(); f.moveTo(0, -20); f.quadraticCurveTo(7, -14, 1.5, -5); f.lineTo(0, -4); f.lineTo(-1.5, -5); f.quadraticCurveTo(-7, -14, 0, -20); f.closePath();
    ctx.fillStyle = GOLD; ctx.fill(f); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(f);
    line(ctx, [[0, -19], [0, -4]], alpha('#fff4c0', 0.9), 0.7);
    glow(ctx, 0, -12, 10, GOLD, 0.2 + 0.1 * Math.sin(t * 3));
  },
  shard(ctx, pal, t) {
    for (const [pts, c] of [[[[-6, -18], [-1, -14], [-4, -6]], '#d8ecff'], [[[1, -19], [6, -12], [2, -10]], '#b8d4f0'], [[[0, -9], [5, -7], [1, -4]], '#e8f4ff']]) {
      const p = poly(pts); ctx.fillStyle = c; ctx.fill(p); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(p);
    }
    glow(ctx, 0, -12, 8, '#e8f4ff', 0.15 + 0.1 * Math.sin(t * 5));
  },
  magnet(ctx) {
    ctx.lineCap = 'butt';
    ctx.strokeStyle = INK; ctx.lineWidth = 5.4; ctx.beginPath(); ctx.arc(0, -13, 5, Math.PI, 0); ctx.lineTo(5, -6); ctx.moveTo(-5, -13); ctx.lineTo(-5, -6); ctx.stroke();
    ctx.strokeStyle = '#c4263d'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.arc(0, -13, 5, Math.PI, 0); ctx.stroke();
    line(ctx, [[-5, -13], [-5, -9]], '#c4263d', 3.4); line(ctx, [[5, -13], [5, -9]], '#c4263d', 3.4);
    line(ctx, [[-5, -9], [-5, -6]], '#d8dce8', 3.4); line(ctx, [[5, -9], [5, -6]], '#3d5c8c', 3.4);
    ctx.lineCap = 'round';
  },
  wraith(ctx, pal, t) {
    const w = new Path2D(); w.moveTo(-5, -6); w.lineTo(-5, -14); w.quadraticCurveTo(-5, -20, 0, -20); w.quadraticCurveTo(5, -20, 5, -14); w.lineTo(5, -6); w.lineTo(3, -8); w.lineTo(1, -5); w.lineTo(-1, -8); w.lineTo(-3, -5); w.closePath();
    ctx.fillStyle = alpha('#d8e0f0', 0.75 + 0.2 * Math.sin(t * 2)); ctx.fill(w); ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke(w);
    dot(ctx, -2, -14, 1.2, INK); dot(ctx, 2, -14, 1.2, INK);
    ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.ellipse(0, -10.5, 1.2, 1.8, 0, 0, TAU); ctx.stroke();
  },
  gilded(ctx, pal, t) {
    for (let i = 0; i < 4; i++) { const y = -6 - i * 2.8; ctx.fillStyle = GOLD; ctx.beginPath(); ctx.ellipse(i % 2 ? 0.6 : -0.6, y, 5.4, 1.9, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(); }
    dot(ctx, -1, -15.2, 0.8, '#fff4c0');
    glow(ctx, 0, -12, 9, GOLD, 0.2 + 0.12 * Math.max(0, Math.sin(t * 4)));
  },
  ironbark(ctx) {
    ctx.strokeStyle = alpha('#d8c7a6', 0.9);
    for (let i = 1; i <= 4; i++) { ctx.lineWidth = 0.9; ctx.beginPath(); ctx.ellipse(0.4 * i, -12, i * 1.7, i * 1.5, 0.2, 0, TAU); ctx.stroke(); }
    line(ctx, [[0, -12], [3, -18]], alpha(INK, 0.7), 0.9);
  },
  beacon(ctx, pal, t) {
    ink(ctx, rr(-1.6, -12, 3.2, 8, 1), '#5a3f2c', 1.6);
    const f = new Path2D(); f.moveTo(0, -20 - Math.sin(t * 9)); f.bezierCurveTo(4, -16, 3, -12, 0, -12); f.bezierCurveTo(-3, -12, -4, -16, 0, -20 - Math.sin(t * 9)); f.closePath();
    ctx.fillStyle = '#ff6a3a'; ctx.fill(f); dot(ctx, 0, -14, 1.2, '#fff1c9');
    glow(ctx, 0, -15, 10, '#ff6a3a', 0.4);
  },
  saint(ctx, pal, t) {
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, -17, 5, 1.8, 0, 0, TAU); ctx.stroke();
    line(ctx, [[0, -14], [0, -4]], BONE, 1.6); line(ctx, [[-3.6, -11], [3.6, -11]], BONE, 1.6);
    glow(ctx, 0, -14, 10, GOLD, 0.25 + 0.1 * Math.sin(t * 2));
  },
  rimeglass(ctx, pal, t) {
    ctx.strokeStyle = ICE; ctx.lineWidth = 1.1;
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const x = Math.cos(a) * 7, y = -12 + Math.sin(a) * 7; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(x, y); ctx.moveTo(x * 0.55 + Math.cos(a + 0.6) * 2, -12 + (y + 12) * 0.55 + Math.sin(a + 0.6) * 2); ctx.lineTo(x * 0.55, -12 + (y + 12) * 0.55); ctx.lineTo(x * 0.55 + Math.cos(a - 0.6) * 2, -12 + (y + 12) * 0.55 + Math.sin(a - 0.6) * 2); ctx.stroke(); }
    glow(ctx, 0, -12, 9, ICE, 0.25);
  },
  echoveil(ctx, pal, t) {
    dot(ctx, -5, -12, 1.8, BONE);
    for (let i = 1; i <= 3; i++) { ctx.strokeStyle = alpha(WISP, 1 - i * 0.22); ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(-5, -12, i * 3.4, -0.9, 0.9); ctx.stroke(); }
    const k = (t * 0.8) % 1; ctx.strokeStyle = alpha(WISP, 1 - k); ctx.beginPath(); ctx.arc(-5, -12, 3 + k * 10, -0.7, 0.7); ctx.stroke();
  },
  warlord(ctx) {
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(0, -12); ctx.rotate(s * 0.7);
      line(ctx, [[0, 8], [0, -8]], '#6a4a2a', 1.4);
      const b = new Path2D(); b.moveTo(0, -8); b.quadraticCurveTo(s * 6, -9, s * 6, -3); b.quadraticCurveTo(s * 3, -5, 0, -4); b.closePath();
      ctx.fillStyle = '#c8c0d0'; ctx.fill(b); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(b);
      ctx.restore();
    }
    dot(ctx, 0, -12, 1.4, BLOOD);
  },
  nocturne(ctx, pal, t) {
    const b = new Path2D(); b.moveTo(0, -11); b.quadraticCurveTo(-3, -15, -8, -14); b.quadraticCurveTo(-6, -12, -7, -9); b.quadraticCurveTo(-4, -11, -2, -8); b.lineTo(0, -10); b.lineTo(2, -8); b.quadraticCurveTo(4, -11, 7, -9); b.quadraticCurveTo(6, -12, 8, -14); b.quadraticCurveTo(3, -15, 0, -11); b.closePath();
    ctx.fillStyle = '#1a1220'; ctx.fill(b); ctx.strokeStyle = alpha('#c8b0ff', 0.7); ctx.lineWidth = 0.6; ctx.stroke(b);
    ctx.strokeStyle = alpha('#efe4ff', 0.9); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -17, 3, 0.6, Math.PI - 0.6, true); ctx.stroke();
    sparkle(ctx, [[-6, -19, 0.6], [6, -20, 0.6], [5, -6, 0.5]], alpha('#efe4ff', 0.6 + 0.4 * Math.sin(t * 3)));
  },
  eclipse(ctx, pal, t) {
    glow(ctx, 0, -12, 11, '#ffe8a0', 0.45);
    ctx.strokeStyle = '#ffe8a0'; ctx.lineWidth = 1;
    for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + t * 0.4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 6.5, -12 + Math.sin(a) * 6.5); ctx.lineTo(Math.cos(a) * 9, -12 + Math.sin(a) * 9); ctx.stroke(); }
    dot(ctx, 0, -12, 6, '#0c0612');
    ctx.strokeStyle = alpha('#ffe8a0', 0.9); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(0, -12, 6, 0, TAU); ctx.stroke();
  },
};

// Patterns on the robe cloth (clipped to the robe).
const stripes = (ctx, color, w, gap, ang) => { ctx.save(); ctx.rotate(ang); ctx.fillStyle = color; for (let x = -40; x < 40; x += gap) ctx.fillRect(x, -40, w, 80); ctx.restore(); };
export const ABYSS_MATERIALS = {
  aurora(ctx, pal, t) {
    ['#8fe3c4', '#9ac8ff', '#d8a8ff'].forEach((c, i) => {
      ctx.fillStyle = alpha(c, 0.22);
      ctx.beginPath(); ctx.moveTo(-26, -24 + i * 7);
      for (let x = -26; x <= 26; x += 4) ctx.lineTo(x, -22 + i * 7 + Math.sin(x * 0.2 + t * 2 + i) * 3);
      ctx.lineTo(26, -14 + i * 7); ctx.lineTo(-26, -14 + i * 7); ctx.closePath(); ctx.fill();
    });
  },
  tortoise(ctx, pal) {
    ctx.strokeStyle = alpha(mix(pal.cloakDeep, INK, 0.3), 0.6); ctx.lineWidth = 1.2;
    for (let r = 0; r < 4; r++) for (let c = -3; c <= 3; c++) {
      const cx = c * 9 + (r % 2) * 4.5, cy = -24 + r * 7;
      ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const x = cx + Math.cos(a) * 4.4, y = cy + Math.sin(a) * 3.8; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); ctx.stroke();
    }
  },
  ironbark(ctx) {
    ctx.strokeStyle = alpha('#3a2a1a', 0.45); ctx.lineWidth = 1.3;
    for (let x = -24; x <= 24; x += 5) { ctx.beginPath(); ctx.moveTo(x, -30); ctx.bezierCurveTo(x + 2, -22, x - 2, -12, x + 1, 0); ctx.stroke(); }
    ctx.fillStyle = alpha('#3a2a1a', 0.3);
    for (const [x, y] of [[-10, -18], [9, -10], [2, -24]]) { ctx.beginPath(); ctx.ellipse(x, y, 2.4, 1.6, 0, 0, TAU); ctx.fill(); }
  },
  rimeglass(ctx, pal, t) {
    ctx.fillStyle = alpha(ICE, 0.28); ctx.fillRect(-26, -30, 52, 32);
    ctx.strokeStyle = alpha('#ffffff', 0.55); ctx.lineWidth = 0.8;
    for (const [x, y] of [[-12, -20], [10, -8], [4, -24], [-14, -6]]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 4, y + 3); ctx.lineTo(x + 2, y + 7); ctx.moveTo(x + 4, y + 3); ctx.lineTo(x + 8, y + 2); ctx.stroke(); }
  },
  gilded(ctx) { stripes(ctx, alpha(GOLD, 0.18), 1.4, 6, 0.5); },
  warlord(ctx, pal) { stripes(ctx, alpha(pal.cloakDeep, 0.35), 4, 12, 0); },
  nocturne(ctx, pal, t) {
    const g = ctx.createLinearGradient(0, -30, 0, 2); g.addColorStop(0, alpha('#0c0612', 0.55)); g.addColorStop(1, alpha('#0c0612', 0)); ctx.fillStyle = g; ctx.fillRect(-26, -30, 52, 34);
    for (let i = 0; i < 10; i++) dot(ctx, ((i * 37) % 44) - 22, -((i * 23) % 26), 0.6, alpha('#efe4ff', 0.3 + 0.5 * Math.abs(Math.sin(t + i))));
  },
  lich(ctx, pal) { stripes(ctx, alpha('#0c0612', 0.18), 2, 7, -0.3); },
  eclipse(ctx) {
    const g = ctx.createRadialGradient(0, -12, 2, 0, -12, 24); g.addColorStop(0, alpha('#000000', 0.5)); g.addColorStop(1, alpha('#000000', 0)); ctx.fillStyle = g; ctx.fillRect(-26, -30, 52, 34);
  },
};

// Things around the vessel (feet at the origin, head top near y -58, shoulders near -22).
const orbit = (pose, k, n, i, rx, ry, cy) => { const a = pose.t * k + i * TAU / n; return [Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.sin(a)]; };
export const ABYSS_AURAS = {
  tortoise: {
    back(ctx) {
      // A domed shell on its back.
      const s = new Path2D(); s.moveTo(-24, -10); s.bezierCurveTo(-24, -40, 24, -40, 24, -10); s.quadraticCurveTo(0, -4, -24, -10); s.closePath();
      inkStroke(ctx, s, 2.6); shade3(ctx, s, '#6a7a4a', '#3a4a2a', '#9aaa6a', 2, 1);
      ctx.save(); ctx.clip(s); ctx.strokeStyle = alpha('#2a3418', 0.8); ctx.lineWidth = 1.2;
      for (const [x, y] of [[0, -26], [-12, -18], [12, -18]]) { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const px = x + Math.cos(a) * 7, py = y + Math.sin(a) * 6; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); ctx.stroke(); }
      ctx.restore();
    },
  },
  seraph: {
    back(ctx, pose) {
      const f = Math.sin(pose.t * 2.4) * 2.4;
      for (const s of [-1, 1]) {
        const w = new Path2D();
        w.moveTo(s * 6, -28); w.bezierCurveTo(s * 18, -50 - f, s * 36, -50 - f, s * 40, -34 - f);
        w.quadraticCurveTo(s * 32, -32, s * 34, -24); w.quadraticCurveTo(s * 26, -26, s * 26, -18); w.quadraticCurveTo(s * 18, -22, s * 10, -18); w.closePath();
        inkStroke(ctx, w, 2.2); shade3(ctx, w, '#f4ead0', '#c8b48a', '#ffffff', 2, 1);
        ctx.strokeStyle = alpha(GOLD, 0.7); ctx.lineWidth = 0.9;
        for (const k of [0.3, 0.55, 0.8]) { ctx.beginPath(); ctx.moveTo(s * (8 + 26 * k), -24 - 14 * k); ctx.lineTo(s * (12 + 26 * k), -30 - 14 * k - f * 0.5); ctx.stroke(); }
      }
    },
  },
  lich: {
    front(ctx, pose) {
      for (let i = 0; i < 3; i++) {
        const [x, y, z] = orbit(pose, 1.6, 3, i, 26, 8, -38);
        if (z < -0.2) continue;
        glow(ctx, x, y, 7, '#7ad8ff', 0.5); dot(ctx, x, y, 2.2, '#cfefff');
      }
    },
  },
  saint: {
    back(ctx, pose) {
      const y = -50 + Math.sin(pose.t * 1.6) * 1.2;
      glow(ctx, 0, y, 22, GOLD, 0.3);
      ctx.strokeStyle = alpha(GOLD, 0.9); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, y, 17, 0, TAU); ctx.stroke();
      for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + pose.t * 0.3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 17, y + Math.sin(a) * 17); ctx.lineTo(Math.cos(a) * 21, y + Math.sin(a) * 21); ctx.stroke(); }
    },
  },
  magnet: {
    front(ctx, pose) {
      const k = (pose.t * 0.9) % 1;
      ctx.strokeStyle = alpha(k < 0.5 ? '#c4263d' : '#3d5c8c', 0.5 * (1 - Math.abs(k - 0.5) * 2)); ctx.lineWidth = 1.4;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 6, -20, 18 + (k % 0.5) * 20, s < 0 ? Math.PI * 0.6 : -Math.PI * 0.4, s < 0 ? Math.PI * 1.4 : Math.PI * 0.4); ctx.stroke(); }
    },
  },
  tempestc: {
    front(ctx, pose) {
      if (Math.sin(pose.t * 11) < 0.4) return;
      ctx.strokeStyle = alpha(STATIC, 0.85); ctx.lineWidth = 1;
      const a = pose.t * 5;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 18, -20 + Math.sin(a) * 6); ctx.lineTo(Math.cos(a + 0.3) * 23, -26); ctx.lineTo(Math.cos(a + 0.5) * 20, -32); ctx.stroke();
    },
  },
  bloodmoon: {
    back(ctx, pose) {
      const y = -66 + Math.sin(pose.t) * 1.5;
      glow(ctx, 16, y, 10, BLOOD, 0.35);
      dot(ctx, 16, y, 4.4, '#8c1a24'); dot(ctx, 14.6, y - 1.4, 1.4, alpha('#ff8a7a', 0.8));
    },
  },
  beacon: {
    front(ctx, pose) {
      const x = -16, y = -44 + Math.sin(pose.t * 3) * 1.2;
      glow(ctx, x, y, 10, '#ff6a3a', 0.4 + 0.15 * Math.sin(pose.t * 9));
      dot(ctx, x, y, 2.2, '#ffcf6a');
    },
  },
  wraith: {
    back(ctx, pose) {
      for (let i = 0; i < 3; i++) {
        const a = pose.t * 1.2 + i * 2.1, x = Math.cos(a) * 20, y = -24 + Math.sin(a * 1.3) * 10;
        ctx.fillStyle = alpha('#d8e0f0', 0.18); ctx.beginPath(); ctx.ellipse(x, y, 5, 8, Math.sin(a) * 0.4, 0, TAU); ctx.fill();
      }
    },
  },
};

// ---------------------------------------------------------------- in the world


// Kinds drawn standing in the depth-sorted pass (the rest lie on the ground).
export const ABYSS_AIR = new Set(['hook', 'starlob', 'starshard', 'trident', 'sunglaive', 'slab', 'bonearrow', 'twinblade', 'weight', 'boulder', 'frog', 'tar',
  'antlob', 'thorn', 'comet', 'gaze', 'voidshard', 'shade', 'idol', 'loop', 'tomb', 'coin', 'briarseed', 'moths', 'twister']);
const RED = '#c4263d'; // BLOOD, spelled out: art.js may still be loading here

function mark(ctx, a, k, c = RED) {
  ctx.save(); ctx.translate(a.x, a.y);
  ctx.fillStyle = alpha(c, 0.08 + 0.18 * k); ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
  ctx.strokeStyle = alpha(c, 0.55 + 0.4 * k); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke();
  ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, a.r * (1 - k * 0.9), 0, TAU); ctx.stroke();
  ctx.restore();
}
const fadeOf = (a, inT = 0.15, outT = 0.35) => Math.min(1, a.t / inT) * Math.min(1, (a.life - a.t) / outT);

// Ground pass (world coordinates on the ground plane). Returns true if drawn.
export function drawAbyssGround(A, ctx, a) {
  const time = A.time, col = A.col(a.owner);
  const k = a.life ? clamp(a.t / a.life, 0, 1) : 0;
  switch (a.kind) {
    case 'saw': {
      const f = A.world?.fighters?.[a.owner]; if (!f) return true;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.aim);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = alpha('#ffcf6a', 0.12 + 0.05 * a.n);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, (a.r || 70) + 10, -0.6, 0.6); ctx.closePath(); ctx.fill();
      for (let i = 0; i < 3 + a.n; i++) { const g = (Math.random() - 0.5) * 1.2, d = 30 + Math.random() * 50; dot(ctx, Math.cos(g) * d, Math.sin(g) * d, 1.6, '#fff0b0'); }
      ctx.restore();
      return true;
    }
    case 'drumwave': {
      const fade = 1 - k;
      ctx.save(); ctx.translate(a.x, a.y);
      ctx.strokeStyle = alpha('#e8c890', 0.75 * fade); ctx.lineWidth = 6 + a.n * 2;
      ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = alpha(col, 0.6 * fade); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, a.r * 0.82, 0, TAU); ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'web': {
      const fade = fadeOf(a, 0.2, 0.5);
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ang || 0);
      ctx.strokeStyle = alpha('#e8e0f0', 0.7 * fade); ctx.lineWidth = 1.2;
      for (let i = 0; i < 8; i++) { const g = i * TAU / 8; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(g) * a.r, Math.sin(g) * a.r); ctx.stroke(); }
      for (const r of [0.3, 0.6, 0.9]) { ctx.beginPath(); for (let i = 0; i <= 8; i++) { const g = i * TAU / 8; const x = Math.cos(g) * a.r * r, y = Math.sin(g) * a.r * r; if (i) ctx.quadraticCurveTo(Math.cos(g - 0.39) * a.r * r * 0.8, Math.sin(g - 0.39) * a.r * r * 0.8, x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
      ctx.strokeStyle = alpha(col, 0.45 * fade); ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      return true;
    }
    case 'tarpool': {
      const fade = fadeOf(a, 0.15, 0.6);
      ctx.save(); ctx.translate(a.x, a.y);
      ctx.fillStyle = alpha(TAR, 0.75 * fade);
      ctx.beginPath(); for (let i = 0; i <= 14; i++) { const g = i / 14 * TAU, r = a.r * (0.86 + 0.14 * Math.sin(i * 2.7 + a.id)); const x = Math.cos(g) * r, y = Math.sin(g) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); ctx.fill();
      for (let i = 0; i < 3; i++) { const g = time * 0.8 + i * 2.1; ctx.strokeStyle = alpha('#6a5a74', 0.6 * fade); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(Math.cos(g) * a.r * 0.4, Math.sin(g * 1.3) * a.r * 0.4, 4 + (time * 6 + i) % 5, 0, TAU); ctx.stroke(); }
      ctx.restore();
      return true;
    }
    case 'sting': mark(ctx, a, k, '#8fe35a'); return true;
    case 'starlob': case 'antlob': case 'leap': mark(ctx, a, k); return true;
    case 'frog': mark(ctx, a, k, a.n ? '#6ab0ff' : RED); return true;
    case 'tar': if (!a.back) mark(ctx, a, k); else { ctx.save(); ctx.translate(a.x, a.y); ctx.strokeStyle = alpha(RED, 0.4 + 0.5 * k); ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(0, 0, WEAPONS.tarpot.lob.burst, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.restore(); } return true;
    case 'sunglaive': {
      if (!a.back) return false;
      ctx.save(); ctx.translate(a.x2, a.y2);
      const R = WEAPONS.sunglaive.sun.orbit;
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = alpha(SUN, 0.35); ctx.lineWidth = 34; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = alpha(SUN, 0.8); ctx.lineWidth = 1.6; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -time * 40; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      return false; // the glaive itself is drawn standing
    }
    case 'ribbon': {
      const fade = Math.min(1, (a.life - a.t) / 0.8);
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ang || 0);
      const cs = ['#8fe3c4', '#9ac8ff', '#d8a8ff'];
      ctx.globalCompositeOperation = 'lighter';
      cs.forEach((c, i) => { ctx.fillStyle = alpha(c, 0.22 * fade); ctx.beginPath(); ctx.ellipse(0, (i - 1) * 8 + Math.sin(time * 3 + a.id + i) * 3, a.r * 0.9, 5, 0, 0, TAU); ctx.fill(); });
      ctx.restore();
      return true;
    }
    case 'caltrop': {
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ang || 0);
      for (const [x, y, s] of [[-5, -2, 1], [4, 3, 0.8], [1, -6, 0.7]]) { const p = poly([[x, y - 6 * s], [x + 3.4 * s, y + 2 * s], [x - 3.4 * s, y + 3 * s]]); ctx.fillStyle = alpha('#d8ecff', 0.9); ctx.fill(p); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(p); }
      ctx.restore();
      return true;
    }
    case 'sunray': {
      ctx.save(); ctx.lineCap = 'round'; ctx.globalCompositeOperation = 'lighter';
      for (const [w, c] of [[a.r * 3.6, alpha(SUN, 0.18)], [a.r * 2, alpha(SUN, 0.45)], [a.r * 0.8, alpha('#ffffff', 0.85)]]) {
        ctx.strokeStyle = c; ctx.lineWidth = w + Math.sin(time * 40) * 2;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x2, a.y2); ctx.stroke();
      }
      ctx.restore();
      return true;
    }
    case 'burrow': {
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ang);
      ctx.fillStyle = '#5a4030'; ctx.beginPath(); ctx.ellipse(0, 0, 16, 11, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-6 - i * 12, (i % 2 ? 4 : -4)); ctx.lineTo(-14 - i * 12, (i % 2 ? -3 : 3)); ctx.stroke(); }
      for (const [x, y] of [[-4, -6], [5, 4], [8, -3]]) dot(ctx, x, y, 2.6, '#8a6a4a');
      ctx.restore();
      if (Math.random() < 0.4) A.fx.dust(a.x, a.y, 1, 10, '#8a6a4a', 6);
      return true;
    }
    case 'sanct': {
      const fade = fadeOf(a, 0.3, 0.6);
      ctx.save(); ctx.translate(a.x, a.y);
      const g = ctx.createRadialGradient(0, 0, a.r * 0.3, 0, 0, a.r); g.addColorStop(0, alpha('#fff4d0', 0)); g.addColorStop(1, alpha('#fff4d0', 0.2 * fade));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha(GOLD, 0.8 * fade); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke();
      ctx.rotate(time * 0.4); ctx.lineWidth = 1.2;
      for (let i = 0; i < 16; i++) { ctx.rotate(TAU / 16); ctx.beginPath(); ctx.moveTo(a.r - 8, 0); ctx.lineTo(a.r - 2, 0); ctx.stroke(); }
      ctx.restore();
      return true;
    }
    case 'ice': {
      const fade = fadeOf(a, 0.2, 0.8);
      const dx = a.x2 - a.x, dy = a.y2 - a.y, L = Math.hypot(dx, dy) || 1;
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(dy, dx));
      const g = ctx.createLinearGradient(0, -a.r, 0, a.r); g.addColorStop(0, alpha('#dff4ff', 0.55 * fade)); g.addColorStop(1, alpha('#8ecbe8', 0.55 * fade));
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(0, -a.r, L, a.r * 2, 16); ctx.fill();
      ctx.strokeStyle = alpha('#ffffff', 0.6 * fade); ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) { const x = (i * 67) % L, y = ((i * 41) % (a.r * 1.6)) - a.r * 0.8; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 28, y - 6); ctx.stroke(); }
      ctx.strokeStyle = alpha('#7ab8d8', 0.8 * fade); ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(0, -a.r, L, a.r * 2, 16); ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'deadair': {
      const fade = fadeOf(a, 0.25, 0.5);
      ctx.save(); ctx.translate(a.x, a.y);
      ctx.fillStyle = alpha('#2a2436', 0.22 * fade); ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha('#c9b8ff', 0.7 * fade); ctx.lineWidth = 2.2; ctx.setLineDash([2, 9]); ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      return true;
    }
    case 'eater': {
      ctx.save(); ctx.translate(a.x, a.y);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, a.r * 1.6);
      g.addColorStop(0, alpha('#000000', 0.95)); g.addColorStop(0.45, alpha('#1a0f2e', 0.7)); g.addColorStop(1, alpha('#7b4fb8', 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, a.r * 1.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha('#c9a8ff', 0.7); ctx.lineWidth = 2;
      for (let arm = 0; arm < 3; arm++) { ctx.beginPath(); for (let i = 0; i <= 18; i++) { const g2 = arm * TAU / 3 - time * 4 + i * 0.28, r = a.r * 1.4 * (1 - i / 20); const x = Math.cos(g2) * r, y = Math.sin(g2) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
      ctx.restore();
      return true;
    }
    case 'stars': {
      const P = starPoints(a);
      ctx.save();
      if (a.back) {
        ctx.fillStyle = alpha(col, 0.12); ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = alpha('#fff4d0', 0.85); ctx.lineWidth = 3 + Math.sin(time * 20); ctx.stroke();
      } else {
        ctx.strokeStyle = alpha(RED, 0.5); ctx.lineWidth = 1.6; ctx.setLineDash([5, 6]);
        ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.restore();
      P.slice(0, a.n).forEach(([x, y]) => { ctx.save(); ctx.translate(x, y); ctx.rotate(time); ctx.fillStyle = '#fff4d0'; ctx.fill(star(0, 0, 3, 9, 4, 0)); ctx.restore(); });
      return true;
    }
    case 'hedge': {
      const grow = Math.min(1, a.t / 0.25), fade = Math.min(1, (a.life - a.t) / 0.5);
      ctx.save(); ctx.translate(a.x, a.y); ctx.scale(grow * fade, grow * fade);
      ctx.fillStyle = '#3e5a2e'; ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#c8b87a';
      for (let i = 0; i < 7; i++) { const g = i * TAU / 7 + a.id; ctx.beginPath(); ctx.moveTo(Math.cos(g - 0.2) * a.r, Math.sin(g - 0.2) * a.r); ctx.lineTo(Math.cos(g) * (a.r + 7), Math.sin(g) * (a.r + 7)); ctx.lineTo(Math.cos(g + 0.2) * a.r, Math.sin(g + 0.2) * a.r); ctx.fill(); }
      dot(ctx, -4, -4, 3, '#5a7a44');
      ctx.restore();
      return true;
    }
    case 'fallstar': {
      const lead = a.x2 || 0.45, k2 = clamp(1 - (a.life - a.t) / lead, 0, 1);
      if (a.life - a.t > lead + 0.3) { ctx.save(); ctx.translate(a.x, a.y); ctx.strokeStyle = alpha(RED, 0.25); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke(); ctx.restore(); return true; }
      mark(ctx, a, k2);
      return true;
    }
    case 'snare': {
      const dx = a.x2 - a.x, dy = a.y2 - a.y, L = Math.hypot(dx, dy) || 1;
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(dy, dx));
      for (let x = 10; x < L; x += 10) { ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, Math.sin(x * 0.1) * 2, 6, 3.4, (x / 10) % 2 ? 0 : 0.6, 0, TAU); ctx.stroke(); ctx.strokeStyle = '#a8a0b4'; ctx.lineWidth = 1.6; ctx.stroke(); }
      ctx.fillStyle = '#4a4454'; ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'rift': {
      const fade = 0.5 + 0.5 * Math.sin(time * 30);
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = alpha('#1a0f2e', 0.85); ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x2, a.y2); ctx.stroke();
      ctx.strokeStyle = alpha(col, 0.5 + 0.4 * fade); ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'antnest': {
      ctx.save(); ctx.translate(a.x, a.y);
      ctx.fillStyle = '#7a5a3a'; ctx.beginPath(); ctx.ellipse(0, 0, a.r, a.r * 0.8, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#5a3e26'; ctx.beginPath(); ctx.ellipse(4, 4, a.r * 0.7, a.r * 0.5, 0, 0, TAU); ctx.fill();
      for (const [x, y] of [[-6, -4], [5, -6], [2, 5]]) dot(ctx, x, y, 3, INK);
      ctx.restore();
      return true;
    }
    case 'ant': {
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ang + Math.sin(a.t * 22 + a.id) * 0.5);
      for (const [x, r] of [[-5, 3], [0, 2.4], [5, 2.8]]) dot(ctx, x, 0, r, '#2a1a14');
      ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 1;
      const w = Math.sin(time * 30 + a.id) * 2;
      for (const s of [-1, 1]) for (const x of [-2, 0, 2]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + w * s, s * 6); ctx.stroke(); }
      ctx.restore();
      return true;
    }
    case 'twister': {
      ctx.save(); ctx.translate(a.x, a.y);
      ctx.fillStyle = alpha('#8a8476', 0.25); ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha('#d8e8f0', 0.55); ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { const g = -time * 8 + i * TAU / 3; ctx.beginPath(); ctx.arc(0, 0, a.r * (0.5 + i * 0.2), g, g + 1.6); ctx.stroke(); }
      ctx.restore();
      if (Math.random() < 0.5) A.fx.dust(a.x + (Math.random() - 0.5) * a.r, a.y + (Math.random() - 0.5) * a.r, 1, 8, '#a89a84', 8);
      return false;
    }
    case 'moths': {
      ctx.save(); ctx.translate(a.x, a.y);
      ctx.fillStyle = alpha('#3a3040', 0.18); ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
      ctx.restore();
      return false;
    }
    case 'weight': {
      if (a.back) return false;
      const f = A.world?.fighters?.[a.owner]; if (!f) return false;
      ctx.save(); ctx.strokeStyle = alpha('#5a5464', 0.9); ctx.lineWidth = 3; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(a.x, a.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      return false;
    }
    case 'zip': case 'moonlink': case 'tie': case 'oathmark': case 'loop': case 'shade': case 'idol': case 'tomb': case 'coin': case 'briarseed':
      return false;
  }
  return false;
}

// Standing pass (screen space).
export function drawAbyssItem(A, ctx, a) {
  const z = A.cam.zoom, col = A.col(a.owner), P = (x, y, h) => A.project(x, y, h);
  const shadow = (x, y, r) => { const [gx, gy] = P(x, y, 0); ctx.fillStyle = 'rgba(14,8,18,0.3)'; ctx.beginPath(); ctx.ellipse(gx, gy, r * z, r * z * TILT, 0, 0, TAU); ctx.fill(); };
  const at = (x, y, h, fn, rot = 0, s = 1) => { const [sx, sy] = P(x, y, h); ctx.save(); ctx.translate(sx, sy); ctx.scale(z * s, z * s); if (rot) ctx.rotate(rot); fn(); ctx.restore(); };
  const screenAng = (ang) => Math.atan2(Math.sin(ang) * TILT, Math.cos(ang));
  const lob = (h0 = 110) => { const k = clamp(a.t / a.life, 0, 1); return [a.x0 + (a.x - a.x0) * k, a.y0 + (a.y - a.y0) * k, 18 + Math.sin(k * Math.PI) * h0, k]; };
  switch (a.kind) {
    case 'hook': case 'bonearrow': case 'thorn': case 'gaze': case 'starshard': case 'voidshard': {
      shadow(a.x, a.y, 4);
      const sa = screenAng(a.ang);
      at(a.x, a.y, 22, () => {
        if (a.kind === 'hook') { line(ctx, [[-30, 0], [0, 0]], alpha('#a08458', 0.9), 1.6); const p = new Path2D(); p.moveTo(0, -2); p.bezierCurveTo(10, -4, 12, 8, 4, 9); p.lineTo(5, 6); p.bezierCurveTo(8, 5, 7, 0, 0, 2); p.closePath(); ink(ctx, p, '#e8dfcc', 2); }
        else if (a.kind === 'bonearrow') { const L = a.n ? 34 : 22; ctx.strokeStyle = alpha(col, 0.35); ctx.lineWidth = a.n ? 8 : 5; line(ctx, [[-L * 2, 0], [-L, 0]], alpha(col, 0.35), a.n ? 8 : 5); line(ctx, [[-L, 0], [0, 0]], INK, 4); line(ctx, [[-L, 0], [0, 0]], '#e6dcc4', 2); ink(ctx, poly([[7, 0], [-3, -4], [-3, 4]]), BONE, 1.4); }
        else if (a.kind === 'thorn') { ink(ctx, poly([[8, 0], [-6, -3], [-6, 3]]), '#c8b87a', 1.6); }
        else if (a.kind === 'gaze') { glow(ctx, 0, 0, 12, '#c9b8ff', 0.7); ink(ctx, ellipsePath(0, 0, 6, 3.6), '#efe4ff', 1.6); dot(ctx, 1, 0, 2, INK); }
        else if (a.kind === 'starshard') { glow(ctx, 0, 0, 10, SUN, 0.6); ink(ctx, poly([[9, 0], [0, -3.5], [-6, 0], [0, 3.5]]), '#fff4c0', 1.6); }
        else { glow(ctx, 0, 0, 10, '#9a7ad8', 0.6); ink(ctx, poly([[8, 0], [-2, -4], [-6, 0], [-2, 4]]), '#2a1a40', 1.6); }
      }, sa);
      return;
    }
    case 'starlob': {
      const [x, y, h] = lob();
      shadow(x, y, 6);
      at(x, y, h, () => { glow(ctx, 0, 0, 16, SUN, 0.6); ink(ctx, star(0, 0, 4, 9), GOLD, 2); }, A.time * 6);
      return;
    }
    case 'frog': {
      const [x, y, h, k] = lob(a.n ? 60 : 110);
      shadow(x, y, 7);
      at(x, y, h, () => {
        const legs = Math.sin(k * Math.PI);
        for (const s of [-1, 1]) ink(ctx, poly([[s * 5, 3], [s * (9 + legs * 5), 7 + legs * 4], [s * 4, 6]]), '#4a9a3a', 1.6);
        ink(ctx, ellipsePath(0, 0, 8, 6), '#5aa84a', 2.2);
        for (const s of [-1, 1]) { ink(ctx, ellipsePath(s * 4, -5, 2.6, 2.6), '#5aa84a', 1.6); dot(ctx, s * 4, -5, 1.2, INK); }
        ctx.fillStyle = '#d8f0a8'; ctx.beginPath(); ctx.ellipse(0, 2, 4.4, 2.6, 0, 0, TAU); ctx.fill();
        if (Math.sin(A.time * 30) > 0) line(ctx, [[-8, -8], [-4, -4], [-7, -2], [-3, 2]], STATIC, 1.2);
      });
      return;
    }
    case 'tar': {
      if (a.back === 2) {
        const f = A.world?.fighters?.[a.tgt]; if (!f) return;
        at(f.x, f.y, 30, () => { ink(ctx, ellipsePath(0, 0, 9, 7), TAR, 2); dot(ctx, -2, -2, 2, alpha('#ffffff', 0.3)); const k = a.t / a.life; if (Math.sin(A.time * (10 + k * 30)) > 0) glow(ctx, 0, 0, 12, RED, 0.6); });
        return;
      }
      const [x, y, h] = a.back ? [a.x, a.y, 4] : lob();
      shadow(x, y, 7);
      at(x, y, h, () => {
        ink(ctx, ellipsePath(0, 0, 8, 7), '#3a3238', 2); ctx.fillStyle = TAR; ctx.beginPath(); ctx.ellipse(0, -4, 5.6, 1.8, 0, 0, TAU); ctx.fill();
        if (a.back) { const k = a.t / a.life; if (Math.sin(A.time * (10 + k * 30)) > 0) glow(ctx, 0, 0, 14, RED, 0.6); }
        else { dot(ctx, 1, -9, 1.6, '#ffcf6a'); }
      }, a.back ? 0 : A.time * 5);
      return;
    }
    case 'antlob': {
      const [x, y, h] = lob();
      shadow(x, y, 7);
      at(x, y, h, () => { ink(ctx, ellipsePath(0, 0, 8, 7), '#8a6a42', 2); for (const [px, py] of [[-2, -2], [3, 1]]) dot(ctx, px, py, 1.4, INK); }, A.time * 4);
      return;
    }
    case 'trident': {
      shadow(a.x, a.y, 5);
      if (a.back) {
        at(a.x, a.y, 0, () => {
          ctx.rotate(-0.15);
          line(ctx, [[0, 0], [0, -40]], INK, 5); line(ctx, [[0, 0], [0, -40]], '#3a3448', 3);
          for (const x of [-6, 0, 6]) { line(ctx, [[x, -40], [x, -54 + Math.abs(x)]], INK, 4); line(ctx, [[x, -40], [x, -54 + Math.abs(x)]], '#9fb8d8', 2.4); }
          line(ctx, [[-6, -40], [6, -40]], '#9fb8d8', 3);
          glow(ctx, 0, -52, 14, STATIC, 0.4 + 0.3 * Math.sin(A.time * 12));
          if (Math.sin(A.time * 17) > 0.5) line(ctx, [[0, -54], [4, -60], [-2, -64], [3, -70]], STATIC, 1.4);
        });
      } else at(a.x, a.y, 24, () => { line(ctx, [[-36, 0], [0, 0]], INK, 4); line(ctx, [[-36, 0], [0, 0]], '#3a3448', 2.2); ink(ctx, poly([[12, 0], [0, -6], [3, 0], [0, 6]]), '#9fb8d8', 1.6); }, screenAng(a.ang));
      return;
    }
    case 'sunglaive': {
      shadow(a.x, a.y, 8);
      at(a.x, a.y, a.back ? 26 : 22, () => {
        glow(ctx, 0, 0, 20, SUN, 0.55);
        ctx.rotate(A.time * 14);
        ink(ctx, star(0, 0, 8, 13, 10, 0), '#e8a838', 2); ink(ctx, ellipsePath(0, 0, 7, 7), GOLD, 1.6); dot(ctx, 0, 0, 2.4, '#5a2a1a');
      });
      return;
    }
    case 'slab': {
      const ax = Math.cos(a.ang), ay = Math.sin(a.ang), px = -ay * a.r, py = ax * a.r;
      const [x1, y1] = P(a.x - px, a.y - py, 0), [x2, y2] = P(a.x + px, a.y + py, 0);
      const H = 56 * z;
      ctx.save();
      const p = new Path2D(); p.moveTo(x1, y1); p.lineTo(x2, y2); p.lineTo(x2, y2 - H); p.lineTo(x1, y1 - H); p.closePath();
      inkStroke(ctx, p, 3 * z); ctx.fillStyle = '#8a8494'; ctx.fill(p);
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - H / 2;
      line(ctx, [[mx, my - 16 * z], [mx, my + 16 * z]], alpha(BONE, 0.85), 3 * z); line(ctx, [[mx - 9 * z, my - 6 * z], [mx + 9 * z, my - 6 * z]], alpha(BONE, 0.85), 3 * z);
      ctx.restore();
      if (Math.random() < 0.6) A.fx.dust(a.x - ax * 10, a.y - ay * 10, 1, 20, '#8f8a7c', 8);
      return;
    }
    case 'twinblade': {
      shadow(a.x, a.y, 6);
      at(a.x, a.y, 24, () => {
        ctx.rotate(A.time * (a.n === 1 ? 18 : -18));
        const m = new Path2D(); m.arc(0, 0, 10, -2.2, 2.2); m.arc(4, 0, 8, 1.9, -1.9, true); m.closePath();
        ink(ctx, m, a.n === 1 ? GOLD : MOON, 2);
        glow(ctx, 0, 0, 12, a.n === 1 ? SUN : '#cfe0ff', 0.4);
      });
      return;
    }
    case 'weight': {
      shadow(a.x, a.y, 10);
      if (a.back) { const f = A.world?.fighters?.[a.owner]; if (f) { const [fx, fy] = P(f.x, f.y, 22), [wx, wy] = P(a.x, a.y, 16); line(ctx, [[fx, fy], [wx, wy]], INK, 4 * z); line(ctx, [[fx, fy], [wx, wy]], '#8a8494', 2 * z); } }
      at(a.x, a.y, a.back ? 16 : 6, () => {
        ctx.rotate(a.ang + Math.PI / 2);
        const s = new Path2D(); s.moveTo(-2.4, -12); s.lineTo(2.4, -12); s.lineTo(2.4, 4); s.quadraticCurveTo(10, 4, 12, -4); s.lineTo(14, 2); s.quadraticCurveTo(8, 12, 0, 10); s.quadraticCurveTo(-8, 12, -14, 2); s.lineTo(-12, -4); s.quadraticCurveTo(-10, 4, -2.4, 4); s.closePath();
        ink(ctx, s, '#7a7484', 2.4);
        ink(ctx, rr(-6, -10, 12, 3, 1), '#7a7484', 1.6);
      });
      return;
    }
    case 'boulder': {
      shadow(a.x, a.y, 14);
      at(a.x, a.y, 14, () => {
        ctx.rotate(A.time * 10);
        ink(ctx, star(0, 0, 10, 16, 8, 0.2), '#c8c0d0', 2); ink(ctx, ellipsePath(0, 0, 11, 11), '#5a5266', 2); dot(ctx, -3, -3, 3, alpha(BONE, 0.5));
      });
      return;
    }
    case 'comet': {
      const [hx, hy] = P(a.x, a.y, a.back ? 22 : 30);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const back = a.back ? a.ang + Math.PI : a.ang - Math.PI / 2;
      const [tx, ty] = P(a.x + Math.cos(back) * 50, a.y + Math.sin(back) * 50, a.back ? 22 : 30);
      const g = ctx.createLinearGradient(hx, hy, tx, ty); g.addColorStop(0, alpha('#ffe8a0', 0.9)); g.addColorStop(1, alpha(col, 0));
      ctx.strokeStyle = g; ctx.lineWidth = 12 * z; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.restore();
      shadow(a.x, a.y, 6);
      at(a.x, a.y, a.back ? 22 : 30, () => { ink(ctx, ellipsePath(0, 0, 6, 6), '#ffe8a0', 2); glow(ctx, 0, 0, 14, col, 0.6); });
      return;
    }
    case 'shade': case 'loop': {
      if (a.kind === 'loop' && !a.back) return;
      const f = A.world?.fighters?.[a.owner]; if (!f || !A.anim?.[f.side]) return;
      const facing = Math.cos(a.ang) >= 0 ? 1 : -1;
      const pose = { ...A.poseFor(f, A.anim[f.side]), facing, back: Math.sin(a.ang) < -0.62, lookX: Math.cos(a.ang) * facing, lookY: Math.sin(a.ang) * 0.8, hop: 0, walk: A.time * 8, flash: false, cast: false };
      if (a.kind === 'shade') { pose.showWeapon = false; }
      const [sx, sy] = P(a.x, a.y, 0);
      ctx.save(); ctx.translate(sx, sy); ctx.scale(z * 1.18, z * 1.18);
      ctx.globalAlpha = a.kind === 'shade' ? 0.75 : 0.45 + 0.1 * Math.sin(A.time * 10);
      ctx.filter = a.kind === 'shade' ? 'brightness(0.15) saturate(0)' : 'hue-rotate(150deg) saturate(0.6) brightness(1.3)';
      drawVessel(ctx, pose, 1.6);
      ctx.restore();
      if (a.kind === 'shade') { const [gx, gy] = P(a.x, a.y, 0); ctx.strokeStyle = alpha(RED, 0.4 + 0.4 * a.t / a.life); ctx.lineWidth = 2 * z; ctx.beginPath(); ctx.ellipse(gx, gy, a.r * z, a.r * z * TILT, 0, 0, TAU); ctx.stroke(); }
      return;
    }
    case 'idol': {
      shadow(a.x, a.y, 14);
      at(a.x, a.y, 0, () => {
        const body = new Path2D(); body.moveTo(-11, 0); body.lineTo(-12, -24); body.quadraticCurveTo(-10, -40, 0, -40); body.quadraticCurveTo(10, -40, 12, -24); body.lineTo(11, 0); body.closePath();
        ink(ctx, body, '#7a7484', 2.6);
        const look = Math.cos(a.ang) * 2;
        ink(ctx, ellipsePath(0, -28, 6, 4.4), '#efe4ff', 1.6); dot(ctx, look, -28, 2.4, INK);
        glow(ctx, 0, -28, 12, '#c9b8ff', 0.3 + 0.2 * Math.sin(A.time * 4));
        ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-7, -14); ctx.quadraticCurveTo(0, -8, 7, -14); ctx.stroke();
      });
      return;
    }
    case 'tomb': {
      shadow(a.x, a.y, 16);
      const need = 0.6, crack = clamp((a.n || 0) / need, 0, 1);
      at(a.x, a.y, 0, () => {
        const g = new Path2D(); g.moveTo(-12, 0); g.lineTo(-12, -30); g.quadraticCurveTo(-12, -44, 0, -44); g.quadraticCurveTo(12, -44, 12, -30); g.lineTo(12, 0); g.closePath();
        ink(ctx, g, '#8a8494', 2.6);
        line(ctx, [[0, -38], [0, -18]], INK, 2); line(ctx, [[-6, -31], [6, -31]], INK, 2);
        if (crack > 0) line(ctx, [[-8, -40], [-2, -30], [-6, -20], [2, -10]].slice(0, 1 + Math.ceil(crack * 3)), INK, 1.4);
        glow(ctx, 0, -30, 18, '#c9b8ff', 0.2 + 0.15 * Math.sin(A.time * 3));
      });
      return;
    }
    case 'coin': {
      shadow(a.x, a.y, 4);
      at(a.x, a.y, 8 + Math.abs(Math.sin(A.time * 4 + a.id)) * 4, () => { ctx.scale(Math.abs(Math.cos(A.time * 4 + a.id)) * 0.8 + 0.2, 1); ink(ctx, ellipsePath(0, 0, 5, 5), GOLD, 1.6); dot(ctx, -1.4, -1.4, 1.2, '#fff4c0'); });
      return;
    }
    case 'briarseed': {
      const grow = clamp(a.t / (a.x2 || 1.2), 0, 1);
      at(a.x, a.y, 0, () => {
        if (grow < 1) { ink(ctx, ellipsePath(0, -2, 3 + grow * 4, 2 + grow * 3), '#6a4a2a', 1.4); line(ctx, [[0, -2], [0, -2 - grow * 10]], '#4a6a34', 2); return; }
        const b = new Path2D(); for (let i = 0; i < 10; i++) { const g = Math.PI + i / 9 * Math.PI, r = 14 + (i % 2) * 4; const x = Math.cos(g) * r, y = -2 + Math.sin(g) * r * 1.1; if (i) b.lineTo(x, y); else b.moveTo(x, y); } b.closePath();
        ink(ctx, b, '#3e5a2e', 2.2);
        for (const [x, y] of [[-8, -10], [6, -14], [0, -6], [10, -6]]) ink(ctx, poly([[x, y], [x + 3, y - 1], [x + 1, y - 5]]), '#c8b87a', 1);
        dot(ctx, -3, -14, 2.6, '#a8243a');
      });
      return;
    }
    case 'moths': {
      for (let i = 0; i < 12; i++) {
        const g = A.time * (1.4 + (i % 3) * 0.4) + i * 2.4, r = a.r * (0.3 + ((i * 37) % 10) / 14);
        const x = a.x + Math.cos(g) * r, y = a.y + Math.sin(g * 1.3) * r;
        at(x, y, 18 + Math.sin(A.time * 6 + i) * 10, () => {
          const flap = Math.abs(Math.sin(A.time * 24 + i));
          for (const s of [-1, 1]) { ctx.fillStyle = '#cfc4b0'; ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(s * 3, 0, 3.4 * flap + 0.6, 2.6, s * 0.4, 0, TAU); ctx.fill(); ctx.stroke(); }
          dot(ctx, 0, 0, 1, INK);
        });
      }
      return;
    }
    case 'twister': {
      const [bx, by] = P(a.x, a.y, 0);
      ctx.save();
      for (let i = 0; i < 9; i++) {
        const h = i * 12, w = (14 + i * 5) * z, [cx, cy] = P(a.x + Math.sin(A.time * 3 + i * 0.5) * i * 1.4, a.y, h);
        ctx.strokeStyle = alpha(i % 2 ? '#d8e8f0' : '#a8b8c4', 0.7); ctx.lineWidth = 2.4 * z;
        ctx.beginPath(); ctx.ellipse(cx, cy, w, w * 0.25, 0, A.time * 9 + i, A.time * 9 + i + 4.4); ctx.stroke();
      }
      ctx.restore();
      void bx; void by;
      return;
    }
  }
}

// Lines and marks over everything.
export function drawAbyssOver(A, ctx, w) {
  const z = A.cam.zoom;
  for (const a of w.arcana || []) {
    if (!['zip', 'moonlink', 'tie', 'oathmark'].includes(a.kind)) continue;
    if (a.kind === 'oathmark') {
      const [x, y] = A.project(a.x, a.y, 92);
      ctx.save(); ctx.translate(x, y); ctx.scale(z, z);
      ctx.strokeStyle = alpha(BLOOD, 0.9); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.stroke();
      const need = SPELLS.oath.need;
      for (let i = 0; i < need; i++) { const g = -Math.PI / 2 + i * TAU / need; dot(ctx, Math.cos(g) * 10, Math.sin(g) * 10, 2.6, i < (a.n || 0) ? BLOOD : '#2a1a30'); }
      ctx.fillStyle = '#1a1020'; ctx.fill(star(0, 0, 3, 6, 5));
      ctx.restore();
      continue;
    }
    const [x1, y1] = A.project(a.x, a.y, 26), [x2, y2] = A.project(a.x2, a.y2, 26);
    ctx.save(); ctx.lineCap = 'round';
    if (a.kind === 'zip') { line(ctx, [[x1, y1], [x2, y2]], INK, 3.4 * z); line(ctx, [[x1, y1], [x2, y2]], '#a08458', 1.8 * z); }
    else if (a.kind === 'moonlink') {
      const d = Math.hypot(x2 - x1, y2 - y1), taut = Math.hypot(a.x2 - a.x, a.y2 - a.y) >= (a.r || 170) - 4;
      const sag = taut ? 0 : 20 * z;
      ctx.setLineDash([6 * z, 4 * z]);
      ctx.strokeStyle = INK; ctx.lineWidth = 4.4 * z; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + sag, x2, y2); ctx.stroke();
      ctx.strokeStyle = taut ? '#ffffff' : '#b8c4e0'; ctx.lineWidth = 2.4 * z; ctx.stroke();
      ctx.setLineDash([]);
      void d;
    } else {
      ctx.setLineDash([3 * z, 5 * z]); ctx.lineDashOffset = A.time * 30;
      ctx.strokeStyle = INK; ctx.lineWidth = 5 * z; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = BLOOD; ctx.lineWidth = 3 * z; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  // Conditions on fighters.
  for (const f of w.fighters) {
    if (f.st === 'dead') continue;
    const marks = [];
    if (f.emberN > 0) marks.push(['ember', '#ff8a3a', f.emberN]);
    if (f.toxT > 0) marks.push(['tox', '#8fe35a', f.toxT]);
    if (f.hexN > 0) marks.push(['hex', HEX, f.hexN]);
    if (f.webT > 0) marks.push(['web', '#e8e0f0', 1]);
    if (f.fearT > 0) marks.push(['fear', '#c9b8ff', 1]);
    if (f.flareT > 0) marks.push(['flare', '#ff6a3a', 1]);
    if (f.debt > 0.5) marks.push(['debt', GOLD, f.debt]);
    if (!marks.length) continue;
    const [x, y] = A.project(f.x, f.y, (f.r || 20) * 3.6 + 52);
    let ox = -(marks.length - 1) * 9 * z;
    for (const [kind, c, n] of marks) {
      ctx.save(); ctx.translate(x + ox, y); ctx.scale(z, z);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.fillStyle = c;
      if (kind === 'ember') for (let i = 0; i < n; i++) { const xx = (i - (n - 1) / 2) * 5; ctx.beginPath(); ctx.moveTo(xx, -5); ctx.quadraticCurveTo(xx + 3.4, 0, xx, 3); ctx.quadraticCurveTo(xx - 3.4, 0, xx, -5); ctx.fill(); ctx.stroke(); }
      else if (kind === 'tox') { ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill(); ctx.stroke(); ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 3.4, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - n / 3)); ctx.stroke(); }
      else if (kind === 'hex') for (let i = 0; i < 3; i++) { const xx = (i - 1) * 6; ctx.fillStyle = i < n ? c : '#2a3a2a'; ctx.beginPath(); for (let j = 0; j < 6; j++) { const g = j * Math.PI / 3; const px = xx + Math.cos(g) * 2.8, py = Math.sin(g) * 2.8; if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else if (kind === 'web') { for (let i = 0; i < 6; i++) { const g = i * Math.PI / 3; line(ctx, [[0, 0], [Math.cos(g) * 6, Math.sin(g) * 6]], c, 1); } ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, TAU); ctx.stroke(); }
      else if (kind === 'fear') { ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill(); ctx.stroke(); dot(ctx, -2, -1, 1.2, INK); dot(ctx, 2, -1, 1.2, INK); ctx.strokeStyle = INK; ctx.beginPath(); ctx.ellipse(0, 3, 1.6, 1.2, 0, 0, TAU); ctx.stroke(); }
      else if (kind === 'flare') { glow(ctx, 0, 0, 10, c, 0.7); dot(ctx, 0, 0, 3.4, '#ffcf6a'); }
      else { ctx.beginPath(); ctx.moveTo(-5, 4); ctx.quadraticCurveTo(-5, -6, 0, -6); ctx.quadraticCurveTo(5, -6, 5, 4); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.restore();
      ox += 18 * z;
    }
  }
}

// Held-weapon and cloak cues drawn on the ground under each fighter.
export function drawAbyssFighterGround(A, ctx, w) {
  const time = A.time;
  for (const f of w.fighters) {
    if (f.st === 'dead') continue;
    const wpn = WEAPONS[f.loadout?.weapon], col = A.col(f.side);
    if (wpn?.special === 'hex') {
      const c = wpn.hex, len = f.st === 'attack' && f.atk.i === 1 ? c.far : c.len;
      ctx.save(); ctx.translate(f.x, f.y);
      const g = ctx.createRadialGradient(0, 0, 10, 0, 0, len);
      g.addColorStop(0, alpha(HEX, 0.28)); g.addColorStop(1, alpha(HEX, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, len, f.aim - c.half, f.aim + c.half); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    if (wpn?.special === 'drum') {
      const c = wpn.drum, ph = (w.time ?? time) % c.period, near = Math.min(ph, c.period - ph);
      const on = near < c.window;
      ctx.save(); ctx.translate(f.x, f.y);
      ctx.strokeStyle = alpha(on ? CANDLE : col, on ? 0.85 : 0.25); ctx.lineWidth = on ? 3 : 1.4;
      ctx.beginPath(); ctx.arc(0, 0, 26 + (1 - ph / c.period) * 18, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (wpn?.special === 'draw' && f.st === 'attack' && f.atk.phase === 0) {
      const st = wpn.combo[0], k = clamp((f.atk.t - st.windup) / st.hold, 0, 1);
      ctx.save(); ctx.strokeStyle = alpha(k >= 0.5 ? '#fff4d0' : col, 0.25 + 0.5 * k); ctx.lineWidth = 1 + k * 4; ctx.setLineDash(k >= 0.5 ? [] : [6, 6]);
      const L = k >= 0.5 ? wpn.draw.pierceRange : wpn.draw.fanRange;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(f.aim) * L, f.y + Math.sin(f.aim) * L); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }
    if (f.parryT > 0) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.strokeStyle = alpha('#ffe6a0', 0.9); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 34, f.aim - 0.9, f.aim + 0.9); ctx.stroke(); ctx.restore();
    }
    if (f.cloak?.magnet) {
      const push = f.polarity === 1;
      ctx.save(); ctx.translate(f.x, f.y); ctx.strokeStyle = alpha(push ? '#c4263d' : '#3d5c8c', 0.35); ctx.lineWidth = 2;
      const k = (time * 0.8) % 1, r = push ? 30 + k * 160 : 190 - k * 160;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (f.staticN > 0) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.strokeStyle = alpha(STATIC, 0.6); ctx.lineWidth = 1.4;
      for (let i = 0; i < f.staticN * 2; i++) { const g = time * 6 + i * 2.2, r = 26; ctx.beginPath(); ctx.moveTo(Math.cos(g) * r, Math.sin(g) * r); ctx.lineTo(Math.cos(g + 0.2) * (r + 6), Math.sin(g + 0.2) * (r + 6)); ctx.lineTo(Math.cos(g + 0.35) * (r + 2), Math.sin(g + 0.35) * (r + 2)); ctx.stroke(); }
      ctx.restore();
    }
    if (f.iceHp > 0 && f.cloak?.rimeglass) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.strokeStyle = alpha(ICE, 0.7); ctx.lineWidth = 2;
      ctx.beginPath(); for (let i = 0; i <= 8; i++) { const g = i * TAU / 8, r = i % 2 ? 26 : 30; const x = Math.cos(g) * r, y = Math.sin(g) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); ctx.restore();
    }
    if (f.bark > 0 && f.cloak?.ironbark) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.strokeStyle = alpha('#8a6a42', 0.7); ctx.lineWidth = 2.4;
      for (let i = 0; i < f.bark; i++) { ctx.beginPath(); ctx.arc(0, 0, 28, i * TAU / 4 + 0.2, i * TAU / 4 + 1.3); ctx.stroke(); }
      ctx.restore();
    }
    if (f.shield > 0) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.strokeStyle = alpha(GOLD, 0.25 + 0.5 * f.shield / 45); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (f.coins > 0 && f.cloak?.gilded) {
      for (let i = 0; i < f.coins; i++) { const g = time * 2 + i * TAU / f.coins; dot(ctx, f.x + Math.cos(g) * 24, f.y + Math.sin(g) * 24, 3, GOLD); }
    }
  }
}

// Telegraphs for the abyss spells while they charge (ground plane).
export function drawAbyssTelegraph(A, ctx, f, k, col) {
  const kind = spellKind(f.loadout.spell), sp = SPELLS[f.loadout.spell];
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim), px = -ay, py = ax;
  const dashed = (fn, c = col, w = 2) => { ctx.save(); ctx.strokeStyle = alpha(c, 0.2 + 0.5 * k); ctx.lineWidth = w; ctx.setLineDash([6, 6]); ctx.beginPath(); fn(); ctx.stroke(); ctx.setLineDash([]); ctx.restore(); };
  const circ = (x, y, r) => ctx.arc(x, y, r, 0, TAU);
  switch (kind) {
    case 'sunbeam': dashed(() => { ctx.moveTo(f.x + ax * 22, f.y + ay * 22); ctx.lineTo(f.x + ax * sp.length, f.y + ay * sp.length); }, SUN, 2 + 10 * k); return true;
    case 'rootburst': dashed(() => circ(f.x + ax * 30, f.y + ay * 30, 16), '#8a6a4a'); return true;
    case 'bastion': dashed(() => { for (let i = 0; i < 4; i++) { const g = f.aim + i * Math.PI / 2, nx = Math.cos(g), ny = Math.sin(g); const cx = f.x + nx * sp.half, cy = f.y + ny * sp.half; ctx.moveTo(cx + ny * sp.len / 2, cy - nx * sp.len / 2); ctx.lineTo(cx - ny * sp.len / 2, cy + nx * sp.len / 2); } }); return true;
    case 'comet': dashed(() => circ(f.x, f.y, sp.orbit)); return true;
    case 'swarm': dashed(() => circ(f.x + ax * 80, f.y + ay * 80, sp.r)); return true;
    case 'chainsnare': dashed(() => { const cx = f.x + ax * sp.ahead, cy = f.y + ay * sp.ahead; ctx.moveTo(cx + px * sp.len / 2, cy + py * sp.len / 2); ctx.lineTo(cx - px * sp.len / 2, cy - py * sp.len / 2); }, '#a8a0b4', 3); return true;
    case 'sanctuary': dashed(() => circ(f.x, f.y, sp.r * (0.4 + 0.6 * k)), GOLD); return true;
    case 'glacier': dashed(() => { const x1 = f.x + ax * 20, y1 = f.y + ay * 20, h = sp.width / 2; ctx.moveTo(x1 + px * h, y1 + py * h); ctx.lineTo(x1 + px * h + ax * sp.len, y1 + py * h + ay * sp.len); ctx.lineTo(x1 - px * h + ax * sp.len, y1 - py * h + ay * sp.len); ctx.lineTo(x1 - px * h, y1 - py * h); ctx.closePath(); }, ICE); return true;
    case 'shadowswap': dashed(() => { ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + ax * 200, f.y + ay * 200); }, '#1a1222', 3); return true;
    case 'idol': dashed(() => circ(f.x + ax * sp.ahead, f.y + ay * sp.ahead, 20)); return true;
    case 'silence': dashed(() => circ(f.x, f.y, sp.r), '#c9b8ff'); return true;
    case 'blackhole': dashed(() => circ(f.x + ax * sp.ahead, f.y + ay * sp.ahead, sp.r), '#9a7ad8'); return true;
    case 'timeloop': dashed(() => circ(f.x, f.y, 30 + 10 * k), WISP); return true;
    case 'starburst': dashed(() => { const P = starPoints({ x: f.x + ax * sp.ahead, y: f.y + ay * sp.ahead, r: sp.r, ang: f.aim }); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }); return true;
    case 'bloodtie': dashed(() => { ctx.moveTo(f.x, f.y); ctx.arc(f.x, f.y, sp.range, f.aim - sp.half, f.aim + sp.half); ctx.closePath(); }, BLOOD); return true;
    case 'starfall': dashed(() => { for (let i = 0; i < sp.count; i++) { const d = sp.start + sp.gap * i; ctx.moveTo(f.x + ax * d + sp.r * 0.4, f.y + ay * d); circ(f.x + ax * d, f.y + ay * d, sp.r * 0.4); } }, RED); return true;
    case 'tempest': dashed(() => circ(f.x + ax * 60, f.y + ay * 60, sp.r), '#d8e8f0'); return true;
    case 'bramble': case 'oath': case 'phase': dashed(() => circ(f.x, f.y, 28 + 8 * k)); return true;
  }
  return false;
}

// One-off events. Returns true if it handled the event.
export function abyssEvent(A, e, snd, pan, shk) {
  const fx = A.fx, col = e.who !== undefined && e.who >= 0 ? A.col(e.who) : BONE;
  switch (e.type) {
    case 'sawRev': snd('swing', { weapon: 'dagger', pan }); return true;
    case 'sawBite': fx.sparks(e.x, e.y, 26, 0, -1, 3 + e.n, '#fff0b0', 260); if (e.n >= 5) fx.drops(e.x, e.y, 26, 0, -1, 2); return true;
    case 'sawJam': fx.sparks(e.x, e.y, 20, 0, -1, 16, CANDLE, 420); fx.label(e.x, e.y, 'Jammed', '#9d8fa6'); snd('clang', { pan }); fx.shake(0.25 * shk); return true;
    case 'zipline': snd('grasp', { pan }); return true;
    case 'gaffKick': fx.ring(e.x, e.y, 8, 50, 0.25, BONE, 4); fx.dust(e.x, e.y, 6, 30); fx.shake(0.3 * shk); snd('clang', { pan }); return true;
    case 'emberFlare': fx.ring(e.x, e.y, 10, 90, 0.4, '#ff8a3a', 6); fx.embers(e.x, e.y, 18, '#ff8a3a'); fx.label(e.x, e.y, `Flare x${e.n}`, '#ff8a3a'); fx.shake(0.3 * shk); snd('blast', { pan }); return true;
    case 'emberLeap': fx.effect({ kind: 'beam', x1: e.x, y1: e.y, x2: e.x2, y2: e.y2, dur: 0.16, color: '#ff8a3a' }); fx.embers(e.x2, e.y2, 5, '#ff8a3a'); return true;
    case 'starLand': fx.ring(e.x, e.y, 8, e.r + 10, 0.3, SUN, 4); fx.sparks(e.x, e.y, 10, 0, -1, 12, SUN, 300); snd('bloom', { pan }); return true;
    case 'drumBeat': fx.ring(e.x, e.y, 20, e.r, 0.36, CANDLE, 3 + e.n); if (e.n >= 2) fx.label(e.x, e.y, e.n >= 4 ? 'War beat' : `Beat x${e.n}`, CANDLE); fx.shake(0.12 * e.n * shk); snd('hit', { heavy: e.n >= 3, pan }); return true;
    case 'offBeat': fx.dust(e.x, e.y, 2, 10, '#8f8a7c', 5); return true;
    case 'rodPlant': fx.chunks(e.x, e.y, 6, '#6a6374'); fx.dust(e.x, e.y, 4, 20); snd('clang', { pan }); return true;
    case 'rodStrike': fx.effect({ kind: 'beam', x1: e.x, y1: e.y - 1, x2: e.x, y2: e.y - 700, dur: 0.3, color: STATIC }); fx.ring(e.x, e.y, 10, e.r, 0.35, STATIC, 5); fx.sparks(e.x, e.y, 10, 0, -1, 24, STATIC, 500); fx.shake(0.5 * shk); snd('blast', { pan }); return true;
    case 'stingLand': fx.ring(e.x, e.y, 6, e.r + 6, 0.25, '#8fe35a', 3); snd('swing', { weapon: 'rapier', pan }); return true;
    case 'toxin': fx.label(e.x, e.y, 'Fuse lit', '#8fe35a'); return true;
    case 'toxBurst': fx.ring(e.x, e.y, 8, 60, 0.35, '#8fe35a', 5); fx.drops(e.x, e.y, 30, 0, -1, 10, '#8fe35a'); fx.label(e.x, e.y, `Venom ${Math.round(e.dmg)}`, '#8fe35a'); snd('pop', { pan }); return true;
    case 'sunPark': fx.ring(e.x, e.y, 10, WEAPONS.sunglaive.sun.orbit, 0.3, SUN, 3); return true;
    case 'sunFade': fx.sparks(e.x, e.y, 20, 0, -1, 8, SUN, 200); return true;
    case 'doorKick': fx.dust(e.x, e.y, 10, 40, '#8f8a7c', 10); fx.label(e.x, e.y, 'Kicked', BONE); snd('wallFall', { pan }); return true;
    case 'doorCrash': fx.chunks(e.x, e.y, 12); fx.ring(e.x, e.y, 10, 70, 0.3, BONE, 5); fx.shake(0.5 * shk); snd('clang', { pan }); return true;
    case 'moonBind': fx.ring(e.x, e.y, 6, 40, 0.3, MOON, 3); fx.label(e.x, e.y, 'Bound', MOON); snd('grasp', { pan }); return true;
    case 'moonTighten': fx.sparks(e.x, e.y, 30, 0, -1, 4, MOON, 200); return true;
    case 'leapUp': fx.dust(e.x, e.y, 8, 30, '#8f8a7c', 9); snd('dash', { pan }); return true;
    case 'leapLand': fx.ring(e.x, e.y, 10, e.r + 20, 0.4, '#a88cff', 7); fx.chunks(e.x, e.y, 14); fx.dust(e.x, e.y, 14, e.r, '#6a5a7a', 12); fx.shake(0.7 * shk); snd('hit', { heavy: true, pan }); return true;
    case 'hexFlare': fx.ring(e.x, e.y, 10, 60, 0.3, HEX, 3); return true;
    case 'hexMark': fx.wisp(e.x, e.y, HEX); return true;
    case 'hexClose': fx.ring(e.x, e.y, 30, 6, 0.4, HEX, 5); fx.label(e.x, e.y, 'Hexed', HEX); snd('mark', { pan }); return true;
    case 'pinned': fx.label(e.x, e.y, 'Pinned', BONE); fx.chunks(e.x, e.y, 4, '#e6dcc4'); return true;
    case 'eclipse': fx.ring(e.x, e.y, 30, 8, 0.4, '#ffe8a0', 6); fx.ring(e.x, e.y, 10, 60, 0.4, '#0c0612', 6); fx.label(e.x, e.y, 'Eclipse', '#ffe8a0'); fx.shake(0.4 * shk); snd('blast', { pan }); return true;
    case 'heave': snd('swing', { weapon: 'anchor', pan }); return true;
    case 'scrape': fx.sparks(e.x, e.y, 6, 0, -1, 6, CANDLE, 260); fx.dust(e.x, e.y, 3, 14); snd('clang', { pan }); return true;
    case 'guardUp': return true;
    case 'parry': fx.sparks(e.x, e.y, 30, 0, -1, 14, '#ffe6a0', 380); fx.label(e.x, e.y, 'Parried', '#ffe6a0'); snd('clang', { pan }); return true;
    case 'riposte': fx.ring(e.x, e.y, 6, 46, 0.25, '#ffe6a0', 4); fx.label(e.x, e.y, 'Riposte', '#ffe6a0'); fx.shake(0.3 * shk); return true;
    case 'webSpin': fx.dust(e.x, e.y, 3, 10, '#e8e0f0', 5); return true;
    case 'webbed': fx.label(e.x, e.y, 'Stuck', '#e8e0f0'); snd('grasp', { pan }); return true;
    case 'webCrit': fx.ring(e.x, e.y, 6, 40, 0.25, BLOOD, 4); fx.label(e.x, e.y, 'Widow\'s bite', BLOOD); return true;
    case 'briarBurst': fx.chunks(e.x, e.y, 8, '#3e5a2e'); fx.ring(e.x, e.y, 8, 40, 0.25, '#c8b87a', 3); snd('bloom', { pan }); return true;
    case 'momentum': fx.dust(e.x, e.y, 2, 20, '#8f8a7c', 6); if (e.n >= 4) fx.label(e.x, e.y, `Momentum ${e.n}`, CANDLE); return true;
    case 'fling': fx.label(e.x, e.y, 'Flung', '#d8e8f0'); fx.dust(e.x, e.y, 6, 24); fx.shake(0.3 * shk); snd('dash', { pan }); return true;
    case 'prismRays': {
      const cs = ['#ff8a9a', '#ffd27a', '#9ff08a', '#8acfff', '#c39aff'];
      e.segs.forEach(([x1, y1, x2, y2], i) => fx.effect({ kind: 'beam', x1, y1, x2, y2, dur: 0.22, color: cs[i % cs.length] }));
      snd('blast', { pan });
      return true;
    }
    case 'frogLand': fx.ring(e.x, e.y, 6, e.r + 6, 0.25, STATIC, 3); fx.sparks(e.x, e.y, 6, 0, -1, 8, STATIC, 260); snd('pop', { pan }); return true;
    case 'tarStick': fx.label(e.x, e.y, 'Tarred', '#9d8fa6'); fx.drops(e.x, e.y, 30, 0, -1, 6, TAR); snd('pop', { pan }); return true;
    case 'tarLand': fx.drops(e.x, e.y, 10, 0, -1, 6, TAR); return true;
    case 'tarBurst': fx.ring(e.x, e.y, 10, e.r, 0.3, '#6a5a74', 6); fx.drops(e.x, e.y, 20, 0, -1, 14, TAR); fx.shake(0.35 * shk); snd('blast', { pan }); return true;
    case 'nestLand': fx.dust(e.x, e.y, 8, 30, '#8a6a42', 9); snd('pop', { pan }); return true;
    case 'antBite': fx.drops(e.x, e.y, 18, 0, -1, 2); return true;
    case 'sunbeam': snd('blast', { pan }); return true;
    case 'burrowStart': fx.dust(e.x, e.y, 6, 20, '#8a6a4a', 8); return true;
    case 'burrowFizzle': fx.dust(e.x, e.y, 4, 14, '#8a6a4a', 6); return true;
    case 'uplift': fx.chunks(e.x, e.y, 14, '#7a5a34'); fx.dust(e.x, e.y, 12, 40, '#8a6a4a', 12); fx.label(e.x, e.y, 'Uprooted', '#c8a070'); fx.shake(0.5 * shk); snd('bloom', { pan }); return true;
    case 'cometCall': case 'cometFly': snd('seeker', { pan }); return true;
    case 'cometHit': fx.ring(e.x, e.y, 8, 50, 0.3, '#ffe8a0', 4); fx.sparks(e.x, e.y, 20, 0, -1, 14, '#ffe8a0', 400); return true;
    case 'swarmOut': for (let i = 0; i < 4; i++) fx.wisp(e.x, e.y, '#cfc4b0'); snd('seeker', { pan }); return true;
    case 'snareLay': snd('clang', { pan }); return true;
    case 'snared': fx.effect({ kind: 'tendril', x1: e.x2, y1: e.y2, x2: e.x, y2: e.y, caught: true, dur: 0.35, color: '#a8a0b4', seed: Math.random() * 10 }); fx.label(e.x, e.y, 'Snared', '#a8a0b4'); snd('grasp', { pan }); return true;
    case 'sanctRise': fx.ring(e.x, e.y, 10, e.r, 0.45, GOLD, 4); snd('mend', { pan }); return true;
    case 'sanctHold': fx.wisp(e.x, e.y, GOLD); return true;
    case 'glacier': fx.effect({ kind: 'beam', x1: e.x, y1: e.y, x2: e.x2, y2: e.y2, dur: 0.25, color: ICE }); snd('blast', { pan }); return true;
    case 'shadeOut': fx.dust(e.x, e.y, 6, 20, '#1a1222', 8); return true;
    case 'shadeSwap': fx.effect({ kind: 'beam', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, dur: 0.2, color: '#5a4a70' }); fx.ring(e.x2, e.y2, 10, 80, 0.3, '#5a4a70', 5); fx.dust(e.x1, e.y1, 8, 20, '#1a1222', 9); snd('dash', { pan }); return true;
    case 'idolRise': fx.chunks(e.x, e.y, 6); snd('wall', { pan }); return true;
    case 'idolFall': fx.chunks(e.x, e.y, 8); fx.dust(e.x, e.y, 6, 20); return true;
    case 'idolGaze': fx.ring(e.x, e.y, 6, 30, 0.2, '#c9b8ff', 3); snd('seeker', { pan }); return true;
    case 'deadAir': fx.ring(e.x, e.y, e.r, 10, 0.5, '#c9b8ff', 4); fx.label(e.x, e.y, 'Dead silence', '#c9b8ff'); snd('mark', { pan }); return true;
    case 'holeOpen': fx.ring(e.x, e.y, e.r * 2, 4, 0.4, '#9a7ad8', 4); snd('mark', { pan }); return true;
    case 'swallow': fx.wisp(e.x, e.y, '#9a7ad8'); return true;
    case 'holeClose': fx.ring(e.x, e.y, 6, 90, 0.35, '#9a7ad8', 5); if (e.n > 3) fx.label(e.x, e.y, `Spat ${e.n}`, '#c9a8ff'); fx.shake(0.3 * shk); snd('blast', { pan }); return true;
    case 'loopStart': fx.ring(e.x, e.y, 6, 40, 0.4, WISP, 3); fx.label(e.x, e.y, 'Remembering', WISP); return true;
    case 'loopSwing': fx.effect({ kind: 'slash', x: e.x, y: e.y, aim: e.aim, arc: 2.2, reach: 80, dir: e.combo % 2 ? -1 : 1, dur: 0.16, color: WISP, heavy: false, weapon: 'sword', who: e.who }); return true;
    case 'constellation': fx.ring(e.x, e.y, e.r, 10, 0.4, '#fff4d0', 4); fx.label(e.x, e.y, 'Constellation', '#fff4d0'); snd('mark', { pan }); return true;
    case 'starCut': fx.sparks(e.x, e.y, 20, 0, -1, 8, '#fff4d0', 300); return true;
    case 'tie': snd('grasp', { pan }); return true;
    case 'brambleStart': fx.ring(e.x, e.y, 10, 40, 0.3, '#4a6a34', 3); return true;
    case 'oathSworn': fx.ring(e.x, e.y, 40, 10, 0.4, BLOOD, 4); fx.label(e.x, e.y, 'Sworn', BLOOD); snd('mark', { pan }); return true;
    case 'oathTick': fx.sparks(e.x, e.y, 50, 0, -1, 3, BLOOD, 160); return true;
    case 'oathKept': fx.ring(e.x, e.y, 10, 80, 0.45, BLOOD, 6); fx.label(e.x, e.y, 'Oath kept', BLOOD); fx.shake(0.4 * shk); snd('blast', { pan }); return true;
    case 'oathBroken': fx.label(e.x, e.y, 'Oath broken', '#9d8fa6'); fx.drops(e.x, e.y, 30, 0, -1, 10); snd('lose', { pan }); return true;
    case 'phaseIn': fx.ring(e.x, e.y, 10, 40, 0.3, col, 3); snd('dash', { pan }); return true;
    case 'phaseOut': return true;
    case 'riftSnap': fx.effect({ kind: 'beam', x1: e.x, y1: e.y, x2: e.x2, y2: e.y2, dur: 0.18, color: col }); return true;
    case 'starfall': snd('mark', { pan }); return true;
    case 'starImpact': fx.ring(e.x, e.y, 6, e.r + 8, 0.25, '#fff0b0', 4); fx.sparks(e.x, e.y, 10, 0, -1, 8, '#fff0b0', 300); fx.shake(0.12 * shk); snd('bloom', { pan }); return true;
    case 'twisterOut': snd('dash', { pan }); return true;
    case 'caught': fx.label(e.x, e.y, 'Caught', '#d8e8f0'); return true;
    case 'topple': {
      const mx = (e.x1 + e.x2) / 2 + e.nx * e.fall * 0.5, my = (e.y1 + e.y2) / 2 + e.ny * e.fall * 0.5;
      fx.chunks(mx, my, 14); fx.dust(mx, my, 12, 60, '#8f8a7c', 12); fx.shake(0.35 * shk); snd('wallFall', { pan });
      return true;
    }
    case 'manaShield': fx.ring(e.x, e.y, 10, 36, 0.2, '#7ad8ff', 3); return true;
    case 'moonRise': if (A.world?.fighters?.[0]) fx.label(A.cam.x, A.cam.y, 'The blood moon rises', BLOOD); snd('mark', {}); return true;
    case 'moonSet': return true;
    case 'staticUp': fx.sparks(e.x, e.y, 20, 0, -1, 3 * e.n, STATIC, 200); return true;
    case 'tombRise': fx.chunks(e.x, e.y, 10); fx.label(e.x, e.y, 'A grave rises', '#c9b8ff'); snd('wall', { pan }); return true;
    case 'tombHold': fx.label(e.x, e.y, 'The grave holds', '#c9b8ff'); return true;
    case 'tombBreak': fx.chunks(e.x, e.y, 14); fx.dust(e.x, e.y, 10, 40); snd('wallFall', { pan }); return true;
    case 'foresee': fx.wisp(e.x, e.y, '#2a6a8c'); return true;
    case 'fade': fx.dust(e.x, e.y, 4, 20, '#d8e0f0', 8); return true;
    case 'coin': fx.sparks(e.x, e.y, 10, 0, -1, 4, GOLD, 200); snd('pick', { pan }); return true;
    case 'barkGrow': return true;
    case 'barkChip': fx.chunks(e.x, e.y, 5, '#8a6a42'); return true;
    case 'miracle': fx.ring(e.x, e.y, 10, 70, 0.45, GOLD, 5); fx.label(e.x, e.y, `Miracle +${Math.round(e.amount)}`, GOLD); snd('mend', { pan }); return true;
    case 'miracleReady': fx.wisp(e.x, e.y, GOLD); return true;
    case 'iceShatter': fx.ring(e.x, e.y, 10, e.r, 0.4, ICE, 6); fx.chunks(e.x, e.y, 14, '#dff4ff'); fx.label(e.x, e.y, 'Shattered', ICE); fx.shake(0.4 * shk); snd('clang', { pan }); return true;
    case 'iceRegrow': fx.ring(e.x, e.y, 40, 26, 0.3, ICE, 3); return true;
    case 'spellEcho': fx.ring(e.x, e.y, 6, 40, 0.3, WISP, 3); return true;
    case 'warCry': fx.ring(e.x, e.y, 10, e.r, 0.45, BLOOD, 6); fx.label(e.x, e.y, 'War cry', BLOOD); fx.shake(0.4 * shk); snd('ring', { pan }); return true;
    case 'caltrop': fx.chunks(e.x, e.y, 4, '#d8ecff'); return true;
    case 'eclipseSwap': fx.ring(e.x, e.y, 60, 10, 0.5, '#ffe8a0', 6); fx.label(e.x, e.y, `Eclipse +${Math.round(e.amount)}`, '#ffe8a0'); snd('mend', { pan }); return true;
    case 'wallRise': return false;
    case 'wallFall': return !!e.quiet;
  }
  return false;
}
