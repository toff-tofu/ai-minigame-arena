// Autoplay: picks which strategy card to call by imagining the next few
// seconds. From the current moment it rebuilds the fight, lets every vessel's
// own mind play it out once per candidate card, and keeps the card whose
// future leaves its side best off. Runs in the page (your autoplay) and on the
// server (house rivals standing in for players). It only reads state, so it
// works from a live world or from the snapshot an online client sees.

import { createWorld, step } from './sim.js';
import { STATUS_KEYS } from './arcana.js';
import { mindController } from './brain.js';
import { markPoint, headRules } from './rules.js';
import { DT, DECIDE_EVERY, MAX_CARDS, EDGE_R, cardTarget } from './constants.js';

const COPY = ['x', 'y', 'px', 'py', 'aim', 'hp', 'st', 'stT', 'spirit', 'cmd', 'iframes', 'vx', 'vy', 'kx', 'ky',
  'rollCd', 'spellCd', 'stun', 'flash', 'burnT', 'calmT', 'dashHit', 'moveX', 'moveY'];

// Controllers are rebuilt per plan; the network weights are cached per vessel.
const brains = new WeakMap();
function controllerFor(v) {
  let c = brains.get(v);
  if (!c) { c = { params: v.params, rules: headRules(v.rules, v.cards || []) }; brains.set(v, c); }
  return mindController(c.params, c.rules);
}

// A fresh, steppable world that matches `src` (a world or a client's view).
function rebuild(src, vessels, ring, seed) {
  const w = createWorld({
    fighters: src.fighters.map((f, i) => ({ name: f.name, look: f.look, loadout: vessels[i].loadout, team: f.team, hp: f.maxHp, x: f.x, y: f.y, aim: f.aim })),
    seed, ring, hitstop: false, arena: src.arena || null,
  });
  w.fighters.forEach((f, i) => {
    const s = src.fighters[i];
    for (const k of COPY) if (s[k] !== undefined) f[k] = s[k];
    if (s.atk) f.atk = { ...f.atk, ...s.atk };
    if (s.cast) f.cast = { ...f.cast, ...s.cast };
    if (s.rollDir) f.rollDir = { ...s.rollDir };
    f.mark = s.mark ? { x: s.mark.x, y: s.mark.y } : null;
    for (const k of STATUS_KEYS) if (s[k] !== undefined) f[k] = k === 'tether' && s.tether ? { ...s.tether } : s[k];
  });
  w.time = src.time || 0;
  w.tick = src.tick || 0;
  w.borderR = src.borderR;
  w.burnDps = src.burnDps || w.burnDps;
  w.hazards = (src.hazards || []).map((h) => ({ ...h, team: w.fighters[h.owner]?.team }));
  w.walls = (src.walls || []).map((x) => ({ ...x }));
  w.shots = (src.shots || []).map((x) => ({ t: 0, ...x, team: w.fighters[x.owner]?.team }));
  w.nextShot = src.nextShot || 1000;
  w.arcana = (src.arcana || []).map((x) => ({ ...x, cd: Array.isArray(x.cd) ? [...x.cd] : x.cd, hitOut: [...(x.hitOut || [])], hitBack: [...(x.hitBack || [])], team: w.fighters[x.owner]?.team }));
  w.nextArc = src.nextArc || 5000;
  return w;
}

// How good a future is for `team`: health share kept, minus the foes', with
// knockouts weighing extra. Range is roughly -2..2.
function value(w, team) {
  let mine = 0, mineMax = 0, theirs = 0, theirsMax = 0, downs = 0;
  for (const f of w.fighters) {
    if (f.team === team) { mine += Math.max(0, f.hp); mineMax += f.maxHp; if (f.st === 'dead') downs -= 1; }
    else { theirs += Math.max(0, f.hp); theirsMax += f.maxHp; if (f.st === 'dead') downs += 1; }
  }
  return mine / Math.max(1, mineMax) - theirs / Math.max(1, theirsMax) + downs * 0.5;
}

// Spots worth trying for a card that needs a chosen place.
function spotsFor(w, me) {
  const out = [{ x: 0, y: 0 }];
  const foes = w.fighters.filter((f) => f.team !== me.team && f.st !== 'dead');
  if (foes.length) {
    const fx = foes.reduce((a, f) => a + f.x, 0) / foes.length, fy = foes.reduce((a, f) => a + f.y, 0) / foes.length;
    const dx = me.x - fx, dy = me.y - fy, d = Math.hypot(dx, dy) || 1;
    // Step away from the foes, kept inside the ring.
    const r = Math.min(EDGE_R - 40, w.borderR * 0.8);
    let x = me.x + (dx / d) * 160, y = me.y + (dy / d) * 160;
    const k = Math.hypot(x, y) > r ? r / Math.hypot(x, y) : 1;
    out.push({ x: x * k, y: y * k });
  }
  return out;
}

