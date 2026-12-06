import { createWorld, makeFighter, rad, step, angleDiff, swingReaches, wallCut, closestOnSegment } from './sim.js';
import { DT, MAX_HP, spellKind } from './constants.js';
import { dungeonCardPick, packDungeonWorld } from './dungeon.js';
import { applyRules, headRules } from './rules.js';
import { applyCombatLessons } from './combat-experience.js';
import { mindController } from './brain.js';
import { initDungeonWorld, spawnMonster, dropHeart } from './monsters.js';
import { makeRng } from './rng.js';
import { isWeaponKind } from './arcana.js';
import { QUEST_HALF, QUEST_RADIUS, QUEST_SEED, QUEST_SQUAD_LIMIT, QUEST_START_CAMP, Tidelands, questCamp, questCampAt, questCampById, questCampUnlocks, questMarch, questMoveInput, questRegion } from './quest-data.js';

const CELL = 256;
const BIN_STRIDE = 128;
const WAKE_RANGE = 920;
const SLEEP_RANGE = 1480;
const VIEW_RANGE = 1530;
const RESPAWN_TICKS = 210;
const UNAVAILABLE = { x: 0, y: 0 };
const limit = (n, a, b) => Math.min(b, Math.max(a, n));
const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const round = (v) => Math.round(v * 10) / 10;
const binKey = (ix, iy) => ix + BIN_STRIDE * iy;

// Existing combat effects use numeric actor references. Keep those valid while
// iterating only over bodies that are active in the open world.
class FieldActors {
  #actors = new Map();

