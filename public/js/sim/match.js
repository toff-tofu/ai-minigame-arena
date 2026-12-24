// A deathmatch between two trained vessels: one life each, a ring of darkness
// that closes in, and a time limit. Runs on the server for online fights and
// in the page for practice, where the first fighter can be player-controlled.

import { createWorld, step } from './sim.js';
import { fieldFor, fieldSafeSpot, shapeNorm } from './field.js';
import { packArcana, unpackArcana, packStatus, unpackStatus, isWeaponKind } from './arcana.js';
import { mindController } from './brain.js';
import { CombatExperience } from './combat-experience.js';
import { markPoint, headRules } from './rules.js';
import { FIGHT, ARENA_R, EDGE_R, DT, DECIDE_EVERY, MAX_CARDS, MAX_HP, WEAPONS, SPELLS, CLOAKS, cardTarget } from './constants.js';

export const STATES = ['free', 'attack', 'roll', 'cast', 'dash', 'hurt', 'dead'];
const STATE_CODE = Object.fromEntries(STATES.map((s, i) => [s, i]));
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

function emptySide() {
  return { dealt: 0, taken: 0, swings: 0, hits: 0, dodges: 0, casts: 0, spellHits: 0, burned: 0, cards: 0, kos: 0 };
}

export class Match {
  /** vessels: [{ name, look, loadout, params: Float32Array, rules, cards: [{name, sigil, target, rules}] }, ...] */
  // Each vessel may carry a `team` (0 or 1); without one, vessel i is team i.
  constructor({ vessels, seed = 1, playerAction = null, learn = [], arena = null }) {
    this.vessels = vessels;
    const teams = vessels.map((v, i) => (v.team ?? i));
    const teamIds = [...new Set(teams)];
    const count = {};
    // Two teams face each other across the ring; more than two (a free-for-all)
    // stand evenly around a circle, each facing the middle.
    const spawn = teams.map((t) => {
      const k = (count[t] = (count[t] || 0) + 1) - 1, n = teams.filter((x) => x === t).length;
      if (teamIds.length > 2) {
        const a = Math.PI + (teamIds.indexOf(t) / teamIds.length) * Math.PI * 2 + (k - (n - 1) / 2) * 0.35;
        return { x: Math.cos(a) * 230, y: Math.sin(a) * 230, aim: a + Math.PI, team: t };
      }
      // Bigger squads stand closer together so the line still fits the ring.
      const y = (k - (n - 1) / 2) * (n > 3 ? 95 : 130) + (t ? -30 : 30);
      return { x: t ? 220 : -220, y, aim: t ? Math.PI : 0, team: t };
    });
    this.teams = teams;
    this.teamIds = teamIds;
    this.arena = arena;
    // Nobody starts inside a pillar or past the edge of a shaped clearing.
    const field = fieldFor(arena);
    if (field) for (const sp of spawn) Object.assign(sp, fieldSafeSpot({ shape: field.shape, pillars: field.pillars }, sp.x, sp.y, 60));
    this.world = createWorld({
      fighters: vessels.map((v, i) => ({ name: v.name, look: v.look, loadout: v.loadout, hp: v.hp, ...spawn[i] })),
      seed,
      ring: { from: ARENA_R, to: FIGHT.ringTo, start: FIGHT.intro + FIGHT.ringStart, end: FIGHT.intro + FIGHT.ringEnd },
      hitstop: true,
      arena,
    });
    this.world.burnDps = FIGHT.burnDps;
    this.playerAction = playerAction;
    this.controllers = vessels.map((v, i) => i === 0 && playerAction ? null : mindController(v.params, headRules(v.rules, v.cards || [])));
    this.experience = learn.length ? new CombatExperience(vessels, learn, seed) : null;
    this.marks = vessels.map(() => null); // { target, spot, anchor } for the active card, per fighter
    this.phase = 'intro';
    this.freeze = 0;
    this.slow = 0;
    this.acc = 0;
    this.result = null;
    this.endedAt = 0;
    this.stats = vessels.map(() => emptySide());
    this.acts = vessels.map(() => ({}));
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

  // Call a strategy card. Cards that target a picked spot take (x, y).
  setCommand(side, card, x, y) {
    const w = this.world, f = w.fighters[side];
    const cards = this.vessels[side].cards || [];
    const max = Math.min(MAX_CARDS, cards.length);
    const c = Number.isInteger(card) && card >= 0 && card < max ? card : -1;
    const target = c >= 0 ? cardTarget(cards[c]) : 'none';
    let spot = null;
    if (target === 'spot' && Number.isFinite(x) && Number.isFinite(y)) {
      const d = shapeNorm(w.shape, x, y), lim = EDGE_R - 10;
      spot = d > lim ? { x: x / d * lim, y: y / d * lim } : { x, y };
    }
    const prev = this.marks[side];
    const same = f.cmd === c;
    const changed = !same || (spot && (!prev?.spot || spot.x !== prev.spot.x || spot.y !== prev.spot.y)) || target === 'here';
    f.cmd = c;
    this.marks[side] = target === 'none' ? null : {
      target,
      spot: spot || (same ? prev?.spot : null) || null,
      anchor: same && target !== 'here' && prev?.anchor ? prev.anchor : { x: f.x, y: f.y },
    };
    this.placeMark(side);
    if (changed) this.stats[side].cards += 1;
    return changed;
  }

  placeMark(side) {
    const m = this.marks[side];
    this.world.fighters[side].mark = m ? markPoint(this.world, side, m.target, m.spot, m.anchor) : null;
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
      for (let i = 0; i < w.fighters.length; i++) {
        this.placeMark(i);
        if (this.controllers[i]) this.acts[i] = w.fighters[i].st === 'dead' ? {} : this.controllers[i].think(w, i);
      }
    } else if (!live) {
      this.acts = this.acts.map(() => ({}));
    }
    if (live && this.playerAction && w.fighters[0].st !== 'dead') this.acts[0] = this.playerAction(w.fighters[0], w.time);
    if (live) this.experience?.beforeStep(w, this.acts, this.controllers, this.marks);
    const events = step(w, this.acts);
    if (live) this.experience?.afterStep(w, events);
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
        // Compare each team's share of its health left.
        // Teams already knocked out cannot win on time.
        const share = this.teamIds.map((t) => {
          const fs = w.fighters.filter((f) => f.team === t);
          return { t, s: fs.reduce((x, f) => x + Math.max(0, f.hp), 0) / Math.max(1, fs.reduce((x, f) => x + f.maxHp, 0)) };
        }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
        if (share.length > 1 && share[0].s - share[1].s < 0.003) {
          this.phase = 'sudden';
          this.experience?.endStretch();
          w.ring = { from: w.borderR, to: 0, start: w.time, end: w.time + FIGHT.suddenDur };
          out.push({ type: 'sudden' });
        } else {
          w.over = true;
          w.winner = share.length ? share[0].t : -1;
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
    this.experience?.endStretch();
    this.phase = 'end';
    this.endedAt = w.time;
    w.ring = null; // the ring stops where it is
    this.result = { winner: w.winner, reason, time: Math.round(this.fightTime), hp: w.fighters.map((f) => Math.round(f.hp)), teams: this.teams, stats: this.stats };
    out.push({ type: 'end', ...this.result });
  }

  tally(e) {
    const s = this.stats;
    switch (e.type) {
      case 'hit':
        if (e.by >= 0 && e.by !== e.to) { s[e.by].dealt += e.dmg; if (e.kind === 'melee' || (isWeaponKind(e.kind) && !e.tick)) s[e.by].hits += 1; }
        s[e.to].taken += e.dmg;
        if (e.kind === 'burn') s[e.to].burned += e.dmg;
        break;
      case 'swing': s[e.who].swings += 1; break;
      case 'dodge': s[e.who].dodges += 1; break;
      case 'cast': s[e.who].casts += 1; break;
      case 'spellHit': s[e.who].spellHits += 1; break;
      case 'ko': if (e.by >= 0 && e.by !== e.who) s[e.by].kos += 1; break;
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
      sh: w.shots.map((x) => [x.id, r1(x.x), r1(x.y), r2(x.ang), x.owner]),
      ar: packArcana(w),
      fs: w.fighters.map(packStatus),
    };
  }
}

// Build (or refresh) a renderable world-like view from a snapshot.
export function viewFromSnapshot(snap, vessels, view, arena = null) {
  if (!view) {
    const field = fieldFor(arena);
    view = {
      fighters: vessels.map((v, i) => ({
        side: i, team: v.team ?? i, name: v.name, look: v.look, loadout: v.loadout,
        weapon: WEAPONS[v.loadout.weapon], spell: SPELLS[v.loadout.spell], cloak: CLOAKS[v.loadout.cloak] || CLOAKS.none,
        maxHp: v.maxHp || MAX_HP, atk: { i: 0, phase: 0, t: 0 }, cast: { phase: 0, t: 0 }, rollDir: { x: 1, y: 0 },
        x: 0, y: 0, px: 0, py: 0,
      })),
      hazards: [], walls: [], shots: [], arcana: [], borderR: ARENA_R, time: 0, tick: 0,
      arena: field ? arena : null, shape: field?.shape || null, pillars: field?.pillars || [], fieldTraps: field?.traps || [],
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
  view.shots = (snap.sh || []).map(([id, x, y, ang, owner]) => ({ id, x, y, ang, owner }));
  view.walls = snap.wl.map(([id, x1, y1, x2, y2, t, life, owner, thick, len]) => ({ id, x1, y1, x2, y2, t, life, owner, thick, len }));
  view.arcana = unpackArcana(snap.ar);
  view.fighters.forEach((f, i) => unpackStatus(f, snap.fs?.[i]));
  return view;
}
