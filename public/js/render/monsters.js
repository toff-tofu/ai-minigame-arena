// Art for the thirty dungeon monsters. Each is drawn facing right with its
// feet at (0, 0); the caller flips, scales and places it.
//
// Pose p: { t, k: windup 0..1, act: 1 while striking, ak: strike progress,
//   rec: 1 while recovering, kind: attack kind, walk, moving, hop: 0..1 air,
//   flash, hurt, z: height off the ground, lurk: 1 while submerged }

import {
  TAU, INK, BONE, P, ell, poly, blob, limb, cel, flat, fill, lines, inside, eye, glowEye, glow,
  teeth, flame, rune, dots, chain, dark, lit, mix, alpha, body, fur, ao, rim, stitches, talisman,
} from './inkkit.js';

const sin = Math.sin, cos = Math.cos;
const bob = (p, f = 2.4, a = 1) => sin(p.t * f) * a;
const step = (p, a = 1) => (p.moving ? sin(p.walk) * a : 0);

// ================================================================ The Hollow Grove

function sporeling(ctx, p, S) {
  const hop = p.hop || 0, sq = 1 + (hop > 0 ? -0.12 : 0.08 * Math.abs(bob(p, 5)));
  ctx.save();
  ctx.translate(0, -hop * 14);
  ctx.scale(1 / sq, sq);
  const lunge = p.act ? 4 : p.k * -3;
  // Root feet.
  for (const s of [-1, 1]) cel(ctx, ell(s * 6 + step(p, 2) * s, -2, 5, 3), '#8a6a50', S);
  // Stem body with a pale belly.
  const stem = blob([[-10, -4], [-11, -16], [-8, -24], [8, -24], [11, -16], [10, -4], [0, -1]]);
  cel(ctx, stem, '#e3d2ae', S);
  // Gaping mouth of needle teeth.
  ctx.save(); ctx.translate(lunge, 0);
  const open = p.k * 3 + (p.act ? 5 : 1);
  const mouth = P((q) => { q.moveTo(-6, -15); q.quadraticCurveTo(2, -17 + 0, 10, -15); q.quadraticCurveTo(3, -9 + open, -6, -15); });
  flat(ctx, mouth, '#4a1f2a', S, 1.4);
  teeth(ctx, -4, -15.5, 9, -15, 5, 3, 1, S);
  ctx.restore();
  // Big dusky cap with bone spots.
  const capY = -24 - (p.k * 2);
  const cap = P((q) => { q.moveTo(-19, capY + 3); q.bezierCurveTo(-19, capY - 18, 19, capY - 18, 19, capY + 3); q.quadraticCurveTo(0, capY + 8, -19, capY + 3); });
  cel(ctx, cap, '#a8443a', S, 4, 1.8);
  inside(ctx, cap, () => dots(ctx, [[-9, capY - 8, 3.2], [3, capY - 11, 2.4], [11, capY - 3, 2.8], [-14, capY - 1, 1.8]], '#ead7b2', S));
  lines(ctx, [[-16, capY + 4, 0, capY + 7, 16, capY + 4]], alpha('#6a2a2a', 0.9), 1.2, S);
  eye(ctx, 3, -21, 1.9, S, { squint: p.k > 0.3 ? 0.6 : 1 });
  eye(ctx, 9, -20.5, 1.6, S, { squint: p.k > 0.3 ? 0.6 : 1 });
  ctx.restore();
}

function thornhog(ctx, p, S) {
  const lower = p.kind === 'charge' ? p.k * 6 : 0;
  const run = p.act && p.kind === 'charge' ? 3 : 1;
  ctx.save();
  ctx.translate(0, bob(p, 3, 0.6));
  // Legs.
  for (const [x, ph] of [[-14, 0], [-6, 2], [8, 1], [15, 3]]) {
    const sw = p.moving || p.act ? sin(p.walk * run + ph) * 3 : 0;
    cel(ctx, limb([[x, -12], [x + sw, -2]], 6, 5), '#3e2a24', S);
    flat(ctx, ell(x + sw, -1.5, 3.2, 2), '#241a1e', S, 0.8);
  }
  // Body.
  const torso = blob([[-22, -18], [-16, -30], [4, -32], [18, -26], [22, -16], [12, -9], [-14, -9]]);
  body(ctx, torso, '#5a3a2e', S, { top: -32, bottom: -8, furOpts: { n: 40, len: 4, dir: 1.9, x0: -22, y0: -32, w: 44, h: 24, seed: 21 } });
  // Bark plates and moss along the back.
  for (const [x, y, r] of [[-14, -29, 7], [-4, -32, 8], [7, -31, 7]]) {
    const plate = poly([[x - r, y + 3], [x - r * 0.4, y - r * 0.9], [x + r * 0.6, y - r * 0.7], [x + r, y + 3]]);
    cel(ctx, plate, '#6b5a44', S, 2, 1);
    lines(ctx, [[x - r * 0.4, y - 2, x, y + 2], [x + 2, y - 4, x + 3, y + 1]], dark('#6b5a44'), 0.9, S);
  }
  for (const [x, y] of [[-17, -27], [1, -33], [10, -29]]) flat(ctx, ell(x, y, 4, 2), '#5d7a3a', S, 0.6);
  // Thorns.
  for (const [x, y, a] of [[-19, -27, -2.4], [-9, -36, -1.9], [3, -37, -1.4], [13, -33, -1]]) {
    flat(ctx, poly([[x - 1.6, y + 1], [x + cos(a) * 8, y + sin(a) * 8], [x + 1.6, y + 1]]), BONE, S, 0.8);
  }
  // Head.
  ctx.save(); ctx.translate(19, -20 + lower); ctx.rotate(lower * 0.03);
  const head = blob([[-6, -9], [6, -10], [13, -4], [15, 2], [8, 6], [-4, 5]]);
  cel(ctx, head, '#6a4636', S);
  flat(ctx, ell(14, 1, 4, 3.4), '#b07a6a', S, 1);
  dots(ctx, [[14.6, 0.4, 0.8], [13, 1.6, 0.8]], INK, S);
  flat(ctx, P((q) => { q.moveTo(8, 3); q.quadraticCurveTo(16, 2, 17, -6); q.quadraticCurveTo(14, 0, 9, 1); }), BONE, S, 1);
  eye(ctx, 5, -3, 1.7, S, { angry: 0.4 });
  flat(ctx, poly([[-3, -8], [-1, -15], [2, -9]]), '#4a2e26', S, 1);
  ctx.restore();
  ctx.restore();
}

function gloommoth(ctx, p, S) {
  const hover = 30 + bob(p, 2.2, 4);
  const flap = sin(p.t * 16) * 0.5 + (p.k ? -0.2 : 0);
  ctx.save();
  ctx.translate(0, -hover);
  // Wings, back then front.
  for (const [s, k] of [[-1, 0.8], [1, 1]]) {
    ctx.save();
    ctx.scale(1, 1);
    ctx.rotate(s * 0.1);
    const w = 22 * k, h = 16 * (0.6 + 0.4 * Math.abs(cos(flap)));
    const wing = blob([[0, 0], [-w * 0.3, -h], [-w, -h * 0.9], [-w * 1.05, -h * 0.2], [-w * 0.7, h * 0.5], [-w * 0.2, h * 0.4]]);
    ctx.translate(-2, -2);
    if (s < 0) ctx.scale(-1, 1);
    cel(ctx, wing, s < 0 ? '#6c5c88' : '#8c7aa8', S, 3, 1.4);
    inside(ctx, wing, () => {
      flat(ctx, ell(-w * 0.6, -h * 0.35, 4.5, 4), '#c9a54a', S, 0.8);
      dots(ctx, [[-w * 0.6, -h * 0.35, 2]], INK, S);
      lines(ctx, [[0, 0, -w * 0.5, -h * 0.8], [0, 0, -w * 0.9, -h * 0.1]], dark('#8c7aa8', 0.3), 0.8, S);
    });
    ctx.restore();
  }
  // Fuzzy body.
  const torso = blob([[-5, 6], [-6, -4], [-3, -10], [4, -10], [6, -4], [5, 6], [0, 10]]);
  body(ctx, torso, '#5a4a6c', S, { top: -40, bottom: 0, aoA: 0.35 });
  lines(ctx, [[-5, -2, 5, -2], [-5, 2, 5, 2], [-4, 6, 4, 6]], dark('#5a4a6c'), 1, S);
  // Head with feathered antennae.
  const head = ell(3, -12, 6, 5.5);
  cel(ctx, head, '#6c5c80', S);
  for (const s of [-1, 1]) {
    lines(ctx, [[2 + s * 2, -16, 2 + s * 6, -22, 6 + s * 9, -24]], INK, 1.4, S);
    lines(ctx, [[6 + s * 7, -23, 5 + s * 9, -27], [4 + s * 6, -21, 2 + s * 8, -26]], '#c9b8e0', 1, S);
  }
  eye(ctx, 5, -12, 1.8, S);
  eye(ctx, 8, -11.5, 1.4, S);
  if (!S.flash) for (let i = 0; i < 3; i++) glow(ctx, sin(p.t * 2 + i * 2) * 14, 8 + cos(p.t * 1.6 + i) * 6, 5, '#9fd06a', 0.5);
  if (p.k) glow(ctx, 12, -8, 8 + p.k * 6, '#9fd06a', 0.7);
  ctx.restore();
}

function creeper(ctx, p, S) {
  const rise = p.lurk ? 0.2 : 1;
  const sway = sin(p.t * 1.8) * 0.15 + (p.k ? -0.3 * p.k : 0) + (p.act ? 0.4 : 0);
  // Ground mound.
  cel(ctx, ell(0, -2, 16, 6), '#3e3428', S, 2, 1);
  lines(ctx, [[-10, -3, -4, -5], [3, -4, 9, -2]], dark('#3e3428'), 1, S);
  ctx.save();
  ctx.scale(1, rise);
  // A coil of root rising up.
  const pts = [[0, -2], [-8, -14], [8, -24], [sway * 30, -36]];
  cel(ctx, limb(pts, 12, 8, 14), '#4a3a2a', S, 2.5, 1.2);
  // Thorns along it.
  for (const [x, y, a] of [[-5, -9, Math.PI], [3, -19, 0], [-2, -27, Math.PI * 1.1], [6, -30, -0.3]]) {
    flat(ctx, poly([[x, y - 1.5], [x + cos(a) * 7, y + sin(a) * 7 - 2], [x, y + 1.5]]), BONE, S, 0.8);
  }
  // Bulb head with a slit maw.
  ctx.save(); ctx.translate(sway * 30, -38); ctx.rotate(sway);
  const bulb = blob([[-9, 2], [-10, -8], [-3, -15], [6, -13], [10, -4], [7, 4]]);
  cel(ctx, bulb, '#6a5a3a', S);
  const open = p.k * 3 + (p.act ? 4 : 0.6);
  flat(ctx, P((q) => { q.moveTo(-2, -5); q.quadraticCurveTo(5, -6, 10, -4); q.quadraticCurveTo(5, -4 + open, -2, -5); }), '#3a1820', S, 1);
  teeth(ctx, 0, -5.4, 9, -4.4, 4, 2.4, 1, S);
  eye(ctx, 3, -9, 1.6, S, { angry: 0.3 });
  // A leaf sprouting from the top.
  cel(ctx, P((q) => { q.moveTo(-2, -14); q.quadraticCurveTo(-10, -22, -14, -17); q.quadraticCurveTo(-8, -14, -2, -14); }), '#5d7a3a', S, 1.4, 0.8);
  ctx.restore();
  ctx.restore();
}

