import { Dungeon, dungeonCardPick, partyScale } from './dungeon.js';
import { applyCombatLessons } from './combat-experience.js';
import { DT, DECIDE_EVERY, MAX_HP, SPIRIT_MAX, WEAPONS, SPELLS, CLOAKS } from './constants.js';
import { createWorld, angleDiff, closestOnSegment, foeOf, rad, step } from './sim.js';
import { initDungeonWorld, liveMonsters, spawnMonster } from './monsters.js';
import { makeRng } from './rng.js';
import { isWeaponKind } from './arcana.js';
import { QUEST_BY_ID, QUEST_ITEMS, questEquip, questLevel, questProgress } from './quest-data.js';

const HW = 690, HH = 940;
const START_Y = 803;
const limit = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function approach(f, point, pace = 1) {
  const x = point.x - f.x, y = point.y - f.y;
  const d = Math.max(40, Math.hypot(x, y));
  return { aimAt: Math.atan2(y, x), mx: x / d * pace, my: y / d * pace };
}

function escapeDanger(world, f, aim) {
  let best = null;
  let priority = 0;
  for (const h of world.dangers) {
    if (h.team === f.team || h.ring !== undefined || h.k < 0.45) continue;
    const point = h.x2 === undefined ? h : closestOnSegment(f.x, f.y, h.x, h.y, h.x2, h.y2, {});
    const dx = f.x - point.x, dy = f.y - point.y;
    const d = Math.hypot(dx, dy);
    const padding = h.r + rad(f) + (h.bolt ? 3 : 19);
    const weight = (1 - d / padding) * h.k;
    if (weight <= priority) continue;
    priority = weight;
    best = d > 10 ? { x: dx / d, y: dy / d } : { x: -Math.sin(aim), y: Math.cos(aim) };
  }
  return best;
}

function questPlan(mission) {
  const room = { kind: 'outdoor', hw: HW, hh: HH, traps: [], props: [] };
  let id = 1;
  const row = (stage) => {
    for (const [dx, dy, kind] of [[-96, 110, 'candles'], [96, 110, 'candles'], [-135, -70, 'urn'], [125, -100, 'urn']]) {
      room.props.push({ id: id++, kind, x: stage.x + dx, y: stage.y + dy, r: kind === 'urn' ? 18 : 0, hp: 12 });
    }
  };
  mission.stages.forEach(row);
  if (mission.branch) row(mission.branch.stage);
  return { dungeon: mission.biome, mission, rooms: [room] };
}

export class QuestRun extends Dungeon {
  constructor({ mission, vessels, profiles, seed }) {
    const plan = questPlan(QUEST_BY_ID[mission]);
    const members = vessels.map((v, side) => ({
      ...v, look: { ...v.look }, loadout: { ...v.loadout }, params: v.params.slice(),
      health: MAX_HP + 15 * Math.min(6, questLevel(questProgress(profiles[side]).xp)),
    }));
    super({ vessels: members, seed, plan, learn: members.map((_, i) => i) });
    this.profiles = profiles.map(questProgress);
    this.earned = this.vessels.map(() => []);
    this.lessons = this.vessels.map(() => []);
    this.pending = this.vessels.map(() => null);
    this.manualUntil = this.vessels.map(() => 0);
    this.examples = this.vessels.map(() => []);
    this.launches = this.vessels.map(() => ({}));
    this.drops = [];
    this.dropId = 0;
    this.stage = 0;
    this.sideTrail = false;
    this.discovered = null;
    this.kills = 0;
    this.rng = makeRng(seed ^ 0x48bc144b);
  }

  get mission() { return this.plan.mission; }
  get waypoint() { return this.sideTrail ? this.mission.branch.stage : this.mission.stages[this.stage]; }
  get timeLeft() { return this.phase === 'fight' ? Math.max(0, 75 - this.phaseT) : 0; }
  get canEquip() { return !this.result && ['walk', 'fork', 'camp'].includes(this.phase); }

  enterRoom(i) {
    this.roomIndex = i;
    const R = this.room;
    this.roomTraps = R.traps;
    const fighters = this.vessels.map((v, side) => ({
      name: v.name, look: v.look, loadout: v.loadout, team: 0, hp: v.health,
      x: (side - (this.vessels.length - 1) / 2) * 49, y: START_Y - 15 * (side % 2), aim: -Math.PI / 2,
    }));
    const w = createWorld({ fighters, seed: this.seed, hitstop: true });
    w.room = { hw: R.hw, hh: R.hh };
    w.borderR = 99999;
    w.props = R.props.map((prop) => ({ ...prop }));
    w.delveParty = {};
    w.delveEnemy = {};
    w.delveFighting = false;
    w.delveCombatTime = 0;
    initDungeonWorld(w, partyScale(fighters.length, { hp: 0.86, dmg: 0.78 }));
    w.fighters.forEach((f, side) => {
      const rank = Math.min(6, (this.vessels[side].health - MAX_HP) / 15);
      f.delve = { damage: 1 + rank * 0.07, killHeal: rank * 2, spiritRegen: 1 + rank * 0.035 };
    });
    this.world = w;
    this.phase = 'walk';
    this.phaseT = 0;
  }

