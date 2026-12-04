// Strict rules: hard limits on a mind's choices, applied after it decides.
// Rules only ever remove or redirect what the mind asked for, so the mind
// still has to learn everything it is allowed to do.

import { BODY_R, DT, DECIDE_EVERY, TURN_RATE, EDGE_R, MAX_CARDS, cleanRules, hasRules, spellKind } from './constants.js';
import { angleDiff, isThreatening, foeOf, closestOnSegment, clampToBounds, swingReaches } from './sim.js';
import { arcanaCastWouldLand } from './arcana.js';
import { fieldNorm } from './field.js';

const seg = { x: 0, y: 0, t: 0 };
function dangerDist(h, x, y) {
  if (h.x2 === undefined) return Math.hypot(h.x - x, h.y - y);
  closestOnSegment(x, y, h.x, h.y, h.x2, h.y2, seg);
  return Math.hypot(seg.x - x, seg.y - y);
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Would a cast right now plausibly land? For Mend, "on target" means hurt enough to need it.
export function castWouldLand(world, f, o) {
  const sp = f.spell, kind = spellKind(f.loadout.spell);
  const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
  const off = Math.abs(angleDiff(Math.atan2(dy, dx), f.aim));
  const ahead = Math.cos(off) > 0;
  const lateral = Math.sin(off) * d;
  switch (kind) {
    case 'blast': return ahead && d < sp.length && lateral < sp.width / 2 + BODY_R;
    case 'grasp': return ahead && d < sp.length + 20 && lateral < sp.width / 2 + BODY_R;
    case 'dash': return ahead && d < 320 && lateral < BODY_R * 2;
    case 'bloom': {
      const x = f.x + Math.cos(f.aim) * sp.range, y = f.y + Math.sin(f.aim) * sp.range;
      return Math.hypot(o.x - x, o.y - y) < sp.radius + 30;
    }
    case 'wall': return d < 260 && off < 0.7;
    case 'seeker': return d < 560 && off < 0.9;
    case 'mend': return f.hp < f.maxHp - 30 || world.fighters.some((a) => a !== f && a.team === f.team && a.st !== 'dead' && !a.mon && a.hp < a.maxHp - 40 && Math.hypot(a.x - f.x, a.y - f.y) < sp.r);
    default: return arcanaCastWouldLand(world, f, o, kind) ?? true;
  }
}

// Is something about to hurt this fighter?
export function underThreat(world, f, o) {
  const d = Math.hypot(o.x - f.x, o.y - f.y);
  if (isThreatening(o) && d < o.weapon.reach + BODY_R + 70) return true;
  if (o.st === 'cast' && o.cast.phase === 0 && ['blast', 'grasp'].includes(spellKind(o.loadout.spell))) {
    const off = angleDiff(Math.atan2(f.y - o.y, f.x - o.x), o.aim);
    if (Math.cos(off) > 0 && Math.abs(Math.sin(off) * d) < 60) return true;
  }
  for (const h of world.hazards) if (h.team !== f.team && Math.hypot(h.x - f.x, h.y - f.y) < h.r + BODY_R + 20) return true;
  for (const s of world.shots) if (s.team !== f.team && Math.hypot(s.x - f.x, s.y - f.y) < 110) return true;
  for (const a of world.arcana || []) if (a.team !== f.team && a.danger && Math.hypot(a.x - f.x, a.y - f.y) < a.danger + BODY_R + 40) return true;
  for (const h of world.dangers || []) if (h.team !== f.team && h.k > 0.4 && h.ring === undefined && dangerDist(h, f.x, f.y) < h.r + BODY_R + 20) return true;
  return false;
}

export function applyRules(world, side, act, r) {
  const f = world.fighters[side], o = foeOf(world, f);
  const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
  const toFoe = Math.atan2(dy, dx);

  if (r.swing === 'never') act.attack = false;
  else if (r.swing === 'reach' && act.attack) {
    const step = f.weapon.combo[f.st === 'attack' ? Math.min(f.atk.i + 1, f.weapon.combo.length - 1) : 0];
    // Same test the swing itself uses, with a little slack for the windup.
    act.attack = swingReaches(f, o, step.spin, d, Math.abs(angleDiff(toFoe, f.aim)), 6);
  }
  if (r.cast === 'never') act.cast = false;
  else if (r.cast === 'aimed' && act.cast) act.cast = castWouldLand(world, f, o);
  act.roll = false; // there is no dodging

  if (r.aim === 'foe') { act.turn = clamp(angleDiff(toFoe, f.aim) / (TURN_RATE * DT * DECIDE_EVERY), -1, 1); act.aimAt = undefined; }

  const step = r.step !== 'free' && (r.step !== 'mark' || f.mark);
  const ring = r.ring === 'inside';
  if (!step && !ring) return act;
  // Work in world space so the limits stay put while the mind turns.
  // Minds steer in world space once their higher-level moves are worked out.
  const c = Math.cos(f.aim), s = Math.sin(f.aim);
  let mx = act.mx !== undefined ? act.mx : c * act.mf - s * act.mr;
  let my = act.my !== undefined ? act.my : s * act.mf + c * act.mr;
  const remove = (ux, uy, keep) => {
    const along = mx * ux + my * uy;
    if (keep > 0 ? along < 0 : along > 0) { mx -= along * ux; my -= along * uy; }
  };
  if (r.step === 'advance') remove(dx / d, dy / d, 1);
  else if (r.step === 'retreat') remove(dx / d, dy / d, -1);
  else if (r.step === 'mark' && f.mark) {
    const vx = f.mark.x - f.x, vy = f.mark.y - f.y, md = Math.hypot(vx, vy) || 1;
    if (md > 80) remove(vx / md, vy / md, 1);
    if (md > 150) { const k = Math.min(1, (md - 150) / 100); mx += vx / md * k; my += vy / md * k; }
  }
  if (ring) {
    const cd = Math.hypot(f.x, f.y) || 1, cn = world.room ? cd : fieldNorm(world, f.x, f.y), edge = world.borderR;
    if (cn > edge - 40) remove(f.x / cd, f.y / cd, -1);
    if (cn > edge - 12) { mx -= f.x / cd * 0.9; my -= f.y / cd * 0.9; }
  }
  act.mx = mx;
  act.my = my;
  return act;
}

// Where the marker for a card target sits right now. `spot` is the clicked
// point, `anchor` where the vessel stood when the card was called.
export function markPoint(world, side, target, spot, anchor) {
  const f = world.fighters[side], o = foeOf(world, f);
  const lim = EDGE_R - 10;
  const fit = (x, y) => clampToBounds(world, x, y, world.room ? 30 : 10);
  switch (target) {
    case 'spot': return spot ? fit(spot.x, spot.y) : null;
    case 'here': return anchor ? { x: anchor.x, y: anchor.y } : { x: f.x, y: f.y };
    case 'center': return { x: 0, y: 0 };
    case 'flank': {
      let dx = o.x - f.x, dy = o.y - f.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d; dy /= d;
      return fit(o.x + dx * 110, o.y + dy * 110);
    }
    case 'edge': {
      let dx = o.x, dy = o.y, d = Math.hypot(dx, dy);
      if (d < 20) { dx = o.x - f.x; dy = o.y - f.y; d = Math.hypot(dx, dy) || 1; }
      const r = world.room ? Math.min(world.room.hw, world.room.hh) - 30 : Math.min(lim, world.borderR + 30);
      const n = world.room ? 1 : fieldNorm(world, dx / d, dy / d) || 1;
      return { x: dx / d * r / n, y: dy / d * r / n };
    }
    default: return null;
  }
}

// Strict rules per mind head (usual, then each card) for a vessel, or null if none apply.
export function headRules(usual, cards = []) {
  const list = [usual, ...cards.map((c) => c?.rules)].slice(0, MAX_CARDS + 1).map((r) => (hasRules(r) ? cleanRules(r) : null));
  return list.some(Boolean) ? list : null;
}