function acolyte(ctx, p, S) {
  const raise = p.k + (p.act ? 1 : 0);
  ctx.save();
  ctx.translate(0, bob(p, 2.2, 0.6));
  // Tail feathers fanned behind.
  for (const [a, l] of [[-2.7, 16], [-2.9, 18], [-3.1, 15]]) cel(ctx, limb([[-8, -16], [-8 + cos(a) * l, -16 + sin(a) * l * 0.4 + 4]], 6, 2), '#241e2c', S, 1.4, 0.6);
  // Thin bird legs with three toes.
  for (const s of [-1, 1]) {
    const x = s * 4 + step(p, 2) * s;
    lines(ctx, [[s * 3, -14, x - 1, -7, x, -1]], INK, 3.2, S);
    lines(ctx, [[s * 3, -14, x - 1, -7, x, -1]], '#4a4048', 1.6, S);
    lines(ctx, [[x, -1, x + 5, 0], [x, -1, x - 3, 0], [x, -1, x + 2, 1]], INK, 1.6, S);
  }
  // Feathered body.
  const torso = blob([[-11, -12], [-12, -26], [-4, -36], [8, -34], [12, -22], [8, -11], [-2, -9]]);
  body(ctx, torso, '#2e2a3a', S, { top: -36, bottom: -8, furOpts: { n: 26, len: 5, dir: 1.6, x0: -12, y0: -34, w: 24, h: 26, seed: 3 } });
  // Mossy hood and mantle with a tattered hem.
  const hood = P((q) => { q.moveTo(-13, -22); q.bezierCurveTo(-16, -36, -10, -50, 2, -52); q.bezierCurveTo(12, -50, 15, -40, 13, -24); for (const [x, y] of [[9, -20], [6, -24], [2, -19], [-2, -24], [-6, -19], [-10, -24]]) q.lineTo(x, y); q.closePath(); });
  body(ctx, hood, '#3d5a3a', S, { top: -52, bottom: -18, furOpts: { n: 10, len: 6, dir: 1.7, x0: -14, y0: -48, w: 28, h: 26, seed: 9, w0: 0.9 } });
  stitches(ctx, -10, -26, 10, -28, 6, S, alpha('#b39a74', 0.8));
  // Crow head peering out with a long curved beak.
  const head = blob([[-4, -34], [-5, -44], [2, -48], [8, -45], [9, -37], [4, -33]]);
  cel(ctx, head, '#26222e', S, 2, 1);
  const beak = P((q) => { q.moveTo(6, -43); q.quadraticCurveTo(18, -44, 22, -36 + raise * -2); q.quadraticCurveTo(14, -38, 6, -37); q.closePath(); });
  cel(ctx, beak, '#c9b38a', S, 1.6, 0.8);
  lines(ctx, [[7, -40, 17, -39]], dark('#c9b38a', 0.5), 0.9, S);
  eye(ctx, 3, -42, 1.7, S);
  // Staff gripped in a claw, a bone ring at its head.
  ctx.save(); ctx.translate(13, -18); ctx.rotate(-0.25 - raise * 0.45);
  cel(ctx, limb([[0, 18], [0, -30]], 3.2, 2.8), '#5a4030', S, 1.4, 0.7);
  flat(ctx, ell(0, -34, 5.5, 5.5), BONE, S, 1.2);
  fill(ctx, ell(0, -34, 3, 3), '#1a1418', S);
  glowEye(ctx, 0, -34, 2, '#9fd06a', S, 0.4 + raise * 0.5);
  talisman(ctx, -3, -30, 9, S, p.t);
  ctx.restore();
  lines(ctx, [[10, -20, 13, -18], [10, -18, 13, -16]], INK, 2, S);
  if (raise && !S.flash) glow(ctx, 16, -44, 10 + raise * 8, '#9fd06a', 0.5);
  ctx.restore();
}

function beetle(ctx, p, S) {
  const swing = p.kind === 'bite' ? (p.act ? 1.4 * p.ak : -0.9 * p.k) : 0;
  ctx.save();
  ctx.translate(0, bob(p, 2, 0.5));
  // Legs.
  for (const s of [-1, 1]) cel(ctx, limb([[s * 6, -12], [s * 7 + step(p, 2) * s, -1]], 6, 5), '#1e3028', S);
  // Shell body, upright.
  const shell = blob([[-14, -10], [-16, -26], [-10, -40], [6, -42], [14, -30], [13, -12], [0, -6]]);
  cel(ctx, shell, '#2e4a3a', S, 4, 2);
  inside(ctx, shell, () => {
    lines(ctx, [[-1, -42, -2, -24, -1, -8]], INK, 1.3, S);
    if (!S.flash) { ctx.fillStyle = alpha('#7fe0c4', 0.22); ctx.beginPath(); ctx.ellipse(-8, -32, 4, 8, 0.3, 0, TAU); ctx.fill(); }
  });
  // Head with a horn.
  const head = blob([[-2, -40], [6, -46], [13, -44], [14, -38], [6, -36]]);
  cel(ctx, head, '#24382e', S);
  cel(ctx, P((q) => { q.moveTo(8, -45); q.quadraticCurveTo(14, -56, 22, -56); q.quadraticCurveTo(16, -52, 13, -44); q.closePath(); }), '#3a5a48', S, 1.4, 0.8);
  eye(ctx, 10, -41, 1.6, S);
  // Sword arm.
  ctx.save(); ctx.translate(10, -26); ctx.rotate(-0.6 + swing);
  flat(ctx, poly([[0, -1.6], [20, -1], [24, 0], [20, 1], [0, 1.6]]), '#c8c0b0', S, 1.2);
  flat(ctx, ell(0, 0, 2.2, 4), '#6b4e2e', S, 1);
  ctx.restore();
  // The round shell shield in front, carved with a sigil.
  const sh = ell(13, -24, 8, 11);
  cel(ctx, sh, '#4a6a50', S, 2, 1.2);
  if (!S.flash) { ctx.strokeStyle = alpha(BONE, 0.85); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(13, -24, 5, 0, TAU); ctx.moveTo(13, -30); ctx.lineTo(13, -18); ctx.stroke(); }
  ctx.restore();
}

// ================================================================ The Ossuary

const BONEC = '#d9cfb8';

function skitter(ctx, p, S) {
  const sc = 0.95;
  ctx.save();
  ctx.scale(sc, sc);
  ctx.translate(0, bob(p, 9, 0.6));
  const lunge = p.act ? 5 : 0;
  // Tail of vertebrae.
  for (let i = 0; i < 6; i++) {
    const x = -12 - i * 3.4, y = -6 + sin(p.t * 8 + i * 0.7) * 1.6 - i * 0.4;
    flat(ctx, ell(x, y, 1.8 - i * 0.18, 1.5 - i * 0.15), BONEC, S, 0.8);
  }
  // Little legs.
  for (const [x, ph] of [[-8, 0], [-3, 2], [3, 1], [7, 3]]) {
    const sw = sin(p.walk * 1.5 + ph) * 2.4;
    lines(ctx, [[x, -6, x + sw, -1]], INK, 2.8, S);
    lines(ctx, [[x, -6, x + sw, -1]], BONEC, 1.4, S);
  }
  // Ribcage.
  const rib = blob([[-11, -4], [-10, -11], [0, -13], [6, -10], [6, -4], [-4, -2]]);
  ctx.lineWidth = S.ol * 2; ctx.strokeStyle = INK; ctx.stroke(rib);
  fill(ctx, rib, '#2a1f2c', S);
  lines(ctx, [[-8, -11, -8, -3], [-4, -12, -4, -2], [0, -12, 0, -3], [4, -11, 4, -4], [-10, -8, 6, -8]], BONEC, 1.3, S);
  // Long skull.
  ctx.save(); ctx.translate(5 + lunge, -9);
  const skull = blob([[-2, -5], [6, -6], [14, -2], [15, 1], [6, 3], [-2, 2]]);
  cel(ctx, skull, BONEC, S, 1.6, 0.8);
  eye(ctx, 4, -2, 1.6, S);
  if (!S.flash) glow(ctx, 4, -2, 4, '#f4c56a', 0.25);
  teeth(ctx, 8, 1.6, 14, 1, 3, 2, 1, S);
  ctx.restore();
  ctx.restore();
}

