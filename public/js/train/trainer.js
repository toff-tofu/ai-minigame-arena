// Runs training rounds on a pool of workers. Each round: pick experiments
// (small random changes to the mind and their mirror opposites), let workers
// play every experiment's bouts, rank them, and nudge the mind toward the
// better ones. The live mind's weights change in place.

import { planRound, planObedience, sampleNoise, shapeScores, esUpdate, lessonFor } from '../sim/es.js';
import { readSkills } from '../sim/episode.js';
import { makeRng } from '../sim/rng.js';
import { MAX_CARDS, XP } from '../sim/constants.js';
import { headRules } from '../sim/rules.js';
import { archOf } from '../sim/brain.js';
import { drillDungeon } from '../sim/drills.js';

const PROBE_SEEDS = [101, 202, 303, 404, 505, 606];
const OBEY_SEEDS = [9001, 9002, 9003, 9004, 9005, 9006];
const PACE_DELAY = { watch: 900, steady: 120, full: 0 };

export class Trainer {
  constructor(app) {
    this.app = app;
    this.running = false;
    this.rng = makeRng((Math.random() * 2 ** 31) | 0);
    this.workers = [];
    this.jobs = new Map();
    this.nextJob = 1;
    this.listeners = new Set();
    this.rate = 0;
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data) { for (const fn of this.listeners) fn(type, data); }

