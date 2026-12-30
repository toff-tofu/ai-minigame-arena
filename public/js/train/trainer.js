// Runs training rounds on a pool of workers. Each round: pick experiments
// (small random changes to the mind and their mirror opposites), let workers
// play every experiment's bouts, rank them, and nudge the mind toward the
// better ones. The live mind's weights change in place.
//
// A better training score does not always win more fights, so the trainer also
// plays test fights: a few every so often while it trains, and more when it
// stops. The mind's strongest version is kept, and training that makes it
// clearly weaker is set aside.

import { played } from '../counts.js';
import { planRound, planObedience, shapeScores, esUpdate, lessonFor } from '../sim/es.js';
import { readSkills } from '../sim/episode.js';
import { makeRng } from '../sim/rng.js';
import { MAX_CARDS, ROUNDS_PER_XP, XP } from '../sim/constants.js';
import { headRules } from '../sim/rules.js';
import { archOf, decodeParams } from '../sim/brain.js';
import { compare, planTest, testFoes, winRate } from '../sim/proving.js';
import { goalsOf, useWeights, versionOf } from '../store.js';
import { drillDungeon } from '../sim/drills.js';

const PROBE_SEEDS = [101, 202, 303, 404, 505, 606];
const OBEY_SEEDS = [9001, 9002, 9003, 9004, 9005, 9006];
// Test fights while training: this many, after this many rounds.
const TEST_EVERY = 40;
const TEST_FIGHTS = 40;
// Test fights when training stops: batches of TEST_FIGHTS until the answer is clear.
const FINAL_MIN = 80, FINAL_MAX = 160;
const FINAL_SECONDS = 15; // slow machines and big teams stop at FINAL_MIN after this long
const MIN_ROUNDS = 5; // a shorter session is not worth testing yet
// How sure a comparison must be (in standard errors) to act on it.
const SURE = 1.6, VERY_SURE = 2.5;
const PACE_DELAY = { watch: 900, steady: 30, full: 0 };
const MAX_WORKERS = 12;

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
    this.session = null; // the training since the last test
    this.test = null; // the test fights running after training
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data) { for (const fn of this.listeners) fn(type, data); }

  run(worker, shared, tasks, versions) {
    const id = this.nextJob++;
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { worker, resolve, reject });
      worker.postMessage({ id, shared, tasks, versions });
    });
  }

  // Hands out work in small pieces, so no core sits idle while another still
  // has a pile. Each worker has its next piece waiting, except near the end.
  // Resolves to every piece's answer, in order.
  async share(workers, pieces) {
    const answers = new Array(pieces.length);
    let next = 0;
    const take = async (worker, spare) => {
      while (next < pieces.length - spare) {
        const i = next++;
        answers[i] = await this.run(worker, ...pieces[i]);
      }
    };
    await Promise.all([...workers.map((w) => take(w, 0)), ...workers.map((w) => take(w, workers.length))]);
    return answers;
  }

  endWorkers(workers, reason) {
    for (const worker of workers) worker.terminate();
    for (const [id, job] of this.jobs) {
      if (!workers.includes(job.worker)) continue;
      this.jobs.delete(id);
      job.reject(new Error(reason));
    }
  }

  // Spins up the training worker pool.
  makeWorkers(limit = MAX_WORKERS) {
    const n = Math.max(1, Math.min(limit, (navigator.hardwareConcurrency || 4) - 1));
    return Array.from({ length: n }, () => {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        const job = this.jobs.get(e.data.id);
        if (!job) return;
        this.jobs.delete(e.data.id);
        if (e.data.error) job.reject(new Error(e.data.error));
        else job.resolve(e.data);
      };
      return worker;
    });
  }

  start() {
    if (this.running) return;
    played('train');
    this.cancelTest();
    this.beginSession();
    this.workers = this.makeWorkers();
    this.running = true;
    this.emit('state', true);
    this.loop(this.workers);
  }

  // Stopping tests what the session taught, unless training is about to go on
  // or the mind is about to be replaced.
  stop({ test = true } = {}) {
    if (!this.running) return;
    this.running = false;
    this.endWorkers(this.workers, 'Training stopped');
    this.workers = [];
    this.rate = 0;
    this.emit('state', false);
    if (test) void this.testSession();
  }

  // ---------------------------------------------------------------- sessions

  // Picks the version this training has to beat.
  beginSession() {
    const slot = this.app.character, { mind } = slot, goals = goalsOf(slot);
    if (this.session?.mind === mind && !mind.edited) return;
    const newGoals = !!mind.goals && mind.goals !== goals;
    const start = versionOf(mind, 'best');
    // The best version so far stays the one to beat until something beats it.
    // A mind the player has just changed by hand, or given new goals, is its
    // own starting point.
    if (mind.spare?.role !== 'best' || mind.edited || newGoals) mind.spare = start;
    this.session = {
      slot, mind, goals, start, cards: slot.cards.slice(),
      // New goals can cost some wins on purpose, and a fresh mind has nothing
      // to go back to. The player decides then.
      guard: !newGoals && (mind.rounds > 0 || mind.combat > 0 || mind.edited),
      nextTest: mind.rounds + TEST_EVERY,
    };
    mind.goals = goals;
    mind.edited = false;
  }

  // Goals can change while training runs.
  followGoals() {
    const S = this.session, goals = goalsOf(S.slot);
    if (goals === S.goals && !S.mind.edited) return;
    const { cards } = S.slot;
    if (S.mind.edited || cards.length !== S.cards.length || cards.some((c, i) => c !== S.cards[i])) {
      this.session = null;
      this.beginSession();
    } else {
      S.goals = S.mind.goals = goals;
      S.guard = false;
    }
  }

  async houseFoes() {
    try {
      this.house ||= Promise.all((await (await fetch('rivals/index.json')).json()).map(async (r) => {
        const foe = await (await fetch(`rivals/${r.file}`)).json();
        return [`rival:house${r.id}`, { ...foe, params: decodeParams(foe.params), rules: headRules(null, foe.cards) }];
      }));
      return Object.fromEntries(await this.house);
    } catch (err) {
      this.house = null;
      console.warn('No house rivals to test against', err);
      return {};
    }
  }

  // Everything test fights need. Read once, so a test keeps to one set of foes.
  async testSetup(slot) {
    const shared = this.sharedFor(null, slot);
    const house = await this.houseFoes();
    const known = Object.keys(house);
    const foes = testFoes(this.partners(slot), known.length ? known : ['brawler', 'hexer', 'volley']);
    shared.rivals = Object.fromEntries(Object.entries({ ...shared.rivals, ...house }).filter(([id]) => foes.includes(id)));
    const cards = shared.cardsOnly ? shared.rotation : [-1, ...shared.rotation];
    return { shared, foes, cards };
  }

  // Every version plays the same n fights. Resolves to one list of results per version.
  async playTests({ shared, foes, cards }, versions, n, workers) {
    const fights = planTest(this.rng, foes, cards, n);
    const per = Math.max(1, Math.floor(n / (workers.length * 4))), pieces = [];
    for (let i = 0; i < n; i += per) pieces.push([shared, fights.slice(i, i + per), versions]);
    const parts = await this.share(workers, pieces);
    return versions.map((_, v) => parts.flatMap((part) => part.results[v]));
  }

  // A quick check between rounds: keep a stronger version, drop a weaker one.
  async checkSession(pool) {
    const S = this.session, { mind } = S;
    if (mind.rounds < S.nextTest) return;
    const setup = await this.testSetup(S.slot);
    if (this.workers !== pool) return;
    const [now, best] = await this.playTests(setup, [mind.params.slice(), mind.spare.params], TEST_FIGHTS, this.activeWorkers(pool));
    if (this.workers !== pool || S !== this.session || S.slot.mind !== mind || mind.edited || goalsOf(S.slot) !== S.goals) return;
    S.nextTest = mind.rounds + TEST_EVERY;
    const { z } = compare(now, best);
    if (z > SURE) {
      mind.spare = versionOf(mind, 'best');
      S.guard = true;
    } else if (z < -VERY_SURE && S.guard) {
      useWeights(mind, mind.spare.params);
      const last = S.slot.history.at(-1);
      if (last) last.note = 'back';
      S.returns = (S.returns || 0) + 1;
      this.emit('back', { slot: S.slot, returns: S.returns });
    }
  }

  cancelTest() {
    const T = this.test;
    if (!T) return;
    this.test = null;
    this.endWorkers(T.workers, 'Test stopped');
    this.emit('test', null);
  }

  // Tests a mind that changed since its last test, such as after real fights.
  testNow() {
    const slot = this.app.character, { mind } = slot;
    if (this.running || this.test || !mind.spare) return;
    this.session = this.session?.mind === mind ? this.session
      : { slot, mind, goals: goalsOf(slot), start: mind.spare, cards: slot.cards.slice(), guard: (mind.goals || goalsOf(slot)) === goalsOf(slot) };
    void this.testSession(true);
  }

  async testSession(short = false) {
    const S = this.session;
    if (!S || !S.mind.spare || (!short && S.mind.rounds - S.start.rounds < MIN_ROUNDS)) return;
    this.cancelTest();
    const { slot, mind } = S;
    const T = this.test = { slot, workers: [], done: 0, total: FINAL_MAX };
    const rounds = mind.rounds, combat = mind.combat;
    // A change to the mind, its goals or its cards while the fights run makes them useless.
    const stale = () => this.test !== T || slot.mind !== mind || mind.rounds !== rounds || mind.combat !== combat
      || mind.edited || goalsOf(slot) !== S.goals || !this.app.state.slots.includes(slot);
    try {
      this.emit('test', T);
      const setup = await this.testSetup(slot);
      if (stale()) return;
      T.workers = this.activeWorkers(this.makeWorkers(slot.training.pace === 'full' ? MAX_WORKERS : 2), slot);
      // The mind now, its best version, and the mind at the start of the session.
      const live = mind.params.slice(), best = mind.spare;
      const old = best.params === S.start.params ? [best] : [best, S.start];
      const versions = [live, ...old.map((v) => v.params)];
      const results = versions.map(() => []);
      const began = performance.now();
      while (T.done < FINAL_MAX) {
        const batch = await this.playTests(setup, versions, TEST_FIGHTS, T.workers);
        if (stale()) return;
        batch.forEach((r, i) => results[i].push(...r));
        T.done += TEST_FIGHTS;
        this.emit('test', T);
        if (T.done >= FINAL_MIN && (performance.now() - began > FINAL_SECONDS * 1000
          || Math.abs(compare(results[0], results[1]).z) > VERY_SURE)) break;
      }
      this.settle(S, live, old, results);
    } catch (err) {
      if (this.test === T) console.error(err);
    } finally {
      if (this.test === T) this.cancelTest();
      else this.endWorkers(T.workers, 'Test stopped');
    }
  }

  // Picks the version to keep in play and writes the report the player reads.
  settle(S, live, old, results) {
    const { slot, mind } = S;
    const [now, ...before] = results;
    const start = before.at(-1);
    // The strongest older version, if there is one that clearly beats the mind now.
    let pick = -1, top = SURE;
    before.forEach((r, i) => { const { z } = compare(r, now); if (z > top) { top = z; pick = i; } });
    const report = { rounds: mind.rounds, combat: mind.combat, fights: now.length, before: winRate(start), now: winRate(now) };
    if (pick < 0) {
      const gain = compare(now, start).z;
      report.verdict = gain > SURE ? 'better' : 'same';
      // Proven stronger than its best: that becomes the mind before this session.
      if (compare(now, before[0]).z > SURE) mind.spare = { ...S.start, role: 'before' };
    } else if (S.guard) {
      report.verdict = 'back';
      report.kept = winRate(before[pick]);
      report.from = old[pick].rounds;
      // Only the end of the session hurt: the version it goes back to still beats the start.
      report.helped = compare(before[pick], start).z > SURE;
      mind.spare = { params: live, rounds: mind.rounds, combat: mind.combat, role: 'newer' };
      useWeights(mind, old[pick].params);
    } else {
      report.verdict = 'worse';
      report.kept = winRate(before[pick]);
      mind.spare = { ...old[pick], role: 'best' };
    }
    mind.report = report;
    this.session = null;
    this.test = null;
    this.app.mindChanged(slot);
    this.emit('report', { slot, report });
  }

  async loop(workers) {
    let lastT = performance.now(), count = 0;
    while (this.workers === workers) {
      try {
        this.followGoals();
        await this.round(workers);
        if (this.workers === workers) await this.checkSession(workers);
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
  sharedFor(theta, s = this.app.character) {
    const profiles = [s.praise];
    for (let i = 0; i < MAX_CARDS; i++) profiles.push(s.cards[i]?.praise || s.praise);
    return {
      theta,
      spec: { name: s.vessel.name, look: s.vessel.look, loadout: s.vessel.loadout },
      profiles,
      rotation: this.cardRotation(s),
      cardsOnly: s.training.selectedCards.length > 0,
      places: s.cards.map((c) => (c.target && c.target !== 'none' ? c.target : null)),
      rules: headRules(s.rules, s.cards),
      duration: s.training.settings.duration,
      ring: s.training.settings.ring,
      team: s.training.settings.team || 1,
      arena: this.app.unlocked('arena', s.training.arena) ? s.training.arena : 'grove',
      rivals: this.rivals(s),
      dungeon: drillDungeon(s.training.arena),
    };
  }

  // Saved foes this vessel spars with, keyed by their partner id.
  rivals(s = this.app.character) {
    const out = {};
    for (const r of this.app.state.sparring) out[`rival:${r.id}`] = r;
    // Your other vessel slots spar as they are right now.
    for (const slot of this.app.state.slots) {
      if (slot === s) continue;
      out[ownPartnerId(slot)] = {
        name: slot.vessel.name, look: slot.vessel.look, loadout: slot.vessel.loadout,
        params: slot.mind.params, rules: headRules(slot.rules, slot.cards), rounds: slot.mind.rounds,
      };
    }
    return out;
  }

  partners(s = this.app.character) {
    const known = new Set(Object.keys(this.rivals(s)));
    const list = s.training.partners.filter((p) => !p.startsWith('rival:') || known.has(p));
    return list.length ? list : ['straw'];
  }

  cardRotation(s = this.app.character) {
    if (s.training.selectedCards.length) return s.training.selectedCards;
    return [...s.cards.keys()];
  }

  // How many of the pool's workers a round uses. Idle workers cost nothing, so
  // the pace decides how much of the machine training takes.
  activeWorkers(pool, s = this.app.character) {
    const { pace } = s.training;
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
    base.curiosity = settings.curiosity;
    // Workers only need the saved minds this round can meet.
    base.rivals = Object.fromEntries(Object.entries(base.rivals).filter(([id]) => partners.includes(id)));
    const pieces = [[base, tasks.filter((t) => t.pair === -1)]];

    // Every so often, test how well each practiced card is obeyed.
    const obeyDue = base.rotation.some((i) => i >= 0) && (mind.rounds % 12 === 0 || !s.lastObey);
    if (obeyDue) {
      const ot = planObedience(partners, base.rotation, OBEY_SEEDS, base.places);
      for (const t of ot) pieces.push([base, [t]]);
    }
    // One piece per experiment pair. The worker makes up the pair's random
    // changes from a seed and sends them back with the scores.
    const firstPair = pieces.length;
    for (let k = 0; k < pairs; k++) {
      pieces.push([{ ...base, pairBase: k, noiseSeed: this.rng.seed() }, tasks.filter((t) => t.pair === k)]);
    }

    const answers = await this.share(workers, pieces);
    // A new mind (another shape) replaced this one while the round ran.
    if (this.workers !== pool || selectedCards !== s.training.selectedCards || s.mind !== mind) return;
    const results = answers.flatMap((a) => a.results);
    const eps = new Float32Array(n * pairs);
    for (let k = 0; k < pairs; k++) eps.set(answers[firstPair + k].noise, k * n);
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
    if (mind.rounds % ROUNDS_PER_XP === 0) this.app.gainXp(XP.round, 'train');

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
