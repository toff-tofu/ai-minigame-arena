// Art for the deep kit (levels 51 to 90): ten weapons, five spell tarots and
// twenty cloaks. Weapons draw along +x from the grip like the rest; spell
// icons fill the same 64-unit tarot window; cloaks give a hem for the robe,
// a sigil sewn on its front and, for some, something that hangs around the
// vessel (a wisp, a cloud of miasma, a banner).

import { INK, BONE, BLOOD, CANDLE, WISP, alpha, mix, ellipsePath, bez, taper, shade3, glow, inkStroke } from './art.js';

const TAU = Math.PI * 2;
function paint(ctx, parts, ol, F) {
  for (const [p] of parts) inkStroke(ctx, p, ol * 2);
  for (const [p, c] of parts) { ctx.fillStyle = F(c); ctx.fill(p); }
}
const poly = (pts) => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };

// ---------------------------------------------------------------- weapons

export const DEEP_WEAPONS = {
  cleaver(ctx, ol, flash, F) {
    const grip = new Path2D(); grip.roundRect(-7, -2.6, 16, 5.2, 2.2);
    const blade = poly([[8, -4], [44, -5.5], [46, -3], [45, 15], [10, 13], [8, 8]]);
    const bolster = new Path2D(); bolster.roundRect(6.5, -4.5, 4, 9, 1.2);
    paint(ctx, [[grip, '#4a3226'], [blade, '#cfc8bd'], [bolster, '#8a8290']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(blade);
      ctx.fillStyle = '#9d95a6'; ctx.fillRect(8, -6, 40, 6);
      ctx.fillStyle = alpha(BLOOD, 0.85);
      ctx.beginPath(); ctx.moveTo(12, 13); ctx.quadraticCurveTo(26, 9, 45, 12); ctx.lineTo(45, 16); ctx.lineTo(12, 16); ctx.closePath(); ctx.fill();
      for (const [x, l] of [[18, 4], [29, 6], [38, 3]]) { ctx.beginPath(); ctx.ellipse(x, 11 - l / 2, 1.2, l / 2, 0, 0, TAU); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(39, 1, 2.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 0.8;
      for (const x of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(x, -2.6); ctx.lineTo(x + 1.6, 2.6); ctx.stroke(); }
    }
  },
  harpoon(ctx, ol, flash, F) {
    const shaft = new Path2D(); shaft.roundRect(-12, -1.8, 56, 3.6, 1.8);
    const head = poly([[42, -2.4], [52, -2], [62, 0], [52, 2], [42, 2.4]]);
    const barbs = poly([[48, -2], [42, -8], [45, -2.2], [45, 2.2], [42, 8], [48, 2]]);
    const coil = ellipsePath(-2, 4, 6, 3.2);
    paint(ctx, [[shaft, '#5a3f2c'], [coil, '#a08458'], [barbs, '#8a8290'], [head, '#d8d2c8']], ol, F);
    if (!flash) {
      ctx.strokeStyle = '#6a5038'; ctx.lineWidth = 0.8;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(-2, 4, 6 - i * 1.6, 3.2 - i * 0.8, 0, 0, TAU); ctx.stroke(); }
      ctx.strokeStyle = alpha(WISP, 0.8); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(46, 0); ctx.lineTo(58, 0); ctx.stroke();
    }
  },
  censer(ctx, ol, flash, F) {
    const grip = new Path2D(); grip.roundRect(-6, -2, 10, 4, 2);
    const links = [];
    for (let i = 0; i < 5; i++) links.push(ellipsePath(7 + i * 4.4, Math.sin(i * 1.1) * 1.2, 2.4, 1.4, i % 2 ? 1.3 : 0));
    const bowl = new Path2D(); bowl.moveTo(26, 2); bowl.quadraticCurveTo(26, 14, 36, 14); bowl.quadraticCurveTo(46, 14, 46, 2); bowl.closePath();
    const dome = new Path2D(); dome.moveTo(27, 2); dome.quadraticCurveTo(28, -10, 36, -11); dome.quadraticCurveTo(44, -10, 45, 2); dome.closePath();
    const finial = ellipsePath(36, -12.5, 2.2, 2.2);
    paint(ctx, [[grip, '#3a2436'], ...links.map((l) => [l, '#c08a2b']), [bowl, '#b07d2a'], [dome, '#d6a443'], [finial, CANDLE]], ol, F);
    if (!flash) {
      ctx.fillStyle = INK;
      for (const [x, y] of [[31, -3], [36, -6], [41, -3], [33.5, 1], [38.5, 1]]) { ctx.beginPath(); ctx.arc(x, y, 1.1, 0, TAU); ctx.fill(); }
      glow(ctx, 36, -2, 9, '#ffcf6a', 0.3);
      ctx.strokeStyle = alpha('#d8d0e8', 0.55); ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(36, -14); ctx.bezierCurveTo(31, -19, 41, -22, 35, -28); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(41, -10); ctx.bezierCurveTo(46, -15, 42, -19, 47, -23); ctx.stroke();
    }
  },
  sling(ctx, ol, flash, F) {
    const grip = new Path2D(); grip.roundRect(-6, -2.2, 9, 4.4, 2);
    const cordA = taper(bez([2, -1], [10, -8], [18, -9], [24, -6], 12), 1.2, 1.2);
    const cordB = taper(bez([2, 1], [10, 8], [18, 9], [24, 6], 12), 1.2, 1.2);
    const pouch = ellipsePath(26, 0, 6, 7.5);
    const stone = ellipsePath(27, 0, 4.2, 4);
    paint(ctx, [[grip, '#5a3f2c'], [cordA, '#8a6a4a'], [cordB, '#8a6a4a'], [pouch, '#7a5236'], [stone, '#7f788b']], ol, F);
    if (!flash) {
      ctx.fillStyle = alpha(BONE, 0.6); ctx.beginPath(); ctx.arc(25.8, -1.3, 1.3, 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha(WISP, 0.5); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(14, 0, 22, -0.6, 0.6); ctx.stroke();
    }
  },
  gong(ctx, ol, flash, F) {
    const pole = new Path2D(); pole.roundRect(-8, -2.2, 34, 4.4, 2);
    const ring = new Path2D(); ring.arc(40, 0, 15.5, 0, TAU); ring.arc(40, 0, 13, 0, TAU, true);
    const disc = ellipsePath(40, 0, 13, 13);
    const fork = poly([[24, -2], [26, -16], [28.5, -16], [27, -2], [27, 2], [28.5, 16], [26, 16], [24, 2]]);
    paint(ctx, [[pole, '#3a2a22'], [fork, '#5f5869'], [disc, '#c99a3c']], ol, F);
    inkStroke(ctx, ring, ol * 2); ctx.fillStyle = F('#7a5a24'); ctx.fill(ring, 'evenodd');
    if (!flash) {
      ctx.strokeStyle = alpha('#fff0c2', 0.55); ctx.lineWidth = 0.9;
      for (const r of [4, 8, 11]) { ctx.beginPath(); ctx.arc(40, 0, r, -2.4, -0.6); ctx.stroke(); }
      ctx.fillStyle = '#e8c06a'; ctx.beginPath(); ctx.arc(40, 0, 3.4, 0, TAU); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
      glow(ctx, 40, 0, 16, CANDLE, 0.2);
    }
  },
  stormlance(ctx, ol, flash, F) {
    const shaft = new Path2D(); shaft.roundRect(-12, -2, 48, 4, 2);
    const vamp = poly([[18, -2], [26, -7.5], [28, -7.5], [28, 7.5], [26, 7.5], [18, 2]]);
    const tip = poly([[28, -5], [62, 0], [28, 5]]);
    paint(ctx, [[shaft, '#2f2934'], [vamp, '#5d6b7c'], [tip, '#c8d6e2']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(tip); ctx.fillStyle = '#8796a6'; ctx.fillRect(28, 0, 36, 6); ctx.restore();
      ctx.strokeStyle = '#bfe6ff'; ctx.lineWidth = 1.2; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(30, -1); ctx.lineTo(36, 1.5); ctx.lineTo(40, -1); ctx.lineTo(46, 1); ctx.lineTo(52, -0.5); ctx.stroke();
      glow(ctx, 44, 0, 13, '#7fd0ff', 0.45);
      ctx.strokeStyle = CANDLE; ctx.lineWidth = 1; for (const x of [-6, -2, 2]) { ctx.beginPath(); ctx.moveTo(x, -2); ctx.lineTo(x + 1.6, 2); ctx.stroke(); }
    }
  },
  fangs(ctx, ol, flash, F) {
    const knuckle = new Path2D(); knuckle.roundRect(-4, -7, 9, 14, 3.5);
    const fangA = new Path2D(); fangA.moveTo(4, -6.5); fangA.bezierCurveTo(14, -8, 24, -5, 28, 1); fangA.bezierCurveTo(20, -2, 13, -3, 4, -2.5); fangA.closePath();
    const fangB = new Path2D(); fangB.moveTo(4, 6.5); fangB.bezierCurveTo(14, 8, 22, 6, 25, 1.5); fangB.bezierCurveTo(18, 3.5, 12, 3, 4, 2.5); fangB.closePath();
    paint(ctx, [[knuckle, '#3c4a2a'], [fangA, '#efe6cf'], [fangB, '#efe6cf']], ol, F);
    if (!flash) {
      ctx.fillStyle = '#8fe35a';
      ctx.beginPath(); ctx.ellipse(28.5, 3.5, 1.4, 2.4, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(25.5, 4.5, 1.1, 0, TAU); ctx.fill();
      glow(ctx, 27, 3, 7, '#8fe35a', 0.4);
      ctx.fillStyle = '#5a6e3a'; for (const y of [-4, 0, 4]) { ctx.beginPath(); ctx.arc(0.5, y, 1.2, 0, TAU); ctx.fill(); }
    }
  },
  crescent(ctx, ol, flash, F) {
    const shaft = new Path2D(); shaft.roundRect(-10, -1.9, 44, 3.8, 1.9);
    const moon = new Path2D();
    moon.moveTo(32, -18); moon.bezierCurveTo(52, -14, 52, 14, 32, 18); moon.bezierCurveTo(42, 8, 42, -8, 32, -18); moon.closePath();
    const collar = new Path2D(); collar.roundRect(30, -3.6, 6, 7.2, 1.4);
    paint(ctx, [[shaft, '#3d3346'], [moon, '#e4ecf2'], [collar, '#9d95a6']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(moon); ctx.fillStyle = '#b6c4d2'; ctx.beginPath(); ctx.ellipse(37, 6, 8, 12, 0, 0, TAU); ctx.fill(); ctx.restore();
      glow(ctx, 42, 0, 15, '#cfe6ff', 0.4);
      ctx.fillStyle = BONE; for (const [x, y] of [[46, -10], [48, 8]]) { ctx.beginPath(); ctx.arc(x, y, 1, 0, TAU); ctx.fill(); }
    }
  },
  coffin(ctx, ol, flash, F) {
    const grip = new Path2D(); grip.roundRect(-6, -2, 10, 4, 2);
    const lid = poly([[4, -6], [12, -11], [40, -9], [44, -4], [44, 4], [40, 9], [12, 11], [4, 6]]);
    paint(ctx, [[grip, '#3a2436'], [lid, '#4a3426']], ol, F);
    if (!flash) {
      ctx.save(); ctx.clip(lid); ctx.fillStyle = '#5e4330'; ctx.fillRect(4, -12, 44, 9); ctx.restore();
      ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 0.7;
      for (const y of [-5, 0, 5]) { ctx.beginPath(); ctx.moveTo(8, y); ctx.lineTo(42, y * 0.8); ctx.stroke(); }
      ctx.strokeStyle = CANDLE; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(34, 0); ctx.moveTo(22, -6); ctx.lineTo(22, 6); ctx.stroke();
      ctx.fillStyle = '#9d95a6'; for (const [x, y] of [[8, -4], [8, 4], [41, -3], [41, 3]]) { ctx.beginPath(); ctx.arc(x, y, 1.1, 0, TAU); ctx.fill(); }
    }
  },
  kusari(ctx, ol, flash, F) {
    const grip = new Path2D(); grip.roundRect(-6, -2, 14, 4, 2);
    const blade = new Path2D(); blade.moveTo(7, -1.5); blade.bezierCurveTo(10, -8, 18, -14, 26, -13); blade.bezierCurveTo(20, -10, 14, -5, 9, 1.5); blade.closePath();
    const links = [];
    for (let i = 0; i < 6; i++) links.push(ellipsePath(-9 - i * 3.6, 3 + Math.sin(i * 0.8) * 3 + i * 1.2, 2.2, 1.3, i % 2 ? 1.2 : 0.2));
    const weight = ellipsePath(-31, 13, 3.6, 3.6);
    paint(ctx, [...links.map((l) => [l, '#8a8290']), [weight, '#5f5869'], [grip, '#2f2934'], [blade, '#dcd6cc']], ol, F);
    if (!flash) {
      ctx.strokeStyle = alpha(BLOOD, 0.85); ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(12, -4); ctx.quadraticCurveTo(17, -10, 24, -12); ctx.stroke();
      ctx.strokeStyle = '#c08a2b'; ctx.lineWidth = 0.8; for (const x of [-3, 1, 5]) { ctx.beginPath(); ctx.moveTo(x, -2); ctx.lineTo(x + 1.5, 2); ctx.stroke(); }
    }
  },
};
// Scale and offset to fit each one in a tarot window: [scale, dx, dy].
export const DEEP_FIT = {
  cleaver: [1.0, -18, -4], harpoon: [0.72, -24, 0], censer: [0.95, -18, 4], sling: [1.35, -12, 0], gong: [0.9, -18, 0],
  stormlance: [0.72, -24, 0], fangs: [1.45, -12, 0], crescent: [0.92, -18, 0], coffin: [1.05, -18, 0], kusari: [1.1, -2, -4],
};

// ---------------------------------------------------------------- spell tarots

export const DEEP_SPELL_ICONS = {
  blink(ctx, color) {
    // A torn fold in the air with a fading afterimage beside it.
    for (let i = 3; i >= 1; i--) {
      ctx.fillStyle = alpha(color, 0.12 * i);
      ctx.beginPath(); ctx.ellipse(-16 + i * 4, 6, 8, 12, 0, 0, TAU); ctx.fill();
    }
    const rift = new Path2D();
    rift.moveTo(10, -26); rift.bezierCurveTo(22, -10, 22, 10, 10, 26); rift.bezierCurveTo(2, 10, 2, -10, 10, -26); rift.closePath();
    inkStroke(ctx, rift, 3.2);
    const g = ctx.createLinearGradient(4, 0, 20, 0);
    g.addColorStop(0, '#1a0f24'); g.addColorStop(0.5, '#3d2160'); g.addColorStop(1, '#1a0f24');
    ctx.fillStyle = g; ctx.fill(rift);
    ctx.strokeStyle = alpha(color, 0.9); ctx.lineWidth = 1.6; ctx.stroke(rift);
    glow(ctx, 11, 0, 16, color, 0.4);
    ctx.fillStyle = BONE;
    for (const [x, y] of [[10, -12], [12, 2], [9, 14]]) { ctx.beginPath(); ctx.arc(x, y, 1.2, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = alpha(BONE, 0.7); ctx.lineWidth = 1.4; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(-22, 20); ctx.quadraticCurveTo(-6, 28, 6, 18); ctx.stroke(); ctx.setLineDash([]);
  },
  meteor(ctx, color) {
    ctx.strokeStyle = alpha(BLOOD, 0.8); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(8, 22, 20, 7, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(8, 22, 11, 3.6, 0, 0, TAU); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const p = taper(bez([-28 + i * 3, -28 + i * 2], [-16, -16], [-6, -4], [4, 4], 10), 0.6, 5 - i);
      ctx.fillStyle = alpha(i % 2 ? '#ffcf6a' : '#ff6a2a', 0.5);
      ctx.fill(p);
    }
    const rock = new Path2D();
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, r = 9 + (i % 3) * 1.6; const x = 6 + Math.cos(a) * r, y = 6 + Math.sin(a) * r; if (i) rock.lineTo(x, y); else rock.moveTo(x, y); }
    rock.closePath();
    inkStroke(ctx, rock, 3);
    shade3(ctx, rock, '#5a4646', '#2a1a1a', '#8a6a5a', 2, 1);
    ctx.strokeStyle = '#ffb04a'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(2, 2); ctx.lineTo(7, 6); ctx.lineTo(5, 11); ctx.moveTo(9, 0); ctx.lineTo(12, 5); ctx.stroke();
    glow(ctx, 6, 6, 18, '#ff8a3a', 0.45);
  },
  link(ctx, color) {
    // Two hearts bound by a chain.
    const heart = (x, y, s) => { const h = new Path2D(); h.moveTo(x, y + 8 * s); h.bezierCurveTo(x - 12 * s, y, x - 8 * s, y - 10 * s, x, y - 4 * s); h.bezierCurveTo(x + 8 * s, y - 10 * s, x + 12 * s, y, x, y + 8 * s); h.closePath(); return h; };
    const a = heart(-14, -8, 1), b = heart(14, 10, 1);
    for (const [h, c] of [[a, BLOOD], [b, '#7a5ab8']]) { inkStroke(ctx, h, 3); shade3(ctx, h, c, mix(c, INK, 0.4), mix(c, '#ffffff', 0.4), 2, 1); }
    for (let i = 0; i < 4; i++) {
      const x = -6 + i * 5, y = -1 + i * 4.5;
      const l = ellipsePath(x, y, 3.4, 2, 0.75 + (i % 2) * 1.2);
      inkStroke(ctx, l, 2.2); ctx.strokeStyle = '#c8c0d0'; ctx.lineWidth = 1.3; ctx.stroke(l);
    }
    glow(ctx, 0, 0, 22, color, 0.25);
  },
  ward(ctx, color) {
    ctx.strokeStyle = alpha(color, 0.85); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 25, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 20, 0, TAU); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, x = Math.cos(a) * 22.5, y = Math.sin(a) * 22.5;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);
      ctx.strokeStyle = BONE; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-1.6, -1.6); ctx.lineTo(0, 1.6); ctx.lineTo(1.6, -1.6); ctx.stroke();
      ctx.restore();
    }
    const shield = new Path2D(); shield.moveTo(0, -14); shield.lineTo(11, -9); shield.quadraticCurveTo(10, 8, 0, 15); shield.quadraticCurveTo(-10, 8, -11, -9); shield.closePath();
    inkStroke(ctx, shield, 3);
    shade3(ctx, shield, '#5a6e8a', '#34405a', '#8aa0c0', 2, 1);
    const eye = ellipsePath(0, 0, 6, 3.6); inkStroke(ctx, eye, 1.8); ctx.fillStyle = BONE; ctx.fill(eye);
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, TAU); ctx.fill();
    glow(ctx, 0, 0, 20, color, 0.3);
  },
  gale(ctx, color) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const y = -18 + i * 11;
      ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-26, y); ctx.bezierCurveTo(-8, y - 6, 8, y + 6, 20 - i * 2, y); ctx.stroke();
      ctx.strokeStyle = i % 2 ? '#d8f0ff' : color; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(20 - i * 2, y - 4, 4, Math.PI / 2, Math.PI * 2.1); ctx.stroke();
    }
    // A deflected arrow turning back.
    ctx.save(); ctx.translate(-14, 22); ctx.rotate(Math.PI + 0.3);
    ctx.strokeStyle = INK; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke();
    ctx.strokeStyle = BONE; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = BONE; ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(8, -3); ctx.lineTo(8, 3); ctx.closePath(); ctx.fill();
    ctx.restore();
  },
};

