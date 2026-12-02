// Scripted sparring partners. They steer with absolute aim and world-space
// movement, but turn no faster than a mind can.

import { BODY_R, ARENA_R } from './constants.js';
import { fieldNorm } from './field.js';
import { angleDiff, foeOf } from './sim.js';

export const PARTNERS = {
  straw: {
    name: 'Straw dummy',
    blurb: 'Stands still and takes it. Good for learning to walk, aim and swing.',
    loadout: { weapon: 'sword', spell: 'wall', cloak: 'none' },
    look: { horns: 'none', ears: 'tuft', eyes: 'button', mark: 'runes', wool: '#cfae6b', cloak: '#6b4e2e' },
    straw: true,
  },
  wander: {
    name: 'Wanderer',
    blurb: 'Drifts around the clearing and changes course now and then. Teaches tracking.',
    loadout: { weapon: 'sword', spell: 'wall', cloak: 'none' },
    look: { horns: 'nub', ears: 'perky', eyes: 'sleepy', mark: 'spots', wool: '#b5c6bb', cloak: '#4a6b39' },
  },
  brawler: {
    name: 'Brawler',
    blurb: 'Walks up and swings a sword with a clear windup. Teaches dodging and spacing.',
    loadout: { weapon: 'sword', spell: 'dash', cloak: 'none' },
    look: { horns: 'spike', ears: 'floppy', eyes: 'bright', mark: 'none', wool: '#9a8c86', cloak: '#7d2234' },
  },
  hexer: {
    name: 'Hexer',
    blurb: 'Keeps its distance and fires beams and thorns. Teaches reading danger.',
    loadout: { weapon: 'dagger', spell: 'blast', cloak: 'none' },
    look: { horns: 'moth', ears: 'perky', eyes: 'glow', mark: 'eye', wool: '#433746', cloak: '#6a3d7c' },
  },
  volley: {
    name: 'Volley archer',
    blurb: 'Keeps its distance and looses arrows and seekers, sometimes leading its shots and sometimes not. Teaches reading where shots will pass.',
    loadout: { weapon: 'bow', spell: 'seeker', cloak: 'none' },
    look: { horns: 'antler', ears: 'tuft', eyes: 'glow', mark: 'none', wool: '#6f7d5a', cloak: '#2f4a3a' },
  },
  mirror: {
    name: 'Mirror',
    blurb: 'Fights a copy of its own current mind. Both sides get better together.',
    mind: true,
  },
};

export const PARTNER_ORDER = ['straw', 'wander', 'brawler', 'hexer', 'volley', 'mirror'];

function steerHome(world, f, mx, my, margin = 110) {
  const n = world.room ? Math.hypot(f.x, f.y) : fieldNorm(world, f.x, f.y);
  const d = Math.hypot(f.x, f.y) || 1;
  const edge = Math.min(ARENA_R, world.borderR);
  margin = Math.min(margin, edge * 0.6);
  if (n > edge - margin) {
    const k = (n - (edge - margin)) / margin;
    mx -= f.x / d * k * 1.4;
    my -= f.y / d * k * 1.4;
  }
  return [mx, my];
}