function warden(ctx, p, S) {
  const lift = p.kind === 'slam' ? p.k : p.kind === 'wave' ? p.k * 0.7 : 0;
  const down = p.act || p.rec ? 1 : 0;
  ctx.save();
  ctx.translate(0, bob(p, 2, 0.5));
  // Stubby hind feet.
  for (const s of [-1, 1]) cel(ctx, ell(s * 9 + step(p, 2) * s, -3, 6, 3.4), '#d89a9a', S, 1.4, 0.6);
  // A heavy velvet body, hunched.
  const torso = blob([[-18, -6], [-20, -22], [-12, -36], [4, -40], [16, -32], [18, -16], [10, -5], [-6, -3]]);
  body(ctx, torso, '#4a3e4c', S, { top: -40, bottom: -2, furOpts: { n: 46, len: 4, dir: 1.3, x0: -20, y0: -40, w: 38, h: 36, seed: 5 }, aoA: 0.5 });
  // A collar of finger bones and a stub candle on its back.
  for (let i = 0; i < 6; i++) flat(ctx, ell(-6 + i * 3.6, -31 + Math.abs(i - 2.5) * 0.8, 1.3, 2.8, 0.2), BONE, S, 0.6);
  cel(ctx, poly([[-12, -36], [-8, -36], [-8, -44], [-12, -44]]), '#efe4cc', S, 1, 0.4);
  flame(ctx, -10, -44, 0.6, '#f4c56a', p.t, S);
  // Long pink snout and pin-hole eyes.
  const snout = P((q) => { q.moveTo(12, -32); q.quadraticCurveTo(26, -32, 30, -26); q.quadraticCurveTo(26, -22, 14, -24); q.closePath(); });
  cel(ctx, snout, '#d89a9a', S, 1.4, 0.8);
  flat(ctx, ell(30, -27, 2.4, 2.2), '#b06a70', S, 0.8);
  lines(ctx, [[24, -27, 28, -32], [25, -26, 30, -30], [24, -25, 29, -24]], alpha(INK, 0.7), 0.6, S);
  eye(ctx, 12, -33, 1.1, S, { squint: 0.6 });
  // Huge digging claws: raised, then slammed into the floor.
  for (const s of [0, 1]) {
    const hx = 16 + s * 4 + down * 8, hy = -22 - lift * 26 + down * 20 - s * 2;
    cel(ctx, limb([[6 + s * 3, -24], [hx, hy]], 8, 7), '#4a3e4c', S, 1.4, 0.6);
    const paw = blob([[hx - 6, hy - 4], [hx + 4, hy - 7], [hx + 9, hy], [hx + 4, hy + 6], [hx - 5, hy + 4]]);
    cel(ctx, paw, '#d89a9a', S, 1.4, 0.6);
    for (let i = 0; i < 4; i++) cel(ctx, limb([[hx + 4, hy - 4 + i * 3], [hx + 13, hy - 3 + i * 3.4]], 2.6, 0.6), BONE, S, 0.6, 0.3);
  }
  ctx.restore();
}

function shade(ctx, p, S) {
  const hover = 18 + bob(p, 1.8, 3);
  const reach = p.act ? 1 : p.k * 0.5;
  ctx.save();
  ctx.translate(0, -hover);
  ctx.globalAlpha *= 0.85;
  // A long spectral hound whose hindquarters unravel into wisps.
  const spirit = P((q) => {
    q.moveTo(14, -28);
    q.bezierCurveTo(2, -30, -10, -26, -18, -20);
    q.bezierCurveTo(-26, -16, -32 + sin(p.t * 3) * 3, -10, -40 + sin(p.t * 2.4) * 5, -14);
    q.quadraticCurveTo(-30, -6, -26 + sin(p.t * 4) * 2, 0);
    q.quadraticCurveTo(-18, -8, -12, -2 + sin(p.t * 3.4) * 2);
    q.quadraticCurveTo(-6, -10, 0, -4);
    q.quadraticCurveTo(6, -12, 14, -14);
    q.closePath();
  });
  body(ctx, spirit, '#a9dcd4', S, { top: -30, bottom: 0, furOpts: { n: 14, len: 8, dir: 3.1, x0: -36, y0: -28, w: 46, h: 26, seed: 7, w0: 0.9 }, aoA: 0.3 });
  // Forelegs reaching, dissolving at the paws.
  for (const [s, ph] of [[0, 0], [1, 1.3]]) {
    const fx = 14 + reach * 16 + s * 4, fy = -6 + sin(p.t * 3 + ph) * 2 - reach * 6;
    cel(ctx, limb([[8 + s * 3, -16], [fx - 3, -10], [fx, fy]], 5, 2.6), '#9fd0c8', S, 1, 0.5);
    for (let i = 0; i < 3; i++) lines(ctx, [[fx, fy, fx + 5, fy + 2 + i * 1.6]], INK, 1.3, S);
  }
  // Head: long-snouted, ears laid back, mouth open in a howl.
  ctx.save(); ctx.translate(16, -26); ctx.rotate(-0.15 - reach * 0.2);
  for (const e of [-1, 1]) cel(ctx, poly([[-6 + e, -4], [-16 + e * 2, -12], [-4 + e, -9]]), '#8ccac0', S, 1, 0.5);
  const head = blob([[-8, -6], [0, -10], [12, -6], [20, -2], [18, 3], [4, 4], [-6, 2]]);
  body(ctx, head, '#d4efe8', S, { top: -10, bottom: 4, aoA: 0.25 });
  const jaw = P((q) => { q.moveTo(4, 2); q.lineTo(18, 3 + reach * 6); q.lineTo(15, 6 + reach * 6); q.lineTo(2, 5); q.closePath(); });
  cel(ctx, jaw, '#b8e0d8', S, 1, 0.5);
  if (reach > 0.2) fill(ctx, P((q) => { q.moveTo(5, 3); q.lineTo(17, 3); q.lineTo(14, 3 + reach * 5); q.closePath(); }), '#1a2a2c', S);
  eye(ctx, 4, -4, 1.6, S, { ry: 2.2 });
  glowEye(ctx, 4, -4, 0.7, '#4a8c90', S, 0.5);
  ctx.restore();
  ctx.restore();
}

function archer(ctx, p, S) {
  // The Bone Quillback: a skeletal porcupine that rears and looses a quill.
  const rear = p.k * 0.35 - (p.act ? 0.1 : 0);
  ctx.save();
  ctx.translate(0, bob(p, 2.6, 0.5));
  for (const [x, ph] of [[-10, 0], [-4, 2], [6, 1], [11, 3]]) {
    const sw = p.moving ? sin(p.walk * 1.3 + ph) * 2.5 : 0;
    lines(ctx, [[x, -10, x + sw, -1]], INK, 3.6, S);
    lines(ctx, [[x, -10, x + sw, -1]], BONEC, 1.8, S);
  }
  ctx.save(); ctx.translate(-2, -10); ctx.rotate(-rear);
  // Ribbed body.
  const torso = blob([[-14, 0], [-14, -10], [-4, -16], [10, -14], [16, -6], [12, 1], [-6, 2]]);
  body(ctx, torso, '#3a2e3e', S, { top: -16, bottom: 2, aoA: 0.5 });
  inside(ctx, torso, () => lines(ctx, [[-8, -12, -8, 0], [-3, -14, -3, 1], [2, -14, 2, 1], [7, -12, 7, 0], [-12, -6, 14, -6]], BONEC, 1.6, S));
  // The fan of bone quills, shivering as it aims.
  const shiver = p.k ? sin(p.t * 40) * 0.05 * p.k : 0;
  for (let i = 0; i < 11; i++) {
    const a = -2.9 + i * 0.2 + shiver + rear * 0.6, l = 16 + (i % 3) * 5 + p.k * 4;
    const x0 = -6 + i * 1.6, y0 = -12;
    cel(ctx, limb([[x0, y0], [x0 + cos(a) * l, y0 + sin(a) * l]], 2.6, 0.6), BONEC, S, 0.5, 0.3);
    lines(ctx, [[x0 + cos(a) * l * 0.75, y0 + sin(a) * l * 0.75, x0 + cos(a) * l, y0 + sin(a) * l]], '#5a2a3a', 1.6, S);
  }
  // Long skull snout.
  const skull = blob([[10, -14], [18, -16], [27, -10], [26, -6], [16, -5], [10, -8]]);
  cel(ctx, skull, BONEC, S, 1.6, 0.8);
  eye(ctx, 16, -11, 1.7, S, { ry: 2.2 });
  if (!S.flash) glow(ctx, 16, -11, 4, '#f4c56a', 0.3 + p.k * 0.3);
  teeth(ctx, 18, -6, 26, -7, 3, 1.8, 1, S);
  ctx.restore();
  ctx.restore();
}

function priest(ctx, p, S) {
  // The Candle Priest: an owl with a candle melted onto its crown.
  const sing = p.k + (p.act ? 1 : 0);
  ctx.save();
  ctx.translate(0, bob(p, 2, 0.6));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) lines(ctx, [[s * 5, -2, s * 5 + (i - 1) * 2.4, 1]], INK, 2, S);
  // Round feathered body under a plum mantle.
  const torso = blob([[-14, -4], [-16, -20], [-10, -34], [8, -36], [16, -22], [14, -6], [0, -1]]);
  body(ctx, torso, '#7a5a4a', S, { top: -36, bottom: 0, furOpts: { n: 36, len: 4, dir: 1.7, x0: -16, y0: -34, w: 32, h: 32, seed: 11 } });
  inside(ctx, torso, () => { for (let r = 0; r < 4; r++) lines(ctx, Array.from({ length: 4 }, (_, i) => [-6 + i * 4 + (r % 2) * 2, -22 + r * 5, -4 + i * 4 + (r % 2) * 2, -20 + r * 5, -2 + i * 4 + (r % 2) * 2, -22 + r * 5]), '#e8d6b4', 0.9, S); });
  // Wings raised in song.
  for (const s of [-1, 1]) {
    const up = sing * 10;
    const wing = P((q) => { q.moveTo(s * 10, -30); q.quadraticCurveTo(s * (20 + up * 0.4), -26 - up, s * (20 + up * 0.3), -12 - up * 0.5); q.lineTo(s * 14, -14); q.lineTo(s * 17, -10 - up * 0.3); q.lineTo(s * 11, -12); q.closePath(); });
    body(ctx, wing, '#5a2a4a', S, { top: -36, bottom: -8, aoA: 0.3 });
  }
  // Pale facial disc, great round ink eyes and a hooked beak.
  const disc = blob([[-9, -32], [-8, -42], [0, -46], [10, -42], [10, -32], [0, -28]]);
  body(ctx, disc, '#ead7b2', S, { top: -46, bottom: -28, aoA: 0.2 });
  for (const s of [-1, 1]) cel(ctx, poly([[s * 6 + 1, -44], [s * 11 + 1, -52], [s * 9 + 1, -42]]), '#7a5a4a', S, 1, 0.5);
  eye(ctx, -3, -37, 3, S);
  eye(ctx, 6, -37, 3, S);
  flat(ctx, poly([[0.6, -34], [3.4, -34], [2, -29 - sing]]), '#c9a54a', S, 0.8);
  // A candle melted onto its crown, wax running down.
  cel(ctx, poly([[-2, -45], [4, -45], [4, -56], [-2, -56]]), '#efe4cc', S, 1.2, 0.6);
  for (const [x, l] of [[-2, 6], [1.4, 3], [4, 7]]) flat(ctx, ell(x, -45 + l / 2, 1, l / 2), '#efe4cc', S, 0.6);
  flame(ctx, 1, -56, 0.9 + sing * 0.3, '#f4c56a', p.t, S);
  ctx.restore();
}