// ---------------------------------------------------------------- cloaks

// Each hem continues the robe outline from (-18,-19) on the left down
// around the bottom to (18,-19) on the right.
const zig = (p, pts) => { for (const [x, y] of pts) p.lineTo(x, y); };
const qs = (p, list) => { for (const [cx, cy, x, y] of list) p.quadraticCurveTo(cx, cy, x, y); };
export const DEEP_HEMS = {
  mirror(p) { p.lineTo(-20, -6); zig(p, [[-16, -2], [-13, -5], [-9, -1], [-5, -4], [0, 0], [5, -4], [9, -1], [13, -5], [16, -2], [20, -6]]); p.lineTo(18, -19); },
  hourglass(p) { p.quadraticCurveTo(-14, -12, -24, -3); p.quadraticCurveTo(0, 1, 24, -3); p.quadraticCurveTo(14, -12, 18, -19); },
  wisp(p) { p.quadraticCurveTo(-21, -10, -20, -5); qs(p, [[-18, 2, -14, -4], [-11, 3, -7, -3], [-3, 4, 0, -2], [3, 4, 7, -3], [11, 3, 14, -4], [18, 2, 20, -5]]); p.quadraticCurveTo(21, -10, 18, -19); },
  plague(p) { p.lineTo(-20, -6); zig(p, [[-19, 3], [-16, -4], [-13, 4], [-10, -5], [-6, 2], [-2, -5], [1, 5], [5, -4], [9, 3], [12, -5], [15, 4], [18, -3], [20, -6]]); p.lineTo(18, -19); },
  glass(p) { p.lineTo(-21, -9); zig(p, [[-15, -2], [-6, -4], [0, 1], [7, -3], [15, -1], [21, -8]]); p.lineTo(18, -19); },
  phoenix(p) { p.quadraticCurveTo(-22, -12, -24, -9); qs(p, [[-20, -1, -15, -6], [-13, 0, -8, -5], [-5, 2, 0, -3], [5, 2, 8, -5], [13, 0, 15, -6], [20, -1, 24, -9]]); p.quadraticCurveTo(22, -12, 18, -19); },
  vampire(p) { p.lineTo(-22, -4); qs(p, [[-17, -10, -11, -2], [-6, -9, 0, -1], [6, -9, 11, -2], [17, -10, 22, -4]]); p.lineTo(18, -19); },
  wolf(p) { p.lineTo(-20, -6); for (let i = 0; i <= 16; i++) { const x = -20 + i * 2.5; p.lineTo(x, i % 2 ? -1 - (i % 3) : -5); } p.lineTo(18, -19); },
  shell(p) { p.bezierCurveTo(-24, -12, -22, 0, 0, 0); p.bezierCurveTo(22, 0, 24, -12, 18, -19); },
  dice(p) { p.lineTo(-20, -6); zig(p, [[-20, -1], [-14, -1], [-14, -4], [-8, -4], [-8, 0], [-2, 0], [-2, -3], [4, -3], [4, 0], [10, 0], [10, -4], [16, -4], [16, -1], [20, -1], [20, -6]]); p.lineTo(18, -19); },
  storm(p) { p.lineTo(-21, -7); zig(p, [[-17, -1], [-15, -5], [-10, 2], [-8, -4], [-3, 3], [0, -3], [4, 3], [7, -4], [11, 2], [14, -5], [18, -1], [21, -7]]); p.lineTo(18, -19); },
  ghost(p) { p.quadraticCurveTo(-24, -6, -22, 4); p.quadraticCurveTo(-16, -6, -10, 2); p.quadraticCurveTo(-4, -6, 0, 6); p.quadraticCurveTo(4, -6, 10, 2); p.quadraticCurveTo(16, -6, 22, 4); p.quadraticCurveTo(24, -6, 18, -19); },
  echo(p) { p.quadraticCurveTo(-21, -11, -20, -4); for (let i = 1; i <= 10; i++) { const x = -20 + i * 4; p.quadraticCurveTo(x - 2, i % 2 ? 0 : -6, x, -3); } p.quadraticCurveTo(21, -11, 18, -19); },
  lodestone(p) { p.lineTo(-19, -3); zig(p, [[-14, -3], [-14, 1], [-9, 1], [-9, -3], [9, -3], [9, 1], [14, 1], [14, -3], [19, -3]]); p.lineTo(18, -19); },
  hoarfrost(p) { p.lineTo(-20, -6); zig(p, [[-18, 2], [-16, -5], [-13, 5], [-11, -5], [-8, 1], [-5, -5], [-2, 7], [1, -5], [4, 2], [7, -5], [10, 5], [13, -5], [16, 1], [18, -5], [20, -6]]); p.lineTo(18, -19); },
  banner(p) { p.lineTo(-19, -4); p.lineTo(-6, -4); p.lineTo(-5, 8); p.lineTo(0, 3); p.lineTo(5, 8); p.lineTo(6, -4); p.lineTo(19, -4); p.lineTo(18, -19); },
  oak(p) { p.quadraticCurveTo(-21, -10, -21, -4); qs(p, [[-22, 2, -26, 3], [-18, 1, -14, -3], [-12, 3, -9, 5], [-7, -1, -2, -3], [2, 2, 3, 6], [5, -1, 9, -3], [12, 1, 15, 5], [17, -1, 21, -4]]); p.quadraticCurveTo(21, -10, 18, -19); },
  candle(p) { p.lineTo(-20, -5); qs(p, [[-18, 2, -16, -4], [-14, 5, -12, -4], [-9, -2, -6, -4], [-4, 8, -1, -4], [2, -2, 5, -4], [7, 4, 9, -4], [12, -2, 14, -4], [16, 6, 18, -4]]); p.lineTo(20, -5); p.lineTo(18, -19); },
  martyr(p) { p.lineTo(-19, -5); zig(p, [[-15, -5], [-15, 3], [-11, 3], [-11, -5], [-3, -5], [-3, 6], [3, 6], [3, -5], [11, -5], [11, 3], [15, 3], [15, -5], [19, -5]]); p.lineTo(18, -19); },
  void(p) { p.quadraticCurveTo(-23, -8, -20, -2); p.quadraticCurveTo(-8, 2, -2, -4); p.quadraticCurveTo(0, 0, 2, -4); p.quadraticCurveTo(8, 2, 20, -2); p.quadraticCurveTo(23, -8, 18, -19); },
};

