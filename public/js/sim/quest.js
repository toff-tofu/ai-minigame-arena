import { createWorld, makeFighter, rad, step, angleDiff, swingReaches, wallCut, closestOnSegment } from './sim.js';
import { DT, MAX_HP, cardTarget, spellKind } from './constants.js';
import { dungeonCardPick, packDungeonWorld } from './dungeon.js';
import { applyRules, headRules } from './rules.js';
import { applyCombatLessons } from './combat-experience.js';
import { decodeParams, encodeParams, mindController } from './brain.js';
import { initDungeonWorld, spawnMonster, dropHeart } from './monsters.js';
import { makeRng } from './rng.js';
import { isWeaponKind } from './arcana.js';
import { QUEST_HALF, QUEST_LANDMARKS, QUEST_RADIUS, QUEST_REGIONS, QUEST_SEED, QUEST_SQUAD_LIMIT, QUEST_START_CAMP, QUEST_VIEW_RANGE, Tidelands, questCamp, questCampAt, questCampById, questCampUnlocks, questEnemiesAt, questMarch, questMoveInput, questRegion } from './quest-data.js';
import { QUEST_RAID_RADIUS, QUEST_RAID_SITES, QUEST_STONE_RADIUS, QUEST_TIDESTONES, questStoneAttunements } from './quest-sites.js';
import { ALL } from './bestiary.js';
import { WEBBED_HALL, questPassages } from './quest-adventures.js';
import { QuestExpeditions } from './quest-expeditions.js';

const CELL = 256;
const BIN_STRIDE = 1024;
const WAKE_RANGE = 1200;
const SLEEP_RANGE = 1480;
const RESPAWN_TICKS = 210;
const MANUAL_CARD_TICKS = 480;
const CARD_MARK_RANGE = 650;
// A squad that has traded blows with another squad must wait before it can sheathe.
export const QUEST_FEUD_TICKS = 600;
const STONE_TICKS = 150;
export const QUEST_RAID_WAVES = 4;
const RAID_FIRST = 1800, RAID_GAP = 9000, RAID_LIFE = 25200;
const XP = { stone: 60, hold: 330, raid: 450, duel: 30 };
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
  if (squad.members.length < 2) return rally(map, squad.center);
  const angle = rank * Math.PI * 2 / squad.members.length - Math.PI / 2;
  const dist = squad.members.length === 2 ? 52 : 64;
  const pos = { x: squad.center.x + Math.cos(angle) * dist, y: squad.center.y + Math.sin(angle) * dist };
  return map.blocked(pos.x, pos.y, f ? rad(f) : 23) ? rally(map, squad.center) : pos;
}