function rattlesack(ctx, p, S) {
  const roll = p.act && p.kind === 'charge' ? p.ak * TAU : 0;
  ctx.save();
  ctx.translate(0, -16 + bob(p, 4, 1));
  ctx.rotate(roll + sin(p.t * 6) * 0.06 * (p.moving ? 1 : 0.3));
  // Bones poking out.
  for (const [a, l] of [[-2.4, 12], [-1.2, 10], [-0.4, 13], [2.2, 9]]) {
    const x = cos(a) * 14, y = sin(a) * 14;
    cel(ctx, limb([[x * 0.7, y * 0.7], [x + cos(a) * l * 0.6, y + sin(a) * l * 0.6]], 3, 3), BONEC, S, 1, 0.6);
    flat(ctx, ell(x + cos(a) * l * 0.6, y + sin(a) * l * 0.6, 2.6, 2), BONEC, S, 0.8);
  }
  // The lumpy sack.
  const sack = blob([[-16, 4], [-17, -8], [-10, -16], [0, -18], [10, -15], [17, -6], [15, 6], [4, 12], [-8, 11]]);
  cel(ctx, sack, '#8a6a4a', S, 4, 2);
  inside(ctx, sack, () => {
    lines(ctx, [[-14, -2, -4, 0, 6, -3, 14, 0], [-12, 6, -2, 8, 8, 6]], dark('#8a6a4a', 0.4), 1, S, [2, 2]);
    lines(ctx, [[-6, -12, -4, -4], [3, -14, 5, -6]], dark('#8a6a4a', 0.5), 1, S);
  });
  // Rope tie at the top.
  lines(ctx, [[-5, -16, 5, -16]], '#c9b38a', 2.4, S);
  cel(ctx, poly([[-3, -16], [-6, -24], [0, -20], [6, -24], [3, -16]]), '#8a6a4a', S, 1.2, 0.6);
  // A stitched face: X eyes and a sewn grin.
  if (!S.flash) {
    lines(ctx, [[2, -8, 6, -4], [6, -8, 2, -4], [9, -7, 12, -4], [12, -7, 9, -4]], INK, 1.5, S);
    lines(ctx, [[1, 2, 7, 5, 13, 1]], INK, 1.3, S);
    lines(ctx, [[3, 1, 3, 5], [7, 2.5, 7, 6.5], [11, 1, 11, 5]], INK, 0.9, S);
  }
  ctx.restore();
}

// ================================================================ Rime Hollow

function frostling(ctx, p, S) {
  // A small ice fox kit. Its tail is a cluster of crystals it flicks to hurl snow.
  const flick = p.kind === 'lob' ? (p.act ? -1 : p.k) : 0;
  ctx.save();
  ctx.translate(0, bob(p, 3, 0.6));
  // Crystal tail: wound down and back, then whipped over.
  ctx.save(); ctx.translate(-8, -8); ctx.rotate(0.6 - flick * 1.8 + sin(p.t * 2) * 0.08);
  const tail = limb([[0, 0], [-10, -4], [-16, -12], [-16, -20]], 9, 4, 10);
  body(ctx, tail, '#e8f2f8', S, { top: -22, bottom: 0, furOpts: { n: 12, len: 3, dir: 2.4, x0: -20, y0: -22, w: 22, h: 22, seed: 95 } });
  for (const [x, y, h, a] of [[-16, -20, 8, -1.8], [-12, -16, 6, -2.4], [-18, -14, 6, -1.2]]) cel(ctx, poly([[x - 2, y], [x + cos(a) * h, y + sin(a) * h], [x + 2, y]]), '#bfe6ff', S, 0.8, 0.4);
  if (!p.act && flick > 0.2) cel(ctx, ell(-17, -24, 4.5, 4.5), '#f6fbff', S, 1, 0.5);
  ctx.restore();
  for (const [x, ph] of [[-6, 0], [-1, 2], [4, 1], [8, 3]]) {
    const sw = p.moving ? sin(p.walk * 1.4 + ph) * 2 : 0;
    cel(ctx, limb([[x, -6], [x + sw, -1]], 3.6, 3), '#c8dcec', S, 0.8, 0.4);
  }
  // Fluffy body.
  const torso = blob([[-10, -4], [-10, -12], [-2, -16], [8, -14], [11, -7], [6, -2], [-4, -1]]);
  body(ctx, torso, '#e8f2f8', S, { top: -16, bottom: 0, furOpts: { n: 20, len: 3, dir: 2.2, x0: -10, y0: -16, w: 22, h: 16, seed: 97 } });
  // Head: big ears, pointed snout, crystal growths.
  ctx.save(); ctx.translate(9, -14);
  for (const [e, c] of [[-1, '#c8dcec'], [1, '#e0ecf6']]) cel(ctx, poly([[e * 3 - 1, -6], [e * 6 - 1, -17], [e * 1 + 3, -7]]), c, S, 1, 0.5);
  const head = blob([[-6, -2], [-5, -9], [2, -11], [8, -7], [14, -3], [8, 1], [-2, 1]]);
  body(ctx, head, '#f4f8fb', S, { top: -11, bottom: 1, aoA: 0.25 });
  flat(ctx, ell(14, -3, 1.6, 1.3), INK, S, 0.5);
  eye(ctx, 4, -5, 1.5, S);
  cel(ctx, poly([[-3, -9], [-1, -15], [1, -9]]), '#9fd4f0', S, 0.6, 0.3);
  ctx.restore();
  ctx.restore();
}

function rimewolf(ctx, p, S) {
  const crouch = p.kind === 'leap' ? p.k * 5 : 0;
  const jaw = p.act ? 1 : p.k * 0.5;
  ctx.save();
  ctx.translate(0, crouch * 0.6);
  // Tail.
  cel(ctx, limb([[-18, -20], [-26, -24], [-30, -30 + sin(p.t * 4) * 3], [-34, -26]], 7, 2), '#8a9aaa', S, 1.6, 0.8);
  // Legs.
  for (const [x, ph] of [[-14, 0], [-8, 2], [9, 1], [15, 3]]) {
    const sw = p.moving ? sin(p.walk * 1.3 + ph) * 3.5 : 0;
    cel(ctx, limb([[x, -14], [x + sw, -1]], 5, 4), '#6a7a8a', S);
  }
  // Body.
  const torso = blob([[-20, -16], [-16, -26], [2, -28], [16, -26], [20, -16], [10, -11], [-12, -11]]);
  body(ctx, torso, '#7a8a9c', S, { top: -28, bottom: -10, furOpts: { n: 40, len: 4, dir: 2.8, x0: -20, y0: -28, w: 40, h: 18, seed: 23 } });
  // Frost mane and icicle spines.
  const mane = blob([[2, -29], [10, -33], [18, -30], [20, -20], [12, -14], [4, -18]]);
  cel(ctx, mane, '#e8f2f8', S, 2, 1);
  for (const [x, y, h] of [[-12, -26, 7], [-6, -28, 9], [0, -29, 8]]) cel(ctx, poly([[x - 2, y], [x + 1, y - h], [x + 3, y]]), '#bfe6ff', S, 1, 0.5);
  // Head.
  ctx.save(); ctx.translate(19, -24 + crouch * 0.4); ctx.rotate(-jaw * 0.15);
  const head = blob([[-4, -6], [4, -9], [11, -6], [18, -2], [17, 2], [6, 3], [-3, 3]]);
  cel(ctx, head, '#8a9aaa', S);
  cel(ctx, poly([[0, -6], [2, -15], [6, -7]]), '#6a7a8a', S, 1, 0.6);
  const lower = P((q) => { q.moveTo(4, 2); q.lineTo(16, 2 + jaw * 5); q.lineTo(14, 5 + jaw * 5); q.lineTo(3, 5); q.closePath(); });
  cel(ctx, lower, '#6a7a8a', S, 1, 0.6);
  if (jaw > 0.2) teeth(ctx, 8, 2, 16, 2 + jaw * 4, 3, 2.4, 1, S);
  flat(ctx, ell(17.4, -1, 1.6, 1.4), INK, S, 0.5);
  eye(ctx, 8, -3, 1.6, S, { angry: 0.3 });
  ctx.restore();
  ctx.restore();
}

function iciclebat(ctx, p, S) {
  const hover = 34 + bob(p, 2.6, 4);
  const flap = sin(p.t * (p.act ? 26 : 14));
  const dive = p.act ? 0.6 : p.k * -0.3;
  ctx.save();
  ctx.translate(0, -hover);
  ctx.rotate(dive);
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.scale(s, 1);
    const up = flap * 8;
    const wing = P((q) => { q.moveTo(3, -6); q.lineTo(22, -14 + up); q.lineTo(24, -4 + up * 0.5); q.quadraticCurveTo(20, -2, 18, 2); q.quadraticCurveTo(14, -1, 12, 4); q.quadraticCurveTo(8, 0, 3, 2); q.closePath(); });
    cel(ctx, wing, s < 0 ? '#5a4a7c' : '#7a6a9c', S, 2, 1);
    lines(ctx, [[3, -4, 22, -13 + up], [12, -9 + up * 0.5, 12, 3]], dark('#7a6a9c', 0.5), 0.8, S);
    ctx.restore();
  }
  // Icicle body.
  const torso = P((q) => { q.moveTo(-6, -10); q.quadraticCurveTo(0, -14, 6, -10); q.lineTo(4, 4); q.lineTo(1, 16); q.lineTo(-1, 6); q.lineTo(-4, 10); q.closePath(); });
  body(ctx, torso, '#bfe6ff', S, { top: -40, bottom: 0, aoA: 0.35 });
  inside(ctx, torso, () => lines(ctx, [[-2, -8, -1, 8], [2, -8, 1, 4]], '#ffffff', 1, S));
  // Ears and face.
  for (const s of [-1, 1]) cel(ctx, poly([[s * 2, -11], [s * 6, -19], [s * 6, -9]]), '#6a5a8c', S, 1, 0.6);
  eye(ctx, -2, -7, 1.4, S);
  eye(ctx, 2.6, -7, 1.4, S);
  teeth(ctx, -1.6, -3.4, 2, -3.4, 2, 2.2, 1, S);
  ctx.restore();
}