// Sigils sewn on the robe's front, centered near (0, -12), about 18 units tall.
export const DEEP_SIGILS = {
  mirror(ctx, pal, t) {
    const d = poly([[0, -19], [6, -12], [0, -5], [-6, -12]]);
    ctx.fillStyle = '#cfe2f5'; ctx.fill(d); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(d);
    ctx.fillStyle = alpha('#ffffff', 0.5 + 0.4 * Math.sin(t * 3)); ctx.beginPath(); ctx.moveTo(-2, -15); ctx.lineTo(1, -16); ctx.lineTo(-1, -11); ctx.closePath(); ctx.fill();
  },
  hourglass(ctx) {
    const g = poly([[-5, -19], [5, -19], [0, -12], [5, -5], [-5, -5], [0, -12]]);
    ctx.fillStyle = alpha(BONE, 0.6); ctx.fill(g); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(g);
    ctx.fillStyle = CANDLE; ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(3, -6); ctx.lineTo(0, -9.5); ctx.closePath(); ctx.fill();
  },
  wisp(ctx, pal, t) {
    ctx.strokeStyle = alpha(WISP, 0.8); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, -12, 5.5, t * 2, t * 2 + 4.5); ctx.stroke();
    ctx.fillStyle = WISP; ctx.beginPath(); ctx.arc(Math.cos(t * 2 + 4.5) * 5.5, -12 + Math.sin(t * 2 + 4.5) * 5.5, 1.6, 0, TAU); ctx.fill();
  },
  plague(ctx) {
    // A beaked mask.
    const m = new Path2D(); m.moveTo(-5, -17); m.quadraticCurveTo(0, -20, 5, -17); m.lineTo(4, -11); m.quadraticCurveTo(2, -5, -1, -2); m.quadraticCurveTo(-1, -8, -5, -11); m.closePath();
    ctx.fillStyle = '#d8c7a6'; ctx.fill(m); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(m);
    ctx.fillStyle = INK; for (const x of [-2.6, 2.2]) { ctx.beginPath(); ctx.arc(x, -15, 1.2, 0, TAU); ctx.fill(); }
  },
  glass(ctx, pal, t) {
    ctx.strokeStyle = alpha('#e8f4ff', 0.85); ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(-2, -13); ctx.lineTo(3, -10); ctx.lineTo(0, -5); ctx.moveTo(-2, -13); ctx.lineTo(-6, -11); ctx.moveTo(3, -10); ctx.lineTo(6, -14); ctx.stroke();
    glow(ctx, 0, -12, 8, '#e8f4ff', 0.15 + 0.1 * Math.sin(t * 4));
  },
  phoenix(ctx, pal, t) {
    const f = 1 + Math.sin(t * 7) * 0.08;
    const w = new Path2D(); w.moveTo(0, -6); w.bezierCurveTo(-9, -10, -8, -18 * f, -3, -19 * f); w.quadraticCurveTo(-3, -13, 0, -12); w.quadraticCurveTo(3, -13, 3, -19 * f); w.bezierCurveTo(8, -18 * f, 9, -10, 0, -6); w.closePath();
    ctx.fillStyle = '#ff8a3a'; ctx.fill(w); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(w);
    ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.ellipse(0, -10, 1.4, 2.4, 0, 0, TAU); ctx.fill();
    glow(ctx, 0, -12, 9, '#ff8a3a', 0.35);
  },
  vampire(ctx) {
    const b = new Path2D(); b.moveTo(0, -12); b.quadraticCurveTo(-4, -17, -9, -15); b.quadraticCurveTo(-6, -13, -7, -10); b.quadraticCurveTo(-3, -12, 0, -9); b.quadraticCurveTo(3, -12, 7, -10); b.quadraticCurveTo(6, -13, 9, -15); b.quadraticCurveTo(4, -17, 0, -12); b.closePath();
    ctx.fillStyle = INK; ctx.fill(b);
    ctx.fillStyle = BLOOD; ctx.beginPath(); ctx.ellipse(0, -6, 1.4, 2, 0, 0, TAU); ctx.fill();
  },
  wolf(ctx) {
    ctx.strokeStyle = alpha(BONE, 0.85); ctx.lineWidth = 1.2;
    for (const x of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(x - 2, -18); ctx.quadraticCurveTo(x, -12, x + 1.5, -6); ctx.stroke(); }
    ctx.strokeStyle = alpha(BLOOD, 0.8); ctx.lineWidth = 0.7;
    for (const x of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(x - 1, -14); ctx.lineTo(x + 0.6, -9); ctx.stroke(); }
  },
  shell(ctx) {
    ctx.strokeStyle = alpha(BONE, 0.85); ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i <= 30; i++) { const a = i / 30 * TAU * 2.2, r = 0.6 + i * 0.22; const x = Math.cos(a) * r, y = -12 + Math.sin(a) * r * 0.9; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
  },
  dice(ctx) {
    const d = new Path2D(); d.roundRect(-5, -17, 10, 10, 2);
    ctx.fillStyle = BONE; ctx.fill(d); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(d);
    ctx.fillStyle = BLOOD; for (const [x, y] of [[-2.4, -14.5], [0, -12], [2.4, -9.5]]) { ctx.beginPath(); ctx.arc(x, y, 1, 0, TAU); ctx.fill(); }
  },
  storm(ctx, pal, t) {
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath(); ctx.moveTo(1, -20); ctx.lineTo(-4, -11); ctx.lineTo(0, -11); ctx.lineTo(-2, -4); ctx.lineTo(5, -14); ctx.lineTo(1, -14); ctx.lineTo(4, -20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke();
    if (Math.sin(t * 9) > 0.7) glow(ctx, 0, -12, 10, '#bfe6ff', 0.5);
  },
  ghost(ctx, pal, t) {
    const g = new Path2D(); g.moveTo(-5, -6); g.lineTo(-5, -14); g.quadraticCurveTo(0, -21, 5, -14); g.lineTo(5, -6); g.lineTo(3, -8); g.lineTo(1, -6); g.lineTo(-1, -8); g.lineTo(-3, -6); g.closePath();
    ctx.fillStyle = alpha('#e8f0ff', 0.55 + 0.2 * Math.sin(t * 2)); ctx.fill(g);
    ctx.fillStyle = INK; for (const x of [-2, 2]) { ctx.beginPath(); ctx.arc(x, -13, 1, 0, TAU); ctx.fill(); }
  },
  echo(ctx, pal, t) {
    ctx.strokeStyle = alpha(WISP, 0.85); ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) { const r = 2 + ((t * 6 + i * 3) % 9); ctx.globalAlpha = 1 - r / 11; ctx.beginPath(); ctx.arc(0, -12, r, -0.8, 0.8); ctx.stroke(); ctx.beginPath(); ctx.arc(0, -12, r, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke(); }
    ctx.globalAlpha = 1;
  },
  lodestone(ctx) {
    ctx.strokeStyle = INK; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.arc(0, -13, 5, Math.PI, 0); ctx.lineTo(5, -7); ctx.moveTo(-5, -13); ctx.lineTo(-5, -7); ctx.stroke();
    ctx.strokeStyle = '#c4263d'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(0, -13, 5, Math.PI, Math.PI * 1.5); ctx.lineTo(0, -18); ctx.stroke();
    ctx.strokeStyle = '#8796a6'; ctx.beginPath(); ctx.arc(0, -13, 5, Math.PI * 1.5, 0); ctx.stroke();
    ctx.strokeStyle = BONE; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-5, -9.5); ctx.lineTo(-5, -7); ctx.moveTo(5, -9.5); ctx.lineTo(5, -7); ctx.stroke();
  },
  hoarfrost(ctx) {
    ctx.strokeStyle = '#d8f0ff'; ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 6, -12 + Math.sin(a) * 6); ctx.lineTo(-Math.cos(a) * 6, -12 - Math.sin(a) * 6); ctx.stroke(); }
    glow(ctx, 0, -12, 8, '#bfe6ff', 0.25);
  },
  banner(ctx, pal, t) {
    ctx.strokeStyle = CANDLE; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-5, -20); ctx.lineTo(-5, -4); ctx.stroke();
    const s = Math.sin(t * 4) * 1.2;
    const f = new Path2D(); f.moveTo(-5, -19); f.quadraticCurveTo(0, -20 + s, 6, -18); f.lineTo(4, -15); f.lineTo(6, -12); f.quadraticCurveTo(0, -13 + s, -5, -12); f.closePath();
    ctx.fillStyle = BLOOD; ctx.fill(f); ctx.strokeStyle = INK; ctx.lineWidth = 0.7; ctx.stroke(f);
  },
  oak(ctx) {
    const l = new Path2D(); l.moveTo(0, -19); l.quadraticCurveTo(7, -15, 0, -6); l.quadraticCurveTo(-7, -15, 0, -19); l.closePath();
    ctx.fillStyle = '#6a8a4a'; ctx.fill(l); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(l);
    ctx.strokeStyle = '#3a4a2a'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, -5); ctx.stroke();
  },
  candle(ctx, pal, t) {
    const c = new Path2D(); c.roundRect(-2.6, -12, 5.2, 8, 1);
    ctx.fillStyle = '#efe0bd'; ctx.fill(c); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(c);
    const f = 1 + Math.sin(t * 9) * 0.12;
    ctx.fillStyle = CANDLE; ctx.beginPath(); ctx.moveTo(0, -12 - 6 * f); ctx.quadraticCurveTo(3, -14, 0, -12.5); ctx.quadraticCurveTo(-3, -14, 0, -12 - 6 * f); ctx.fill();
    glow(ctx, 0, -15, 8, CANDLE, 0.35);
  },
  martyr(ctx) {
    const s = new Path2D(); s.roundRect(-5, -18, 10, 12, 1);
    ctx.fillStyle = '#efe0bd'; ctx.fill(s); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke(s);
    ctx.strokeStyle = BLOOD; ctx.lineWidth = 0.8;
    for (const y of [-15, -12.5, -10]) { ctx.beginPath(); ctx.moveTo(-3, y); ctx.lineTo(3, y); ctx.stroke(); }
  },
  void(ctx, pal, t) {
    const g = ctx.createRadialGradient(0, -12, 0, 0, -12, 7);
    g.addColorStop(0, '#000000'); g.addColorStop(0.7, '#3d2160'); g.addColorStop(1, alpha('#7b4fb8', 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -12, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = BONE;
    for (let i = 0; i < 4; i++) { const a = t * 0.8 + i * 1.6; ctx.beginPath(); ctx.arc(Math.cos(a) * 5, -12 + Math.sin(a) * 4, 0.7, 0, TAU); ctx.fill(); }
  },
};

// Cloth for each deep cloak, painted over the dyed robe (clipped to it, in
// body space: x about -22..22, y about -24..0 with the feet at 0).
const stripes = (ctx, color, w, gap, ang) => {
  ctx.save(); ctx.rotate(ang); ctx.fillStyle = color;
  for (let x = -40; x < 40; x += gap) ctx.fillRect(x, -40, w, 80);
  ctx.restore();
};
export const DEEP_MATERIALS = {
  mirror(ctx, pal, t) {
    ctx.fillStyle = alpha('#cfe2f5', 0.5); ctx.fillRect(-24, -26, 48, 28);
    for (const [x, y, s] of [[-12, -16, 4], [-4, -8, 3.4], [8, -18, 3.8], [14, -7, 3], [2, -20, 2.6], [-15, -5, 2.8]]) {
      const d = poly([[x, y - s], [x + s * 0.8, y], [x, y + s], [x - s * 0.8, y]]);
      ctx.fillStyle = '#e8f4ff'; ctx.fill(d); ctx.strokeStyle = alpha(INK, 0.6); ctx.lineWidth = 0.5; ctx.stroke(d);
    }
    const k = (t * 0.6) % 2;
    ctx.fillStyle = alpha('#ffffff', 0.35); ctx.beginPath(); ctx.moveTo(-30 + k * 40, -26); ctx.lineTo(-24 + k * 40, -26); ctx.lineTo(-36 + k * 40, 2); ctx.lineTo(-42 + k * 40, 2); ctx.closePath(); ctx.fill();
  },
  hourglass(ctx) {
    ctx.fillStyle = alpha('#c8a060', 0.5); ctx.fillRect(-24, -26, 48, 28);
    ctx.fillStyle = alpha('#3a2a1c', 0.55);
    for (let i = 0; i < 40; i++) { const x = ((i * 37) % 44) - 22, y = -((i * 23) % 24); ctx.fillRect(x, y, 0.9, 0.9); }
    ctx.strokeStyle = alpha(CANDLE, 0.7); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-24, -3); ctx.lineTo(24, -3); ctx.moveTo(-24, -20); ctx.lineTo(24, -20); ctx.stroke();
  },
  wisp(ctx, pal, t) {
    const g = ctx.createLinearGradient(0, -24, 0, 2);
    g.addColorStop(0, alpha('#1f4a44', 0.7)); g.addColorStop(1, alpha('#8fe3c4', 0.45));
    ctx.fillStyle = g; ctx.fillRect(-24, -26, 48, 28);
    for (let i = 0; i < 6; i++) { const x = -18 + i * 7, y = -4 - ((t * 9 + i * 5) % 20); ctx.fillStyle = alpha('#c8fff0', 0.6 * (1 + y / 24)); ctx.beginPath(); ctx.arc(x, y, 0.9, 0, TAU); ctx.fill(); }
  },
  plague(ctx) {
    ctx.fillStyle = alpha('#4a5232', 0.65); ctx.fillRect(-24, -26, 48, 28);
    for (const [x, y, r] of [[-12, -8, 5], [9, -15, 4], [3, -4, 3.4], [-6, -19, 3]]) { ctx.fillStyle = alpha('#8a9a3a', 0.45); ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, 0.4, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = alpha('#d8c7a6', 0.7); ctx.lineWidth = 0.7;
    for (const x of [-16, -8, 2, 12]) { ctx.beginPath(); ctx.moveTo(x, -22); ctx.lineTo(x + 1, -16); ctx.moveTo(x - 1.5, -20); ctx.lineTo(x + 2.5, -18); ctx.stroke(); }
  },
  glass(ctx, pal, t) {
    ctx.fillStyle = alpha('#d8ecff', 0.55); ctx.fillRect(-24, -26, 48, 28);
    ctx.strokeStyle = alpha('#ffffff', 0.8); ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(-14, -24); ctx.lineTo(-6, -12); ctx.lineTo(-12, 0); ctx.moveTo(-6, -12); ctx.lineTo(6, -16); ctx.lineTo(12, -2); ctx.moveTo(6, -16); ctx.lineTo(16, -24); ctx.stroke();
    ctx.fillStyle = alpha('#ffffff', 0.4 + 0.2 * Math.sin(t * 2)); ctx.beginPath(); ctx.ellipse(-8, -16, 3, 7, 0.5, 0, TAU); ctx.fill();
  },
  phoenix(ctx, pal, t) {
    const g = ctx.createLinearGradient(0, 0, 0, -24);
    g.addColorStop(0, '#ffcf6a'); g.addColorStop(0.45, '#ff6a2a'); g.addColorStop(1, '#8a1a1a');
    ctx.globalAlpha *= 0.85; ctx.fillStyle = g; ctx.fillRect(-24, -26, 48, 28); ctx.globalAlpha /= 0.85;
    ctx.strokeStyle = alpha('#fff0c0', 0.55); ctx.lineWidth = 0.8;
    for (let i = 0; i < 7; i++) { const x = -18 + i * 6; ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + 3 * Math.sin(t * 3 + i), -8, x + 1, -14); ctx.stroke(); }
  },
  vampire(ctx) {
    ctx.fillStyle = alpha('#1a0c14', 0.75); ctx.fillRect(-24, -26, 48, 28);
    ctx.fillStyle = alpha(BLOOD, 0.85);
    ctx.beginPath(); ctx.moveTo(-3, -24); ctx.lineTo(3, -24); ctx.lineTo(7, 2); ctx.lineTo(-7, 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = alpha(CANDLE, 0.7); ctx.lineWidth = 0.7;
    for (const y of [-18, -12, -6]) { ctx.beginPath(); ctx.moveTo(-2, y); ctx.lineTo(2, y); ctx.stroke(); }
  },
  wolf(ctx) {
    ctx.fillStyle = alpha('#6b6470', 0.8); ctx.fillRect(-24, -26, 48, 28);
    ctx.strokeStyle = alpha('#2a2430', 0.65); ctx.lineWidth = 0.8;
    for (let i = 0; i < 46; i++) { const x = ((i * 29) % 46) - 23, y = -((i * 17) % 25); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 1.5, y + 3); ctx.stroke(); }
    ctx.strokeStyle = alpha('#c8c0c8', 0.5);
    for (let i = 0; i < 24; i++) { const x = ((i * 31) % 44) - 22, y = -((i * 13) % 24); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 1, y + 2.6); ctx.stroke(); }
  },
  shell(ctx) {
    ctx.fillStyle = alpha('#b88a5a', 0.6); ctx.fillRect(-24, -26, 48, 28);
    stripes(ctx, alpha('#6a4428', 0.45), 2, 6, 0.5);
  },
  dice(ctx) {
    for (let y = -26; y < 2; y += 6) for (let x = -24; x < 24; x += 6) {
      ctx.fillStyle = ((x + y) / 6) % 2 ? alpha('#efe6cf', 0.6) : alpha('#2a1a24', 0.55);
      ctx.fillRect(x, y, 6, 6);
    }
  },
  storm(ctx, pal, t) {
    ctx.fillStyle = alpha('#2a3448', 0.7); ctx.fillRect(-24, -26, 48, 28);
    for (const [x, y, r] of [[-10, -20, 7], [4, -22, 8], [16, -18, 6], [-16, -14, 5]]) { ctx.fillStyle = alpha('#5a6a84', 0.6); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
    if (Math.sin(t * 6.3) > 0.6) { ctx.strokeStyle = '#e8f6ff'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(6, -16); ctx.lineTo(2, -9); ctx.lineTo(6, -8); ctx.lineTo(1, 0); ctx.stroke(); }
  },
  ghost(ctx, pal, t) {
    const g = ctx.createLinearGradient(0, -24, 0, 2);
    g.addColorStop(0, alpha('#e8f0ff', 0.6)); g.addColorStop(1, alpha('#e8f0ff', 0));
    ctx.fillStyle = g; ctx.fillRect(-24, -26, 48, 28);
  },
  echo(ctx, pal, t) {
    ctx.strokeStyle = alpha(WISP, 0.55); ctx.lineWidth = 0.9;
    for (let i = 0; i < 4; i++) { const r = 4 + ((t * 8 + i * 6) % 24); ctx.beginPath(); ctx.arc(0, -11, r, 0, TAU); ctx.stroke(); }
  },
  lodestone(ctx) {
    ctx.fillStyle = alpha('#3a4048', 0.75); ctx.fillRect(-24, -26, 48, 28);
    ctx.fillStyle = alpha('#8796a6', 0.8);
    for (const [x, y] of [[-16, -18], [-16, -6], [16, -18], [16, -6], [0, -2]]) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = alpha('#a05a3a', 0.5); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-24, -12); ctx.lineTo(24, -12); ctx.stroke();
  },
  hoarfrost(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, -24);
    g.addColorStop(0, alpha('#e8f6ff', 0.85)); g.addColorStop(1, alpha('#8fb6d8', 0.35));
    ctx.fillStyle = g; ctx.fillRect(-24, -26, 48, 28);
    ctx.strokeStyle = alpha('#ffffff', 0.8); ctx.lineWidth = 0.6;
    for (const [x, y] of [[-12, -8], [8, -14], [14, -4], [-4, -18]]) for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * 2.4, y - Math.sin(a) * 2.4); ctx.lineTo(x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4); ctx.stroke(); }
  },
  banner(ctx) {
    ctx.fillStyle = alpha(BLOOD, 0.45); ctx.fillRect(-24, -26, 48, 28);
    ctx.fillStyle = alpha(CANDLE, 0.8); ctx.fillRect(-24, -4, 48, 2); ctx.fillRect(-24, -22, 48, 1.4);
  },
  oak(ctx) {
    ctx.fillStyle = alpha('#4a3a2a', 0.8); ctx.fillRect(-24, -26, 48, 28);
    ctx.strokeStyle = alpha('#2a2018', 0.75); ctx.lineWidth = 1;
    for (const x of [-18, -11, -4, 3, 10, 17]) { ctx.beginPath(); ctx.moveTo(x, -26); ctx.bezierCurveTo(x + 2, -16, x - 2, -8, x + 1, 2); ctx.stroke(); }
    ctx.fillStyle = alpha('#6a8a4a', 0.7);
    for (const [x, y] of [[-14, -20], [12, -14], [-2, -6]]) { ctx.beginPath(); ctx.ellipse(x, y, 2.6, 1.6, 0.6, 0, TAU); ctx.fill(); }
  },
  candle(ctx) {
    ctx.fillStyle = alpha('#efe0bd', 0.55); ctx.fillRect(-24, -26, 48, 28);
    ctx.fillStyle = alpha('#fff6e0', 0.75);
    for (const [x, l] of [[-16, 10], [-9, 6], [-2, 13], [6, 8], [13, 11], [19, 5]]) { ctx.fillRect(x - 1.2, -26, 2.4, l); ctx.beginPath(); ctx.arc(x, -26 + l, 1.6, 0, TAU); ctx.fill(); }
  },
  martyr(ctx) {
    ctx.fillStyle = alpha('#d8d0c0', 0.55); ctx.fillRect(-24, -26, 48, 28);
    ctx.strokeStyle = alpha(BLOOD, 0.7); ctx.lineWidth = 0.6;
    for (let y = -22; y < 0; y += 3) { ctx.beginPath(); ctx.moveTo(-20, y); ctx.lineTo(-12 + ((y * 7) % 6), y); ctx.moveTo(10, y); ctx.lineTo(19 - ((y * 5) % 5), y); ctx.stroke(); }
  },
  void(ctx, pal, t) {
    const g = ctx.createRadialGradient(0, -12, 2, 0, -12, 26);
    g.addColorStop(0, '#000000'); g.addColorStop(0.6, '#1a0f2e'); g.addColorStop(1, '#3d2160');
    ctx.fillStyle = g; ctx.fillRect(-24, -26, 48, 28);
    for (let i = 0; i < 18; i++) {
      const x = ((i * 41) % 46) - 23, y = -((i * 19) % 25);
      ctx.fillStyle = alpha(BONE, 0.4 + 0.5 * Math.abs(Math.sin(t * 1.5 + i)));
      ctx.beginPath(); ctx.arc(x, y, i % 4 ? 0.5 : 0.9, 0, TAU); ctx.fill();
    }
  },
};