  chooseRoute(takeBranch) {
    if (this.phase !== 'fork') return false;
    this.sideTrail = takeBranch === true;
    if (!this.sideTrail) this.stage += 1;
    this.setPhase('walk');
    return true;
  }

  setPhase(phase) {
    this.phase = phase;
    this.phaseT = 0;
    this.world.delveFighting = phase === 'fight';
  }

  command(side, card, x, y) {
    this.manualUntil[side] = this.world.time + 8;
    return this.setCommand(side, card, x, y);
  }

  equip(side, id) {
    const v = this.vessels[side];
    const f = this.world.fighters[side];
    if (!this.canEquip || !v || !questEquip(v, this.profiles[side], id)) return false;
    f.look = v.look;
    f.loadout = v.loadout;
    f.weapon = WEAPONS[v.loadout.weapon];
    f.spell = SPELLS[v.loadout.spell];
    f.cloak = CLOAKS[v.loadout.cloak];
    return true;
  }

  drop(side, item, point) {
    if (this.profiles[side].items.includes(item) || this.drops.some((d) => d.side === side && d.item === item)) return;
    this.drops.push({ id: ++this.dropId, item, side, x: point.x, y: point.y });
  }

  collect(side, dropId) {
    if (!this.canEquip) return false;
    const drop = this.drops.find((d) => d.id === dropId && d.side === side);
    const f = this.world.fighters[side];
    if (!drop || !f || f.st === 'dead') return false;
    this.pending[side] = drop.id;
    return true;
  }

  travel(f) {
    if (this.phase === 'fork') return {};
    const p = this.waypoint;
    return approach(f, { x: p.x + (f.side - (this.vessels.length - 1) / 2) * 45, y: p.y + f.side % 2 * 24 });
  }

  action(f) {
    if (f.st === 'dead') return {};
    const side = f.side;
    if (this.phase !== 'fight') {
      const loot = this.drops.find((d) => d.id === this.pending[side]);
      if (loot) return approach(f, loot);
      return this.phase === 'walk' ? this.travel(f) : {};
    }
    if (this.world.tick % 90 === 0 && this.world.time >= this.manualUntil[side]) {
      const pick = dungeonCardPick(this.world, side, this.vessels[side]);
      if (pick && pick.card !== f.cmd) this.setCommand(side, pick.card);
    }
    this.placeMark(side);
    return this.combatAction(this.world, side, this.controllers[side].think(this.world, side));
  }

  combatAction(world, side, action) {
    const f = world.fighters[side];
    const foe = foeOf(world, f);
    if (!foe.mon || foe.st === 'dead') return {};
    // Close to the encounter even with a fresh mind, then let learned steering,
    // targeting and evasions take over more of the vessel's movement.
    const d = dist(f, foe);
    const aim = Math.atan2(foe.y - f.y, foe.x - f.x);
    const gap = f.weapon.reach + rad(foe);
    const aligned = Math.abs(angleDiff(aim, f.aim)) < f.weapon.arc * 0.45;
    const move = d > gap * 0.88 ? approach(f, foe, 1) : {};
    const lessons = this.vessels[side].lessons || 0;
    const blend = Math.min(0.62, 0.16 + lessons * 0.026) * (d > gap + 60 ? 0.32 : 1);
    const preferAim = action.aimAt ?? f.aim + (action.turn || 0);
    const escape = escapeDanger(world, f, aim);
    const evasive = escape ? limit(0.61 + (action.unmark || 0) * 0.24, 0.50, 0.87) : 0;
    const ranged = f.spell.range || f.spell.r || f.spell.length || gap * 1.5;
    const heal = f.loadout.spell === 'mend';
    const spell = heal ? f.hp < f.maxHp * 0.57 : aligned && d <= ranged
      && (action.cast || (foe.mon.boss && d > gap + 45 && !foe.hidden));
    return {
      ...action,
      aimAt: aim + limit(angleDiff(preferAim, aim), -0.75, 0.75) * blend,
      mx: ((move.mx || 0) * (1 - blend) + limit(action.mx || 0, -1, 1) * blend) * (1 - evasive) + (escape?.x || 0) * evasive,
      my: ((move.my || 0) * (1 - blend) + limit(action.my || 0, -1, 1) * blend) * (1 - evasive) + (escape?.y || 0) * evasive,
      attack: !escape && d <= gap && aligned && (action.attack || this.phaseT > 3 || lessons < 3),
      cast: !escape && spell,
    };
  }

