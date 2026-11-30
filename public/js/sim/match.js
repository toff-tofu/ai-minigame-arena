// A deathmatch between two trained vessels: one life each, a ring of darkness
// that closes in, and a time limit. Runs on the server for online fights and
// in the page for practice. Players steer only through strategy cards.

import { createWorld, step } from './sim.js';
import { mindController } from './brain.js';
import { FIGHT, ARENA_R, EDGE_R, DT, DECIDE_EVERY, MAX_CARDS, WEAPONS, SPELLS, CLOAKS } from './constants.js';

export const STATES = ['free', 'attack', 'roll', 'cast', 'dash', 'hurt', 'dead'];
const STATE_CODE = Object.fromEntries(STATES.map((s, i) => [s, i]));
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

function emptySide() {
  return { dealt: 0, taken: 0, swings: 0, hits: 0, dodges: 0, casts: 0, spellHits: 0, burned: 0, cards: 0 };
}

export class Match {
  /** vessels: [{ name, look, loadout, params: Float32Array, cards: [{name, sigil}] }, ...] */
  constructor({ vessels, seed = 1 }) {
    this.vessels = vessels;
    const spawn = [
      { x: -210, y: 30, aim: 0 },
      { x: 210, y: -30, aim: Math.PI },
    ];
    this.world = createWorld({
      fighters: vessels.map((v, i) => ({ name: v.name, look: v.look, loadout: v.loadout, ...spawn[i] })),
      seed,
      ring: { from: ARENA_R, to: FIGHT.ringTo, start: FIGHT.intro + FIGHT.ringStart, end: FIGHT.intro + FIGHT.ringEnd },
      hitstop: true,
    });
    this.world.burnDps = FIGHT.burnDps;
    this.controllers = vessels.map((v) => mindController(v.params));
    this.phase = 'intro';
    this.freeze = 0;
    this.slow = 0;
    this.acc = 0;
    this.result = null;
    this.endedAt = 0;
    this.stats = [emptySide(), emptySide()];
    this.acts = [{}, {}];
  }

  get fightTime() {
    const t = this.phase === 'end' ? this.endedAt : this.world.time;
    return Math.max(0, t - FIGHT.intro);
  }

  get timeLeft() {
    if (this.phase === 'intro') return FIGHT.limit;
    if (this.phase === 'sudden') return 0;
    return Math.max(0, FIGHT.limit - this.fightTime);
  }

  // Call a strategy card. Cards that need a place take the spot (x, y).
  setCommand(side, card, x, y) {
    const f = this.world.fighters[side];
    const cards = this.vessels[side].cards || [];
    const max = Math.min(MAX_CARDS, cards.length);
    const c = Number.isInteger(card) && card >= 0 && card < max ? card : -1;
    let mark = null;
    if (c >= 0 && cards[c]?.place && Number.isFinite(x) && Number.isFinite(y)) {
      const d = Math.hypot(x, y), lim = EDGE_R - 10;
      mark = d > lim ? { x: x / d * lim, y: y / d * lim } : { x, y };
    }
    const changed = f.cmd !== c || (mark && (!f.mark || mark.x !== f.mark.x || mark.y !== f.mark.y));
    f.cmd = c;
    f.mark = c >= 0 && cards[c]?.place ? (mark || f.mark) : null;
    if (changed) this.stats[side].cards += 1;
    return changed;
  }

  // Advance by real elapsed seconds. Honors hitstop and the knock-out slow motion.
  update(dtReal, out = []) {
    if (this.freeze > 0) {
      this.freeze -= dtReal;
      return out;
    }
    const scale = this.slow > 0 ? 0.3 : 1;
    if (this.slow > 0) this.slow -= dtReal;
    this.acc += Math.min(dtReal, 0.1) * scale;
    while (this.acc >= DT) {
      this.acc -= DT;
      this.tick(out);
      if (this.freeze > 0) { this.acc = 0; break; }
    }
    return out;
  }

  tick(out) {
    const w = this.world;
    const live = this.phase === 'fight' || this.phase === 'sudden';
    if (live && w.tick % DECIDE_EVERY === 0) {
      this.acts[0] = this.controllers[0].think(w, 0);
      this.acts[1] = this.controllers[1].think(w, 1);
    } else if (!live) {
      this.acts[0] = this.acts[1] = {};
    }
    const events = step(w, this.acts);
    for (const e of events) {
      this.tally(e);
      out.push(e);
    }
    if (w.stop > 0) this.freeze = w.stop;

    if (this.phase === 'intro' && w.time >= FIGHT.intro) {
      this.phase = 'fight';
      out.push({ type: 'begin' });
    }
    if (this.phase === 'fight' && !w.over) {
      if (Math.abs(w.time - (FIGHT.intro + FIGHT.ringStart)) < DT / 2) out.push({ type: 'ringMoves' });
      if (this.fightTime >= FIGHT.limit) {
        const [a, b] = w.fighters;
        if (Math.abs(a.hp - b.hp) < 0.5) {
          this.phase = 'sudden';
          w.ring = { from: w.borderR, to: 0, start: w.time, end: w.time + FIGHT.suddenDur };
          out.push({ type: 'sudden' });
        } else {
          w.over = true;
          w.winner = a.hp > b.hp ? 0 : 1;
          this.finish('time', out);
        }
      }
    }
    if (w.over && !this.result) {
      const ko = events.some((e) => e.type === 'ko');
      this.finish(ko ? 'ko' : 'time', out);
      if (ko) this.slow = 1.1;
    }
  }