// Returns a controller with think(world, side) -> action.
export function scriptedController(kind, rng) {
  const mem = { dir: rng.range(0, Math.PI * 2), wait: 0, strafe: rng.chance(0.5) ? 1 : -1, react: 0 };
  const act = { aimAt: 0, mx: 0, my: 0, attack: false, roll: false, cast: false };
  const think = {
    straw(world, side) {
      const f = world.fighters[side];
      act.aimAt = f.aim; act.mx = 0; act.my = 0;
      act.attack = act.roll = act.cast = false;
      return act;
    },
    wander(world, side) {
      const f = world.fighters[side];
      mem.dir += rng.gauss() * 0.35;
      let [mx, my] = steerHome(world, f, Math.cos(mem.dir) * 0.6, Math.sin(mem.dir) * 0.6, 150);
      act.mx = mx; act.my = my;
      act.aimAt = Math.atan2(my, mx);
      act.attack = false; act.cast = false;
      act.roll = rng.chance(0.015);
      return act;
    },
    brawler(world, side) {
      const f = world.fighters[side], o = foeOf(world, f);
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);
      act.aimAt = ang;
      const reach = f.weapon.reach + BODY_R;
      let mx = 0, my = 0;
      if (d > reach * 0.8) { mx = dx / d; my = dy / d; }
      if (rng.chance(0.03)) mem.strafe *= -1;
      mx += -dy / d * 0.35 * mem.strafe;
      my += dx / d * 0.35 * mem.strafe;
      [mx, my] = steerHome(world, f, mx, my);
      act.mx = mx; act.my = my;
      const aimed = Math.abs(angleDiff(ang, f.aim)) < 0.45;
      // Hesitates a little before swinging so the windup can be read.
      if (d < reach + 6 && aimed) mem.react += 1; else mem.react = 0;
      act.attack = mem.react >= 2 && rng.chance(0.7);
      const threatened = o.st === 'attack' && o.atk.phase < 2 && d < o.weapon.reach + BODY_R + 30;
      act.roll = threatened && rng.chance(0.18);
      act.cast = d > 220 && d < 420 && aimed && rng.chance(0.06);
      return act;
    },
    hexer(world, side) {
      const f = world.fighters[side], o = foeOf(world, f);
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);
      // Leads the target a little.
      const lead = Math.atan2(dy + (o.vy + o.ky) * 0.15, dx + (o.vx + o.kx) * 0.15);
      act.aimAt = lead;
      let mx = 0, my = 0;
      const want = Math.min(330, world.borderR * 0.9);
      if (d < want - 60) { mx = -dx / d * 0.6; my = -dy / d * 0.6; }
      else if (d > want + 80) { mx = dx / d * 0.8; my = dy / d * 0.8; }
      if (rng.chance(0.02)) mem.strafe *= -1;
      mx += -dy / d * 0.6 * mem.strafe;
      my += dx / d * 0.6 * mem.strafe;
      [mx, my] = steerHome(world, f, mx, my, 140);
      act.mx = mx; act.my = my;
      const aimed = Math.abs(angleDiff(lead, f.aim)) < 0.12;
      act.cast = aimed && d < 650 && rng.chance(0.5);
      act.attack = d < f.weapon.reach + BODY_R && Math.abs(angleDiff(ang, f.aim)) < 0.5;
      act.roll = d < 110 && rng.chance(0.12);
      return act;
    },
    // Leads its shots by a factor it changes every so often, so the only way
    // to stay safe is to watch where each shot is actually going.
    volley(world, side) {
      const f = world.fighters[side], o = foeOf(world, f);
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
      if (mem.react <= 0) { mem.react = rng.range(0.8, 2.2) * 20; mem.lead = rng.pick([0, 0.6, 1, 1, 1.2]); mem.jit = rng.gauss() * 0.03; }
      mem.react -= 1;
      const speed = f.weapon.arrow?.speed || 900;
      const t = mem.lead * d / speed;
      const lead = Math.atan2(dy + (o.vy + o.ky) * t, dx + (o.vx + o.kx) * t) + mem.jit;
      act.aimAt = lead;
      let mx = 0, my = 0;
      const want = Math.min(400, world.borderR * 0.85);
      if (d < want - 70) { mx = -dx / d * 0.8; my = -dy / d * 0.8; }
      else if (d > want + 90) { mx = dx / d * 0.7; my = dy / d * 0.7; }
      if (rng.chance(0.025)) mem.strafe *= -1;
      mx += -dy / d * 0.5 * mem.strafe;
      my += dx / d * 0.5 * mem.strafe;
      [mx, my] = steerHome(world, f, mx, my, 140);
      act.mx = mx; act.my = my;
      const aimed = Math.abs(angleDiff(lead, f.aim)) < 0.1;
      act.attack = aimed && d < 620 && rng.chance(0.22);
      act.cast = aimed && d < 560 && d > 180 && rng.chance(0.05);
      act.roll = false;
      return act;
    },
  };
  const fn = think[kind] || think.straw;
  return { think: fn, act };
}
