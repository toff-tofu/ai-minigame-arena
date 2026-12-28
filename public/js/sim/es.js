// Evolution strategies: each round the mind tries many slightly different
// copies of itself (experiments), each paired with its mirror opposite. Copies
// that earn more praise pull the mind toward them. No backpropagation needed,
// and every experiment can run in a separate worker.

import { makeRng } from './rng.js';
import { runEpisode, emptyStats, addStats, makeSchedule, targetOf } from './episode.js';
import { fastMath } from './kernel.js';
import { unusedMask, DEFAULT_ARCH, archOf } from './brain.js';

export const DEFAULT_SETTINGS = {
  experiments: 48, // population size (pairs = experiments / 2)
  curiosity: 0.06, // sigma: how different each experiment is
  pace: 0.02, // Adam learning rate
  bouts: 3, // bouts per experiment
  duration: 14, // seconds per bout
  ring: true, // practice with the closing ring
  team: 1, // vessels a side: 1 (one-on-one), 3, 4 or 5
};

export function makeOptimizer(n) {
  return { m: new Float32Array(n), v: new Float32Array(n), t: 0 };
}

export function sampleNoise(rng, n, pairs) {
  const eps = new Float32Array(n * pairs);
  for (let i = 0; i < eps.length; i++) eps[i] = rng.gauss();
  return eps;
}

// Centered ranks in [-0.5, 0.5]: only the order of scores matters, so one lucky
// knock-out cannot dominate a round.
export function centeredRanks(values) {
  const n = values.length;
  const idx = Array.from(values, (_, i) => i).sort((a, b) => values[a] - values[b]);
  const r = new Float32Array(n);
  for (let k = 0; k < n; k++) r[idx[k]] = n > 1 ? k / (n - 1) - 0.5 : 0;
  return r;
}

export function candidate(theta, eps, pair, sign, sigma, out) {
  const n = theta.length, off = pair * n;
  for (let j = 0; j < n; j++) out[j] = theta[j] + sign * sigma * eps[off + j];
  return out;
}

// Rank experiments separately within each bout, then average, so a bout with
// big swings in score (say, against a caster) cannot drown out a quieter one.
export function shapeScores(plusBouts, minusBouts) {
  const pairs = plusBouts.length, nb = plusBouts[0].length;
  const shaped = new Float32Array(pairs * 2);
  for (let b = 0; b < nb; b++) {
    const r = centeredRanks([...plusBouts.map((x) => x[b]), ...minusBouts.map((x) => x[b])]);
    for (let i = 0; i < shaped.length; i++) shaped[i] += r[i] / nb;
  }
  return shaped;
}

/** Applies one update in place. `ranks` are shaped scores for [plus..., minus...]. */
export function esUpdate(theta, opt, eps, pairs, ranks, { curiosity, pace, decay = 0.002, frozen = null }) {
  const n = theta.length;
  const g = new Float32Array(n);
  for (let k = 0; k < pairs; k++) {
    const w = ranks[k] - ranks[pairs + k];
    if (w === 0) continue;
    const off = k * n;
    for (let j = 0; j < n; j++) g[j] += w * eps[off + j];
  }
  const scale = 1 / (pairs * 2 * curiosity);
  opt.t += 1;
  const b1 = 0.9, b2 = 0.999, e = 1e-8;
  const c1 = 1 - Math.pow(b1, opt.t), c2 = 1 - Math.pow(b2, opt.t);
  let moved = 0;
  for (let j = 0; j < n; j++) {
    if (frozen && frozen[j]) continue;
    const gj = g[j] * scale;
    opt.m[j] = b1 * opt.m[j] + (1 - b1) * gj;
    opt.v[j] = b2 * opt.v[j] + (1 - b2) * gj * gj;
    const stepJ = pace * (opt.m[j] / c1) / (Math.sqrt(opt.v[j] / c2) + e) - pace * decay * theta[j];
    theta[j] += stepJ;
    moved += Math.abs(stepJ);
  }
  return moved;
}