  finish(reason, out) {
    const w = this.world;
    this.phase = 'end';
    this.endedAt = w.time;
    w.ring = null; // the ring stops where it is
    this.result = { winner: w.winner, reason, time: Math.round(this.fightTime), hp: w.fighters.map((f) => Math.round(f.hp)), stats: this.stats };
    out.push({ type: 'end', ...this.result });
  }

  tally(e) {
    const s = this.stats;
    switch (e.type) {
      case 'hit':
        if (e.by >= 0 && e.by !== e.to) { s[e.by].dealt += e.dmg; if (e.kind === 'melee') s[e.by].hits += 1; }
        s[e.to].taken += e.dmg;
        if (e.kind === 'burn') s[e.to].burned += e.dmg;
        break;
      case 'swing': s[e.who].swings += 1; break;
      case 'dodge': s[e.who].dodges += 1; break;
      case 'cast': s[e.who].casts += 1; break;
      case 'spellHit': s[e.who].spellHits += 1; break;
    }
  }

  // Compact state for the network. The client rebuilds a renderable view from it.
  snapshot() {
    const w = this.world;
    return {
      k: w.tick,
      ph: this.phase,
      tl: r1(this.timeLeft),
      br: r1(w.borderR),
      f: w.fighters.map((f) => [
        r1(f.x), r1(f.y), r2(f.aim), r1(f.hp), STATE_CODE[f.st], r2(f.stT), f.atk.i, f.atk.phase, r2(f.atk.t),
        f.cast.phase, r1(f.spirit), f.cmd, r2(Math.max(0, f.flash)), f.iframes > 0 ? 1 : 0,
        r1(f.vx + f.kx), r1(f.vy + f.ky), r2(f.rollDir.x), r2(f.rollDir.y), r2(f.moveX), r2(f.moveY), r2(f.cast.t),
        f.mark ? [r1(f.mark.x), r1(f.mark.y)] : 0,
      ]),
      h: w.hazards.map((h) => [r1(h.x), r1(h.y), h.r, r2(h.t), h.delay, h.owner]),
      wl: w.walls.map((x) => [x.id, r1(x.x1), r1(x.y1), r1(x.x2), r1(x.y2), r2(x.t), x.life, x.owner, x.thick, x.len]),
    };
  }
}

// Build (or refresh) a renderable world-like view from a snapshot.
export function viewFromSnapshot(snap, vessels, view) {
  if (!view) {
    view = {
      fighters: vessels.map((v, i) => ({
        side: i, name: v.name, look: v.look, loadout: v.loadout,
        weapon: WEAPONS[v.loadout.weapon], spell: SPELLS[v.loadout.spell], cloak: CLOAKS[v.loadout.cloak] || CLOAKS.none,
        maxHp: 100, atk: { i: 0, phase: 0, t: 0 }, cast: { phase: 0, t: 0 }, rollDir: { x: 1, y: 0 },
        x: 0, y: 0, px: 0, py: 0,
      })),
      hazards: [], walls: [], borderR: ARENA_R, time: 0, tick: 0,
    };
  }
  view.tick = snap.k;
  view.time = snap.k * DT;
  view.phase = snap.ph;
  view.timeLeft = snap.tl;
  view.borderR = snap.br;
  snap.f.forEach((a, i) => {
    const f = view.fighters[i];
    f.px = f.x; f.py = f.y;
    [f.x, f.y, f.aim, f.hp] = a;
    f.st = STATES[a[4]];
    f.stT = a[5];
    f.atk.i = a[6]; f.atk.phase = a[7]; f.atk.t = a[8];
    f.cast.phase = a[9]; f.spirit = a[10]; f.cmd = a[11]; f.flash = a[12]; f.iframes = a[13];
    f.vx = a[14]; f.vy = a[15]; f.kx = 0; f.ky = 0;
    f.rollDir.x = a[16]; f.rollDir.y = a[17]; f.moveX = a[18]; f.moveY = a[19]; f.cast.t = a[20];
    f.mark = a[21] ? { x: a[21][0], y: a[21][1] } : null;
  });
  view.hazards = snap.h.map(([x, y, r, t, delay, owner]) => ({ type: 'bloom', x, y, r, t, delay, owner }));
  view.walls = snap.wl.map(([id, x1, y1, x2, y2, t, life, owner, thick, len]) => ({ id, x1, y1, x2, y2, t, life, owner, thick, len }));
  return view;
}