function golem(ctx, p, S) {
  const lift = p.k;
  const hit = p.act || p.rec ? 1 : 0;
  ctx.save();
  ctx.translate(0, bob(p, 1.4, 0.7) + hit * 2);
  for (const s of [-1, 1]) cel(ctx, poly([[s * 4, -18], [s * 14, -18], [s * 14 + step(p, 2) * s, -1], [s * 3, -1]]), '#7fa6c4', S, 3, 1.4);
  // Blocky torso of old ice.
  const torso = poly([[-20, -18], [-24, -40], [-14, -56], [12, -58], [24, -44], [20, -20], [0, -14]]);
  cel(ctx, torso, '#9cc4e0', S, 5, 2);
  inside(ctx, torso, () => {
    lines(ctx, [[-14, -50, -6, -40], [-6, -40, -12, -26], [8, -52, 14, -36], [14, -36, 6, -24]], '#e8f6ff', 1.4, S);
    lines(ctx, [[-20, -32, -10, -30]], dark('#9cc4e0', 0.4), 1.2, S);
  });
  // Glowing core.
  glowEye(ctx, 0, -36, 4.6, '#7fe8ff', S, 0.7 + sin(p.t * 3) * 0.1 + lift * 0.3);
  // Small head with eye slits.
  const head = poly([[-7, -56], [-8, -66], [6, -68], [9, -58]]);
  cel(ctx, head, '#b8dcf0', S, 2, 1);
  lines(ctx, [[-3, -62, 0, -61], [3, -62, 6, -61.5]], INK, 2, S);
  // Fists: raised over the head, then down.
  for (const s of [-1, 1]) {
    const fx = s * 26 + (s > 0 ? 6 : 0) * hit, fy = -40 - lift * 26 + hit * 30;
    cel(ctx, limb([[s * 18, -48], [fx, fy + 6]], 10, 9), '#8ab4d4', S, 2, 1);
    cel(ctx, poly([[fx - 9, fy - 6], [fx + 9, fy - 8], [fx + 10, fy + 8], [fx - 8, fy + 9]]), '#a8d0e8', S, 2.6, 1.2);
  }
  ctx.restore();
}

function snowhag(ctx, p, S) {
  // The Snow Hag: an old, hunched stoat in rags who breathes a blizzard.
  const cast = p.k + (p.act ? 1 : 0);
  ctx.save();
  ctx.translate(0, bob(p, 1.8, 0.6));
  // Long tail with a black tip.
  const tail = limb([[-14, -10], [-26, -12], [-32, -20 + sin(p.t * 2) * 2], [-34, -28]], 7, 4, 12);
  body(ctx, tail, '#eef2f6', S, { top: -30, bottom: -8 });
  fill(ctx, ell(-34, -28, 3.4, 4.2, 0.4), '#2a2430', S);
  for (const [x, ph] of [[-10, 0], [-4, 2], [6, 1], [10, 3]]) {
    const sw = p.moving ? sin(p.walk * 1.4 + ph) * 2.5 : 0;
    cel(ctx, limb([[x, -8], [x + sw, -1]], 4, 3.6), '#d8e2ec', S, 1, 0.5);
  }
  // A long body, arched.
  const torso = blob([[-18, -6], [-16, -18], [-4, -22], [8, -24], [16, -18], [14, -8], [-2, -4]]);
  body(ctx, torso, '#eef2f6', S, { top: -24, bottom: -4, furOpts: { n: 30, len: 4, dir: 2.6, x0: -18, y0: -24, w: 34, h: 20, seed: 13 } });
  // Rag shawl with charms.
  const shawl = P((q) => { q.moveTo(-12, -20); q.quadraticCurveTo(0, -28, 12, -22); for (const [x, y] of [[10, -12], [6, -16], [2, -10], [-2, -15], [-6, -9], [-10, -14]]) q.lineTo(x, y); q.closePath(); });
  body(ctx, shawl, '#5b6f8c', S, { top: -28, bottom: -8 });
  stitches(ctx, -8, -16, 8, -18, 5, S);
  talisman(ctx, -6, -12, 6, S, p.t, '#bfe6ff');
  talisman(ctx, 4, -14, 7, S, p.t + 1, '#c4263d');
  // Head raised to breathe, frosted whiskers.
  ctx.save(); ctx.translate(16, -22); ctx.rotate(-cast * 0.25);
  const head = blob([[-4, -2], [-2, -10], [6, -12], [14, -7], [16, -2], [6, 2]]);
  body(ctx, head, '#f4f7fa', S, { top: -12, bottom: 2, aoA: 0.25 });
  for (const s of [-1, 1]) cel(ctx, ell(0 + s * 3, -11, 2.6, 3), '#e0e8f0', S, 1, 0.4);
  flat(ctx, ell(16, -3, 1.8, 1.5), INK, S, 0.5);
  eye(ctx, 7, -7, 1.4, S, { squint: 0.8 });
  lines(ctx, [[13, -2, 22, -5], [13, -1, 22, 0], [12, 0, 20, 3]], alpha('#ffffff', 0.9), 0.7, S);
  if (cast && !S.flash) glow(ctx, 22, -2, 10 + cast * 8, '#9fe8ff', 0.55);
  ctx.restore();
  ctx.restore();
}

function crystalsnail(ctx, p, S) {
  const creep = p.moving ? sin(p.walk * 0.7) * 1.5 : 0;
  ctx.save();
  // Foot.
  const foot = P((q) => { q.moveTo(-20, -1); q.quadraticCurveTo(-22, -10, -10, -10); q.lineTo(14 + creep, -12); q.quadraticCurveTo(24 + creep, -14, 24 + creep, -4); q.quadraticCurveTo(22 + creep, 0, 10, 0); q.closePath(); });
  cel(ctx, foot, '#a8b8c8', S, 2, 1);
  inside(ctx, foot, () => lines(ctx, [[-16, -4, 20, -4]], alpha('#ffffff', 0.5), 1.4, S));
  // Eye stalks.
  for (const [s, d] of [[0, 0], [1, 1]]) {
    const ex = 20 + creep + s * 4, ey = -24 + sin(p.t * 2 + d) * 1.5;
    cel(ctx, limb([[18 + creep + s * 2, -12], [ex, ey + 2]], 3, 2.2), '#a8b8c8', S, 1, 0.5);
    flat(ctx, ell(ex, ey, 2.6, 2.6), '#c8d4e0', S, 1);
    eye(ctx, ex + 0.6, ey, 1.3, S);
  }
  // The faceted crystal shell.
  const shell = poly([[-18, -10], [-20, -24], [-12, -36], [0, -38], [10, -30], [12, -14], [0, -8]]);
  cel(ctx, shell, '#9a7ad8', S, 4, 2);
  inside(ctx, shell, () => {
    fill(ctx, poly([[-12, -36], [0, -38], [-4, -24]]), '#c9b4ff', S);
    fill(ctx, poly([[0, -38], [10, -30], [-4, -24]]), '#7a5ab8', S);
    fill(ctx, poly([[-18, -10], [-20, -24], [-4, -24], [-6, -12]]), '#8a6ac8', S);
    lines(ctx, [[-4, -24, 0, -8], [-4, -24, 12, -14], [-20, -24, -4, -24]], alpha('#ffffff', 0.55), 1, S);
  });
  for (const [x, y, h] of [[-8, -37, 10], [2, -38, 8], [8, -32, 7]]) cel(ctx, poly([[x - 3, y + 2], [x, y - h], [x + 3, y + 2]]), '#b8a4f0', S, 1.4, 0.6);
  ctx.restore();
}

// ================================================================ The Cinder Shrine

function imp(ctx, p, S) {
  const throwA = p.kind === 'bolt' ? (p.act ? -1.2 : p.k) : 0;
  ctx.save();
  ctx.translate(0, bob(p, 4, 0.8));
  // Flame tail.
  cel(ctx, limb([[-8, -10], [-14, -12], [-18, -18], [-16, -22]], 3, 1.5), '#a8362a', S, 1, 0.5);
  flame(ctx, -16, -21, 0.5, '#ff8a3a', p.t, S);
  for (const s of [-1, 1]) cel(ctx, limb([[s * 4, -8], [s * 5 + step(p, 2) * s, -1]], 4.5, 4), '#8c2a22', S);
  // Pot belly.
  const torso = blob([[-9, -4], [-10, -14], [-6, -20], [6, -20], [10, -12], [8, -3], [0, -1]]);
  body(ctx, torso, '#c4462e', S, { top: -40, bottom: 0, aoA: 0.35 });
  flat(ctx, ell(2, -9, 4.5, 4.5), '#e88a5a', S, 0.6);
  // Head with curled horns.
  const head = blob([[-8, -18], [-8, -28], [0, -32], [8, -29], [10, -22], [5, -17]]);
  cel(ctx, head, '#d0523a', S);
  for (const s of [-1, 1]) cel(ctx, limb([[s * 4 + 1, -29], [s * 7 + 1, -36], [s * 11 + 1, -35], [s * 10 + 1, -31]], 3.6, 1.2), '#3a2226', S, 1, 0.5);
  eye(ctx, 3, -24, 1.7, S, { angry: 0.4 });
  eye(ctx, 7.5, -23.5, 1.4, S, { angry: 0.4 });
  const mouth = P((q) => { q.moveTo(2, -20); q.quadraticCurveTo(6, -19, 9, -21); q.quadraticCurveTo(6, -17, 2, -20); });
  flat(ctx, mouth, '#3a1018', S, 0.8);
  // Fireball in hand.
  ctx.save(); ctx.translate(7, -14); ctx.rotate(-0.5 - throwA * 1.6);
  cel(ctx, limb([[0, 0], [9, 0]], 3.4, 3), '#c4462e', S, 1, 0.5);
  if (!p.act) { glow(ctx, 12, 0, 10, '#ff8a3a', 0.6); flat(ctx, ell(12, 0, 3.6, 3.6), '#ffcf6a', S, 0.8); }
  ctx.restore();
  ctx.restore();
}

