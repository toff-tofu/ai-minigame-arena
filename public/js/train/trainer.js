// Runs training rounds on a pool of workers. Each round: pick experiments
// (small random changes to the mind and their mirror opposites), let workers
// play every experiment's bouts, rank them, and nudge the mind toward the
// better ones. The live mind's weights change in place.

import { planRound, planObedience, sampleNoise, shapeScores, esUpdate, lessonFor } from '../sim/es.js';
import { readSkills, addStats, emptyStats } from '../sim/episode.js';
import { makeRng } from '../sim/rng.js';
import { MAX_CARDS, XP } from '../sim/constants.js';
import { headRules } from '../sim/rules.js';

// The coach moves the mind through partners in order, the way the house rivals
// were raised: first learn to walk and hit, then to track, then to survive.
export const COACH = [
  { partners: ['straw'], name: 'the straw dummy', until: (k, n) => k.koRate >= 0.6 || n >= 70 },
  { partners: ['straw', 'wander'], name: 'dummies that move', until: (k, n) => (k.koRate >= 0.5 && k.aim > 0.4) || n >= 90 },
  { partners: ['wander', 'brawler'], name: 'the brawler', until: (k, n) => k.ratio >= 0.5 || n >= 140 },
  { partners: ['wander', 'brawler', 'hexer'], name: 'the hexer', until: (k, n) => k.ratio >= 0.55 || n >= 160 },
  { partners: ['brawler', 'hexer', 'mirror'], name: 'its own mirror', until: () => false },
];
const AUTO_ECHO_EVERY = 200;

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
    this.boutsTried = 0;
    this.lastObey = null;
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

  // Spins up a pool of workers; training and echo tests each own theirs.
  makeWorkers() {
    const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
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
      const delay = PACE_DELAY[this.app.state.training.pace] ?? 120;
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  // Everything workers need that doesn't change between experiments.
  sharedFor(theta) {
    const s = this.app.state;
    const profiles = [s.praise];
    for (let i = 0; i < MAX_CARDS; i++) profiles.push(s.cards[i]?.praise || s.praise);
    const echoes = {};
    for (const e of s.echoes) echoes[e.id] = { params: e.params, loadout: e.loadout, look: e.look, name: e.name, rules: e.rules || null };
    return {
      theta,
      spec: { name: s.vessel.name, look: s.vessel.look, loadout: s.vessel.loadout },
      profiles,
      rotation: s.cards.map((c, i) => (c.practice ? i : -1)).filter((i) => i >= 0),
      places: s.cards.map((c) => (c.target && c.target !== 'none' ? c.target : null)),
      rules: headRules(s.rules, s.cards),
      duration: s.training.settings.duration,
      ring: s.training.settings.ring,
      echoes,
    };
  }

  partners() {
    const s = this.app.state;
    const ids = new Set(s.echoes.map((e) => `echo:${e.id}`));
    const list = s.training.partners.filter((p) => !p.startsWith('echo:') || ids.has(p));
    if (s.training.coach) {
      // The coach picks the scripted partners; echoes you ticked still join in.
      const stage = COACH[Math.min(COACH.length - 1, s.training.coachStage || 0)];
      return [...stage.partners, ...list.filter((p) => p.startsWith('echo:'))];
    }
    return list.length ? list : ['straw'];
  }

  // Moves the coach on once the mind has mastered its current partners.
  advanceCoach(skills) {
    const t = this.app.state.training;
    if (!t.coach) return;
    const i = Math.min(COACH.length - 1, t.coachStage || 0);
    t.coachRounds = (t.coachRounds || 0) + 1;
    // Judge on a rolling average so one lucky round doesn't count.
    const avg = this.coachAvg = this.coachAvg || {};
    for (const k of ['koRate', 'aim', 'ratio']) avg[k] = avg[k] === undefined ? skills[k] : avg[k] * 0.85 + skills[k] * 0.15;
    if (i < COACH.length - 1 && t.coachRounds >= 12 && COACH[i].until(avg, t.coachRounds)) {
      t.coachStage = i + 1;
      t.coachRounds = 0;
      this.coachAvg = null;
      this.emit('coach', COACH[i + 1]);
    }
  }

  // Keeps an echo every so often, so there is always something to go back to.
  autoEcho() {
    const s = this.app.state;
    if (!s.training.autoEcho || s.mind.rounds % AUTO_ECHO_EVERY !== 0) return;
    const autos = s.echoes.filter((e) => e.source === 'auto');
    if (autos.length >= 3) {
      const old = autos[0];
      s.echoes.splice(s.echoes.indexOf(old), 1);
      s.training.partners = s.training.partners.filter((p) => p !== `echo:${old.id}`);
    } else if (s.echoes.length >= 8) return;
    this.app.saveEcho('auto');
    this.emit('echo', null);
  }

  // Fights the current mind against an echo on fresh seeds. Returns a tally.
  async testEcho(echo, bouts = 12) {
    const s = this.app.state;
    const base = this.sharedFor(s.mind.params.slice());
    const seeds = Array.from({ length: bouts }, (_, i) => 70001 + i * 13);
    // Borrow the training pool if it is running; otherwise use a short-lived one.
    const own = !this.workers.length;
    const pool = own ? this.makeWorkers() : this.workers;
    const W = pool.length;
    const jobs = seeds.map((seed, i) => this.run(pool[i % W], { ...base, rotation: [], eps: new Float32Array(0), curiosity: 0, duration: 20 }, [
      { pair: -3, sign: 0, hold: -1, seeds: [seed], partners: [`echo:${echo.id}`] },
    ]));
    const out = { wins: 0, losses: 0, draws: 0, stats: emptyStats() };
    let results;
    try { results = await Promise.all(jobs); } finally { if (own) for (const w of pool) w.terminate(); }
    for (const [r] of results) {
      const st = r.stats;
      addStats(out.stats, st);
      if (st.ko || (!st.died && st.dealt > st.taken + 4)) out.wins++;
      else if (st.died || st.taken > st.dealt + 4) out.losses++;
      else out.draws++;
    }
    return out;
  }

  async round(workers) {
    const s = this.app.state;
    const mind = s.mind;
    const settings = s.training.settings;
    const theta = mind.params;
    const n = theta.length;
    const base = this.sharedFor(theta.slice());
    const partners = this.partners();
    const { pairs, tasks, frozen } = planRound(this.rng, settings, partners, PROBE_SEEDS, base.rotation, base.places);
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
    const obeyDue = base.rotation.length && (mind.rounds % 12 === 0 || !this.lastObey);
    if (obeyDue) {
      const ot = planObedience(partners, base.rotation, OBEY_SEEDS, base.places);
      ot.forEach((t, i) => jobs.push(this.run(workers[i % W], { ...base, eps: new Float32Array(0), curiosity: settings.curiosity }, [t])));
    }

    const results = (await Promise.all(jobs)).flat();
    if (this.workers !== workers) return;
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
    this.boutsTried += pairs * 2 * settings.bouts;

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
    if (obey.length) this.lastObey = { round: mind.rounds, results: obey };
    this.lastSkills = skills;
    const stage = s.training.coachStage;
    this.advanceCoach(skills);
    if (s.training.coachStage !== stage) point.note = 'coach';
    else if (this.praiseChanged) point.note = 'praise';
    this.praiseChanged = false;
    this.autoEcho();
    this.app.gainXp(XP.round, 'train');

    this.app.save(true);
    this.emit('round', {
      round: mind.rounds, probe, skills, lesson, moved,
      experiments: experiments.map((r) => ({ pair: r.pair, sign: r.sign, fitness: r.fitness })),
      obey: obey.length ? this.lastObey : null,
    });
  }
}
