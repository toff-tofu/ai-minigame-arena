// Drawing for the higher-level weapons and spells: the things they leave in
// the world (world.arcana), the conditions they put on fighters, their cast
// telegraphs and their one-off events. Every function takes the Arena (`A`)
// for its camera, particles, team colors and clock.

import { SPELLS, WEAPONS } from '../sim/constants.js';
import { INK, BONE, BLOOD, CANDLE, WISP, TILT, alpha, mix } from './art.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const FROST = '#a9dcf2';
const VOID = '#7b4fb8';
const FIRE = '#7fe0a0'; // witchfire burns green
const HUSH = '#c9b8ff';

// Kinds drawn standing in the depth-sorted pass (the rest lie on the ground).
export const AIR_KINDS = new Set(['arrow', 'chakram', 'totem', 'bolt', 'hush', 'spark', 'rewind']);

// ---------------------------------------------------------------- ground (ground() transform)

export function drawArcanaGround(A, ctx, w) {
  const time = A.time;
  for (const a of w.arcana || []) {
    const col = A.col(a.owner);
    const k = a.life ? clamp(a.t / a.life, 0, 1) : 0;
    switch (a.kind) {
      case 'flame': {
        const fade = Math.min(1, (a.life - a.t) / 0.4) * Math.min(1, a.t / 0.12);
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, a.r);
        g.addColorStop(0, alpha(FIRE, 0.5 * fade)); g.addColorStop(0.7, alpha(FIRE, 0.18 * fade)); g.addColorStop(1, alpha(FIRE, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = alpha(col, 0.55 * fade); ctx.lineWidth = 2; ctx.setLineDash([5, 6]);
        ctx.rotate(time * 0.9);
        ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        break;
      }
      case 'void':
      case 'well': {
        const pull = a.kind === 'void' ? VOID : mix(VOID, col, 0.35);
        ctx.save();
        ctx.translate(a.x, a.y);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, a.r);
        g.addColorStop(0, alpha('#0c0612', 0.85)); g.addColorStop(0.35, alpha(pull, 0.35)); g.addColorStop(1, alpha(pull, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
        // Spiral arms that wind inward faster as it nears collapse.
        ctx.strokeStyle = alpha(pull, 0.75); ctx.lineWidth = 2.2;
        for (let arm = 0; arm < 4; arm++) {
          ctx.beginPath();
          for (let i = 0; i <= 20; i++) {
            const u = i / 20, rr = a.r * (1 - u) * 0.95;
            const ang = arm * TAU / 4 + u * 3.2 - time * (3 + 4 * k);
            const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr;
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          }
          ctx.stroke();
        }
        ctx.strokeStyle = alpha(col, 0.8); ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]);
        ctx.rotate(-time * 1.4);
        ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        // The collapse zone, brightening as the end nears.
        const core = a.kind === 'void' ? (WEAPONS.maul.void.core) : SPELLS.well.core;
        ctx.strokeStyle = alpha(BLOOD, 0.3 + 0.6 * k * (0.6 + 0.4 * Math.sin(time * 30)));
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, core, 0, TAU); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'cage': {
        // Ground line of the cage; the thorns themselves stand in the depth pass.
        ctx.save();
        ctx.translate(a.x, a.y);
        const rise = clamp(a.t / 0.2, 0, 1) * clamp((a.life - a.t) / 0.3, 0, 1);
        ctx.fillStyle = alpha(col, 0.07 * rise);
        ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.fill();
        ctx.strokeStyle = alpha('#2e1a2a', 0.9 * rise); ctx.lineWidth = 9;
        ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke();
        ctx.strokeStyle = alpha(col, 0.8 * rise); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, a.r, 0, TAU); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'echo': {
        // The hanging reflection of a cut, sharpening until it strikes.
        const W = WEAPONS.mirror;
        const R = W.reach + 6, r = R * 0.55;
        const arc = a.spin ? TAU * 0.98 : Math.min(W.arc, 2.5);
        const dir = a.combo % 2 ? -1 : 1;
        const a0 = a.ang - dir * arc / 2, a1 = a.ang + dir * arc / 2;
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.beginPath();
        ctx.arc(0, 0, R, a0, a1, dir < 0);
        ctx.arc(0, 0, r, a1, a0, dir > 0);
        ctx.closePath();
        ctx.fillStyle = alpha('#d8e8ff', 0.08 + 0.25 * k);
        ctx.fill();
        ctx.strokeStyle = alpha('#d8e8ff', 0.35 + 0.55 * k);
        ctx.lineWidth = 1.5 + 2 * k;
        ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.arc(0, 0, R, a0, a1, dir < 0); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        break;
      }
      case 'totem': {
        // Its reach, faintly.
        ctx.strokeStyle = alpha(col, 0.12); ctx.lineWidth = 1.5; ctx.setLineDash([3, 10]);
        ctx.beginPath(); ctx.arc(a.x, a.y, SPELLS.totem.sight, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        break;
      }
      case 'rewind': {
        // The spot it will snap back to: a sand-clock rune that fills.
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.strokeStyle = alpha(CANDLE, 0.7); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.stroke();
        ctx.fillStyle = alpha(CANDLE, 0.16);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.closePath(); ctx.fill();
        for (let i = 0; i < 12; i++) {
          const ang = i / 12 * TAU;
          ctx.beginPath(); ctx.moveTo(Math.cos(ang) * 29, Math.sin(ang) * 29); ctx.lineTo(Math.cos(ang) * (i % 3 ? 32 : 36), Math.sin(ang) * (i % 3 ? 32 : 36)); ctx.stroke();
        }
        ctx.restore();
        break;
      }
    }
  }
  // Conditions under each fighter's feet.
  for (const f of w.fighters) {
    if (f.st === 'dead') continue;
    const r = (f.r || 20) + 6;
    if (f.tether) {
      const tt = f.tether;
      ctx.save();
      ctx.strokeStyle = alpha('#8a8290', 0.9); ctx.lineWidth = 3;
      // A sagging chain of links from the stake to the body.
      const n = 9;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        const x = tt.x + (f.x - tt.x) * u, y = tt.y + (f.y - tt.y) * u;
        ctx.beginPath(); ctx.ellipse(x, y, 5, 3, Math.atan2(f.y - tt.y, f.x - tt.x) + (i % 2) * 1.2, 0, TAU); ctx.stroke();
      }
      ctx.fillStyle = '#4a4352'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(tt.x, tt.y, 7, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = alpha('#8a8290', 0.25); ctx.setLineDash([4, 8]);
      ctx.beginPath(); ctx.arc(tt.x, tt.y, tt.len, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (f.slowT > 0) {
      ctx.strokeStyle = alpha(FROST, 0.75); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const ang = i / 6 * TAU + 0.3;
        const x = f.x + Math.cos(ang) * r, y = f.y + Math.sin(ang) * r;
        ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.stroke();
      }
    }
    if (f.rootT > 0) {
      ctx.strokeStyle = alpha('#5a3a2a', 0.95); ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const ang = i / 5 * TAU;
        ctx.beginPath(); ctx.moveTo(f.x + Math.cos(ang) * (r + 8), f.y + Math.sin(ang) * (r + 8));
        ctx.quadraticCurveTo(f.x + Math.cos(ang + 0.5) * r, f.y + Math.sin(ang + 0.5) * r, f.x + Math.cos(ang) * 8, f.y + Math.sin(ang) * 8); ctx.stroke();
      }
    }
    if (f.pactN > 0) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(-A.time * 2);
      ctx.strokeStyle = alpha(BLOOD, 0.85); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, TAU); ctx.stroke();
      for (let i = 0; i < f.pactN; i++) {
        const ang = i / 4 * TAU;
        ctx.fillStyle = BLOOD;
        ctx.beginPath(); ctx.arc(Math.cos(ang) * (r + 4), Math.sin(ang) * (r + 4), 3.5, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }
}

// Telegraph for a new spell's windup. Returns true if it drew one.
export function drawCastTelegraph(A, ctx, f, k, col) {
  const kind = f.loadout.spell, sp = SPELLS[kind];
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
  ctx.lineCap = 'round';
  switch (kind) {
    case 'frost':
      ctx.fillStyle = alpha(FROST, 0.08 + 0.18 * k);
      ctx.strokeStyle = alpha(FROST, 0.35 + 0.4 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.arc(f.x, f.y, sp.range, f.aim - sp.half, f.aim + sp.half); ctx.closePath(); ctx.fill(); ctx.stroke();
      return true;
    case 'swap':
    case 'hush':
    case 'ricochet': {
      const len = kind === 'swap' ? sp.length : 240;
      ctx.strokeStyle = alpha(kind === 'hush' ? HUSH : col, 0.2 + 0.4 * k); ctx.lineWidth = kind === 'swap' ? 3 : 2;
      ctx.setLineDash(kind === 'swap' ? [2, 10] : [8, 8]);
      ctx.beginPath(); ctx.moveTo(f.x + ax * 24, f.y + ay * 24); ctx.lineTo(f.x + ax * len, f.y + ay * len); ctx.stroke();
      ctx.setLineDash([]);
      return true;
    }
    case 'well':
    case 'totem':
    case 'cage': {
      const d = kind === 'well' ? sp.range : kind === 'totem' ? sp.range : sp.ahead;
      const r = kind === 'well' ? sp.r : kind === 'totem' ? 22 : sp.r;
      ctx.strokeStyle = alpha(col, 0.2 + 0.5 * k); ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.arc(f.x + ax * d, f.y + ay * d, r, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      return true;
    }
    case 'leech':
      ctx.strokeStyle = alpha(BLOOD, 0.15 + 0.35 * k); ctx.lineWidth = 2; ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.arc(f.x, f.y, sp.range, f.aim - sp.half, f.aim + sp.half); ctx.closePath(); ctx.stroke();
      ctx.setLineDash([]);
      return true;
    case 'pact':
    case 'rewind':
      ctx.fillStyle = alpha(kind === 'pact' ? BLOOD : CANDLE, 0.1 + 0.22 * k);
      ctx.beginPath(); ctx.arc(f.x, f.y, 26 + 18 * k, 0, TAU); ctx.fill();
      return true;
  }
  return false;
}

// ---------------------------------------------------------------- standing (screen space)

export function drawArcanaItem(A, ctx, a) {
  const z = A.cam.zoom;
  const col = A.col(a.owner);
  const P = (x, y, h) => A.project(x, y, h);
  const shadow = (x, y, r) => {
    const [gx, gy] = P(x, y, 0);
    ctx.fillStyle = 'rgba(14,8,18,0.3)';
    ctx.beginPath(); ctx.ellipse(gx, gy, r * z, r * z * TILT, 0, 0, TAU); ctx.fill();
  };
  switch (a.kind) {
    case 'arrow': {
      shadow(a.x, a.y, 4);
      const ax = Math.cos(a.ang), ay = Math.sin(a.ang);
      const [hx, hy] = P(a.x, a.y, 22), [tx, ty] = P(a.x - ax * 34, a.y - ay * 34, 22);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = alpha(col, 0.35); ctx.lineWidth = 6 * z;
      ctx.beginPath(); ctx.moveTo(P(a.x - ax * 70, a.y - ay * 70, 22)[0], P(a.x - ax * 70, a.y - ay * 70, 22)[1]); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 4 * z;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 2 * z; ctx.stroke();
      ctx.fillStyle = BONE; ctx.strokeStyle = INK; ctx.lineWidth = 1.2 * z;
      const sa = Math.atan2(hy - ty, hx - tx);
      ctx.translate(hx, hy); ctx.rotate(sa);
      ctx.beginPath(); ctx.moveTo(6 * z, 0); ctx.lineTo(-3 * z, -3.5 * z); ctx.lineTo(-3 * z, 3.5 * z); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      break;
    }
    case 'chakram': {
      shadow(a.x, a.y, 10);
      const [x, y] = P(a.x, a.y, 24);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(z, z * 0.75);
      ctx.rotate(A.time * 26);
      ctx.fillStyle = '#d8d2c8'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) { const ang = i / 16 * TAU, r = i % 2 ? 11 : 15; if (i) ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r); else ctx.moveTo(r, 0); }
      ctx.closePath();
      ctx.arc(0, 0, 6, 0, TAU, true);
      ctx.fill('evenodd'); ctx.stroke();
      ctx.strokeStyle = alpha(col, 0.9); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, TAU); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = alpha(col, 0.35); ctx.lineWidth = 3 * z;
      ctx.beginPath(); ctx.ellipse(x, y, 22 * z, 16 * z, 0, A.time * 20, A.time * 20 + 2); ctx.stroke();
      ctx.restore();
      break;
    }
    case 'totem': {
      shadow(a.x, a.y, 14);
      const rise = clamp(a.t / 0.25, 0, 1);
      const [x, y] = P(a.x, a.y, 0);
      const s = z * rise;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      // A stack of three bone masks on a post.
      ctx.fillStyle = '#5a3f2c'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-3, -52, 6, 52, 2); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const yy = -16 - i * 15;
        ctx.fillStyle = i === 2 ? BONE : '#d8c7a6';
        ctx.beginPath(); ctx.ellipse(0, yy, 11 - i, 8, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(-4, yy - 1, 2, 0, TAU); ctx.arc(4, yy - 1, 2, 0, TAU); ctx.fill();
      }
      const glowOn = a.cd < 0.2;
      ctx.fillStyle = alpha(col, glowOn ? 1 : 0.6);
      ctx.beginPath(); ctx.arc(-4, -47, 1.6, 0, TAU); ctx.arc(4, -47, 1.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha(col, 0.8); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-12, -58); ctx.lineTo(-6, -50); ctx.moveTo(12, -58); ctx.lineTo(6, -50); ctx.stroke();
      ctx.restore();
      break;
    }
    case 'bolt':
    case 'spark':
    case 'hush': {
      const h = a.kind === 'hush' ? 26 + Math.sin(A.time * 12 + a.id) * 4 : 20;
      const c = a.kind === 'hush' ? HUSH : a.kind === 'spark' ? mix(col, '#ffffff', 0.25 + 0.15 * (a.n || 0)) : col;
      const size = a.kind === 'spark' ? 10 + 3 * (a.n || 0) : a.kind === 'hush' ? 14 : 11;
      shadow(a.x, a.y, size * 0.45);
      const [x, y] = P(a.x, a.y, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y, 0, x, y, size * 1.6 * z);
      g.addColorStop(0, alpha('#ffffff', 0.95)); g.addColorStop(0.3, alpha(c, 0.8)); g.addColorStop(1, alpha(c, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, size * 1.6 * z, 0, TAU); ctx.fill();
      ctx.restore();
      if (a.kind === 'hush') {
        // Moth wings beating.
        const flap = Math.abs(Math.sin(A.time * 22 + a.id)) * 0.8 + 0.2;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(z, z);
        ctx.fillStyle = alpha(HUSH, 0.85); ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
        for (const s of [-1, 1]) {
          ctx.beginPath(); ctx.ellipse(s * 8 * flap, -2, 8 * flap, 6, s * 0.4, 0, TAU); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      } else if (a.kind === 'spark' && a.n) {
        ctx.fillStyle = BONE; ctx.font = `700 ${Math.round(10 * z + 4)}px "Alegreya Sans", system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.fillText('+'.repeat(a.n), x, y - size * z - 4);
      }
      break;
    }
    case 'rewind': {
      // A floating hourglass over its mark, sand running down.
      const k = clamp(a.t / a.life, 0, 1);
      const [x, y] = P(a.x, a.y, 52 + Math.sin(A.time * 3) * 3);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(z, z);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.fillStyle = alpha(BONE, 0.5);
      ctx.beginPath(); ctx.moveTo(-8, -12); ctx.lineTo(8, -12); ctx.lineTo(0, 0); ctx.lineTo(8, 12); ctx.lineTo(-8, 12); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = CANDLE;
      const top = 1 - k;
      ctx.beginPath(); ctx.moveTo(-6 * top, -12 + 10 * (1 - top)); ctx.lineTo(6 * top, -12 + 10 * (1 - top)); ctx.lineTo(0, -1); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-7 * k, 11); ctx.lineTo(7 * k, 11); ctx.lineTo(0, 11 - 9 * k); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5a3f2c'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-11, -13); ctx.lineTo(11, -13); ctx.moveTo(-11, 13); ctx.lineTo(11, 13); ctx.stroke();
      ctx.restore();
      break;
    }
  }
}

// Thorns of a cage, pushed into the depth sort as separate stalks.
export function cageThorns(w) {
  const out = [];
  for (const a of w.arcana || []) {
    if (a.kind !== 'cage') continue;
    const n = Math.round(TAU * a.r / 22);
    const rise = clamp(a.t / 0.2, 0, 1) * clamp((a.life - a.t) / 0.3, 0, 1);
    for (let i = 0; i < n; i++) {
      const ang = i / n * TAU;
      out.push({ y: a.y + Math.sin(ang) * a.r, thorn: { x: a.x + Math.cos(ang) * a.r, y: a.y + Math.sin(ang) * a.r, h: (20 + ((i * 7919) % 15)) * rise, i, owner: a.owner } });
    }
  }
  return out;
}

// Things drawn over everything else: blood tethers and silenced runes.
export function drawArcanaOver(A, ctx, w) {
  const z = A.cam.zoom;
  for (const a of w.arcana || []) {
    if (a.kind !== 'leech') continue;
    const [x1, y1] = A.project(a.x, a.y, 26), [x2, y2] = A.project(a.x2, a.y2, 26);
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16, sag = Math.sin(u * Math.PI) * 18 * z, wob = Math.sin(u * 14 - A.time * 12) * 3 * z;
      pts.push([x1 + (x2 - x1) * u, y1 + (y2 - y1) * u + sag + wob]);
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 6 * z;
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    ctx.strokeStyle = BLOOD; ctx.lineWidth = 3.4 * z; ctx.stroke();
    // Drops of blood travelling home along the tether.
    ctx.fillStyle = '#ff7a8a';
    for (let j = 0; j < 3; j++) {
      const u = (A.time * 1.6 + j / 3) % 1, idx = Math.floor(u * 16);
      const [px, py] = pts[idx];
      ctx.beginPath(); ctx.arc(px, py, 2.6 * z, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  for (const f of w.fighters) {
    if (f.st === 'dead') continue;
    const marks = [];
    if (f.silenceT > 0) marks.push(['hush', HUSH]);
    if (f.bleedN > 0) marks.push(['bleed', BLOOD]);
    if (f.flourish > 0) marks.push(['flourish', CANDLE]);
    if (!marks.length) continue;
    const [x, y] = A.project(f.x, f.y, (f.r || 20) * 3.6 + 30);
    let ox = -(marks.length - 1) * 9 * z;
    for (const [kind, c] of marks) {
      ctx.save();
      ctx.translate(x + ox, y);
      ctx.scale(z, z);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.fillStyle = c;
      if (kind === 'hush') {
        // A sealed mouth: a circle with a bar.
        ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = INK; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.stroke();
      } else if (kind === 'bleed') {
        for (let i = 0; i < f.bleedN; i++) {
          const xx = (i - (f.bleedN - 1) / 2) * 5;
          ctx.beginPath(); ctx.moveTo(xx, -5); ctx.quadraticCurveTo(xx + 3, 0, xx, 3); ctx.quadraticCurveTo(xx - 3, 0, xx, -5); ctx.fill(); ctx.stroke();
        }
      } else {
        for (let i = 0; i < f.flourish; i++) {
          const xx = (i - (f.flourish - 1) / 2) * 4.5;
          ctx.beginPath(); ctx.moveTo(xx, -5); ctx.lineTo(xx + 1.8, 0); ctx.lineTo(xx, 5); ctx.lineTo(xx - 1.8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }
      ctx.restore();
      ox += 18 * z;
    }
  }
}

// ---------------------------------------------------------------- events

// Returns true if it handled the event.
export function arcanaEvent(A, e, snd, pan, shk) {
  const fx = A.fx;
  const col = e.who !== undefined ? A.col(e.who) : BONE;
  switch (e.type) {
    case 'tipper':
      fx.ring(e.x, e.y, 10, 60, 0.3, CANDLE, 4);
      fx.sparks(e.x, e.y, 30, 0, -1, 14, CANDLE, 380);
      fx.label(e.x, e.y, 'Crushed', CANDLE);
      snd('clang', { pan });
      return true;
    case 'rupture':
      fx.drops(e.x, e.y, 30, 0, -1, 10 + e.n * 4);
      fx.ring(e.x, e.y, 8, 50 + e.n * 8, 0.35, BLOOD, 4);
      fx.label(e.x, e.y, `Torn x${e.n}`, BLOOD);
      fx.shake(0.3 * shk);
      snd('grasp', { pan });
      return true;
    case 'steal':
      for (let i = 0; i < 3; i++) fx.wisp(e.x + (Math.random() - 0.5) * 20, e.y + (Math.random() - 0.5) * 20, WISP);
      return true;
    case 'yank':
      fx.effect({ kind: 'tendril', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, caught: true, dur: 0.35, color: col, seed: Math.random() * 10 });
      snd('grasp', { pan });
      return true;
    case 'flourish':
      fx.ring(e.x, e.y, 10, 46, 0.3, CANDLE, 2);
      fx.label(e.x, e.y, 'Flourish', CANDLE);
      return true;
    case 'flourishLost':
      fx.dust(e.x, e.y, 3, 10, '#8f8a7c', 5);
      return true;
    case 'chain':
      fx.chunks(e.x, e.y, 6, '#6a6374');
      fx.ring(e.x, e.y, 6, WEAPONS.anchor.tether.len, 0.4, '#8a8290', 3);
      fx.label(e.x, e.y, 'Chained', BONE);
      snd('clang', { pan });
      return true;
    case 'chainBreak':
      fx.chunks(e.x, e.y, 4, '#6a6374');
      return true;
    case 'loose':
      snd('swing', { weapon: 'bow', pan });
      return true;
    case 'arrowHit':
      fx.sparks(e.x, e.y, 22, 0, -1, e.far ? 14 : 7, e.far ? CANDLE : BONE, 300);
      if (e.far) fx.label(e.x, e.y, 'Long shot', CANDLE);
      return true;
    case 'arrowStop':
      fx.chunks(e.x, e.y, 3);
      snd('clang', { pan });
      return true;
    case 'throw':
      snd('swing', { weapon: 'chakram', pan });
      return true;
    case 'catch':
      fx.ring(e.x, e.y, 6, 30, 0.2, col, 2);
      snd('pop', { pan });
      return true;
    case 'kindle':
      for (let i = 0; i < 4; i++) fx.embers(e.x, e.y, 2, FIRE);
      return true;
    case 'echoCut':
      fx.effect({ kind: 'slash', x: e.x, y: e.y, aim: e.aim, arc: Math.min(WEAPONS.mirror.arc, 2.5), reach: WEAPONS.mirror.reach + 6, dir: e.combo % 2 ? -1 : 1, dur: 0.14, color: '#d8e8ff', heavy: false, weapon: 'mirror', who: e.who });
      snd('swing', { weapon: 'mirror', pan });
      return true;
    case 'voidOpen':
      fx.ring(e.x, e.y, e.r, 10, 0.4, VOID, 5);
      fx.shake(0.25 * shk);
      snd('cast', { pan });
      return true;
    case 'voidPop':
    case 'wellPop':
      fx.ring(e.x, e.y, 6, e.r * 1.6, 0.4, e.type === 'voidPop' ? VOID : col, 6);
      fx.chunks(e.x, e.y, 8, '#2a1f2c');
      fx.dust(e.x, e.y, 10, e.r, '#4a3a52', 12);
      fx.pendingDecals.push({ kind: 'crack', x: e.x, y: e.y, r: e.r });
      fx.shake(0.38 * shk);
      A.screenFlash = Math.max(A.screenFlash, 0.1);
      snd('bloom', { pan });
      return true;
    case 'wellOpen':
      fx.ring(e.x, e.y, e.r, 20, 0.5, col, 4);
      snd('cast', { pan });
      return true;
    case 'frost': {
      for (let i = 0; i < 14; i++) {
        const ang = e.aim + (Math.random() * 2 - 1) * e.half, r = Math.random() * e.range;
        fx.sparks(e.x + Math.cos(ang) * r, e.y + Math.sin(ang) * r, 16, Math.cos(ang), Math.sin(ang), 1, FROST, 160);
      }
      fx.effect({ kind: 'cone', x: e.x, y: e.y, aim: e.aim, half: e.half, range: e.range, dur: 0.3, color: FROST });
      snd('seeker', { pan });
      return true;
    }
    case 'freeze':
      fx.chunks(e.x, e.y, 8, FROST);
      fx.ring(e.x, e.y, 8, 50, 0.4, FROST, 4);
      fx.label(e.x, e.y, 'Frozen', FROST);
      snd('clang', { pan });
      return true;
    case 'swap':
      fx.effect({ kind: 'beam', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, dur: 0.2, color: col });
      fx.ring(e.x1, e.y1, 30, 4, 0.3, col, 3);
      fx.ring(e.x2, e.y2, 30, 4, 0.3, col, 3);
      A.screenFlash = Math.max(A.screenFlash, 0.15);
      snd('dash', { pan });
      return true;
    case 'swapMiss':
    case 'leechMiss':
      fx.dust(e.x2 ?? e.x, e.y2 ?? e.y, 3, 10, '#8f8a7c', 5);
      return true;
    case 'totem':
      fx.chunks(e.x, e.y, 5, '#d8c7a6');
      fx.dust(e.x, e.y, 6, 20, '#8f8a7c', 8);
      snd('wall', { pan });
      return true;
    case 'totemShoot':
      snd('seeker', { pan, gap: 0.1 });
      return true;
    case 'totemFall':
      fx.chunks(e.x, e.y, 8, '#d8c7a6');
      snd('wallFall', { pan });
      return true;
    case 'hushCast':
      snd('seeker', { pan });
      return true;
    case 'silence':
      fx.ring(e.x, e.y, 8, 40, 0.35, HUSH, 3);
      fx.label(e.x, e.y, 'Silenced', HUSH);
      return true;
    case 'hushPop':
      fx.sparks(e.x, e.y, 22, 0, -1, 8, HUSH, 200);
      snd('pop', { pan });
      return true;
    case 'hourglass':
      fx.ring(e.x, e.y, 8, 36, 0.4, CANDLE, 2);
      snd('mark', { pan });
      return true;
    case 'rewind':
      fx.effect({ kind: 'beam', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, dur: 0.25, color: CANDLE });
      fx.ring(e.x2, e.y2, 40, 6, 0.35, CANDLE, 3);
      if (e.amount > 0.5) fx.label(e.x2, e.y2, `+${Math.round(e.amount)}`, '#9fe8a4');
      snd('mend', { pan });
      return true;
    case 'sparkCast':
      snd('seeker', { pan });
      return true;
    case 'bounce':
      fx.sparks(e.x, e.y, 18, 0, -1, 6 + e.n * 2, BONE, 260);
      snd('clang', { pan, gap: 0.04 });
      return true;
    case 'sparkHit':
      fx.ring(e.x, e.y, 6, 30 + e.n * 10, 0.3, col, 3);
      return true;
    case 'leech':
      fx.drops(e.x, e.y, 26, 0, -1, 6);
      snd('grasp', { pan });
      return true;
    case 'drink':
      if (Math.random() < 0.5) fx.drops(e.x, e.y, 26, (e.x2 - e.x) / 200, (e.y2 - e.y) / 200, 2);
      return true;
    case 'leechSnap':
      fx.drops(e.x, e.y, 20, 0, 1, 6);
      return true;
    case 'cage':
      fx.dust(e.x, e.y, 14, e.r, '#6d6158', 10);
      fx.ring(e.x, e.y, e.r * 0.6, e.r, 0.35, col, 4);
      fx.shake(0.25 * shk);
      snd('bloom', { pan });
      return true;
    case 'cageCut':
      fx.drops(e.x, e.y, 20, 0, -1, 5);
      fx.sparks(e.x, e.y, 20, 0, -1, 6, BLOOD, 200);
      return true;
    case 'cageFall':
      fx.dust(e.x, e.y, 10, e.r, '#6d6158', 8);
      return true;
    case 'pact':
      fx.drops(e.x, e.y, 34, 0, -1, 14);
      fx.ring(e.x, e.y, 40, 8, 0.4, BLOOD, 4);
      fx.label(e.x, e.y, `-${Math.round(e.price)}`, BLOOD);
      snd('mend', { pan });
      return true;
    case 'pactDrink':
      if (e.amount > 0.5) fx.label(e.x, e.y, `+${Math.round(e.amount)}`, '#ff8a9a');
      return true;
  }
  return false;
}

// Ink-and-bone flame cone used by Rime's burst.
export function drawConeEffect(A, ctx, e, k) {
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.fillStyle = alpha(e.color, 0.4 * (1 - k));
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, e.range * (0.5 + 0.5 * Math.min(1, k * 3)), e.aim - e.half, e.aim + e.half); ctx.closePath(); ctx.fill();
  ctx.restore();
}