  tick(out) {
    if (this.result) return;
    const w = this.world;
    this.totalTime += DT;
    this.phaseT += DT;
    if (w.tick % DECIDE_EVERY === 0) {
      w.fighters.slice(0, this.vessels.length).forEach((f, i) => { this.acts[i] = this.action(f); });
    }
    if (this.phase === 'fight') {
      w.delveCombatTime = this.phaseT;
      this.experience.beforeStep(w, this.acts, this.controllers, this.marks,
        (world, side, act) => this.combatAction(world, side, act));
    }
    const events = step(w, this.acts);
    if (this.phase === 'fight') {
      this.experience.afterStep(w, events);
      this.studyEvents(events);
    }
    for (const event of events) {
      this.tally(event);
      if (event.type === 'ko' && w.fighters[event.who]?.mon) this.onKill(w.fighters[event.who]);
      out.push(event);
    }
    const team = w.fighters.slice(0, this.vessels.length);
    for (const f of team) {
      if (f.st === 'dead') continue;
      const nearby = this.drops.filter((drop) => drop.side === f.side && dist(f, drop) < 48);
      for (const drop of nearby) {
        this.profiles[f.side].items.push(drop.item);
        this.earned[f.side].push(drop.item);
        this.drops = this.drops.filter((d) => d !== drop);
        if (this.pending[f.side] === drop.id) {
          const next = this.phase === 'camp' && this.drops.filter((d) => d.side === f.side).sort((a, b) => dist(f, a) - dist(f, b))[0];
          this.pending[f.side] = next ? next.id : null;
        }
        out.push({ type: 'questLoot', side: f.side, item: drop.item });
      }
    }
    if (!team.some((f) => f.st !== 'dead') && !(this.phase === 'fight' && !liveMonsters(w).length)) {
      this.finishQuest(false, out);
      return;
    }
    if (this.phase === 'walk' && team.some((f) => f.st !== 'dead' && dist(f, this.waypoint) < 70)) {
      this.startEncounter(out);
    } else if (this.phase === 'fight') {
      if (!liveMonsters(w).length) this.clearEncounter(out);
      else if (this.timeLeft <= 0) this.finishQuest(false, out);
    } else if (this.phase === 'camp' && (this.phaseT >= 2.5 && !this.pending.some(Boolean) || this.phaseT > 13)) {
      this.departCamp(out);
    }
  }

  startEncounter(out) {
    const p = this.waypoint;
    this.setPhase('fight');
    const lv = this.mission.needs.length ? 1 : 0;
    this.world.scale = partyScale(this.vessels.length, {
      hp: 0.86 + lv * 0.08, dmg: p.boss ? 0.72 : 0.78 + lv * 0.12, pace: 1 + lv * 0.04,
    });
    this.world.encounter = { x: p.x, y: p.y - 100, radius: p.boss ? 415 : 310 };
    if (p.boss) {
      this.world.scale.bossHp *= 0.57;
      this.world.scale.dmg *= 0.82;
      this.world.scale.adds *= 0.54;
    }
    p.enemies.forEach((kind, i) => {
      const x = p.x + (i - (p.enemies.length - 1) / 2) * 85;
      const y = p.y - 118 - i % 2 * 50;
      const f = spawnMonster(this.world, kind, x, y, 0.42 + i * 0.10);
      if (kind === p.boss) out.push({ type: 'bossIntro', who: f.side, boss: kind });
    });
    out.push({ type: 'begin' });
  }

  onKill(f) {
    this.kills += 1;
    for (const [side, profile] of this.profiles.entries()) {
      if (this.world.fighters[side].st === 'dead') continue;
      const pool = this.mission.loot.filter((id) => QUEST_ITEMS[id] && !profile.items.includes(id) &&
        !this.drops.some((d) => d.side === side && d.item === id));
      profile.dry = Math.min(11, profile.dry + 1);
      if (!pool.length || profile.dry < 3 || (profile.dry < 11 && this.rng.next() >= 0.14 + 0.027 * profile.dry)) continue;
      profile.dry = 0;
      this.drop(side, this.rng.pick(pool), f);
    }
  }

  studyEvents(events) {
    for (const event of events) {
      const index = event.type === 'swing' ? 3 : event.type === 'cast' ? 5 : -1;
      const controller = this.controllers[event.who];
      if (index >= 0 && controller) {
        const brain = controller.brain;
        const correction = limit((0.82 - brain.out[index]) * 0.16, 0, 0.19);
        this.launches[event.who][index] = {
          tick: this.world.tick, lesson: [brain.head, index, correction, Array.from(brain.feat)],
        };
      }
      if (event.type !== 'hit' || !this.world.fighters[event.to]?.mon || !this.examples[event.by]) continue;
      const action = isWeaponKind(event.kind) ? 3 : 5;
      const launch = this.launches[event.by][action];
      const examples = this.examples[event.by];
      if (launch && this.world.tick - launch.tick < 180 && launch.lesson[2] > 0.01
        && examples.length < 12 && !examples.includes(launch.lesson)) examples.push(launch.lesson);
    }
  }