// The behavior traits compared between better and worse experiments, used to
// explain each round in plain words.
export const TRAITS = [
  { key: 'swings', more: 'swung more often', less: 'swung less often' },
  { key: 'casts', more: 'cast more spells', less: 'cast fewer spells' },
  { key: 'closer', more: 'stayed closer to the foe', less: 'kept more distance' },
  { key: 'aim', more: 'kept its aim on the foe', less: 'aimed less carefully' },
  { key: 'moved', more: 'moved around more', less: 'stood still more' },
  { key: 'outside', more: 'strayed into the dark more', less: 'stayed inside the ring' },
  { key: 'marked', more: 'stood in the path of shots and marks more', less: 'kept out of the path of shots and marks' },
];

export function traitVector(s) {
  const t = Math.max(1, s.ticks);
  return {
    swings: s.swings / t * 600,
    casts: s.casts / t * 600,
    closer: -s.distSum / t / 100,
    aim: s.aimOn / t * 10,
    moved: s.moved / t * 10,
    outside: s.outside / t * 10,
    marked: (s.marked || 0) / t * 10,
  };
}

// Compare the top and bottom quarter of experiments and name the clearest difference.
export function lessonFor(results) {
  const sorted = [...results].sort((a, b) => b.fitness - a.fitness);
  const q = Math.max(1, Math.floor(sorted.length / 4));
  const top = sorted.slice(0, q).map((r) => traitVector(r.stats));
  const bot = sorted.slice(-q).map((r) => traitVector(r.stats));
  let best = null;
  for (const tr of TRAITS) {
    const a = top.reduce((s, v) => s + v[tr.key], 0) / q;
    const b = bot.reduce((s, v) => s + v[tr.key], 0) / q;
    const all = sorted.map((r) => traitVector(r.stats)[tr.key]);
    const mean = all.reduce((s, v) => s + v, 0) / all.length;
    const sd = Math.sqrt(all.reduce((s, v) => s + (v - mean) ** 2, 0) / all.length) || 1;
    const z = (a - b) / sd;
    if (!best || Math.abs(z) > Math.abs(best.z)) best = { z, trait: tr };
  }
  if (!best || Math.abs(best.z) < 0.4) return { text: 'No single habit set the better experiments apart.', key: null, dir: 0 };
  const dir = best.z > 0 ? 1 : -1;
  return { text: `Experiments that ${dir > 0 ? best.trait.more : best.trait.less} scored higher.`, key: best.trait.key, dir };
}

/**
 * Evaluate a list of tasks synchronously. Each task:
 * { pair, sign (+1/-1, or 0 for the unchanged mind), seeds: [..], partners: [..] }
 * Shared: { theta, eps, curiosity, spec, profiles, rotation, duration, ring, mirrorParams, rivals: {id: rival} }
 */
export function evaluateTasks(shared, tasks) {
  const n = shared.theta.length;
  const buf = new Float32Array(n);
  // One task at a time: the next experiment's weights land in the same buffer.
  return tasks.map((task) => fastMath(() => {
    const params = task.sign === 0 ? shared.theta : candidate(shared.theta, shared.eps, task.pair - (shared.pairBase || 0), task.sign, shared.curiosity, buf);
    const stats = emptyStats();
    let fitness = 0;
    const bouts = [];
    for (let b = 0; b < task.seeds.length; b++) {
      const r = runEpisode({
        params,
        spec: shared.spec,
        partner: task.partners[b],
        rival: shared.rivals?.[task.partners[b]] || null,
        mirrorParams: shared.mirrorParams || shared.theta,
        profiles: shared.profiles,
        rotation: shared.rotation,
        cardsOnly: shared.cardsOnly,
        seed: task.seeds[b],
        schedule: task.schedules ? task.schedules[b] : undefined,
        hold: task.hold,
        ghost: task.ghost,
        places: shared.places,
        rules: shared.rules,
        dungeon: shared.dungeon,
        duration: shared.duration,
        ring: shared.ring,
        arena: shared.arena,
        team: shared.team,
      });
      fitness += r.fitness;
      bouts.push(r.fitness);
      addStats(stats, r.stats);
    }
    return { pair: task.pair, sign: task.sign, hold: task.hold, ghost: task.ghost, fitness: fitness / task.seeds.length, bouts, stats };
  }));
}