  run(worker, shared, tasks) {
    const id = this.nextJob++;
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject });
      worker.postMessage({ id, shared, tasks });
    });
  }

  // Spins up the training worker pool.
  makeWorkers(limit = 8) {
    const n = Math.max(1, Math.min(limit, (navigator.hardwareConcurrency || 4) - 1));
    return Array.from({ length: n }, () => {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        const job = this.jobs.get(e.data.id);
        if (!job) return;
        this.jobs.delete(e.data.id);
        if (e.data.error) job.reject(new Error(e.data.error));
        else job.resolve(e.data.results);
      };
      return worker;
    });
  }

  start() {
    if (this.running) return;
    this.workers = this.makeWorkers();
    this.running = true;
    this.emit('state', true);
    this.loop(this.workers);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    for (const worker of this.workers) worker.terminate();
    this.workers = [];
    for (const job of this.jobs.values()) job.reject(new Error('Training stopped'));
    this.jobs.clear();
    this.rate = 0;
    this.emit('state', false);
  }

  async loop(workers) {
    let lastT = performance.now(), count = 0;
    while (this.workers === workers) {
      try {
        await this.round(workers);
      } catch (err) {
        if (this.workers !== workers) return;
        console.error(err);
        this.stop();
        this.emit('error', String(err.message || err));
        return;
      }
      if (this.workers !== workers) return;
      count++;
      const now = performance.now();
      if (now - lastT > 1000) {
        this.rate = count / ((now - lastT) / 1000);
        count = 0;
        lastT = now;
      }
      // A short pause between rounds keeps the sandbox watchable and the machine cool.
      const delay = PACE_DELAY[this.app.character.training.pace] ?? 120;
      if (delay) await new Promise((r) => setTimeout(r, delay));
    }
  }

  // Everything workers need that doesn't change between experiments.
  sharedFor(theta) {
    const s = this.app.character;
    const profiles = [s.praise];
    for (let i = 0; i < MAX_CARDS; i++) profiles.push(s.cards[i]?.praise || s.praise);
    return {
      theta,
      spec: { name: s.vessel.name, look: s.vessel.look, loadout: s.vessel.loadout },
      profiles,
      rotation: this.cardRotation(),
      cardsOnly: s.training.selectedCards.length > 0,
      places: s.cards.map((c) => (c.target && c.target !== 'none' ? c.target : null)),
      rules: headRules(s.rules, s.cards),
      duration: s.training.settings.duration,
      ring: s.training.settings.ring,
      team: s.training.settings.team || 1,
      arena: this.app.unlocked('arena', s.training.arena) ? s.training.arena : 'grove',
      rivals: this.rivals(),
      dungeon: drillDungeon(s.training.arena),
    };
  }

  // Saved foes this vessel spars with, keyed by their partner id.
  rivals() {
    const out = {};
    for (const r of this.app.state.sparring) out[`rival:${r.id}`] = r;
    // Your other vessel slots spar as they are right now.
    for (const slot of this.app.state.slots) {
      if (slot === this.app.character) continue;
      out[ownPartnerId(slot)] = {
        name: slot.vessel.name, look: slot.vessel.look, loadout: slot.vessel.loadout,
        params: slot.mind.params, rules: headRules(slot.rules, slot.cards), rounds: slot.mind.rounds,
      };
    }
    return out;
  }

  partners() {
    const known = new Set(Object.keys(this.rivals()));
    const list = this.app.character.training.partners.filter((p) => !p.startsWith('rival:') || known.has(p));
    return list.length ? list : ['straw'];
  }

  cardRotation() {
    const s = this.app.character;
    if (s.training.selectedCards.length) return s.training.selectedCards;
    return [...s.cards.keys()];
  }

  // How many of the pool's workers a round uses. Idle workers cost nothing, so
  // the pace decides how much of the machine training takes.
  activeWorkers(pool) {
    const pace = this.app.character.training.pace;
    const k = pace === 'full' ? pool.length : pace === 'watch' ? 1 : Math.min(2, pool.length);
    return pool.slice(0, Math.max(1, k));
  }

  async round(pool) {
    const workers = this.activeWorkers(pool);
    const s = this.app.character;
    const mind = s.mind;
    const settings = { ...s.training.settings };
    const theta = mind.params;
    const n = theta.length;
    const selectedCards = s.training.selectedCards;
    const base = this.sharedFor(theta.slice());
    const partners = this.partners();
    const { pairs, tasks, frozen } = planRound(this.rng, settings, partners, PROBE_SEEDS, base.rotation, base.places, base.cardsOnly, archOf(theta));
    const eps = sampleNoise(this.rng, n, pairs);

    // Split experiment pairs across workers; each gets only its slice of noise.
    const W = workers.length;
    const per = Math.ceil(pairs / W);
    const jobs = [];
    for (let w = 0; w < W; w++) {
      const a = w * per, b = Math.min(pairs, a + per);
      if (a >= b) break;
      const slice = eps.subarray(a * n, b * n).slice();
      const mine = tasks.filter((t) => t.pair >= a && t.pair < b);
      jobs.push(this.run(workers[w], { ...base, eps: slice, pairBase: a, curiosity: settings.curiosity }, mine));
    }
    const probeTask = tasks.find((t) => t.pair === -1);
    const probeWorker = workers[(mind.rounds + 1) % W];
    jobs.push(this.run(probeWorker, { ...base, eps: new Float32Array(0), curiosity: settings.curiosity }, [probeTask]));

    // Every so often, test how well each practiced card is obeyed.
    const obeyDue = base.rotation.some((i) => i >= 0) && (mind.rounds % 12 === 0 || !s.lastObey);
    if (obeyDue) {
      const ot = planObedience(partners, base.rotation, OBEY_SEEDS, base.places);
      ot.forEach((t, i) => jobs.push(this.run(workers[i % W], { ...base, eps: new Float32Array(0), curiosity: settings.curiosity }, [t])));
    }

    const results = (await Promise.all(jobs)).flat();
    // A new mind (another shape) replaced this one while the round ran.
    if (this.workers !== pool || selectedCards !== s.training.selectedCards || s.mind !== mind) return;
    const plus = new Array(pairs), minus = new Array(pairs);
    let probe = null;
    const obey = [];
    for (const r of results) {
      if (r.sign === 1) plus[r.pair] = r.bouts;
      else if (r.sign === -1) minus[r.pair] = r.bouts;
      else if (r.pair === -1) probe = r;
      else if (r.pair === -2) obey.push(r);
    }
    const ranks = shapeScores(plus, minus);
    const moved = esUpdate(theta, mind.opt, eps, pairs, ranks, { ...settings, frozen });
    mind.rounds += 1;
    mind.trainedWith = { weapon: s.vessel.loadout.weapon, spell: s.vessel.loadout.spell };
    mind.boutsTried += pairs * 2 * settings.bouts;

    const experiments = results.filter((r) => r.sign !== 0);
    const lesson = lessonFor(experiments);
    const skills = readSkills(probe.stats);
    const point = {
      r: mind.rounds,
      fit: +probe.fitness.toFixed(2),
      dealt: +skills.dealtPerMin.toFixed(0),
      taken: +skills.takenPerMin.toFixed(0),
    };
    s.history.push(point);
    if (s.history.length > 1200) {
      // Keep the curve light: thin out the older half.
      const keep = s.history.slice(-600);
      const old = s.history.slice(0, -600).filter((_, i) => i % 2 === 0);
      s.history = [...old, ...keep];
    }
    if (obey.length) s.lastObey = { round: mind.rounds, results: obey };
    if (s.praiseChanged) point.note = 'praise';
    s.praiseChanged = false;
    this.app.gainXp(XP.round, 'train');

    this.app.save(true);
    this.emit('round', {
      round: mind.rounds, probe, skills, lesson, moved,
      experiments: experiments.map((r) => ({ pair: r.pair, sign: r.sign, fitness: r.fitness })),
      obey: obey.length ? s.lastObey : null,
    });
  }
}

// Partner id for one of your own vessel slots. It is a 'rival:' id so every bout path treats it as a mind.
export const ownPartnerId = (slot) => `rival:own${slot.vessel.id}`;