// The circle can rest on a rock or a wall. Vessels gather at the nearest open ground.
function rally(map, center) {
  return map.blocked(center.x, center.y, 23) ? map.place(center, 23) : center;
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
  constructor(seed = QUEST_SEED, { onCampDiscovered = () => {}, onStoneAttuned = () => {}, onPassageOpened = () => {} } = {}) {
    this.seed = seed;
    this.onCampDiscovered = onCampDiscovered;
    this.onStoneAttuned = onStoneAttuned;
    this.onPassageOpened = onPassageOpened;
    this.rng = makeRng(seed ^ 0x2b97ad);
    this.map = new Tidelands(seed);
    this.actors = new FieldActors();
    this.index = new FieldIndex();
    this.players = new Map();
    this.spawns = new Map();
    this.actions = {};
    this.nextSide = 1;
    this.nextSquad = 1;
    this.raid = null;
    this.nextRaid = RAID_FIRST;
    this.lastRaidSite = -1;
    this.expeditions = new QuestExpeditions(this);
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
    world.blockMonsterReinforcements = (f) => this.expeditions.web.cut && f.mon.point?.hold === WEBBED_HALL.id;
    initDungeonWorld(world, { hp: 0.96, dmg: 0.91, bossHp: 0.92, adds: 0.55, pace: 1.04 });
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

  addSquad(key, specs, display = '', { unlocked, attuned, passages, start = QUEST_START_CAMP.id, checkpoint } = {}) {
    const camps = questCampUnlocks(unlocked);
    if (this.players.has(key) || !specs.length || specs.length > QUEST_SQUAD_LIMIT || !camps.has(start)) return null;
    const { x, y } = questCampById(start);
    const squad = {
      key, center: { x, y }, camps, members: [], input: UNAVAILABLE,
      lastInput: -1000, seq: -1, trail: [], respawnAt: 0, respawnCamp: null, spawnCount: 1,
      killed: 0, bosses: 0, xp: 0, lessons: new Map(), display,
      id: this.nextSquad++, team: 0, hostile: false, feudAt: -QUEST_FEUD_TICKS,
      stones: questStoneAttunements(attuned), slain: new Set(), hunt: null, hunts: 0, raids: 0, duels: 0,
      stone: null, stoneT: 0, news: [],
      passages: questPassages(passages), crossings: 0, barge: null,
    };
    this.newHunt(squad);
    squad.members = specs.map((spec, rank) => this.makeUnit(spec, rank));
    for (const unit of squad.members) this.restoreUnit(squad, unit);
    if (checkpoint) this.restoreSquad(squad, checkpoint);
    this.players.set(key, squad);
    this.refreshSpawns();
    this.world.indexBodies();
    return squad;
  }

  saveSquad(squad) {
    const { center, killed, bosses, hunt, hunts, raids, duels, hostile, stone, stoneT } = squad;
    return {
      center: { ...center }, killed, bosses, hunt: { ...hunt }, hunts, raids, duels, hostile, stone, stoneT, slain: [...squad.slain],
      feud: Math.max(0, QUEST_FEUD_TICKS - (this.world.tick - squad.feudAt)),
      escort: this.expeditions.save(squad),
      respawn: squad.respawnAt ? Math.max(1, squad.respawnAt - this.world.tick) : 0, respawnCamp: squad.respawnCamp?.id,
      members: squad.members.map(({ spec: { params, paramsB64, ...vessel }, f, command }) => ({
        spec: { ...vessel, params: paramsB64 ?? encodeParams(params) },
        x: f.x, y: f.y, aim: f.aim, hp: f.hp, spirit: f.spirit, deadFor: f.st === 'dead' ? f.stT : null,
        ...(command && command.until > this.world.tick && { command: { ...command, until: command.until - this.world.tick } }),
      })),
    };
  }

  loadSquad(key, saved, display, unlocked, attuned, passages) {
    if (!saved?.members?.length || saved.members.length > QUEST_SQUAD_LIMIT) return null;
    const specs = saved.members.map(({ spec }) => ({ ...spec, params: decodeParams(spec.params) }));
    if (specs.some(({ params }) => !params)) return null;
    return this.addSquad(key, specs, display, { unlocked, attuned, passages, checkpoint: saved });
  }

  restoreSquad(squad, saved) {
    const { center, killed, bosses, hunt, hunts, raids, duels, hostile, stone, stoneT } = saved;
    Object.assign(squad, { center: { ...center }, killed, bosses, hunt: { ...hunt }, hunts, raids, duels, hostile, stone, stoneT });
    squad.slain = new Set(saved.slain);
    this.expeditions.restore(squad, saved.escort);
    squad.team = hostile ? 100 + squad.id : 0;
    squad.feudAt = this.world.tick - QUEST_FEUD_TICKS + saved.feud;
    squad.respawnCamp = questCampById(saved.respawnCamp) ?? null;
    if (saved.respawn && squad.respawnCamp) squad.respawnAt = this.world.tick + saved.respawn;
    for (const [i, unit] of squad.members.entries()) {
      const from = saved.members[i];
      const f = unit.f;
      Object.assign(f, this.map.place(from, rad(f)), { aim: from.aim, hp: from.hp, spirit: from.spirit, team: squad.team, st: from.deadFor == null ? 'free' : 'dead', stT: from.deadFor ?? 0 });
      if (from.command) {
        unit.command = { ...from.command, until: this.world.tick + from.command.until };
        f.cmd = unit.command.card;
        f.mark = this.cardMark(squad, f, null, unit.command);
      }
    }
  }

  restoreUnit(squad, unit) {
    if (unit.f) this.remove(unit.f.side);
    const point = this.map.place(formation(this.map, squad, unit.rank), 24);
    const side = this.world.allocateSide();
    const f = makeFighter(side, { ...unit.spec, team: squad.team }, point.x, point.y, -Math.PI / 2);
    f.squad = squad.key;
    f.iframes = 1.1;
    f.delve = { speed: 1, calmRegen: 1.35 };
    unit.f = f;
    this.actors.push(f);
  }

  makeUnit(spec, rank) {
    return { spec, rank, f: null, examples: [], controller: mindController(spec.params.slice(), headRules(spec.rules, spec.cards || [])) };
  }

  remove(side) {
    delete this.actions[side];
    this.actors.delete(side);
  }

  removeSquad(key) {
    const squad = this.players.get(key);
    if (!squad) return;
    squad.members.forEach(({ f }) => this.remove(f.side));
    this.expeditions.release(squad);
    this.players.delete(key);
    if (!this.players.size) {
      this.refreshSpawns();
      for (const [point, record] of this.spawns) if (record.side) this.spawns.delete(point);
      for (const f of this.actors) this.remove(f.side);
      initDungeonWorld(this.world, this.world.scale);
      for (const list of [this.world.shots, this.world.arcana, this.world.walls, this.world.hazards]) list.length = 0;
      this.raid = null;
      this.expeditions.reset();
      this.nextRaid = this.world.tick + RAID_FIRST;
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

  tell(squad, text) {
    squad.news.push(text);
    if (squad.news.length > 6) squad.news.shift();
  }

  crossPassage(squad, target) {
    squad.center = { ...target };
    squad.trail = [];
    squad.input = UNAVAILABLE;
    squad.crossings++;
    for (const unit of squad.members) {
      const { f, rank } = unit;
      const place = this.map.place(formation(this.map, squad, rank, f), rad(f) + 2);
      Object.assign(f, place, { vx: 0, vy: 0, kx: 0, ky: 0, questTarget: null, mark: null, cmd: -1 });
      unit.command = null;
      unit.lost = 0;
      delete this.actions[f.side];
    }
    this.world.indexBodies();
  }

  newHunt(squad) {
    const pool = [...new Set(questEnemiesAt(squad.center.x, squad.center.y))].filter((type) => type !== squad.hunt?.type);
    squad.hunt = { type: this.rng.pick(pool), have: 0, need: 5 + this.rng.int(5) };
  }

  // Raising blades puts the squad on a team of its own, so the fight engine
  // treats every other vessel as a foe. Sheathing returns it to the common team.
  setStance(key, hostile) {
    const squad = this.players.get(key);
    hostile = !!hostile;
    if (!squad || squad.respawnAt || squad.hostile === hostile) return false;
    if (!hostile && this.world.tick - squad.feudAt < QUEST_FEUD_TICKS) return false;
    squad.hostile = hostile;
    squad.team = hostile ? 100 + squad.id : 0;
    for (const { f } of squad.members) { f.team = squad.team; f.questTarget = null; }
    return true;
  }

  canChangeSquad(squad) {
    return !!squad && !squad.respawnAt && questCamp(squad.center.x, squad.center.y);
  }

  changeSquad(squad, specs) {
    const previous = new Map(squad.members.map((unit) => [unit.spec.botId, unit]));
    const selected = new Set(specs.map(({ botId }) => botId));
    for (const [id, unit] of previous) {
      if (!selected.has(id)) this.remove(unit.f.side);
    }
    squad.members = specs.map((spec, rank) => {
      const unit = previous.get(spec.botId) ?? this.makeUnit(spec, rank);
      unit.rank = rank;
      return unit;
    });
    for (const unit of squad.members) if (!unit.f) this.restoreUnit(squad, unit);
    this.world.indexBodies();
  }

  setCommand(squad, botId, card, x, y) {
    const unit = squad.members.find(({ spec }) => spec.botId === botId);
    if (!unit || unit.f.st === 'dead' || squad.respawnAt || !Number.isInteger(card) || card < -1) return false;
    const definition = unit.spec.cards?.[card];
    if (card !== -1 && !definition) return false;
    const target = cardTarget(definition);
    if (target === 'spot' && (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x - squad.center.x, y - squad.center.y) > CARD_MARK_RANGE)) return false;
    const { f } = unit;
    unit.command = { card, target, spot: target === 'spot' ? { x, y } : null, anchor: { x: f.x, y: f.y }, until: this.world.tick + MANUAL_CARD_TICKS };
    f.cmd = card;
    f.mark = this.cardMark(squad, f, null, unit.command);
    return true;
  }

  cardMark(squad, f, foe, { target, spot, anchor }) {
    switch (target) {
      case 'spot': return spot;
      case 'here': return anchor;
      case 'center': return { ...squad.center };
      case 'flank': {
        if (!foe) return null;
        const dx = foe.x - f.x, dy = foe.y - f.y, length = Math.hypot(dx, dy) || 1;
        return { x: foe.x + dx / length * 110, y: foe.y + dy / length * 110 };
      }
      case 'edge': {
        if (!foe) return null;
        const dx = foe.x - squad.center.x, dy = foe.y - squad.center.y, length = Math.hypot(dx, dy) || 1;
        return { x: squad.center.x + dx / length * 250, y: squad.center.y + dy / length * 250 };
      }
      default: return null;
    }
  }

  roster(except) {
    return [...this.players.values()].filter((p) => p !== except)
      .map((p) => [Math.round(p.center.x), Math.round(p.center.y), p.display, p.team !== except?.team ? 1 : 0, p.id]);
  }

  attune(squad) {
    if (squad.respawnAt) { squad.stone = null; return; }
    const stone = QUEST_TIDESTONES.find((p) => !squad.stones.has(p.id) && d2(p, squad.center) < QUEST_STONE_RADIUS ** 2);
    if (stone?.id !== squad.stone) { squad.stone = stone?.id ?? null; squad.stoneT = 0; }
    if (!stone) return;
    squad.stoneT += 15;
    if (squad.stoneT < STONE_TICKS) return;
    squad.stones.add(stone.id);
    squad.stone = null;
    squad.xp += XP.stone;
    for (const { f } of squad.members) if (f.st !== 'dead') f.hp = f.maxHp;
    this.onStoneAttuned(squad);
    this.tell(squad, `${stone.name ?? 'Tidestone'} attuned. ${squad.stones.size} of ${QUEST_TIDESTONES.length} · +${XP.stone} XP`);
  }

  raidSpawn(type, extra = {}) {
    const { site, id } = this.raid;
    const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(230, QUEST_RAID_RADIUS - 110);
    const p = this.map.place({ x: site.x + Math.cos(a) * r, y: site.y + Math.sin(a) * r }, 40);
    return spawnMonster(this.world, type, p.x, p.y, 0.9,
      { home: { x: site.x, y: site.y, radius: QUEST_RAID_RADIUS }, raid: id, credit: new Map(), ...extra });
  }

  // The Tide Host lands in waves. Its soldiers only take the field while a
  // squad is there to meet them, and the last wave brings a boss.
  updateRaid() {
    const tick = this.world.tick;
    if (!this.raid) {
      if (tick < this.nextRaid) return;
      let pick = this.rng.int(QUEST_RAID_SITES.length - 1);
      if (pick >= this.lastRaidSite && this.lastRaidSite >= 0) pick++;
      this.lastRaidSite = pick;
      this.raid = { id: tick, site: QUEST_RAID_SITES[pick], wave: 0, left: 0, until: tick + RAID_LIFE, boss: null };
      for (const squad of this.players.values()) this.tell(squad, `The Tide Host lands at ${this.raid.site.name}. Open the map to find the raid.`);
      return;
    }
    const raid = this.raid, { site } = raid;
    const present = [...this.players.values()].filter((p) => !p.respawnAt && d2(p.center, site) < (QUEST_RAID_RADIUS + 330) ** 2);
    if (tick > raid.until && !present.length) { this.endRaid(false, []); return; }
    if (!present.length) return;
    if (raid.left === 0) {
      if (raid.wave === QUEST_RAID_WAVES) { this.endRaid(true, present); return; }
      raid.wave++;
      const crowd = 1 + 0.45 * (present.length - 1);
      raid.left = raid.wave === QUEST_RAID_WAVES ? 5 : Math.min(22, Math.round((4 + 2 * raid.wave) * crowd));
      raid.boss = raid.wave === QUEST_RAID_WAVES ? QUEST_LANDMARKS.find((p) => p.region === site.region).type : null;
    }
    // Soldiers that went back to sleep while the field was empty return here.
    let standing = 0, bossUp = false;
    for (const f of this.actors) if (f.mon?.raid === raid.id && f.st !== 'dead') { standing++; bossUp ||= f.mon.boss; }
    const pool = QUEST_REGIONS[site.region].pools;
    if (raid.boss && !bossUp && standing < raid.left) { this.raidSpawn(raid.boss); standing++; }
    for (; standing < raid.left; standing++) this.raidSpawn(this.rng.pick(pool));
  }

  endRaid(won, present) {
    const { site, id } = this.raid;
    for (const f of this.actors) if (f.mon?.raid === id) this.remove(f.side);
    for (const squad of this.players.values()) {
      if (!won) { this.tell(squad, `The Tide Host has withdrawn from ${site.name}.`); continue; }
      if (!present.includes(squad)) { this.tell(squad, `The raid at ${site.name} was broken.`); continue; }
      squad.raids++;
      squad.xp += XP.raid;
      this.tell(squad, `Raid broken at ${site.name}. +${XP.raid} XP`);
    }
    this.raid = null;
    this.nextRaid = this.world.tick + RAID_GAP;
  }

  refreshSpawns() {
    if (this.world.tick % 300 === 0) {
      for (const [key, record] of this.spawns) {
        if (!record.side && record.next <= this.world.tick) this.spawns.delete(key);
      }
    }
    const active = new Set();
    const squads = [...this.players.values()];
    for (const { center } of squads) this.map.forTiles(center.x, center.y, WAKE_RANGE, (tile) => {
      for (const point of tile.points) {
        if (d2(point, center) > WAKE_RANGE ** 2) continue;
        active.add(point.key);
        const record = this.spawns.get(point.key);
        if (record && (record.side || record.next > this.world.tick)) continue;
        const tempo = point.clearing ? point.boss ? 1.18 : 1.35 : 1;
        // Gate garrisons and lair bosses use their stationary posts. Glade
        // packs roam open ground and pursue squads to the edge of the trees.
        const f = spawnMonster(this.world, point.type, point.x, point.y, 0.16,
          { home: { x: point.x, y: point.y, radius: point.clearing ? 515 : point.boss ? 540 : 375 },
            point, credit: new Map(), patrol: point.patrol, post: 1, tempo, pace: this.world.scale.pace * tempo });
        if (point.clearing) {
          f.hp = f.maxHp = Math.round(f.maxHp * (point.boss ? 0.68 : 1.36));
          f.delve = { ...f.delve, stagger: 1.2, push: 1.11 };
          if (point.name) f.name = point.name;
        }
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
      if (target.team === f.team || target.st === 'dead' || target.hidden || d2(target, squad.center) > 410 ** 2) continue;
      if (!target.mon && world.safeVessel(target)) continue;
      const distance = d2(f, target);
      if (distance >= best || this.map.cut(f.x, f.y, target.x, target.y) < 1) continue;
      best = distance;
      foe = target;
    }
    if (unit.command && world.tick < unit.command.until) {
      f.cmd = unit.command.card;
      f.mark = this.cardMark(squad, f, foe, unit.command);
    } else if (unit.command) {
      unit.command = null;
      f.cmd = -1;
      f.mark = null;
    }
    if (!foe) {
      f.questTarget = null;
      f.delve.speed = 1.28 / Math.max(0.58, f.weapon.moveMul);
      const post = formation(this.map, squad, rank, f);
      // A vessel cut off by ordinary terrain can recall. Across a wall it
      // follows the squad's trail through an opening.
      const cutOff = d2(f, post) > 250 ** 2 && this.map.cut(f.x, f.y, post.x, post.y, rad(f)) < 1;
      unit.lost = cutOff ? (unit.lost || 0) + 5 : 0;
      if (unit.lost >= 170 || d2(f, post) > 1500 ** 2) {
        const spot = this.map.place(post, rad(f) + 1);
        if (!this.map.wallBetween(f, spot, rad(f))) {
          Object.assign(f, { x: spot.x, y: spot.y, vx: 0, vy: 0, kx: 0, ky: 0 });
          unit.lost = 0;
          return {};
        }
      }
      return chase(this.map, f, post, squad.trail);
    }
    unit.lost = 0;
    f.questTarget = foe.side;
    f.delve.speed = 1;
    if (!unit.command && (world.tick + f.side) % 90 < 5) {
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
      : off < 0.67 && distance < spellRange && (learned.cast || (foe.mon?.boss && distance > reach + 36));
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
    if (w.tick % 15 === 0) {
      this.refreshSpawns();
      this.updateRaid();
      this.expeditions.update();
      for (const squad of this.players.values()) this.attune(squad);
    }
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
        if (f.st === 'dead' && f.stT > 8 && !this.index.near(squad.center.x, squad.center.y, 280).some((o) => o.team !== squad.team && o.st !== 'dead')) {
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
        // A fallen squad wakes with its blades sheathed.
        squad.hostile = false;
        squad.team = 0;
        squad.feudAt = -QUEST_FEUD_TICKS;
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
        const other = target && !target.mon && this.players.get(target.squad);
        if (squad && other && other.team !== squad.team) squad.feudAt = other.feudAt = this.world.tick;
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
        if (f && !m) {
          const victor = this.players.get(this.actors[e.by]?.squad), fallen = this.players.get(f.squad);
          if (!victor || !fallen || victor === fallen) continue;
          victor.duels++;
          victor.xp += XP.duel;
          this.tell(victor, `Your squad felled ${f.name} of ${fallen.display || 'another squad'}. +${XP.duel} XP`);
          this.tell(fallen, `${f.name} was felled by ${victor.display || 'another squad'}.`);
          continue;
        }
        if (!m) continue;
        if (this.raid && m.raid === this.raid.id) {
          this.raid.left = Math.max(0, this.raid.left - 1);
          if (m.boss) this.raid.boss = null;
        }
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
          if (m.point?.clearing && boss) this.tell(squad, `${f.name} falls. +170 XP`);
          if (m.point?.boss && !m.point.clearing && !squad.slain.has(m.point.hold || m.point.name)) {
            squad.slain.add(m.point.hold || m.point.name);
            if (m.point.hold) squad.xp += XP.hold;
            this.tell(squad, m.point.hold ? `${m.point.name} is broken. +${170 + XP.hold} XP` : `${f.name} falls at ${m.point.name}.`);
          }
          if (m.type === squad.hunt.type && ++squad.hunt.have >= squad.hunt.need) {
            const prize = 40 + squad.hunt.need * 8;
            squad.xp += prize;
            squad.hunts++;
            this.tell(squad, `Hunt complete: ${ALL[m.type].name}. +${prize} XP`);
            this.newHunt(squad);
          }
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
      return Number.isFinite(x) && nearEffect(center, QUEST_VIEW_RANGE + 110, x, y);
    });
  }

  snapshot(squad, events = []) {
    const w = this.world, center = squad.center;
    const near = (x, y, r = 0) => nearEffect(center, QUEST_VIEW_RANGE, x, y, r);
    const mine = squad.members.map(({ f }) => f);
    const fighters = [...mine, ...this.index.near(center.x, center.y, QUEST_VIEW_RANGE).filter((f) => f.squad !== squad.key)];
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
    const metadata = fighters.flatMap((f) => !f.mon
      ? [[f.side, { name: f.name, look: f.look, loadout: f.loadout }]]
      : f.mon.point?.name && f.mon.point.clearing ? [[f.side, { name: f.name }]] : []);
    const raid = this.raid;
    return {
      ids, metadata, snap: { ...snapshot, ri: 0, ph: 'fight' }, events: this.visibleEvents(center, events),
      center: [round(center.x), round(center.y)], region: questRegion(center.x, center.y),
      mine: mine.map((f) => f.side), seq: squad.seq, spawn: squad.spawnCount, kills: squad.killed, bosses: squad.bosses,
      crossing: squad.crossings, expeditions: this.expeditions.snapshot(squad),
      respawn: squad.respawnAt ? Math.max(1, Math.ceil((squad.respawnAt - w.tick) / 60)) : 0,
      ...(squad.respawnCamp && { respawnCamp: squad.respawnCamp.id }),
      guides: [...this.players.values()].filter((p) => p !== squad && near(p.center.x, p.center.y)).map((p) =>
        [round(p.center.x), round(p.center.y), QUEST_RADIUS, p.display, p.id, p.team !== squad.team ? 1 : 0]),
      id: squad.id, hostile: squad.hostile ? 1 : 0,
      feud: Math.max(0, Math.ceil((squad.feudAt + QUEST_FEUD_TICKS - w.tick) / 60)),
      foes: fighters.filter((f) => !f.mon && f.team !== squad.team).map((f) => f.side),
      camp: questCampAt(center.x, center.y)?.id ?? null,
      goals: {
        stones: [...squad.stones], slain: [...squad.slain], hunt: [squad.hunt.type, squad.hunt.have, squad.hunt.need],
        hunts: squad.hunts, raids: squad.raids, duels: squad.duels,
        ...(squad.stone !== null && { attune: [squad.stone, round(squad.stoneT / STONE_TICKS)] }),
      },
      ...(raid && { raid: [raid.site.id, raid.wave, raid.left, Math.max(0, Math.ceil((raid.until - w.tick) / 60))] }),
      news: squad.news.splice(0),
    };
  }
}