function zealot(ctx, p, S) {
  // The Ash Zealot: a hooded rat that whirls a burning censer.
  const spinning = p.kind === 'spin' && p.act;
  ctx.save();
  ctx.translate(0, bob(p, 2.2, 0.6));
  // Long naked tail.
  lines(ctx, [[-10, -6, -22, -2, -28, -10 + sin(p.t * 3) * 3, -34, -6]], INK, 4, S);
  lines(ctx, [[-10, -6, -22, -2, -28, -10 + sin(p.t * 3) * 3, -34, -6]], '#c99a9a', 2.2, S);
  for (const s of [-1, 1]) cel(ctx, ell(s * 6 + step(p, 2) * s, -2, 5, 2.6), '#c99a9a', S, 1, 0.5);
  // Hunched body under an ash-grey robe with a crimson sash.
  const robe = P((q) => { q.moveTo(-14, -6); q.bezierCurveTo(-16, -22, -8, -36, 4, -36); q.bezierCurveTo(14, -34, 16, -20, 14, -6); for (const [x, y] of [[10, -2], [6, -6], [2, -1], [-2, -6], [-6, -1], [-10, -5]]) q.lineTo(x, y); q.closePath(); });
  body(ctx, robe, '#5e4a48', S, { top: -36, bottom: -2, furOpts: { n: 10, len: 8, dir: 1.6, x0: -14, y0: -30, w: 28, h: 26, seed: 17, w0: 0.8 } });
  inside(ctx, robe, () => fill(ctx, poly([[-16, -18], [16, -22], [16, -17], [-16, -13]]), '#a8243a', S));
  // Pointed hood, and a rat's snout poking out.
  const hood = P((q) => { q.moveTo(-8, -30); q.quadraticCurveTo(-8, -44, 0, -56); q.quadraticCurveTo(12, -46, 12, -30); q.closePath(); });
  body(ctx, hood, '#4a3a38', S, { top: -56, bottom: -30 });
  fill(ctx, ell(6, -36, 6, 5.6), '#1a1014', S);
  const snout = P((q) => { q.moveTo(6, -38); q.quadraticCurveTo(18, -37, 21, -33); q.quadraticCurveTo(16, -30, 6, -32); q.closePath(); });
  cel(ctx, snout, '#8a7a78', S, 1.2, 0.6);
  flat(ctx, ell(21, -33.5, 1.8, 1.5), '#e08a9a', S, 0.6);
  lines(ctx, [[17, -34, 24, -37], [17, -33, 25, -32]], alpha(BONE, 0.8), 0.6, S);
  glowEye(ctx, 8, -37, 1.1, '#ff8a3a', S, 0.8);
  // The censer on its chain.
  const ang = spinning ? p.t * 14 : -0.6 + sin(p.t * 2.4) * 0.5 - p.k * 1.2;
  const len = spinning ? 30 : 22;
  const cx = 10 + cos(ang) * len, cy = -20 + sin(ang) * len * (spinning ? 0.5 : 1);
  flat(ctx, ell(10, -20, 2.6, 2.6), '#c99a9a', S);
  chain(ctx, 10, -20, cx, cy, 6, S);
  cel(ctx, ell(cx, cy, 5, 5.6), '#8a6a3a', S, 1.6, 0.8);
  lines(ctx, [[cx - 4, cy, cx + 4, cy]], '#c9a54a', 1.2, S);
  if (!S.flash) glow(ctx, cx, cy, 14, '#ff8a3a', 0.6);
  ctx.restore();
}

function magmaslug(ctx, p, S) {
  const spit = p.kind === 'lob' ? p.k : 0;
  const creep = p.moving ? sin(p.walk * 0.7) * 1.5 : 0;
  ctx.save();
  const torso = P((q) => {
    q.moveTo(-24, -1);
    q.bezierCurveTo(-26, -14, -14, -22, 0, -22);
    q.bezierCurveTo(12, -22, 18 + creep, -26 - spit * 6, 24 + creep, -18 - spit * 4);
    q.quadraticCurveTo(28 + creep, -8, 20 + creep, 0);
    q.closePath();
  });
  body(ctx, torso, '#3a2a28', S, { top: -40, bottom: 0, aoA: 0.35 });
  // Glowing cracks in the crust.
  inside(ctx, torso, () => {
    if (S.flash) return;
    ctx.strokeStyle = '#ff6a2a'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.globalAlpha *= 0.8 + sin(p.t * 3) * 0.2;
    ctx.beginPath();
    for (const [a, b, c, d] of [[-18, -10, -8, -16], [-8, -16, 0, -8], [2, -16, 10, -12], [10, -12, 14, -4], [-14, -4, -4, -2]]) { ctx.moveTo(a, b); ctx.lineTo(c, d); }
    ctx.stroke();
    ctx.strokeStyle = '#ffcf6a'; ctx.lineWidth = 0.9; ctx.stroke();
  });
  // Eye stalks.
  for (const s of [0, 1]) {
    const ex = 22 + creep + s * 4, ey = -30 - spit * 5 + sin(p.t * 2 + s) * 1.5;
    cel(ctx, limb([[20 + creep + s * 2, -20 - spit * 4], [ex, ey + 2]], 3, 2), '#4a3430', S, 1, 0.5);
    glowEye(ctx, ex, ey, 1.8, '#ffcf6a', S, 0.5);
    eye(ctx, ex + 0.5, ey, 1, S);
  }
  if (spit) glow(ctx, 26 + creep, -18 - spit * 4, 6 + spit * 8, '#ff6a2a', 0.7);
  ctx.restore();
}

function pyrehound(ctx, p, S) {
  const run = p.act && p.kind === 'charge' ? 2.6 : 1;
  const jaw = p.act ? 1 : p.k * 0.4;
  ctx.save();
  // Flaming tail.
  flame(ctx, -24, -22, 0.9, '#ff8a3a', p.t, S);
  for (const [x, ph] of [[-14, 0], [-8, 2], [9, 1], [14, 3]]) {
    const sw = p.moving || p.act ? sin(p.walk * run + ph) * 3.5 : 0;
    cel(ctx, limb([[x, -13], [x + sw, -1]], 5, 4), '#2a2022', S);
  }
  const torso = blob([[-20, -14], [-16, -24], [2, -26], [16, -24], [19, -14], [8, -10], [-12, -10]]);
  body(ctx, torso, '#2e2426', S, { top: -40, bottom: 0, aoA: 0.35 });
  inside(ctx, torso, () => {
    if (S.flash) return;
    ctx.strokeStyle = '#ff8a3a'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b, c, d] of [[-14, -20, -8, -14], [-4, -22, 0, -14], [6, -22, 12, -16]]) { ctx.moveTo(a, b); ctx.lineTo(c, d); }
    ctx.stroke();
  });
  // Burning mane.
  for (const [x, y] of [[4, -26], [9, -27], [14, -25]]) flame(ctx, x, y, 0.6, '#ffb24a', p.t + x, S);
  ctx.save(); ctx.translate(18, -22);
  const head = blob([[-4, -6], [5, -8], [14, -4], [16, 1], [5, 3], [-3, 2]]);
  cel(ctx, head, '#3a2c2c', S);
  const lower = P((q) => { q.moveTo(3, 2); q.lineTo(14, 2 + jaw * 5); q.lineTo(12, 5 + jaw * 5); q.lineTo(2, 4); q.closePath(); });
  cel(ctx, lower, '#2a2022', S, 1, 0.5);
  if (jaw > 0.2) { glow(ctx, 12, 3, 8, '#ff8a3a', 0.6); teeth(ctx, 6, 2, 14, 2 + jaw * 4, 3, 2.2, 1, S); }
  glowEye(ctx, 7, -3, 1.4, '#ffcf6a', S, 0.8);
  cel(ctx, poly([[-1, -5], [1, -13], [5, -6]]), '#2a2022', S, 1, 0.5);
  ctx.restore();
  ctx.restore();
}

function idol(ctx, p, S) {
  const hover = 22 + bob(p, 1.5, 3);
  const heat = p.k + (p.act ? 1 : 0);
  ctx.save();
  ctx.translate(0, -hover);
  // Hanging chains.
  for (const x of [-12, 12]) chain(ctx, x, 0, x * 1.2, 16, 4, S, '#6a5a50');
  // Orbiting runes.
  for (let i = 0; i < 4; i++) {
    const a = p.t * 1.2 + (i / 4) * TAU;
    rune(ctx, cos(a) * 24, -18 + sin(a) * 8, 3, alpha('#ffcf6a', 0.8), i, S);
  }
  // The bowl, carved with a stern face.
  const bowl = P((q) => { q.moveTo(-18, -30); q.lineTo(18, -30); q.quadraticCurveTo(18, -6, 6, 0); q.lineTo(-6, 0); q.quadraticCurveTo(-18, -6, -18, -30); q.closePath(); });
  cel(ctx, bowl, '#7b6260', S, 4, 1.8);
  inside(ctx, bowl, () => {
    lines(ctx, [[-18, -24, 18, -24]], '#c9a54a', 2, S);
    fill(ctx, poly([[-7, -20], [-2, -18], [-7, -16]]), INK, S);
    fill(ctx, poly([[7, -20], [2, -18], [7, -16]]), INK, S);
    lines(ctx, [[-5, -9, 0, -11, 5, -9]], INK, 1.6, S);
  });
  if (!S.flash) { glowEye(ctx, -5, -18, 1, '#ffcf6a', S, 0.5 + heat * 0.3); glowEye(ctx, 5, -18, 1, '#ffcf6a', S, 0.5 + heat * 0.3); }
  cel(ctx, ell(0, -30, 18, 4), '#5a4646', S, 1.4, 0.6);
  // Fire in the bowl.
  for (const [x, s] of [[-8, 0.9], [0, 1.3 + heat * 0.3], [8, 0.9]]) flame(ctx, x, -30, s, '#ff8a3a', p.t + x, S);
  ctx.restore();
}

function martyr(ctx, p, S) {
  // The Kindled Martyr: a sacrificial goat already burning.
  const burn = p.k;
  ctx.save();
  ctx.translate(burn ? (Math.random() - 0.5) * burn * 2 : 0, bob(p, 2.4, 0.5));
  for (const [x, ph] of [[-10, 0], [-4, 2], [6, 1], [11, 3]]) {
    const sw = p.moving ? sin(p.walk * 1.3 + ph) * 2.6 : 0;
    cel(ctx, limb([[x, -12], [x + sw, -2]], 4, 3.2), '#3a2a2c', S, 1, 0.5);
    flat(ctx, ell(x + sw, -1.5, 2.4, 1.6), INK, S, 0.6);
  }
  // Shaggy wool body, catching fire.
  const wool = blob([[-15, -10], [-16, -20], [-8, -26], [6, -26], [14, -20], [14, -11], [0, -8]]);
  body(ctx, wool, mix('#d8ccb6', '#ff6a2a', burn * 0.5), S, { top: -26, bottom: -8, furOpts: { n: 28, len: 5, dir: 1.8, x0: -16, y0: -26, w: 30, h: 18, seed: 19 } });
  // A ritual cloth draped over its back.
  cel(ctx, poly([[-8, -25], [6, -25], [8, -14], [0, -11], [-8, -14]]), '#a8243a', S, 1.4, 0.6);
  rune(ctx, -1, -19, 3, '#ead7b2', 2, S);
  // Long goat head, horns ringed with lit wicks.
  ctx.save(); ctx.translate(14, -22);
  const head = blob([[-4, -6], [4, -10], [12, -6], [14, 2], [8, 4], [0, 2]]);
  body(ctx, head, '#cfc2a8', S, { top: -10, bottom: 4, aoA: 0.25 });
  cel(ctx, limb([[2, -8], [-2, -16], [-8, -16], [-8, -10]], 4, 1.6), '#8a7a60', S, 1, 0.5);
  cel(ctx, limb([[6, -9], [8, -18], [14, -19], [14, -13]], 4, 1.6), '#a8987a', S, 1, 0.5);
  flame(ctx, -8, -11, 0.5 + burn * 0.6, '#ff8a3a', p.t, S);
  flame(ctx, 14, -14, 0.5 + burn * 0.6, '#ff8a3a', p.t + 1, S);
  lines(ctx, [[10, 3, 10, 9], [12, 3, 13, 8]], '#8a7a60', 1.4, S);
  eye(ctx, 6, -4, 1.1, S, { squint: 0.3, ry: 0.8 });
  ctx.restore();
  for (const [x, y] of [[-10, -24], [0, -27], [8, -24]]) if (burn > 0.15) flame(ctx, x, y, burn * 1.1, '#ffb24a', p.t + x, S);
  if (burn > 0.2 && !S.flash) glow(ctx, 0, -18, 18 + burn * 28, '#ff6a2a', 0.3 + burn * 0.5);
  ctx.restore();
}