// Things around the vessel, drawn in vessel space (feet at the origin, head
// top near y -58, shoulders near y -22). They sit behind (back) or in
// front of (front) the body. They are what makes a cloak readable at a glance.
const orbit = (pose, k, n, i, rx, ry, cy) => { const a = pose.t * k + i * TAU / n; return [Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.sin(a)]; };
function wing(ctx, s, color, dark, light, t) {
  const f = Math.sin(t * 3) * 3;
  const w = new Path2D();
  w.moveTo(s * 8, -26); w.bezierCurveTo(s * 24, -44 - f, s * 40, -40 - f, s * 44, -24 - f);
  w.quadraticCurveTo(s * 36, -24, s * 38, -16); w.quadraticCurveTo(s * 30, -18, s * 30, -10); w.quadraticCurveTo(s * 22, -14, s * 12, -12); w.closePath();
  inkStroke(ctx, w, 2.4); shade3(ctx, w, color, dark, light, 2, 1);
  return w;
}
export const DEEP_AURAS = {
  mirror: {
    back(ctx, pose) {
      for (let i = 0; i < 3; i++) {
        const [x, y, z] = orbit(pose, 1.2, 3, i, 30, 8, -34);
        if (z >= 0) continue;
        const d = poly([[x, y - 6], [x + 3.5, y], [x, y + 6], [x - 3.5, y]]);
        inkStroke(ctx, d, 1.6); ctx.fillStyle = '#b8cce0'; ctx.fill(d);
      }
    },
    front(ctx, pose) {
      for (let i = 0; i < 3; i++) {
        const [x, y, z] = orbit(pose, 1.2, 3, i, 30, 8, -34);
        if (z < 0) continue;
        const d = poly([[x, y - 7], [x + 4, y], [x, y + 7], [x - 4, y]]);
        inkStroke(ctx, d, 1.8); ctx.fillStyle = '#e8f4ff'; ctx.fill(d);
        ctx.fillStyle = alpha('#ffffff', 0.9); ctx.beginPath(); ctx.moveTo(x - 1, y - 4); ctx.lineTo(x + 1, y - 4); ctx.lineTo(x - 1.5, y + 2); ctx.closePath(); ctx.fill();
      }
    },
  },
  hourglass: {
    back(ctx, pose) {
      const y = -70 + Math.sin(pose.t * 1.5) * 2, rot = Math.sin(pose.t * 0.8) * 0.25;
      ctx.save(); ctx.translate(16, y); ctx.rotate(rot);
      const g = poly([[-6, -9], [6, -9], [0, 0], [6, 9], [-6, 9], [0, 0]]);
      inkStroke(ctx, g, 2); ctx.fillStyle = alpha(BONE, 0.7); ctx.fill(g);
      ctx.fillStyle = CANDLE; ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(4, 8); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill();
      const fr = new Path2D(); fr.roundRect(-8, -11, 16, 2.6, 1); fr.roundRect(-8, 8.4, 16, 2.6, 1);
      inkStroke(ctx, fr, 1.6); ctx.fillStyle = '#5a3f2c'; ctx.fill(fr);
      ctx.restore();
    },
  },
  wisp: {
    front(ctx, pose) {
      const [x, y, z] = orbit(pose, 3, 1, 0, 26, 9, -30);
      if (z < 0) return;
      glow(ctx, x, y, 14, WISP, 0.6);
      ctx.fillStyle = '#e8fff6'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = alpha(WISP, 0.5); for (let k = 1; k < 4; k++) { const [tx, ty] = orbit({ t: pose.t - k * 0.06 }, 3, 1, 0, 26, 9, -30); ctx.beginPath(); ctx.arc(tx, ty, 2.4 - k * 0.5, 0, TAU); ctx.fill(); }
    },
    back(ctx, pose) {
      const [x, y, z] = orbit(pose, 3, 1, 0, 26, 9, -30);
      if (z >= 0) return;
      glow(ctx, x, y, 10, WISP, 0.4);
      ctx.fillStyle = '#c8f5e4'; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill();
    },
  },
  plague: {
    back(ctx, pose) {
      const t = pose.t;
      for (let i = 0; i < 6; i++) {
        const a = t * 0.7 + i * 1.05, r = 22 + Math.sin(t + i) * 4;
        ctx.fillStyle = alpha('#9fbf5a', 0.16);
        ctx.beginPath(); ctx.ellipse(Math.cos(a) * r, -10 + Math.sin(a) * r * 0.35, 14, 8, 0, 0, TAU); ctx.fill();
      }
    },
    front(ctx) {
      // Herb pouches hanging at the hip.
      for (const [x, c] of [[-13, '#6a5a3a'], [-7, '#5a6a3a']]) {
        ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x, -16); ctx.lineTo(x, -11); ctx.stroke();
        const b = ellipsePath(x, -8, 3, 3.6); inkStroke(ctx, b, 1.6); ctx.fillStyle = c; ctx.fill(b);
      }
    },
  },
  glass: {
    front(ctx, pose) {
      ctx.fillStyle = alpha('#ffffff', 0.55 + 0.3 * Math.sin(pose.t * 2.4));
      ctx.beginPath(); ctx.moveTo(-18, -44); ctx.lineTo(-15, -44); ctx.lineTo(-20, -30); ctx.lineTo(-23, -30); ctx.closePath(); ctx.fill();
      for (let i = 0; i < 3; i++) { const [x, y] = orbit(pose, 0.7, 3, i, 28, 5, -18); ctx.fillStyle = alpha('#e8f4ff', 0.7); ctx.beginPath(); ctx.moveTo(x, y - 3); ctx.lineTo(x + 2, y + 2); ctx.lineTo(x - 2, y + 1); ctx.closePath(); ctx.fill(); }
    },
  },
  phoenix: {
    back(ctx, pose) {
      for (const s of [-1, 1]) {
        wing(ctx, s, '#ff7a2a', '#a8241a', '#ffd06a', pose.t);
        ctx.strokeStyle = alpha('#fff0c0', 0.6); ctx.lineWidth = 0.8;
        for (const k of [0.3, 0.55, 0.8]) { ctx.beginPath(); ctx.moveTo(s * 12, -18); ctx.quadraticCurveTo(s * (14 + 22 * k), -34, s * (16 + 28 * k), -22 - 10 * k); ctx.stroke(); }
      }
      glow(ctx, 0, -28, 34, '#ff8a3a', 0.25);
    },
  },
  vampire: {
    back(ctx) {
      // A tall, stiff collar that rises behind the head.
      for (const s of [-1, 1]) {
        const c = new Path2D(); c.moveTo(s * 4, -24); c.lineTo(s * 26, -62); c.quadraticCurveTo(s * 22, -44, s * 30, -40); c.quadraticCurveTo(s * 20, -34, s * 16, -22); c.closePath();
        inkStroke(ctx, c, 2.4); shade3(ctx, c, '#2a1420', '#14080e', '#5a2a3a', 2, 1);
        ctx.save(); ctx.clip(c); ctx.fillStyle = alpha(BLOOD, 0.8); ctx.beginPath(); ctx.moveTo(s * 8, -24); ctx.lineTo(s * 24, -58); ctx.lineTo(s * 20, -30); ctx.closePath(); ctx.fill(); ctx.restore();
      }
    },
  },
  wolf: {
    front(ctx) {
      // A pelt over the shoulders, its forepaws hanging down the front.
      const p = new Path2D(); p.moveTo(-22, -22); p.quadraticCurveTo(0, -30, 22, -22); p.quadraticCurveTo(18, -16, 14, -18); p.lineTo(12, -12); p.lineTo(8, -17); p.quadraticCurveTo(0, -14, -8, -17); p.lineTo(-12, -12); p.lineTo(-14, -18); p.quadraticCurveTo(-18, -16, -22, -22); p.closePath();
      inkStroke(ctx, p, 2); shade3(ctx, p, '#7a7280', '#4a4450', '#b8b0c0', 1.6, 1);
      ctx.fillStyle = INK; for (const x of [-12, 12]) for (const d of [-1.4, 0, 1.4]) { ctx.beginPath(); ctx.arc(x + d, -11.5, 0.7, 0, TAU); ctx.fill(); }
    },
    back(ctx) {
      // The wolf's ears rise behind the vessel's head.
      for (const s of [-1, 1]) {
        const e = poly([[s * 6, -52], [s * 18, -70], [s * 20, -50]]);
        inkStroke(ctx, e, 2.2); shade3(ctx, e, '#6b6470', '#3a3440', '#a8a0b0', 1.4, 0.8);
        ctx.fillStyle = '#3a2430'; ctx.beginPath(); ctx.moveTo(s * 10, -53); ctx.lineTo(s * 17, -64); ctx.lineTo(s * 18, -53); ctx.closePath(); ctx.fill();
      }
    },
  },
  shell: {
    back(ctx) {
      const s = ellipsePath(-12, -26, 17, 16);
      inkStroke(ctx, s, 2.4); shade3(ctx, s, '#c89a64', '#7a4e2c', '#ecd0a0', 2.2, 1.2);
      ctx.strokeStyle = '#5a3420'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU * 2.4, r = 1 + i * 0.36; const x = -12 + Math.cos(a) * r, y = -26 + Math.sin(a) * r * 0.95; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    },
  },
  dice: {
    front(ctx, pose) {
      const sw = Math.sin(pose.t * 2.4) * 0.25;
      for (const [x, pips, ph] of [[12, 5, 0], [17, 2, 1.3]]) {
        ctx.save(); ctx.translate(x, -16); ctx.rotate(sw + ph * 0.2);
        ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 5); ctx.stroke();
        const d = new Path2D(); d.roundRect(-3.4, 5, 6.8, 6.8, 1.4);
        inkStroke(ctx, d, 1.6); ctx.fillStyle = BONE; ctx.fill(d);
        ctx.fillStyle = BLOOD;
        const spots = pips === 5 ? [[-1.7, 6.7], [1.7, 6.7], [0, 8.4], [-1.7, 10.1], [1.7, 10.1]] : [[-1.4, 7], [1.4, 9.8]];
        for (const [px, py] of spots) { ctx.beginPath(); ctx.arc(px, py, 0.7, 0, TAU); ctx.fill(); }
        ctx.restore();
      }
    },
  },
  storm: {
    back(ctx, pose) {
      const y = -74 + Math.sin(pose.t * 1.2) * 1.5;
      const c = new Path2D();
      for (const [x, yy, r] of [[-10, y, 7], [0, y - 4, 9], [11, y, 7], [4, y + 3, 7], [-4, y + 3, 6]]) { c.moveTo(x + r, yy); c.arc(x, yy, r, 0, TAU); }
      inkStroke(ctx, c, 2.4); ctx.fillStyle = '#4a5468'; ctx.fill(c);
      ctx.fillStyle = alpha('#8a96b0', 0.6); ctx.beginPath(); ctx.arc(-2, y - 6, 5, 0, TAU); ctx.fill();
      if (Math.sin(pose.t * 5.3) > 0.5) {
        ctx.strokeStyle = '#fff4c0'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
        const s = Math.sign(Math.sin(pose.t * 2)) || 1;
        ctx.beginPath(); ctx.moveTo(s * 4, y + 8); ctx.lineTo(s * 8, y + 14); ctx.lineTo(s * 3, y + 16); ctx.lineTo(s * 9, y + 24); ctx.stroke();
      }
      ctx.fillStyle = alpha('#9ab0d8', 0.7); for (let i = 0; i < 3; i++) { const x = -8 + i * 7, yy = y + 10 + ((pose.t * 30 + i * 9) % 14); ctx.fillRect(x, yy, 0.8, 3); }
    },
  },
  ghost: {
    back(ctx, pose) {
      for (let i = 0; i < 3; i++) {
        const sw = Math.sin(pose.t * 2 + i) * 4;
        const tail = taper(bez([-8 + i * 8, -12], [-14 + i * 8 + sw, -4], [-20 + i * 6 - sw, 4], [-26 + i * 5, 6], 10), 5, 0.5);
        ctx.fillStyle = alpha('#e8f0ff', 0.25); ctx.fill(tail);
      }
    },
  },
  echo: {
    back(ctx, pose) {
      ctx.strokeStyle = alpha(WISP, 0.35); ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) { const r = 10 + ((pose.t * 18 + i * 14) % 42); ctx.globalAlpha = Math.max(0, 1 - r / 52); ctx.beginPath(); ctx.ellipse(0, -2, r, r * 0.38, 0, 0, TAU); ctx.stroke(); }
      ctx.globalAlpha = 1;
    },
  },
  lodestone: {
    back(ctx, pose) {
      ctx.strokeStyle = alpha('#9ab0c8', 0.3); ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) { const r = 54 - ((pose.t * 16 + i * 16) % 46); ctx.globalAlpha = Math.max(0, 1 - r / 60); ctx.beginPath(); ctx.ellipse(0, -2, r, r * 0.38, 0, 0, TAU); ctx.stroke(); }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 2; i++) {
        const [x, y, z] = orbit(pose, 1.6, 2, i, 30, 6, -16);
        if (z >= 0) continue;
        const b = ellipsePath(x, y, 4, 4); inkStroke(ctx, b, 1.8); shade3(ctx, b, '#5f5869', '#3a3346', '#8a8290', 1, 0.6);
      }
    },
    front(ctx, pose) {
      for (let i = 0; i < 2; i++) {
        const [x, y, z] = orbit(pose, 1.6, 2, i, 30, 6, -16);
        if (z < 0) continue;
        const b = ellipsePath(x, y, 4.6, 4.6); inkStroke(ctx, b, 2); shade3(ctx, b, '#5f5869', '#3a3346', '#8a8290', 1, 0.6);
      }
    },
  },
  hoarfrost: {
    front(ctx) {
      // Icicles hanging from the shoulders.
      ctx.fillStyle = '#d8f0ff'; ctx.strokeStyle = alpha(INK, 0.8); ctx.lineWidth = 1;
      for (const [x, l] of [[-19, 8], [-15, 5], [15, 6], [19, 9]]) { const p = poly([[x - 1.6, -22], [x + 1.6, -22], [x, -22 + l]]); ctx.stroke(p); ctx.fill(p); }
      for (const s of [-1, 1]) { const c = poly([[s * 14, -26], [s * 19, -34], [s * 21, -25], [s * 24, -30], [s * 23, -22]]); inkStroke(ctx, c, 1.6); ctx.fillStyle = '#bfe6ff'; ctx.fill(c); }
    },
  },
  banner: {
    back(ctx, pose) {
      const s = Math.sin(pose.t * 3) * 2;
      ctx.strokeStyle = INK; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(-14, -20); ctx.lineTo(-14, -80); ctx.stroke();
      ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = CANDLE; ctx.beginPath(); ctx.arc(-14, -82, 2.6, 0, TAU); ctx.fill();
      const f = new Path2D(); f.moveTo(-14, -78); f.quadraticCurveTo(-2, -80 + s, 12, -76); f.lineTo(6, -68); f.lineTo(12, -59); f.quadraticCurveTo(-2, -62 + s, -14, -60); f.closePath();
      inkStroke(ctx, f, 2.4); ctx.fillStyle = BLOOD; ctx.fill(f);
      ctx.fillStyle = CANDLE; ctx.beginPath(); ctx.arc(-2, -69, 3, 0, TAU); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-2, -72); ctx.lineTo(-2, -66); ctx.moveTo(-5, -69); ctx.lineTo(1, -69); ctx.stroke();
    },
  },
  oak: {
    back(ctx) {
      // Branches crown the head like antlers, with a few leaves.
      ctx.lineCap = 'round';
      for (const s of [-1, 1]) {
        const b = taper(bez([s * 6, -50], [s * 14, -62], [s * 12, -72], [s * 22, -80], 12), 3.4, 1);
        inkStroke(ctx, b, 2); ctx.fillStyle = '#5a4030'; ctx.fill(b);
        const t2 = taper(bez([s * 13, -64], [s * 20, -66], [s * 24, -64], [s * 28, -68], 8), 2, 0.8);
        inkStroke(ctx, t2, 1.8); ctx.fillStyle = '#5a4030'; ctx.fill(t2);
        for (const [x, y, r] of [[s * 22, -80, 0.6], [s * 28, -68, -0.4], [s * 12, -72, 0.2]]) { const l = ellipsePath(x, y, 4, 2.4, r); inkStroke(ctx, l, 1.4); ctx.fillStyle = '#6a9a4a'; ctx.fill(l); }
      }
    },
  },
  candle: {
    front(ctx, pose) {
      for (const [x, y, ph] of [[-15, -30, 0], [15, -33, 1.7]]) {
        const f = 1 + Math.sin(pose.t * 8 + ph) * 0.15;
        const c = new Path2D(); c.roundRect(x - 2, y, 4, 8, 1);
        inkStroke(ctx, c, 1.6); ctx.fillStyle = '#efe0bd'; ctx.fill(c);
        ctx.fillStyle = CANDLE; ctx.beginPath(); ctx.moveTo(x, y - 7 * f); ctx.quadraticCurveTo(x + 2.6, y - 1.5, x, y); ctx.quadraticCurveTo(x - 2.6, y - 1.5, x, y - 7 * f); ctx.fill();
        glow(ctx, x, y - 3, 10, CANDLE, 0.35);
      }
    },
  },
  martyr: {
    back(ctx, pose) {
      // A crown of nails behind the head, and prayer strips trailing.
      const y = -48;
      ctx.strokeStyle = '#8a8290'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 8) * Math.PI; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 15, y + Math.sin(a) * 15); ctx.lineTo(Math.cos(a) * 24, y + Math.sin(a) * 24); ctx.stroke(); }
      ctx.strokeStyle = alpha(BLOOD, 0.8); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, y, 15, Math.PI, TAU); ctx.stroke();
      for (const s of [-1, 1]) { const sw = Math.sin(pose.t * 2 + s) * 2; const st = new Path2D(); st.moveTo(s * 18, -20); st.lineTo(s * 22 + sw, -4); st.lineTo(s * 18 + sw, -3); st.lineTo(s * 15, -20); st.closePath(); inkStroke(ctx, st, 1.4); ctx.fillStyle = '#efe0bd'; ctx.fill(st); }
    },
  },
  void: {
    back(ctx, pose) {
      const g = ctx.createRadialGradient(0, -30, 4, 0, -30, 40);
      g.addColorStop(0, alpha('#3d2160', 0.35)); g.addColorStop(1, alpha('#3d2160', 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -30, 40, 0, TAU); ctx.fill();
      for (let i = 0; i < 7; i++) {
        const [x, y] = orbit(pose, 0.6, 7, i, 28, 11, -28);
        ctx.fillStyle = alpha(BONE, 0.5 + 0.4 * Math.sin(pose.t * 3 + i));
        ctx.beginPath(); ctx.arc(x, y, i % 3 ? 0.9 : 1.5, 0, TAU); ctx.fill();
      }
    },
  },
};
