// One entry point for drawing any monster or boss, with the shared handling
// every creature needs: facing, rising out of a summoning circle, the hit
// flash, falling over and fading when slain, and a mound of earth while it is
// underground.

import { MONSTER_ART } from './monsters.js';
import { BOSS_ART } from './bosses.js';
import { drawQuestCreature } from './quest-creatures.js';
import { drawQuestWildlife } from './quest-wildlife.js';
import { style, cel, ell, lines, dark, alpha, INK, glow } from './inkkit.js';
import { ALL } from '../sim/bestiary.js';

export function creatureArt(type) {
  const art = ALL[type]?.art;
  return MONSTER_ART[type] || BOSS_ART[type] || (art && (art.wildlife ? drawQuestWildlife : drawQuestCreature));
}

const SIZE = (def) => (def.boss ? 1.8 : 1);

/**
 * pose: { t, facing, k, act, ak, rec, kind, walk, moving, hop, flash, hurt,
 *   dead, deadT, spawn (0..1 risen), hidden, lurk, z, phase, roar, alpha }
 */
export function drawCreature(ctx, type, pose, ol = 1.6) {
  const art = creatureArt(type);
  const def = ALL[type];
  if (!art || !def) return;
  const S = style(ol, pose.flash, SIZE(def));
  ctx.save();
  if (pose.alpha !== undefined) ctx.globalAlpha *= pose.alpha;
  // Underground: just a mound of disturbed earth that travels.
  if (pose.hidden && !pose.lurk && !pose.air) {
    if (pose.burrow) drawMound(ctx, def, pose, S);
    ctx.restore();
    return;
  }
  if (pose.dead) {
    const k = Math.min(1, pose.deadT * 3);
    ctx.globalAlpha *= Math.max(0, 1 - Math.max(0, pose.deadT - 0.5) * 1.4);
    ctx.translate(0, -2);
    ctx.scale(1 + k * 0.15, 1 - k * 0.55);
  }
  if (pose.spawn !== undefined && pose.spawn < 1) {
    const k = Math.max(0, pose.spawn);
    ctx.globalAlpha *= k;
    ctx.scale(1, 0.2 + 0.8 * k);
  }
  if (pose.z) ctx.translate(0, -pose.z);
  ctx.scale(pose.facing || 1, 1);
  art(ctx, pose, S, def.art);
  ctx.restore();
}

function drawMound(ctx, def, pose, S) {
  const r = def.r * 0.9;
  const wob = Math.sin(pose.t * 18) * 1.5;
  const col = def.biome === 'bog' ? '#2e3a2a' : def.biome === 'ember' ? '#4a2a22' : def.biome === 'frost' ? '#a8b8c8' : '#4a3a2e';
  cel(ctx, ell(0, -3 + wob * 0.3, r, r * 0.45), col, S, 2, 1);
  lines(ctx, [[-r * 0.6, -4, -r * 0.2, -r * 0.4], [r * 0.1, -r * 0.35, r * 0.5, -3]], dark(col, 0.5), 1.2, S);
  if (def.biome === 'ember' && !S.flash) glow(ctx, 0, -4, r * 1.2, '#ff6a2a', 0.4);
}

// A still pose for portraits and the bestiary.
export function idleCreaturePose(t = 0, facing = 1) {
  return { t, facing, k: 0, act: 0, ak: 0, rec: 0, kind: null, walk: 0, moving: false, hop: 0, flash: false, hurt: false, dead: false, deadT: 0, phase: 0, roar: 0 };
}