// ================================================================ The Drowned Mire

function leech(ctx, p, S) {
  const lunge = p.act ? 8 : -p.k * 4;
  const rear = p.k * 6 + (p.act ? -4 : 0);
  const wig = sin(p.t * 5) * 2;
  ctx.save();
  // A fat, tapering body that humps along and rears its head to bite.
  const pts = [[-22, -3], [-12, -10 + wig], [2, -6 - wig], [12 + lunge * 0.6, -12 - rear]];
  const torso = limb(pts, 6, 16, 16);
  body(ctx, torso, '#5a2a36', S, { top: -22, bottom: 0, aoA: 0.35 });
  inside(ctx, torso, () => {
    for (let i = 0; i < 6; i++) { const x = -18 + i * 5.4; lines(ctx, [[x, -14 - i, x + 1, -1]], dark('#5a2a36', 0.45), 1.2, S); }
    fill(ctx, P((q) => { q.moveTo(-20, -2); q.quadraticCurveTo(0, 2, 16, -6); q.lineTo(16, 0); q.lineTo(-20, 2); q.closePath(); }), '#a06a5a', S);
    lines(ctx, [[-18, -6, -6, -14 + wig, 8, -14]], alpha('#ffd0dc', 0.7), 1.4, S);
    dots(ctx, [[-10, -9, 1.2], [-2, -12, 1], [6, -13, 1.1]], '#d8a040', S);
  });
  // The ring mouth at the front.
  const open = 3 + p.k * 2 + (p.act ? 3 : 0);
  ctx.save(); ctx.translate(18 + lunge, -14 - rear); ctx.rotate(-0.3 - rear * 0.04);
  cel(ctx, ell(0, 0, 3.4 + open * 0.4, 6 + open * 0.6), '#7a3a46', S, 1.4, 0.8);
  flat(ctx, ell(0.8, 0, 2 + open * 0.3, 3.6 + open * 0.5), '#2a0f18', S, 0.6);
  if (!S.flash) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    ctx.fillStyle = BONE;
    ctx.beginPath(); ctx.arc(0.8 + cos(a) * (1.6 + open * 0.3), sin(a) * (3 + open * 0.45), 0.9, 0, TAU); ctx.fill();
  }
  ctx.restore();
  for (const dx of [0, 3]) eye(ctx, 10 + lunge * 0.7 + dx, -20 - rear, 1, S);
  ctx.restore();
}

function toad(ctx, p, S) {
  const hop = p.hop || 0;
  const tongue = p.kind === 'tongue' ? p.k : 0;
  ctx.save();
  ctx.translate(0, -hop * 16);
  ctx.scale(1 + (hop ? -0.06 : 0.04 * Math.abs(bob(p, 3))), 1 + (hop ? 0.1 : 0));
  for (const s of [-1, 1]) cel(ctx, ell(s * 12, -3, 8, 4), '#6a7a3a', S);
  const torso = blob([[-20, -2], [-20, -16], [-10, -28], [6, -30], [18, -22], [20, -8], [10, -1]]);
  body(ctx, torso, '#7a8a46', S, { top: -40, bottom: 0, aoA: 0.35 });
  inside(ctx, torso, () => {
    dots(ctx, [[-12, -18, 2.4], [-4, -24, 1.8], [-14, -8, 1.6], [4, -26, 1.4], [-6, -12, 1.4]], dark('#7a8a46', 0.35), S);
    fill(ctx, ell(8, -6, 12, 8), '#c8c49a', S);
  });
  // A ragged shawl and a little straw hat.
  cel(ctx, P((q) => { q.moveTo(-18, -14); q.quadraticCurveTo(-4, -8, 8, -18); q.lineTo(4, -24); q.quadraticCurveTo(-8, -22, -16, -22); q.closePath(); }), '#6a3d7c', S, 1.6, 0.8);
  cel(ctx, ell(-2, -31, 13, 3), '#c9a86a', S, 1.2, 0.6);
  cel(ctx, poly([[-8, -31], [-5, -38], [3, -38], [5, -31]]), '#c9a86a', S, 1.2, 0.6);
  lines(ctx, [[-7, -33, 4, -33]], '#8c2a3a', 1.4, S);
  // Bulging eyes and a wide mouth.
  for (const x of [6, 13]) { cel(ctx, ell(x, -26, 4, 4), '#8a9a56', S, 1, 0.5); eye(ctx, x + 1, -26, 1.8, S, { squint: 0.8 }); }
  lines(ctx, [[4, -16, 12, -14 - tongue * 2, 20, -16]], INK, 1.6, S);
  if (tongue > 0.3) glow(ctx, 20, -16, 6, '#e0798a', 0.4);
  ctx.restore();
}

function mireeye(ctx, p, S) {
  const hover = 26 + bob(p, 1.6, 4);
  const stare = p.k + (p.act ? 1 : 0);
  ctx.save();
  ctx.translate(0, -hover);
  // Trailing roots beneath.
  for (const [x, ph] of [[-6, 0], [0, 1], [6, 2]]) cel(ctx, limb([[x, 6], [x + sin(p.t * 2 + ph) * 5, 18], [x * 1.4, 26]], 3.4, 1), '#4a3a2a', S, 1, 0.5);
  // Eyelid shell.
  const ball = ell(0, -4, 15, 14);
  cel(ctx, ball, '#e6dcc4', S, 3, 1.6);
  inside(ctx, ball, () => {
    lines(ctx, [[-14, -8, -8, -6, -6, -2], [-12, 4, -6, 2, -4, 6], [10, 6, 6, 2, 5, 6]], alpha('#c4263d', 0.7), 0.9, S);
    // Iris looks forward, widening as it stares.
    const ix = 5 + stare * 2, ir = 6.5 + stare * 1.2;
    fill(ctx, ell(ix, -4, ir, ir), '#a6c46a', S);
    fill(ctx, ell(ix, -4, ir * 0.55, ir * 0.55), '#5a7a2a', S);
    fill(ctx, ell(ix + 0.5, -4, 2.4 - stare * 0.6, 3.6 + stare * 0.8), INK, S);
    // Heavy lids.
    fill(ctx, P((q) => { q.moveTo(-16, -18); q.lineTo(16, -18); q.lineTo(16, -14 + stare * 2 - 4 * (1 - Math.min(1, stare + 0.4))); q.quadraticCurveTo(0, -8 + stare * 3, -16, -12); q.closePath(); }), '#6a5a4a', S);
  });
  if (stare && !S.flash) glow(ctx, 8, -4, 10 + stare * 8, '#c6f07a', 0.4 + stare * 0.2);
  ctx.restore();
}

function lurker(ctx, p, S) {
  const up = p.lurk ? 0 : 1;
  const jaw = p.act ? 1 : p.k * 0.7;
  ctx.save();
  // Ripples always; the body only when it has surfaced.
  if (!S.flash) {
    ctx.strokeStyle = alpha('#c6f07a', 0.35);
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.ellipse(0, -2, 16 + i * 8 + sin(p.t * 3 + i) * 2, (16 + i * 8) * 0.35, 0, 0, TAU); ctx.stroke(); }
  }
  // Reeds growing on its back.
  for (const [x, h, l] of [[-8, 26, -0.2], [-3, 32, 0.1], [3, 24, 0.25]]) {
    const top = -h * (0.4 + 0.6 * up);
    cel(ctx, limb([[x, -2], [x + l * 10, top * 0.5], [x + l * 16, top]], 2.4, 1.2), '#5c7a48', S, 0.8, 0.4);
    flat(ctx, ell(x + l * 16, top - 3, 1.8, 4.5, l), '#6a4a2a', S, 0.8);
  }
  if (up) {
    ctx.save(); ctx.translate(0, -2);
    const torso = P((q) => { q.moveTo(-18, 0); q.quadraticCurveTo(-16, -16, 0, -16); q.quadraticCurveTo(12, -16, 18, -10); q.lineTo(26, -8 - jaw * 6); q.lineTo(24, -4 - jaw * 4); q.lineTo(14, -6); q.lineTo(26, -2 + jaw * 4); q.lineTo(22, 2 + jaw * 3); q.quadraticCurveTo(0, 6, -18, 0); q.closePath(); });
    body(ctx, torso, '#4a6a3a', S, { top: -40, bottom: 0, aoA: 0.35 });
    if (jaw > 0.2) { teeth(ctx, 14, -6, 25, -8 - jaw * 5, 4, 2.2, 1, S); teeth(ctx, 14, -5, 24, -2 + jaw * 3, 4, 2.2, -1, S); }
    inside(ctx, torso, () => dots(ctx, [[-10, -10, 1.6], [-4, -12, 1.4], [2, -12, 1.2]], dark('#4a6a3a', 0.4), S));
    cel(ctx, ell(10, -15, 3.6, 3.2), '#6a8a4a', S, 1, 0.5);
    eye(ctx, 11, -15, 1.6, S, { squint: 0.7 });
    ctx.restore();
  } else {
    // Only two eyes above the water.
    eye(ctx, 4, -4, 1.6, S, { squint: 0.6 });
    eye(ctx, 9, -4, 1.6, S, { squint: 0.6 });
  }
  ctx.restore();
}

