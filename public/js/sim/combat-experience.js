// Compare short stretches of real combat with versions where one vessel tries
// a different action. The live match supplies the opponents' actual decisions.
import { decode, archOf, N_OUT } from './brain.js';
import { BODY_R, DECIDE_EVERY, DEFAULT_PRAISE, DT, PRAISE_MAX } from './constants.js';
import { PRAISE_KEYS, positionPraise, UNIT } from './episode.js';
import { markPoint } from './rules.js';
import { isWeaponKind } from './arcana.js';
import { foeOf, step } from './sim.js';

// [output index, choice key, continuous?]. Continuous choices are nudged both
// ways; switches (swing, cast, the higher-level moves) are flipped.
const ACTIONS = [
  [0, 'turn', true], [1, 'mf', true], [2, 'mr', true], [3, 'attack', false], [5, 'cast', false],
  [6, 'lock', false], [8, 'evade', false], [9, 'unmark', false], [10, 'orbit', true], [11, 'range', true],
];
const SAMPLE_EVERY = 150;
const TRY_TICKS = 15;
const SAMPLE_TICKS = 48;
const MAX_LESSONS = 32;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function combatPraise(raw) {
  return Object.fromEntries(PRAISE_KEYS.map((k) => [k,
    Number.isFinite(raw?.[k]) ? clamp(raw[k], 0, PRAISE_MAX) : DEFAULT_PRAISE[k],
  ]));
}

function forkWorld(world) {
  const { rng, ext, events, ...state } = world;
  return { ...structuredClone(state), rng: rng.fork(), ext, events: [] };
}

function score(world, events, side, praise) {
  const f = world.fighters[side];
  const o = foeOf(world, f);
  let value = 0;
  if (f.st !== 'dead' && o.team !== f.team && o.st !== 'dead') {
    const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
    const facing = (dx * Math.cos(f.aim) + dy * Math.sin(f.aim)) / d;
    const center = Math.hypot(f.x, f.y);
    const mark = f.mark;
    value += DT * positionPraise(praise, d, facing, f.weapon.reach + BODY_R, center, center > world.borderR,
      mark ? Math.hypot(f.x - mark.x, f.y - mark.y) : Infinity,
      mark ? Math.hypot(o.x - mark.x, o.y - mark.y) : Infinity);
  }
  for (const e of events) {
    if (e.type === 'hit') {
      if (e.to === side) value += praise.hurt * UNIT.hurt * e.dmg;
      else if (e.by === side && world.fighters[e.to].team !== f.team) {
        const weapon = isWeaponKind(e.kind);
        value += (weapon ? praise.hit * UNIT.hit : praise.spell * UNIT.spell) * e.dmg;
      }
    } else if (e.type === 'ko') {
      if (e.who === side) value -= praise.win * UNIT.win * 0.5;
      else if (e.by === side && world.fighters[e.who].team !== f.team) value += praise.win * UNIT.win;
    } else if (e.who === side) {
      if (e.type === 'whiff') value += praise.care * UNIT.care;
      if (e.type === 'mend' || e.type === 'pickup') value -= praise.hurt * UNIT.hurt * (e.amount ?? e.heal ?? 0);
    }
  }
  return value;
}

export class CombatExperience {
  constructor(vessels, sides, seed) {
    this.pupils = sides.map((side) => {
      const v = vessels[side];
      return { side, profiles: [v.praise, ...(v.cardPraise || [])].map(combatPraise), lessons: [] };
    });
    this.sample = seed >>> 0;
    this.nextTick = 0;
    this.clips = [];
  }