  train() {
    this.experience.endStretch();
    for (const [side, v] of this.vessels.entries()) {
      const lessons = [...this.examples[side].splice(0), ...this.experience.lessonsFor(side).splice(0)];
      this.launches[side] = {};
      if (!applyCombatLessons(v.params, lessons, () => true)) continue;
      this.lessons[side].push(lessons);
      v.lessons = (v.lessons || 0) + 1;
    }
  }

  clearEncounter(out) {
    const w = this.world;
    this.train();
    this.roomsCleared += 1;
    this.setPhase('camp');
    for (const key of ['bolts', 'strikes', 'beams', 'tells', 'waves', 'zones', 'lobs', 'arcana', 'shots']) w[key].length = 0;
    for (const f of w.fighters.slice(0, this.vessels.length)) {
      if (f.st === 'dead') {
        f.st = 'free';
        f.stT = 0;
        f.hp = Math.ceil(f.maxHp * 0.45);
        f.kx = f.ky = 0;
      } else f.hp = Math.min(f.maxHp, f.hp + 56);
      f.spirit = SPIRIT_MAX;
      const final = !this.sideTrail && this.stage === this.mission.stages.length - 1;
      if (final && this.mission.reward) this.drop(f.side, this.mission.reward, { x: f.x + 14, y: f.y });
      const nearest = this.drops.filter((d) => d.side === f.side).sort((a, b) => dist(f, a) - dist(f, b))[0];
      if (nearest) this.pending[f.side] = nearest.id;
    }
    out.push({ type: 'questCamp', index: this.stage });
  }

  departCamp(out) {
    if (this.sideTrail) {
      this.discovered = this.mission.branch.find;
      this.sideTrail = false;
      this.stage += 1;
      this.setPhase('walk');
      return;
    }
    if (this.stage === this.mission.stages.length - 1) { this.finishQuest(true, out); return; }
    if (this.mission.branch?.after === this.stage) this.setPhase('fork');
    else { this.stage += 1; this.setPhase('walk'); }
  }

  finishQuest(won, out) {
    if (this.result) return;
    this.train();
    this.setPhase('end');
    this.result = {
      mission: this.mission.id, won, found: this.discovered, kills: this.kills, camps: this.roomsCleared,
      xp: this.roomsCleared * 16 + this.kills * 3 + (won ? 45 : 0),
    };
    out.push({ type: 'questEnd' });
  }

  award(side) {
    return {
      ...this.result, items: this.earned[side], lessons: this.lessons[side],
      dry: this.profiles[side].dry, loadout: this.vessels[side].loadout, look: this.vessels[side].look,
    };
  }

  layout() {
    return { ...super.layout(), terrain: this.mission.terrain, mission: this.mission.id };
  }

  snapshot(withLayout = false) {
    const snap = super.snapshot(withLayout);
    const p = this.waypoint;
    snap.q = {
      stage: this.stage, x: p.x, y: p.y, objective: p.name, branch: this.sideTrail,
      drops: this.drops, earned: this.earned, kills: this.kills, cleared: this.roomsCleared,
      boss: p.boss || null, found: this.discovered, ready: this.canEquip,
      loadouts: this.vessels.map((v) => [v.look, v.loadout, v.health]),
    };
    return snap;
  }
}

export function applyQuestAward(quest, id, award) {
  const p = quest.progress;
  if (!award || p.receipts.includes(id) || !Object.hasOwn(QUEST_BY_ID, award.mission)) return null;
  p.receipts = [...p.receipts.slice(-49), id];
  const before = questLevel(p.xp);
  p.xp += award.xp;
  p.items = [...new Set([...p.items, ...award.items])];
  p.dry = award.dry;
  if (award.found && !p.found.includes(award.found)) p.found.push(award.found);
  if (award.won && !p.completed.includes(award.mission)) p.completed.push(award.mission);
  for (const batch of award.lessons) {
    if (applyCombatLessons(quest.slot.mind.params, batch, () => true)) quest.slot.mind.combat += 1;
  }
  const v = quest.slot.vessel;
  for (const [type, value] of Object.entries(award.loadout)) questEquip(v, p, `${type}:${value}`);
  for (const [type, key] of [['kind', 'kind'], ['wool', 'wool'], ['cloakDye', 'cloak']]) questEquip(v, p, `${type}:${award.look[key]}`);
  return { before, level: questLevel(p.xp) };
}