function witchling(ctx, p, S) {
  // The Swamp Witchling: a little newt in a crooked hat who throws hex bottles.
  const throwA = p.kind === 'lob' ? (p.act ? -1 : p.k) : 0;
  ctx.save();
  ctx.translate(0, bob(p, 3, 0.5));
  // Curling tail.
  const tail = limb([[-8, -6], [-18, -4], [-24, -10 + sin(p.t * 3) * 2], [-20, -16]], 7, 1.5, 12);
  body(ctx, tail, '#4a6a3a', S, { top: -16, bottom: 0 });
  for (const [x, ph] of [[-6, 0], [6, 2]]) {
    const sw = p.moving ? sin(p.walk * 1.4 + ph) * 2.4 : 0;
    cel(ctx, limb([[x, -6], [x + sw - 2, -3], [x + sw, -1]], 3.6, 3), '#4a6a3a', S, 1, 0.4);
  }
  // Squat body with an orange belly and dark spots.
  const torso = blob([[-10, -4], [-11, -12], [-4, -18], [8, -18], [12, -10], [8, -3], [-2, -2]]);
  body(ctx, torso, '#4a6a3a', S, { top: -18, bottom: -2 });
  inside(ctx, torso, () => { fill(ctx, ell(4, -4, 8, 4), '#e0794a', S); dots(ctx, [[-6, -13, 1.4], [-1, -15, 1.2], [5, -14, 1.3]], '#1e2a1a', S); });
  // Wide newt head with a crooked hat.
  const head = blob([[-2, -16], [-2, -24], [6, -28], [16, -24], [17, -18], [8, -15]]);
  body(ctx, head, '#5a7a46', S, { top: -28, bottom: -15, aoA: 0.25 });
  lines(ctx, [[6, -18, 12, -17, 16, -19]], INK, 1.2, S);
  eye(ctx, 8, -23, 1.7, S);
  eye(ctx, 13, -22.5, 1.4, S);
  cel(ctx, ell(5, -27, 11, 2.6), '#3a2a4c', S, 1.2, 0.6);
  cel(ctx, P((q) => { q.moveTo(-1, -27); q.lineTo(3, -40); q.quadraticCurveTo(5, -48, -3, -50); q.quadraticCurveTo(7, -50, 8, -40); q.lineTo(11, -27); q.closePath(); }), '#4a3a5c', S, 2, 1);
  lines(ctx, [[0, -30, 10, -30]], '#c6f07a', 1.4, S);
  // Hex bottle in a front foot, wound back.
  ctx.save(); ctx.translate(8, -10); ctx.rotate(-0.4 - throwA * 1.6);
  cel(ctx, limb([[0, 0], [7, 0]], 3, 2.4), '#4a6a3a', S, 1, 0.4);
  if (!p.act) {
    cel(ctx, ell(10, 0, 3.4, 3.8), '#6a9a5a', S, 1, 0.5);
    flat(ctx, poly([[9, -4], [11, -4], [11, -6], [9, -6]]), '#8a6a4a', S, 0.6);
    if (!S.flash) glow(ctx, 10, 0, 7, '#c6f07a', 0.5);
  }
  ctx.restore();
  ctx.restore();
}

function tentacle(ctx, p, S) {
  const lift = p.k;
  const slap = p.act ? 1 : 0;
  ctx.save();
  // Ring of disturbed water at its root.
  cel(ctx, ell(0, -1, 16, 6), '#2a3a2c', S, 1.4, 0.8);
  if (!S.flash) { ctx.strokeStyle = alpha('#c6f07a', 0.3); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, -1, 22 + sin(p.t * 3) * 2, 8, 0, 0, TAU); ctx.stroke(); }
  const sw = sin(p.t * 1.7) * 6;
  const tipX = 4 + sw - lift * 10 + slap * 28, tipY = -46 - lift * 10 + slap * 36;
  const pts = [[0, -2], [-6 + sw * 0.3, -18], [6 + sw * 0.6 - lift * 6, -34], [tipX, tipY]];
  cel(ctx, limb(pts, 14, 3, 18), '#5a3a6a', S, 3, 1.4);
  // Pale suckers along the front.
  const sp = [[4, -10, 2.2], [6, -20, 2], [8 + sw * 0.5 - lift * 4, -30, 1.7], [8 + sw * 0.7 - lift * 6 + slap * 10, -38 + slap * 12, 1.4]];
  for (const [x, y, r] of sp) flat(ctx, ell(x, y, r, r * 0.8), '#d8b4d0', S, 0.6);
  // Eyes that should not be there.
  eye(ctx, -4, -16, 1.4, S);
  eye(ctx, -1, -26, 1.2, S);
  ctx.restore();
}

// Coast creatures share the same ink weight, cel shadows and pose cues.
function saltcrab(ctx, p, S) {
  const sway = bob(p, 5, 1);
  ctx.save();
  ctx.translate(0, sway);
  for (const [x, sign] of [[-12, -1], [12, 1]]) {
    for (let i = 0; i < 3; i++) {
      const walk = step(p, 3) * (i % 2 ? -1 : 1);
      cel(ctx, limb([[x, -10], [x + sign * (7 + i * 2), -8 + walk], [x + sign * (9 + i * 3), -1]], 5.2, 1.8), '#825247', S, 1, 0.6);
    }
  }
  const shell = blob([[-20, -10], [-16, -23], [-3, -28], [13, -24], [18, -15], [11, -8], [-8, -7]]);
  body(ctx, shell, '#a87155', S, { top: -28, bottom: -7 });
  lines(ctx, [[-14, -17, -4, -21, 11, -18], [-15, -13, -4, -16, 7, -13]], '#624754', 1.2, S);
  for (const [x, y, r] of [[-9,-23,3],[-2,-20,2.5],[-5,-17,2],[5,-24,2]]) {
    flat(ctx, ell(x, y, r, r * 0.65), '#d2c398', S, 0.7);
    dots(ctx, [[x, y, r * 0.38]], '#705f54', S);
  }
  for (const [x, y] of [[8, -24], [15, -21]]) {
    cel(ctx, limb([[x - 4, -14], [x, y]], 3, 2.5), '#78534c', S, 1, 0.4);
    eye(ctx, x, y, 2.5, S);
  }
  for (const [x, y, a] of [[14, -9, 0.25], [15, -16, -0.28]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a - p.k * 0.55 + p.act * 0.80);
    cel(ctx, blob([[0, -2], [7, -9], [17, -7], [20, -1], [12, -2], [18, 4], [9, 7], [0, 4]]), '#b67355', S, 2, 1);
    lines(ctx, [[5, -5, 9, -7, 14, -7]], '#e6ba90', 1.1, S);
    ctx.restore();
  }
  ctx.restore();
}

function wrackwisp(ctx, p, S) {
  const sway = bob(p, 2.6, 3);
  ctx.save();
  ctx.translate(0, -11 + sway);
  glow(ctx, 3, -18, 32, '#9edcc0', p.k * 0.55 + 0.33);
  for (const [x, y, a] of [[-14, -21, -0.12], [-6, -18, 0.3], [4, -17, 0.8]]) {
    const curl = sin(p.t * 3 + a) * 5;
    cel(ctx, limb([[x, y], [x - 7, y + 8], [x - 9 + curl, y + 17], [x - 13 + curl, y + 22]], 5, 0.9), '#537e73', S, 1.2, 0.5);
  }
  const hood = blob([[-20, -20], [-14, -32], [-2, -35], [13, -30], [16, -20], [7, -13], [-5, -16]]);
  cel(ctx, hood, '#6d9c89', S, 3, 1.5);
  const veil = blob([[-9, -24], [1, -29], [13, -24], [12, -16], [3, -13], [-7, -18]]);
  flat(ctx, veil, '#253d40', S);
  glowEye(ctx, 3, -22, 3 + p.k, '#b6e3c0', S);
  glowEye(ctx, 10, -21, 1.4, '#b6e3c0', S);
  lines(ctx, [[-16, -23, -11, -29, -6, -30], [-10, -20, -7, -23]], '#c0c8a0', 1.2, S);
  ctx.restore();
}

function ballastguard(ctx, p, S) {
  ctx.save();
  const stride = step(p, 5);
  for (const [x, shift] of [[-12, stride], [11, -stride]]) {
    cel(ctx, limb([[x, -24], [x + shift, -4]], 16, 12), '#563d4b', S);
    cel(ctx, blob([[x + shift - 8, -5], [x + shift + 5, -8], [x + shift + 12, -2], [x + shift + 10, 2], [x + shift - 8, 2]]), '#6e6555', S, 2, 0.8);
  }
  const bodyPath = blob([[-24, -48], [-13, -61], [10, -60], [24, -50], [19, -23], [3, -18], [-21, -23]]);
  body(ctx, bodyPath, '#866c55', S, { top: -60, bottom: -18 });
  inside(ctx, bodyPath, () => {
    lines(ctx, [[-24,-51,24,-42],[-24,-39,24,-31],[-25,-28,22,-21]], '#423443', 2, S);
    lines(ctx, [[-20,-52,-13,-42],[-13,-41,-9,-31],[-9,-30,-4,-22]], '#bc9771', 1.3, S);
  });
  cel(ctx, blob([[-11,-61],[-8,-77],[4,-81],[17,-72],[18,-60],[4,-54]]), '#657b72', S);
  flat(ctx, poly([[-5,-68],[13,-70],[16,-64],[-5,-61]]), '#2c253b', S);
  glowEye(ctx, 7, -66, 2.8, '#9fd8b7', S);
  for (const [x, y] of [[-19,-45],[-10,-35],[12,-30],[15,-49]]) flat(ctx, ell(x, y, 3.5, 2.4), '#a6a681', S, 0.8);
  ctx.save();
  ctx.translate(17, -47 + bob(p, 3, 1.3));
  ctx.rotate(-p.k * 0.95 + p.act * 1.8);
  cel(ctx, limb([[-3,-2],[8,7],[11,20]], 15, 12), '#6b5e50', S);
  flat(ctx, ell(12, 23, 7, 6), '#3c373e', S);
  cel(ctx, limb([[12, 24], [22, 44]], 5.5, 5), '#607571', S);
  cel(ctx, blob([[13,38],[18,40],[22,47],[29,45],[30,36],[35,43],[32,51],[22,56],[13,50]]), '#6d8881', S, 2, 1);
  ctx.restore();
  ctx.restore();
}

export const MONSTER_ART = {
  sporeling, thornhog, gloommoth, creeper, acolyte, beetle,
  skitter, warden, shade, archer, priest, rattlesack,
  frostling, rimewolf, iciclebat, golem, snowhag, crystalsnail,
  imp, zealot, magmaslug, pyrehound, idol, martyr,
  leech, toad, mireeye, lurker, witchling, tentacle,
  saltcrab, wrackwisp, ballastguard,
};