/**
 * Picks a card for `side`.
 * src: a world (or client view) to plan from; vessels: the match's vessels
 * (each with params, loadout, cards, rules); ring: the ring schedule, if any.
 * Returns { card, x, y, scores } where card -1 means Usual.
 */
export function planCard(options) {
  const steps = planSteps(options);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

// The same plan in short steps, so a server can pause between them.
// `every`: ticks between an imagined mind's choices. More is cheaper and rougher.
function* planSteps({ src: now, vessels, side, ring = null, horizon = 2.4, seeds = 2, practicedOnly = false, every = DECIDE_EVERY }) {
  // The fight may move on between steps, so every card is judged from one moment.
  const src = rebuild(now, vessels, ring, 1);
  const me = src.fighters[side];
  const cards = (vessels[side].cards || []).slice(0, MAX_CARDS);
  const candidates = [{ card: -1 }];
  cards.forEach((c, i) => {
    if (practicedOnly && c.practice === false) return;
    const t = cardTarget(c);
    if (t === 'spot') for (const p of spotsFor(src, me)) candidates.push({ card: i, x: p.x, y: p.y, target: t });
    else candidates.push({ card: i, target: t });
  });
  const ticks = Math.round(horizon / DT);
  const scores = [];
  for (const cand of candidates) {
    let total = 0;
    for (let s = 0; s < seeds; s++) {
      const w = rebuild(src, vessels, ring, 7919 * (s + 1) + (src.tick || 0));
      const f = w.fighters[side];
      f.cmd = cand.card;
      const mark = cand.target && cand.target !== 'none'
        ? { target: cand.target, spot: cand.x !== undefined ? { x: cand.x, y: cand.y } : null, anchor: { x: f.x, y: f.y } }
        : null;
      const minds = vessels.map((v) => controllerFor(v));
      const acts = vessels.map(() => ({}));
      for (let k = 0; k < ticks && !w.over; k++) {
        if (w.tick % every === 0) {
          yield;
          f.mark = mark ? markPoint(w, side, mark.target, mark.spot, mark.anchor) : null;
          for (let i = 0; i < w.fighters.length; i++) acts[i] = w.fighters[i].st === 'dead' ? {} : minds[i].think(w, i);
        }
        step(w, acts);
      }
      total += value(w, me.team);
    }
    scores.push(total / seeds);
  }
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
  const pick = candidates[best];
  return { card: pick.card, x: pick.x, y: pick.y, score: scores[best], scores: candidates.map((c, i) => ({ card: c.card, score: scores[i] })) };
}

// Calls cards for one side on a schedule, with a little stickiness so it does
// not flip between two cards that are nearly as good.
export class Autopilot {
  constructor({ every = 1.4, margin = 0.025 } = {}) {
    this.every = every;
    this.margin = margin;
    this.t = 0.3;
    this.last = null;
  }

  // True when it is time to think again.
  due(dt) {
    this.t -= dt;
    if (this.t > 0) return false;
    this.t = this.every;
    return true;
  }

  // Returns a decision when it is time to (maybe) change card, else null.
  tick(dt, args) {
    return this.due(dt) ? this.choose(planCard(args), args) : null;
  }

  choose(plan, args) {
    const cur = args.src.fighters[args.side].cmd;
    const curScore = Math.max(...plan.scores.filter((s) => s.card === cur).map((s) => s.score), -Infinity);
    if (plan.card === cur) return null;
    if (plan.card !== cur && plan.score - curScore < this.margin) return null;
    this.last = plan;
    return plan;
  }
}

// Lets many bots think on one thread without holding up live fights. They take
// turns, and each run() spends only about `budget` milliseconds. Each bot's
// imagined futures are also fewer and rougher than in the page.
export class PlanQueue {
  constructor({ budget = 1 } = {}) {
    this.budget = budget;
    this.jobs = [];
    this.thinking = new Set();
  }

  // wanted(): whether the choice still matters. decide(d): called with a new card.
  add(pilot, args, wanted, decide) {
    if (this.thinking.has(pilot)) return;
    this.thinking.add(pilot);
    this.jobs.push({ pilot, args, wanted, decide, steps: null });
  }

  run() {
    const until = performance.now() + this.budget;
    while (this.jobs.length) {
      const job = this.jobs[0];
      let plan = null;
      if (job.wanted()) {
        job.steps ||= planSteps({ ...job.args, seeds: 1, every: DECIDE_EVERY * 2 });
        const step = job.steps.next();
        if (step.done) plan = step.value;
      }
      if (plan || !job.wanted()) {
        this.jobs.shift();
        this.thinking.delete(job.pilot);
        const d = plan && job.pilot.choose(plan, job.args);
        if (d) job.decide(d);
      }
      if (performance.now() >= until) return;
    }
  }
}