  beforeStep(world, actions, controllers, marks, fieldAction = null) {
    const deciding = world.tick % DECIDE_EVERY === 0;
    if (deciding && world.tick >= this.nextTick) {
      this.nextTick = world.tick + SAMPLE_EVERY;
      this.clips = [];
      for (const pupil of this.pupils) {
        const { side, profiles } = pupil;
        const f = world.fighters[side], o = foeOf(world, f);
        const controller = controllers[side];
        if (!controller || f.st === 'dead' || o.team === f.team || o.st === 'dead' || o.hidden) continue;
        const brain = controller.brain;
        const [index, key, smooth] = ACTIONS[(this.sample + side) % ACTIONS.length];
        const output = brain.out[index];
        const shifts = smooth ? [-0.65, 0.65] : [output > 0 ? -1 : 1];
        this.clips.push({
          pupil, head: brain.head, index, key, smooth, features: Array.from(brain.feat),
          praise: profiles[brain.head] || profiles[0], ticks: 0, score: 0,
          trials: shifts.map((shift) => ({ shift, world: forkWorld(world), score: 0, action: null })),
        });
      }
      this.sample += 1;
    }

    for (const clip of this.clips) {
      if (clip.done) continue;
      const { side } = clip.pupil;
      if (world.fighters[side].cmd + 1 !== clip.head) { this.finishClip(clip); continue; }
      const controller = controllers[side];
      for (const trial of clip.trials) {
        const w = trial.world;
        if (w.over) continue;
        const f = w.fighters[side];
        if (deciding) {
          const mark = marks[side];
          f.mark = mark ? markPoint(w, side, mark.target, mark.spot, mark.anchor) : null;
        }
        const alternate = actions.slice();
        if (clip.ticks < TRY_TICKS) {
          if (deciding || !trial.action) {
            const outputs = controller.brain.out;
            const act = decode(outputs, {});
            const raw = outputs[clip.index];
            act[clip.key] = clip.smooth ? clamp(raw + trial.shift, -1, 1) : clip.index <= 5 ? trial.shift > 0 : trial.shift;
            const resolved = controller.finish(w, side, act, clip.head);
            trial.action = fieldAction ? fieldAction(w, side, resolved) : resolved;
          }
          alternate[side] = trial.action;
        }
        trial.score += score(w, step(w, alternate), side, clip.praise);
      }
    }
  }

  afterStep(world, events) {
    for (const clip of this.clips) {
      if (clip.done) continue;
      clip.score += score(world, events, clip.pupil.side, clip.praise);
      clip.ticks += 1;
      if (clip.ticks === SAMPLE_TICKS) this.finishClip(clip);
    }
  }

  finishClip(clip) {
    if (clip.done) return;
    clip.done = true;
    if (clip.ticks < TRY_TICKS) return;
    const best = clip.trials.reduce((a, b) => a.score >= b.score ? a : b);
    const advantage = best.score - clip.score;
    if (!Number.isFinite(advantage) || advantage < 0.012) return;
    const adjustment = Math.sign(best.shift) * Math.min(0.26, advantage * 0.6);
    const { lessons } = clip.pupil;
    if (lessons.length >= MAX_LESSONS) lessons.shift();
    lessons.push([clip.head, clip.index, adjustment, clip.features]);
  }

  endStretch(newWorld = false) {
    for (const clip of this.clips) this.finishClip(clip);
    this.clips = [];
    if (newWorld) this.nextTick = 0;
  }

  lessonsFor(side) { return this.pupils.find((p) => p.side === side)?.lessons || []; }
}

// Adjust only the used card's output row. Averaging each row keeps a long
// dungeon from making a much larger update than a short fight.
export function applyCombatLessons(params, lessons, useHead) {
  const updates = new Map();
  for (const lesson of lessons.slice(0, MAX_LESSONS)) {
    if (!Array.isArray(lesson)) continue;
    const [head, index, adjustment, features] = lesson;
    const layer = archOf(params)?.heads[head];
    if (!Number.isInteger(head) || !layer || !useHead(head) || !Number.isInteger(index) || index < 0 || index >= N_OUT || index === 4 ||
        !Number.isFinite(adjustment) || !Array.isArray(features) || features.length !== layer.nIn || !features.every(Number.isFinite)) continue;
    const row = layer.w + index * layer.nIn;
    if (!updates.has(row)) updates.set(row, { count: 0, delta: new Float32Array(layer.nIn + 1), bias: layer.b + index });
    const update = updates.get(row);
    const norm = features.reduce((n, x) => n + x * x, 1);
    const scale = clamp(adjustment, -0.26, 0.26) / norm;
    features.forEach((x, i) => { update.delta[i] += scale * x; });
    update.delta[layer.nIn] += scale;
    update.count += 1;
  }
  let changed = false;
  for (const [row, { count, delta, bias }] of updates) {
    for (let i = 0; i < delta.length; i++) {
      const j = i === delta.length - 1 ? bias : row + i;
      const next = Math.fround(clamp(params[j] + delta[i] / count, -8, 8));
      if (Number.isFinite(next) && next !== params[j]) { params[j] = next; changed = true; }
    }
  }
  return changed;
}