  [Symbol.iterator]() { return this.#actors.values(); }
  push(f) { this[f.side] = f; this.#actors.set(f.side, f); }
  delete(id) { delete this[id]; this.#actors.delete(id); }
  filter(fn) { return [...this].filter(fn); }
  some(fn) { for (const f of this) if (fn(f)) return true; return false; }
  find(fn) { for (const f of this) if (fn(f)) return f; return undefined; }
  get size() { return this.#actors.size; }
}

class FieldIndex {
  bins = new Map();

  rebuild(actors) {
    this.bins.clear();
    for (const f of actors) {
      const key = binKey(Math.floor(f.x / CELL), Math.floor(f.y / CELL));
      const bin = this.bins.get(key);
      if (bin) bin.push(f);
      else this.bins.set(key, [f]);
    }
  }

  near(x, y, r) {
    const result = [], rr = r * r;
    const left = Math.floor((x - r) / CELL), right = Math.floor((x + r) / CELL);
    const top = Math.floor((y - r) / CELL), bottom = Math.floor((y + r) / CELL);
    for (let iy = top; iy <= bottom; iy++) for (let ix = left; ix <= right; ix++) {
      const bin = this.bins.get(binKey(ix, iy));
      if (!bin) continue;
      for (const f of bin) if ((f.x - x) ** 2 + (f.y - y) ** 2 <= rr) result.push(f);
    }
    return result;
  }
}

function formation(map, squad, rank, f = null) {
  if (squad.members.length < 2) return squad.center;
  const angle = rank * Math.PI * 2 / squad.members.length - Math.PI / 2;
  const dist = squad.members.length === 2 ? 52 : 64;
  const pos = { x: squad.center.x + Math.cos(angle) * dist, y: squad.center.y + Math.sin(angle) * dist };
  return map.blocked(pos.x, pos.y, f ? rad(f) : 23) ? squad.center : pos;
}

function chase(map, f, target, trail = [], speed = 1) {
  const r = rad(f) + 2;
  const visible = (p) => map.cut(f.x, f.y, p.x, p.y, r) >= 1;
  let to = target;
  const x = target.x - f.x, y = target.y - f.y;
  if (!visible(target)) {
    to = trail.findLast((p) => d2(p, f) > 33 ** 2 && d2(p, f) < 400 ** 2 && visible(p));
    if (!to) {
      const a = Math.atan2(y, x);
      let shortest = Infinity;
      for (const offset of [-0.55, 0.55, -1.10, 1.10, -1.65, 1.65]) {
        const p = { x: f.x + Math.cos(a + offset) * 85, y: f.y + Math.sin(a + offset) * 85 };
        const distance = d2(target, p);
        if (distance < shortest && visible(p)) { to = p; shortest = distance; }
      }
    }
  }
  if (!to) return {};
  const dx = to.x - f.x, dy = to.y - f.y, d = Math.hypot(dx, dy);
  if (d < 8) return {};
  return { aimAt: Math.atan2(dy, dx), mx: dx / Math.max(37, d) * speed, my: dy / Math.max(37, d) * speed };
}

function dangerDirection(world, f, aim) {
  let best = null, priority = 0;
  for (const h of world.dangers) {
    if (h.team === f.team || h.ring !== undefined || h.k < 0.48) continue;
    const near = h.x2 === undefined ? h : closestOnSegment(f.x, f.y, h.x, h.y, h.x2, h.y2, {});
    const x = f.x - near.x, y = f.y - near.y, d = Math.hypot(x, y);
    const weight = (1 - d / (h.r + rad(f) + 12)) * h.k;
    if (weight <= priority) continue;
    priority = weight;
    best = d < 5 ? { x: -Math.sin(aim), y: Math.cos(aim) } : { x: x / d, y: y / d };
  }
  return best;
}

function nearEffect(center, r, x, y, padding = 0) {
  const reach = r + padding;
  return (x - center.x) ** 2 + (y - center.y) ** 2 <= reach ** 2;
}

export class QuestWorld {
  constructor(seed = QUEST_SEED, onCampDiscovered = () => {}) {
    this.seed = seed;
    this.onCampDiscovered = onCampDiscovered;
    this.rng = makeRng(seed ^ 0x2b97ad);
    this.map = new Tidelands(seed);
    this.actors = new FieldActors();
    this.index = new FieldIndex();
    this.players = new Map();
    this.spawns = new Map();
    this.actions = {};
    this.nextSide = 1;
    const world = createWorld({ fighters: [], seed, hitstop: false });
    world.fighters = this.actors;
    world.room = { hw: QUEST_HALF, hh: QUEST_HALF };
    world.borderR = QUEST_HALF * 2;
    world.terrain = this.map;
    world.safeVessel = (f) => !f.mon && questCamp(f.x, f.y);
    // A friendly wall still stops attacks, but vessels can follow the squad through it.
    world.passableWall = (f, wall) => !f.mon && f.team === wall.team;
    // Several new squads can deploy at the same shelter without pushing each other out.
    world.skipBodyContact = (a, b) => a.squad !== b.squad && world.safeVessel(a) && world.safeVessel(b);
    world.allocateSide = () => this.nextSide++;
    world.indexBodies = () => this.index.rebuild(this.actors);
    world.nearby = (x, y, r) => this.index.near(x, y, r);
    world.delveFighting = true;
    initDungeonWorld(world, { hp: 0.91, dmg: 0.73, bossHp: 0.78, adds: 0.48, pace: 1 });
    this.world = world;
  }

  nearestUnlockedCamp(squad) {
    let nearest = QUEST_START_CAMP, distance = d2(squad.center, nearest);
    for (const id of squad.camps) {
      const camp = questCampById(id);
      const next = d2(squad.center, camp);
      if (next < distance) { nearest = camp; distance = next; }
    }
    return nearest;
  }

  addSquad(key, specs, display = '', { unlocked, start = QUEST_START_CAMP.id } = {}) {
    const camps = questCampUnlocks(unlocked);
    if (this.players.has(key) || !specs.length || specs.length > QUEST_SQUAD_LIMIT || !camps.has(start)) return null;
    const { x, y } = questCampById(start);
    const squad = {
      key, center: { x, y }, camps, members: [], input: UNAVAILABLE,
      lastInput: -1000, seq: -1, trail: [], respawnAt: 0, respawnCamp: null, spawnCount: 1,
      killed: 0, bosses: 0, xp: 0, lessons: new Map(), display,
    };
    squad.members = specs.map((spec, rank) => ({
      spec, rank, f: null, examples: [],
      controller: mindController(spec.params.slice(), headRules(spec.rules, spec.cards || [])),
    }));
    squad.members.forEach((unit) => this.restoreUnit(squad, unit));
    this.players.set(key, squad);
    this.refreshSpawns();
    this.world.indexBodies();
    return squad;
  }

  restoreUnit(squad, unit) {
    if (unit.f) this.remove(unit.f.side);
    const point = this.map.place(formation(this.map, squad, unit.rank), 24);
    const side = this.world.allocateSide();
    const f = makeFighter(side, { ...unit.spec, team: 0 }, point.x, point.y, -Math.PI / 2);
    f.squad = squad.key;
    f.iframes = 1.1;
    f.delve = { speed: 1, calmRegen: 3.8 };
    unit.f = f;
    this.actors.push(f);
  }

  remove(side) {
    delete this.actions[side];
    this.actors.delete(side);
  }

  removeSquad(key) {
    const squad = this.players.get(key);
    if (!squad) return;
    squad.members.forEach(({ f }) => this.remove(f.side));
    this.players.delete(key);
    if (!this.players.size) {
      this.refreshSpawns();
      for (const [point, record] of this.spawns) if (record.side) this.spawns.delete(point);
      for (const f of this.actors) this.remove(f.side);
      initDungeonWorld(this.world, this.world.scale);
      for (const list of [this.world.shots, this.world.arcana, this.world.walls, this.world.hazards]) list.length = 0;
    }
    this.world.indexBodies();
  }

  idle(ticks) {
    this.world.tick += ticks;
    this.world.time += ticks * DT;
  }

  input(key, seq, x, y) {
    const squad = this.players.get(key);
    if (!squad || !Number.isSafeInteger(seq) || seq <= squad.seq || seq < 0) return;
    squad.seq = seq;
    if (!squad.respawnAt) {
      squad.input = questMoveInput(x, y);
      squad.lastInput = this.world.tick;
    }
  }

  refreshSpawns() {
    const active = new Set();
    const squads = [...this.players.values()];
    for (const { center } of squads) this.map.forTiles(center.x, center.y, WAKE_RANGE, (tile) => {
      for (const point of tile.points) {
        if (d2(point, center) > WAKE_RANGE ** 2) continue;
        active.add(point.key);
        const record = this.spawns.get(point.key);
        if (record && (record.side || record.next > this.world.tick)) continue;
        const f = spawnMonster(this.world, point.type, point.x, point.y, 0.16,
          { home: { x: point.x, y: point.y, radius: point.boss ? 540 : 375 }, point, credit: new Map() });
        this.spawns.set(point.key, { side: f.side, next: 0, seen: this.world.tick });
      }
    });

    for (const f of this.actors) {
      if (!f.mon) continue;
      const m = f.mon;
      if (f.st === 'dead' && f.stT > 1.8) {
        this.remove(f.side);
        continue;
      }
      const record = m.point && this.spawns.get(m.point.key);
      if (squads.some((p) => d2(f, p.center) < SLEEP_RANGE ** 2) || (record && active.has(m.point.key))) {
        if (record?.side === f.side) record.seen = this.world.tick;
        continue;
      }
      if (record?.side === f.side) {
        if (this.world.tick - record.seen < 300) continue;
        this.spawns.delete(m.point.key);
      }
      this.remove(f.side);
    }
  }

  act(squad, unit, moving) {
    const world = this.world, { f, controller, spec, rank } = unit;
    if (f.st === 'dead') return {};
    const spread = d2(f, squad.center), rally = moving && spread > 145 ** 2;
    let foe = null, best = (moving ? 185 : 310) ** 2;
    if (!rally && !world.safeVessel(f) && spread < 415 ** 2) for (const target of this.index.near(f.x, f.y, 320)) {
      if (!target.mon || target.st === 'dead' || target.hidden || d2(target, squad.center) > 410 ** 2) continue;
      const distance = d2(f, target);
      if (distance >= best || this.map.cut(f.x, f.y, target.x, target.y) < 1) continue;
      best = distance;
      foe = target;
    }
    if (!foe) {
      f.questTarget = null;
      f.delve.speed = 1.28 / Math.max(0.58, f.weapon.moveMul);
      return chase(this.map, f, formation(this.map, squad, rank, f), squad.trail);
    }
    f.questTarget = foe.side;
    f.delve.speed = 1;
    if ((world.tick + f.side) % 90 < 5) {
      const chosen = dungeonCardPick(world, f.side, spec);
      if (chosen) f.cmd = chosen.card;
    }
    const learned = controller.think(world, f.side);
    const distance = Math.sqrt(best);
    const aim = Math.atan2(foe.y - f.y, foe.x - f.x);
    const off = Math.abs(angleDiff(aim, f.aim));
    const reach = f.weapon.reach + rad(foe);
    const desired = f.weapon.ranged ? Math.max(100, reach * 0.53) : reach * 0.83;
    const advance = distance > desired ? chase(this.map, f, foe) : {};
    const blend = limit(0.23 + Math.log10(1 + (spec.rounds || 0)) * 0.09, 0.23, 0.55);
    const avoid = dangerDirection(world, f, aim);
    const keepSafe = avoid ? limit(0.50 + (learned.evade || 0) * 0.28, 0.32, 0.78) : 0;
    const spellRange = f.spell.range || f.spell.length || reach * 1.45;
    const spell = spellKind(f.loadout.spell);
    const shouldCast = spell === 'mend' ? f.hp < f.maxHp * 0.60
      : off < 0.67 && distance < spellRange && (learned.cast || (foe.mon.boss && distance > reach + 36));
    const action = {
      ...learned,
      aimAt: aim + limit(angleDiff(learned.aimAt ?? aim, aim), -0.56, 0.56) * blend,
      mx: ((advance.mx || 0) * (1 - blend) + limit(learned.mx || 0, -1, 1) * blend) * (1 - keepSafe) + (avoid?.x || 0) * keepSafe,
      my: ((advance.my || 0) * (1 - blend) + limit(learned.my || 0, -1, 1) * blend) * (1 - keepSafe) + (avoid?.y || 0) * keepSafe,
      attack: (!avoid || keepSafe < 0.48) && swingReaches(f, foe, false, distance, off, 8)
        && (learned.attack || distance < reach * 0.90 || f.weapon.ranged),
      cast: !avoid && shouldCast,
    };
    if (controller.rules?.[f.cmd + 1]) applyRules(world, f.side, action, controller.rules[f.cmd + 1]);
    return action;
  }

  tick() {
    const w = this.world;
    if (!this.players.size) return [];
    if (w.tick % 15 === 0) this.refreshSpawns();
    w.indexBodies();
    for (const squad of this.players.values()) {
      if (squad.respawnAt) {
        if (w.tick < squad.respawnAt) continue;
        const { x, y } = squad.respawnCamp;
        squad.center = { x, y };
        squad.trail = [];
        squad.respawnAt = 0;
        squad.respawnCamp = null;
        squad.spawnCount++;
        squad.members.forEach((unit) => this.restoreUnit(squad, unit));
      }
      const input = w.tick - squad.lastInput < 25 ? squad.input : UNAVAILABLE;
      squad.walked = false;
      const moving = input.x !== 0 || input.y !== 0;
      if (moving) {
        const previous = squad.center;
        squad.center = questMarch(this.map, previous, input, DT);
        squad.walked = d2(squad.center, previous) > 0;
        if (!squad.trail.length || d2(squad.center, squad.trail.at(-1)) > 40 ** 2) {
          squad.trail.push(squad.center);
          if (squad.trail.length > 45) squad.trail.shift();
        }
      }
      for (const unit of squad.members) {
        const f = unit.f;
        if (f.st === 'dead' && f.stT > 8 && !this.index.near(squad.center.x, squad.center.y, 280).some((o) => o.mon && o.st !== 'dead')) {
          this.restoreUnit(squad, unit);
          unit.f.hp *= 0.56;
        }
        if ((w.tick + unit.f.side) % 5 === 0) this.actions[unit.f.side] = this.act(squad, unit, moving);
      }
    }

    const events = step(w, this.actions);
    this.studyCombat(events);
    for (const squad of this.players.values()) {
      if (squad.respawnAt) continue;
      if (squad.members.every(({ f }) => f.st === 'dead')) {
        squad.respawnAt = w.tick + RESPAWN_TICKS;
        squad.respawnCamp = this.nearestUnlockedCamp(squad);
        squad.input = UNAVAILABLE;
        continue;
      }
      if (squad.walked) {
        const camp = questCampAt(squad.center.x, squad.center.y);
        if (camp && !squad.camps.has(camp.id)) {
          squad.camps.add(camp.id);
          this.onCampDiscovered(squad, camp);
        }
      }
    }
    // The engine's pickup list is shared. Old ones are discarded so idling in
    // a busy part of the world cannot accumulate resources without a bound.
    w.pickups = w.pickups.filter((p) => (p.questUntil ??= w.tick + 1800) > w.tick);
    return events;
  }

  studyCombat(events) {
    for (const e of events) {
      if (e.type === 'hit') {
        const target = this.actors[e.to], source = this.actors[e.by];
        const squad = source && this.players.get(source.squad);
        if (!target?.mon || !squad) continue;
        (target.mon.credit ??= new Map()).set(squad.key, this.world.tick);
        const member = squad.members.find((unit) => unit.f === source);
        const brain = member.controller.brain;
        if (brain.feat && this.world.tick > (member.exampleAt ?? 0) && member.examples.length < 9) {
          const index = isWeaponKind(e.kind) ? 3 : 5;
          const adjustment = limit((0.78 - brain.out[index]) * 0.15, 0, 0.18);
          if (adjustment > 0.015) {
            member.examples.push([brain.head, index, adjustment, Array.from(brain.feat)]);
            member.exampleAt = this.world.tick + 90;
          }
        }
      } else if (e.type === 'ko') {
        const f = this.actors[e.who], m = f?.mon;
        if (!m) continue;
        const boss = m.boss || m.point?.boss;
        const record = m.point && this.spawns.get(m.point.key);
        if (record?.side === f.side) {
          record.side = null;
          record.next = this.world.tick + (boss ? 10800 : 2550);
        }
        if (m.reinforcement && !m.credit?.size) continue;
        for (const [key, tick] of m.credit || []) {
          const squad = this.players.get(key);
          if (!squad || this.world.tick - tick > 1800 || d2(squad.center, f) > 800 ** 2) continue;
          squad.killed++;
          if (boss) squad.bosses++;
          squad.xp += boss ? 170 : 7 + Math.min(10, Math.ceil(f.maxHp / 12));
          for (const unit of squad.members) this.trainUnit(squad, unit);
        }
        if (boss || this.rng.chance(0.23)) dropHeart(this.world, f.x, f.y);
      }
    }
  }

  trainUnit(squad, unit) {
    if (!unit.examples.length) return;
    const list = unit.examples.splice(0);
    if (!applyCombatLessons(unit.controller.brain.params, list, () => true)) return;
    const batch = squad.lessons.get(unit.spec.botId) || [];
    if (batch.length < 22) batch.push(...list.slice(0, 22 - batch.length));
    squad.lessons.set(unit.spec.botId, batch);
  }

  takeRewards(squad) {
    for (const unit of squad.members) this.trainUnit(squad, unit);
    const result = { xp: squad.xp, lessons: [...squad.lessons] };
    squad.xp = 0;
    squad.lessons.clear();
    return result;
  }

  visibleEvents(center, events) {
    return events.filter((e) => {
      const actor = this.actors[e.to ?? e.who ?? e.by];
      const x = e.x ?? e.x1 ?? actor?.x, y = e.y ?? e.y1 ?? actor?.y;
      return Number.isFinite(x) && nearEffect(center, VIEW_RANGE + 110, x, y);
    });
  }

  snapshot(squad, events = []) {
    const w = this.world, center = squad.center;
    const near = (x, y, r = 0) => nearEffect(center, VIEW_RANGE, x, y, r);
    const mine = squad.members.map(({ f }) => f);
    const fighters = [...mine, ...this.index.near(center.x, center.y, VIEW_RANGE).filter((f) => f.squad !== squad.key)];
    const point = ({ x, y, r }) => near(x, y, r);
    const ends = ({ x1, y1, x2, y2 }) => near(x1, y1) || near(x2, y2);
    const snapshot = packDungeonWorld({
      ...w, fighters, props: [],
      bolts: w.bolts.filter(point), strikes: w.strikes.filter((s) => point(s) || near(s.x2, s.y2)),
      tells: w.tells.filter((s) => point(s) || near(s.x2, s.y2)), waves: w.waves.filter(point), zones: w.zones.filter(point),
      beams: w.beams.filter((b) => b.segs?.some(([x1, y1, x2, y2]) => ends({ x1, y1, x2, y2 }))),
      lobs: w.lobs.filter((b) => near(b.x0, b.y0) || near(b.x1, b.y1)),
      pickups: w.pickups.filter(point), hazards: w.hazards.filter(point), walls: w.walls.filter(ends),
      shots: w.shots.filter(point), arcana: w.arcana.filter(point),
    });
    const ids = fighters.map((f) => f.side);
    const metadata = fighters.filter((f) => !f.mon).map((f) => [f.side, { name: f.name, look: f.look, loadout: f.loadout }]);
    return {
      ids, metadata, snap: { ...snapshot, ri: 0, ph: 'fight' }, events: this.visibleEvents(center, events),
      center: [round(center.x), round(center.y)], region: questRegion(center.x, center.y),
      mine: mine.map((f) => f.side), seq: squad.seq, spawn: squad.spawnCount, kills: squad.killed, bosses: squad.bosses,
      respawn: squad.respawnAt ? Math.max(1, Math.ceil((squad.respawnAt - w.tick) / 60)) : 0,
      ...(squad.respawnCamp && { respawnCamp: squad.respawnCamp.id }),
      guides: [...this.players.values()].filter((p) => p !== squad && near(p.center.x, p.center.y)).map((p) =>
        [round(p.center.x), round(p.center.y), QUEST_RADIUS, p.display]),
    };
  }
}
