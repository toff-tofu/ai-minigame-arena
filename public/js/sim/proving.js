// Test fights: is one version of a mind stronger than another? Training scores
// come from short bouts judged by praise, so a rising score does not promise
// more wins. Test fights are as long as real ones, and only the outcome counts.
// Every version meets the same foes from the same starts, so luck in the draw
// cancels out.

import { DT, DECIDE_EVERY, ARENA_R, MAX_HP, FIGHT, PRAISE } from './constants.js';
import { step } from './sim.js';
import { makeRng } from './rng.js';
import { mindController } from './brain.js';
import { makeBout, makeSchedule, runEpisode, scheduleFollower, teamSize } from './episode.js';
import { isDrill } from './drills.js';

// In a drill, monsters slain and rooms cleared stand in for beating a foe.
const OUTCOME = { ...Object.fromEntries(PRAISE.map((p) => [p.key, 0])), win: 1 };
const EASY = new Set(['straw', 'wander', 'mirror']);
const TEST_SECONDS = 14; // sets how long a drill lasts, whatever the bout length in training

/** Who to test against: the foes it trains with that can fight back, and the house rivals. */
export function testFoes(partners, house) {
  const chosen = partners.filter((p) => !EASY.has(p));
  // A mind raised only for dungeons is tested only in dungeons.
  if (chosen.length && partners.every(isDrill)) return chosen;
  return [...new Set([...house, ...chosen])];
}

/** Lays out n fights that go around every foe and every practiced card. */
export function planTest(rng, foes, cards, n) {
  const start = rng.int(foes.length);
  return Array.from({ length: n }, (_, i) => ({
    partner: foes[(start + i) % foes.length],
    card: cards.length ? cards[rng.int(cards.length)] : -1,
    seed: rng.seed(),
  }));
}

/** Plays one test fight. Returns { win: 0 | 0.5 | 1, margin: -1..1 }. */
export function testFight(shared, params, { partner, card, seed }) {
  const { spec, rules, places, arena, dungeon, rivals } = shared;
  if (isDrill(partner)) {
    const r = runEpisode({ params, spec, partner, profiles: [OUTCOME], places, rules, dungeon, hold: card, seed, duration: TEST_SECONDS });
    return { win: r.stats.clears ? 1 : 0, margin: Math.max(-1, Math.min(1, r.fitness / 8)) };
  }
  const r = makeRng(seed);
  const ring = { from: ARENA_R, to: FIGHT.ringTo, start: FIGHT.ringStart, end: FIGHT.ringEnd };
  const { world, partners } = makeBout({ spec, partner, rival: rivals?.[partner] || null, params, rules, ring, arena, team: teamSize(shared.team) }, r);
  world.burnDps = FIGHT.burnDps;
  for (const f of world.fighters) f.hp = f.maxHp = MAX_HP;
  const follow = scheduleFollower(makeSchedule(r, [], FIGHT.limit, card, places));
  partners[0] = mindController(params, rules || null);
  const acts = world.fighters.map(() => ({}));
  for (let t = 0; t < FIGHT.limit / DT && !world.over; t++) {
    if (t % DECIDE_EVERY === 0) {
      follow(world, 0);
      for (let i = 0; i < acts.length; i++) acts[i] = world.fighters[i].st === 'dead' ? {} : partners[i].think(world, i);
    }
    step(world, acts);
  }
  let margin = 0;
  for (const f of world.fighters) margin += (f.team === 0 ? 1 : -1) * Math.max(0, f.hp) / f.maxHp;
  margin /= world.fighters.length / 2;
  return { win: margin > 0.003 ? 1 : margin < -0.003 ? 0 : 0.5, margin };
}

// Wins are what matters, but how close each fight was says more per fight.
const worth = (r) => (r.win * 2 - 1 + r.margin) / 2;

/** How much better the fights in `a` went than the same fights in `b`. */
export function compare(a, b) {
  const n = a.length;
  const d = a.map((r, i) => worth(r) - worth(b[i]));
  const mean = d.reduce((x, v) => x + v, 0) / n;
  const sd = Math.sqrt(d.reduce((x, v) => x + (v - mean) ** 2, 0) / Math.max(1, n - 1));
  // z: the difference in standard errors. Past about 2 either way it is unlikely to be luck.
  return { mean, z: sd > 0 ? mean / (sd / Math.sqrt(n)) : 0 };
}

export const winRate = (results) => results.reduce((x, r) => x + r.win, 0) / results.length;