// Lays out one round of work. Antithetic pairs share bouts (same seeds, same
// partners, same card schedule) so the comparison between them is fair.
export function planRound(rng, settings, partners, probeSeeds, rotation = [], places = [], cardsOnly = false, arch = DEFAULT_ARCH) {
  const pairs = Math.max(2, Math.round(settings.experiments / 2));
  const seeds = Array.from({ length: settings.bouts }, () => rng.seed());
  const pick = Array.from({ length: settings.bouts }, () => partners[rng.int(partners.length)]);
  const schedules = Array.from({ length: settings.bouts }, () => makeSchedule(rng, rotation, settings.duration, undefined, places, -1, cardsOnly));
  const used = new Set(cardsOnly ? [] : [0]);
  for (const sc of schedules) for (const seg of sc) used.add(seg.cmd + 1);
  const tasks = [];
  for (let k = 0; k < pairs; k++) {
    tasks.push({ pair: k, sign: 1, seeds, partners: pick, schedules });
    tasks.push({ pair: k, sign: -1, seeds, partners: pick, schedules });
  }
  // Probe the unchanged mind against every chosen partner to chart progress.
  const probePartners = probeSeeds.map((_, i) => partners[i % partners.length]);
  tasks.push({ pair: -1, sign: 0, seeds: probeSeeds, partners: probePartners, hold: -1 });
  return { pairs, tasks, frozen: unusedMask(arch, used) };
}

// Obedience test: the unchanged mind holds each card for whole bouts, against
// the same partners and seeds, so behavior can be compared card by card.
export function planObedience(partners, rotation, seeds, places = []) {
  const tasks = [];
  const ps = seeds.map((_, i) => partners[i % partners.length]);
  for (const hold of [-1, ...rotation.filter((i) => i >= 0)]) tasks.push({ pair: -2, sign: 0, hold, seeds, partners: ps });
  // For cards with a marker, also measure where the usual mind wanders relative
  // to the same hidden markers, as a fair baseline.
  for (const c of rotation) if (targetOf(places, c)) tasks.push({ pair: -2, sign: 0, hold: -1, ghost: c, seeds, partners: ps });
  return tasks;
}

// Single-threaded training round, used by tests and the pretraining tool.
export function trainRound(state, rng) {
  const { theta, opt, settings } = state;
  const { pairs, tasks, frozen } = planRound(rng, settings, state.partners, state.probeSeeds, state.shared.rotation, state.shared.places, state.shared.cardsOnly, archOf(theta));
  const eps = sampleNoise(rng, theta.length, pairs);
  const results = evaluateTasks({ ...state.shared, theta, eps, curiosity: settings.curiosity }, tasks);
  const plus = new Array(pairs), minus = new Array(pairs);
  let probe = null;
  for (const r of results) {
    if (r.sign === 1) plus[r.pair] = r.bouts;
    else if (r.sign === -1) minus[r.pair] = r.bouts;
    else probe = r;
  }
  const ranks = settings.perBout === false
    ? centeredRanks([...plus.map((b) => b.reduce((a, c) => a + c, 0)), ...minus.map((b) => b.reduce((a, c) => a + c, 0))])
    : shapeScores(plus, minus);
  const moved = esUpdate(theta, opt, eps, pairs, ranks, { ...settings, frozen });
  return { probe, moved, lesson: lessonFor(results.filter((r) => r.sign !== 0)), results };
}

export function newSeedRng(seed) {
  return makeRng(seed);
}
