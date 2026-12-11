import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuest } from '../server/quest.js';
import { ALL, TYPE_INDEX, TYPE_LIST } from '../public/js/sim/bestiary.js';
import { createMind, decodeParams } from '../public/js/sim/brain.js';
import { dungeonView } from '../public/js/sim/dungeon.js';
import { initDungeonWorld, spawnMonster } from '../public/js/sim/monsters.js';
import { QUEST_CHART_VIEWS, QUEST_FRONTIER, QUEST_FRONTIER_CAMPS, QUEST_FRONTIER_ROADS, QUEST_SUBAREAS, questSubarea } from '../public/js/sim/quest-frontier.js';
import { questLocalEnemies } from '../public/js/sim/quest-encounters.js';
import { QUEST_AREA_CHARTS, QUEST_BOUNDS, QUEST_CORE_EDGE, QUEST_CAMPS, QUEST_CAMP_RADIUS, QUEST_HALF, QUEST_LANDMARKS, QUEST_PIERS, QUEST_RADIUS, QUEST_REGIONS, QUEST_START_CAMP, QUEST_TILE, Tidelands, questCamp, questCampById, questEnemiesAt, questMarch, questMoveInput, questRegion, questShore } from '../public/js/sim/quest-data.js';
import { QUEST_FRONTIER_VISITORS, QUEST_WILDLIFE } from '../public/js/sim/quest-wildlife.js';
import { HOLD_HALF_H, QUEST_RAID_SITES, QUEST_STRONGHOLDS, QUEST_TIDESTONES, strongholdHeart, strongholdWalls } from '../public/js/sim/quest-sites.js';
import { QUEST_PROPS, QUEST_PROP_VARIANTS } from '../public/js/sim/quest-scenery.js';
import { BARGE, QUEST_CLEARINGS, SLUICE, WEBBED_HALL } from '../public/js/sim/quest-adventures.js';
import { QUEST_FEUD_TICKS, QUEST_RAID_WAVES, QuestWorld } from '../public/js/sim/quest.js';
import { makeRng } from '../public/js/sim/rng.js';
import { applyDamage, createWorld, rad, releaseSpell, step, wallCut } from '../public/js/sim/sim.js';
import { battleReceipt, combatContext, learnFromCombat, loadState, vesselForFight } from '../public/js/store.js';

const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const state = loadState(null);
const spec = (i = 1) => {
  const draft = vesselForFight(state.slots[0]);
  return { ...draft, name: `Vessel ${i}`, botId: String(i), study: `study-${i}`, params: decodeParams(draft.params) };
};

function occupy(field, squad, x, y) {
  squad.center = { x, y };
  for (const unit of squad.members) field.restoreUnit(squad, unit);
  field.world.indexBodies();
}

function drive(field, squad, x, y, ticks) {
  for (let i = 0; i < ticks; i++) {
    if (i % 12 === 0) field.input(squad.key, squad.seq + 1, x, y);
    field.tick();
  }
}

test('both Lantern Barge routes work through normal movement and unlock the return ferry', () => {
  for (const [branch, route] of BARGE.routes.entries()) {
    const field = new QuestWorld();
    field.nextRaid = Infinity;
    const squad = field.addSquad('escort', [1, 2, 3, 4, 5].map(spec));
    assert.equal(field.expeditions.interact(squad, 'barge'), false, 'the dock cannot be used remotely');
    occupy(field, squad, BARGE.dock.x, BARGE.dock.y);
    assert.equal(field.expeditions.interact(squad, 'barge'), true);
    let maxBoarders = 0;
    for (let i = 0; i < 3300 && squad.barge; i++) {
      const aim = squad.barge.route < 0 ? route.choice : field.expeditions.boat(squad.barge);
      const dx = aim.x - squad.center.x, dy = aim.y - squad.center.y, d = Math.hypot(dx, dy);
      if (i % 6 === 0) field.input(squad.key, squad.seq + 1, d > 57 ? dx / d : 0, d > 57 ? dy / d : 0);
      field.tick();
      if (squad.barge?.route >= 0) assert.equal(squad.barge.route, branch);
      if (squad.barge) maxBoarders = Math.max(maxBoarders, squad.barge.sides.size);
    }
    assert.ok(maxBoarders >= route.waves.reduce((sum, count) => sum + count, 0));
    assert.ok(squad.passages.has('barge'), route.name);
    assert.ok(squad.xp >= 420);
    const before = squad.members.map(({ f }) => f.hp);
    assert.equal(field.expeditions.interact(squad, 'ferry'), true);
    assert.deepEqual(squad.center, BARGE.dock);
    assert.deepEqual(squad.members.map(({ f }) => f.hp), before);
    assert.equal(field.expeditions.interact(squad, 'ferry'), false, 'crossings have a short cooldown');
  }
});

test('an interrupted escort restores its route, hull, and unresolved boarders', () => {
  const field = new QuestWorld();
  const squad = field.addSquad('escort', [spec()]);
  occupy(field, squad, BARGE.dock.x, BARGE.dock.y);
  field.expeditions.interact(squad, 'barge');
  occupy(field, squad, BARGE.routes[0].choice.x, BARGE.routes[0].choice.y);
  field.expeditions.updateBarge(squad);
  while (!squad.barge.wave) {
    squad.center = field.expeditions.boat(squad.barge);
    field.expeditions.updateBarge(squad);
  }
  squad.barge.hp = 72;
  const saved = field.saveSquad(squad);
  const next = new QuestWorld();
  const resumed = next.loadSquad('escort', saved);
  assert.equal(resumed.barge.hp, 72);
  assert.equal(resumed.barge.route, 0);
  assert.equal(resumed.barge.distance, squad.barge.distance);
  assert.equal(resumed.barge.pending.length, BARGE.routes[0].waves[0]);
  next.expeditions.updateBarge(resumed);
  assert.equal(resumed.barge.sides.size, BARGE.routes[0].waves[0]);
  next.removeSquad('escort');
  assert.equal([...next.actors].filter((f) => f.mon).length, 0);
});

test('the Abbey Sluice stays open across departures and the Webbed Hall responds to the squad’s tactics', () => {
  const journal = new Map();
  const packets = [];
  const quest = createQuest({ send: (_, msg) => packets.push(msg), cleanVessel: (v) => v, journal, pump: false });
  const client = { account: 'explorer', ws: { open: true } };
  quest.onMessage(client, { t: 'qHello' });
  quest.onMessage(client, { t: 'qEnter', vessels: [spec()] });
  const field = quest.world;
  let squad = field.players.get('explorer');
  occupy(field, squad, SLUICE.wheel.x, SLUICE.wheel.y);
  quest.onMessage(client, { t: 'qInteract', id: 'wheel' });
  assert.deepEqual(journal.get('explorer').questPassages, ['sluice']);
  quest.onMessage(client, { t: 'qLeave' });
  quest.onMessage(client, { t: 'qEnter', vessels: [spec()] });
  squad = field.players.get('explorer');
  assert.deepEqual(packets.findLast((msg) => msg.t === 'qStart').expeditions.passages, ['sluice']);
  occupy(field, squad, SLUICE.entrances[0].x, SLUICE.entrances[0].y);
  quest.onMessage(client, { t: 'qInteract', id: 'sluice' });
  assert.deepEqual(squad.center, SLUICE.entrances[1]);
  field.idle(120);

  occupy(field, squad, WEBBED_HALL.scouts.x, WEBBED_HALL.scouts.y);
  quest.onMessage(client, { t: 'qInteract', id: 'scouts' });
  occupy(field, squad, WEBBED_HALL.postern[0].x, WEBBED_HALL.postern[0].y);
  quest.onMessage(client, { t: 'qInteract', id: 'postern' });
  assert.deepEqual(squad.center, WEBBED_HALL.postern[1]);
  field.expeditions.updateSiege();
  field.idle(450);
  field.expeditions.updateSiege();
  assert.ok(field.expeditions.web.sides.size > 0, 'the intact web winch calls reinforcements');
  occupy(field, squad, WEBBED_HALL.winch.x, WEBBED_HALL.winch.y);
  quest.onMessage(client, { t: 'qInteract', id: 'winch' });
  const wave = field.expeditions.web.next;
  field.idle(900);
  field.expeditions.updateSiege();
  assert.equal(field.expeditions.web.next, wave, 'the cut winch cannot call another wave');
  quest.onMessage(client, { t: 'qLeave' });
});

test('forest clearings spawn dense packs and minibosses that can wipe five starter vessels', () => {
  const field = new QuestWorld();
  field.nextRaid = Infinity;
  const squad = field.addSquad('party', [1, 2, 3, 4, 5].map(spec));
  for (const site of QUEST_CLEARINGS) {
    const points = [];
    field.map.forTiles(site.x, site.y, site.radius, (tile) => points.push(...tile.points.filter((p) => p.clearing === site.id)));
    assert.equal(points.filter(({ boss }) => boss).length, 2, site.name);
    assert.equal(points.filter(({ boss }) => !boss).length, site.pack, site.name);
    assert.ok(points.every(({ x, y, type }) => !field.map.blocked(x, y, ALL[type].r)), site.name);
  }
  const site = QUEST_CLEARINGS.at(-1);
  occupy(field, squad, site.x, site.y);
  for (let i = 0; i < 2400 && !squad.respawnAt; i++) field.tick();
  assert.ok(squad.respawnAt, 'the standing starter squad was knocked out by the encounter');
  assert.ok(squad.killed > 0, 'the squad fought back');
});

test('Tidelands has continuous paths, solid terrain, and regional populations', () => {
  const map = new Tidelands();
  const tiles = [];
  map.forTiles(0, 0, QUEST_HALF, (tile) => tiles.push(tile));
  assert.equal(tiles.length, 156 * 148);
  const area = (QUEST_BOUNDS.right - QUEST_BOUNDS.left) * (QUEST_BOUNDS.bottom - QUEST_BOUNDS.top);
  assert.ok(area / (2 * QUEST_CORE_EDGE) ** 2 >= 10);
  assert.ok(QUEST_CAMPS.every(({ x, y }) => !map.blocked(x, y, 30)));
  assert.ok(QUEST_LANDMARKS.every((site) => questRegion(site.x, site.y) === site.region && ALL[site.type].boss));
  assert.ok(tiles.some(({ points }) => points.length === 3));
  assert.ok(tiles.some(({ points }) => points.length >= 8));
  assert.ok(tiles.every(({ points }) => points.every(({ type, boss, region, x, y }) => boss || questEnemiesAt(x, y, region).includes(type))));
  for (const kind of ['wall', 'cliff', 'pool']) {
    const solid = tiles.flatMap((tile) => tile.solids).find((b) => b.kind === kind && b.w > 150);
    const start = { x: solid.x, y: solid.y - solid.h / 2 - 55 };
    const moved = map.move(start, 0, solid.h + 110, 23);
    assert.ok(moved.y >= start.y && moved.y < solid.y - solid.h / 2, kind);
    assert.ok(map.cut(start.x, start.y, solid.x, solid.y + solid.h / 2 + 55) < 1, kind);
  }
  const coast = questShore(0);
  assert.ok(map.move({ x: 0, y: coast - 60 }, 0, 200, 23).y < coast);
  const pier = questShore(QUEST_PIERS[1]);
  assert.ok(map.move({ x: QUEST_PIERS[1], y: pier - 65 }, 0, 210, 23).y > pier);
  assert.equal(Math.hypot(...Object.values(questMoveInput(1, 1))), 1);
  const landed = map.place({ x: 0, y: coast + 1400 }, 23);
  assert.ok(!map.blocked(landed.x, landed.y, 23));
});

test('all frontier subareas have five camps, two lairs, two strongholds and four Tidestones', () => {
  const map = new Tidelands();
  const types = new Set();
  const names = new Set();
  for (const [region, { areas }] of Object.entries(QUEST_SUBAREAS)) {
    for (const area of areas) {
      const { camps, lairs, strongholds, stones, bounds } = QUEST_AREA_CHARTS.find(({ id }) => id === area.id);
      const enemies = questLocalEnemies(area);
      assert.equal(camps.length, 5, area.name);
      assert.equal(lairs.length, 2, area.name);
      assert.equal(strongholds.length, 2, area.name);
      assert.equal(stones.length, 4, area.name);
      assert.equal(enemies.length, 2, area.name);
      for (const site of [...camps, ...lairs, ...strongholds, ...stones]) {
        assert.ok(!names.has(site.name), site.name);
        names.add(site.name);
        assert.equal(questRegion(site.x, site.y), region, site.name);
        assert.equal(questSubarea(region, site.x, site.y), area, site.name);
        assert.ok(site.x > bounds.left && site.x < bounds.right && site.y > bounds.top && site.y < bounds.bottom, site.name);
      }
      for (const { type } of lairs) assert.ok(ALL[type].phases[1].attacks.length > ALL[type].phases[0].attacks.length, type);
      for (const { type } of [...lairs, ...strongholds]) assert.ok(ALL[type].boss, type);
      assert.ok(enemies.every((type) => !ALL[type].boss));
      for (const type of [...lairs, ...strongholds].map(({ type }) => type).concat(enemies)) {
        assert.ok(!types.has(type), type);
        types.add(type);
        assert.ok(ALL[type].art.shape && ALL[type].art.motif, type);
      }
      for (const spot of [...camps, ...lairs, ...stones]) {
        assert.ok(!map.blocked(spot.x, spot.y, ALL[spot.type]?.r ?? 30), spot.name);
      }
      for (const hold of strongholds) {
        const heart = strongholdHeart(hold);
        assert.ok(!map.blocked(heart.x, heart.y, ALL[hold.type].r), hold.name);
        assert.equal(map.cut(hold.x, hold.y + HOLD_HALF_H + 140, hold.x, hold.y + 100, 25), 1, hold.name);
        const garrison = [];
        map.forTiles(hold.x, hold.y, 1450, (tile) => garrison.push(...tile.points.filter((p) => p.key.startsWith(`hold:${hold.id}:`))));
        assert.ok(garrison.length >= 12, hold.name);
        assert.deepEqual(new Set(garrison.map((p) => p.type)), new Set(enemies));
        assert.ok(garrison.every((p) => !map.blocked(p.x, p.y, ALL[p.type].r)), hold.name);
      }
    }
  }
  assert.equal(types.size, 144);
  assert.equal(new Set(QUEST_CAMPS.map(({ id }) => id)).size, QUEST_CAMPS.length);
  assert.equal(new Set(QUEST_STRONGHOLDS.map(({ id }) => id)).size, QUEST_STRONGHOLDS.length);
  assert.equal(new Set(QUEST_TIDESTONES.map(({ id }) => id)).size, QUEST_TIDESTONES.length);
});

test('all 29 areas have five additional creatures with different bodies and combat patterns', () => {
  const districts = Object.entries(QUEST_REGIONS).flatMap(([region, { chart, pools }]) =>
    QUEST_SUBAREAS[region]?.areas.map((area) => [area.id, area.x, area.y, questLocalEnemies(area)]) ??
    [[region, ...chart, pools]]);
  assert.equal(districts.length, 29);
  const known = new Set();
  const signatures = new Set();
  const kits = new Set();
  for (const [district, x, y, existing] of districts) {
    const pool = questEnemiesAt(x, y);
    const wildlife = QUEST_WILDLIFE[district];
    assert.equal(wildlife.length, 5, district);
    assert.equal(new Set(wildlife.map(({ body }) => body)).size, 5, district);
    assert.ok(existing.every((type) => pool.includes(type)), district);
    if (QUEST_FRONTIER_VISITORS[district]) assert.ok(pool.includes(QUEST_FRONTIER_VISITORS[district]), district);
    for (const { id, signature } of wildlife) {
      const def = ALL[id];
      assert.ok(!known.has(id) && !signatures.has(signature), id);
      assert.ok(pool.includes(id) && def?.art.wildlife && !def.boss, id);
      assert.equal(def.attacks[0].name, signature);
      assert.notEqual(def.attacks[0].id, def.attacks[1].id);
      const kit = def.attacks.slice(0, 2).map((attack) => attack.id).sort().join('/');
      assert.ok(!kits.has(kit), id);
      for (const attack of def.attacks) if (attack.then) assert.ok(def.attacks.some(({ id }) => id === attack.then));
      known.add(id);
      signatures.add(signature);
      kits.add(kit);
    }
  }
  assert.equal(known.size, 145);
  const last = [...known].at(-1);
  assert.ok(TYPE_INDEX[last] > 255, 'the new roster exceeds the one-byte type range');
  assert.equal(TYPE_LIST[TYPE_INDEX[last]], last);
  const field = new QuestWorld();
  const squad = field.addSquad('scout', [spec()]);
  const monster = spawnMonster(field.world, last, squad.center.x + 200, squad.center.y, 1);
  field.world.indexBodies();
  const { snap } = field.snapshot(squad);
  const view = dungeonView(snap, [squad.members[0].f], { hw: QUEST_HALF, hh: QUEST_HALF, props: [], traps: [] });
  assert.ok(view.fighters.some((f) => f.mon?.type === monster.mon.type));
});

test('each new creature gets into range and uses its signature attack', () => {
  for (const { id } of Object.values(QUEST_WILDLIFE).flat()) {
    const [primary, backup] = ALL[id].attacks;
    const distance = (primary.range[0] + primary.range[1]) / 2;
    const world = createWorld({ fighters: [{ ...spec(), team: 0, x: distance, y: 0 }], seed: 27, hitstop: false });
    world.room = { hw: 1000, hh: 800 };
    world.borderR = 5000;
    initDungeonWorld(world, { hp: 1, dmg: 1 });
    const creature = spawnMonster(world, id, 0, 0, 0.02);
    creature.mon.cd[backup.id] = 30;
    if (primary.then) creature.mon.cd[primary.then] = 30;
    let used = false;
    for (let tick = 0; tick < 600; tick++) {
      step(world, [{}]);
      if (creature.mon.move?.id === primary.id && creature.mon.mp === 1) { used = true; break; }
    }
    assert.ok(used, id);
  }
});

test('Quest spawns every boss in a frontier subarea and awards clears and Tidestones', () => {
  const field = new QuestWorld();
  const squad = field.addSquad('scout', [spec()]);
  const subarea = 'brinesmoke-flats';
  for (const [site, key] of [
    ...QUEST_LANDMARKS.filter((boss) => boss.subarea === subarea).map((boss) => [boss, 'name']),
    ...QUEST_STRONGHOLDS.filter((hold) => hold.subarea === subarea).map((hold) => [hold, 'id']),
  ]) {
    occupy(field, squad, site.x, site.y);
    field.refreshSpawns();
    const boss = [...field.actors].find((f) => f.mon?.type === site.type);
    assert.ok(boss && boss.mon.boss);
    const vessel = squad.members[0].f;
    field.world.indexBodies();
    const { snap } = field.snapshot(squad);
    const view = dungeonView(snap, [vessel], { hw: QUEST_HALF, hh: QUEST_HALF, traps: [], props: [] });
    assert.ok(view.fighters.some((f) => f.mon?.type === site.type && f.mon.boss));
    boss.mon.spawnT = 0;
    boss.hidden = false;
    applyDamage(field.world, boss, vessel, 5000, 1, 0, 0, 0, 'sword');
    field.studyCombat(field.world.events.splice(0));
    assert.ok(field.snapshot(squad).goals.slain.includes(site[key]));
  }
  field.refreshSpawns = () => {};
  const stones = QUEST_TIDESTONES.filter((p) => p.subarea === subarea);
  for (const stone of stones) {
    occupy(field, squad, stone.x, stone.y);
    for (let i = 0; i < 15; i++) field.attune(squad);
  }
  const status = field.snapshot(squad);
  assert.equal(status.bosses, 4);
  assert.deepEqual(status.goals.stones, stones.map(({ id }) => id));
  assert.ok(field.takeRewards(squad).xp >= 790);
});

test('the frontier has regional camps and chart views, with existing camp coordinates intact', () => {
  const map = new Tidelands();
  const routePoints = new Set(QUEST_FRONTIER_ROADS.flatMap(([, , points]) => points.map(([x, y]) => `${x},${y}`)));
  assert.deepEqual([QUEST_START_CAMP.x, QUEST_START_CAMP.y], [1120, 15500]);
  for (const { id, region, x, y } of QUEST_FRONTIER_CAMPS) {
    assert.ok(routePoints.has(`${x},${y}`), id + ' has a road');
    assert.ok(!map.blocked(x, y, 30), id + ' has clear ground');
    assert.equal(questRegion(x, y), region);
    const { left, top, right, bottom } = QUEST_CHART_VIEWS.find((view) => view.id === region).bounds;
    assert.ok(x > left && x < right && y > top && y < bottom, id + ' fits its chart');
  }
  for (const [id, region] of Object.entries(QUEST_FRONTIER)) {
    assert.equal(questRegion(...region.chart), id, region.name);
    assert.ok(QUEST_LANDMARKS.some((site) => site.region === id), region.name + ' has a landmark');
    const { areas } = QUEST_SUBAREAS[id];
    assert.equal(new Set(areas.map(({ color }) => color)).size, 3);
    for (const area of areas) {
      assert.equal(questRegion(area.x, area.y), id, area.name);
      assert.equal(questSubarea(id, area.x, area.y), area);
    }
  }
  assert.equal(questMarch(map, { x: 0, y: QUEST_BOUNDS.top + 90 }, { x: 0, y: -1 }, 1).y, QUEST_BOUNDS.top + QUEST_RADIUS);
  assert.ok(map.tiles.size < 160, 'checking camps never loads the entire expanded map');
});

test('a squad crosses from the old map into Caskshore without rejoining or respawning', () => {
  const field = new QuestWorld();
  const squad = field.addSquad('scout', [spec()]);
  occupy(field, squad, -23400, 2175);
  assert.equal(questRegion(squad.center.x, squad.center.y), 'woods');
  drive(field, squad, -1, 0, 165);
  const snapshot = field.snapshot(squad);
  assert.equal(snapshot.region, 'cask');
  assert.equal(snapshot.spawn, 1);
  assert.equal(squad.members[0].f.st === 'dead', false);
});

test('scenery uses all ten variants per family and solid footprints match the shared map', () => {
  const world = new Tidelands(), client = new Tidelands(), variants = new Map(), tiles = [];
  world.forTiles(0, 0, QUEST_HALF, (tile) => tiles.push(tile));
  let edgeRock = null;
  for (const tile of tiles) for (const p of tile.props) {
    const kind = QUEST_PROPS[p.kind];
    if (!variants.has(p.kind)) variants.set(p.kind, new Set());
    variants.get(p.kind).add(p.variant);
    if (!kind.w) {
      assert.equal(p.hit, null);
      continue;
    }
    assert.ok(tile.solids.includes(p.hit));
    assert.ok(world.blocked(p.x, p.y, 0), p.kind);
    if (!edgeRock && p.kind === 'rock' && tile.tx > -24 && p.x - p.hit.w / 2 - tile.x < 19) {
      edgeRock = { p, tile };
    }
  }
  assert.equal(variants.size, Object.keys(QUEST_PROPS).length);
  for (const [kind, used] of variants) assert.equal(used.size, QUEST_PROP_VARIANTS, kind);
  assert.ok(edgeRock, 'the generated map includes a rock beside a chunk boundary');
  if (edgeRock) {
    const { p, tile } = edgeRock;
    assert.ok(world.blocked(tile.x - 1, p.y, 23), 'a rock blocks from the neighboring chunk');
    assert.ok(world.cut(p.x - p.hit.w, p.y, p.x + p.hit.w, p.y) < 1);
    assert.ok(world.move({ x: p.x - p.hit.w - 23, y: p.y }, p.hit.w * 2 + 46, 0, 23).x < p.x);
  }
  for (const [x, y] of [[0, 0], [0, 10], [9, 3], [-8, -6]]) {
    const a = world.tile(x, y), b = client.tile(x, y);
    assert.deepEqual(b.props, a.props);
    assert.deepEqual(b.roads, a.roads);
    assert.equal(b.x, x * QUEST_TILE);
    assert.equal(b.y, y * QUEST_TILE);
  }
});

// Put a real Wall cast beside a boulder with a vessel-sized gap on the caster's side.
function raiseWallByRock(field, caster, bodyRadius) {
  const { world, map } = field;
  let spot;
  map.forTiles(0, 0, 1700, (tile) => {
    if (spot) return;
    for (const rock of tile.props) {
      if (rock.kind !== 'rock') continue;
      const y = rock.y, x = rock.x - rock.hit.w / 2 - bodyRadius - 5;
      const wallX = x - 3, casterX = wallX - caster.spell.range;
      const guideX = wallX - 48;
      const pushedX = wallX + caster.spell.thick / 2 + bodyRadius;
      if (map.cut(casterX, y, x, y, bodyRadius + 2) < 1 || map.blocked(guideX, y, 24)) continue;
      if (!map.blocked(pushedX, y, bodyRadius)) continue;
      spot = { x, y, wallX, guideX, casterX };
      break;
    }
  });
  assert.ok(spot, 'an open approach to a solid rock');
  Object.assign(caster, { x: spot.casterX, y: spot.y, aim: 0 });
  releaseSpell(world, caster);
  return spot;
}

test('vessels regroup through a friendly Wall without being pushed inside a rock', () => {
  const field = new QuestWorld();
  const casterSpec = spec(1);
  casterSpec.loadout = { ...casterSpec.loadout, spell: 'wall' };
  const squad = field.addSquad('a', [casterSpec, spec(2)]);
  field.refreshSpawns = () => {};
  for (const f of field.actors) if (f.mon) field.remove(f.side);
  const [caster, ally] = squad.members.map(({ f }) => f);
  const { x, y, wallX, guideX, casterX } = raiseWallByRock(field, caster, rad(ally));
  Object.assign(ally, { x, y });
  squad.center = { x: guideX, y };

  for (let i = 0; i < 110; i++) {
    field.tick();
    assert.ok(!field.map.blocked(ally.x, ally.y, rad(ally)), 'a wall cannot push an ally into the rock');
  }
  assert.ok(ally.x < wallX, 'the vessel crosses while the wall is still standing');
  assert.equal(field.world.walls.length, 1);
  assert.ok(wallCut(field.world, casterX, y, x, y) < 1, 'the wall still blocks attacks');
});

test('a Wall cannot push a monster inside solid scenery', () => {
  const field = new QuestWorld();
  const casterSpec = spec();
  casterSpec.loadout = { ...casterSpec.loadout, spell: 'wall' };
  const squad = field.addSquad('a', [casterSpec]);
  const caster = squad.members[0].f;
  const { x, y } = raiseWallByRock(field, caster, 17);
  const monster = spawnMonster(field.world, 'saltcrab', x, y, 0);
  step(field.world, {});
  assert.ok(!field.map.blocked(monster.x, monster.y, rad(monster)), 'wall displacement respects terrain');
});

test('five Draft vessels follow the circle across a region edge and regroup', () => {
  const field = new QuestWorld();
  const squad = field.addSquad('captain', Array.from({ length: 5 }, (_, i) => spec(i + 1)));
  const start = { x: 7210, y: 0 };
  occupy(field, squad, start.x, start.y);
  const before = questRegion(start.x, start.y);
  // The circle crosses from Alderwood into Reedwater on the same world clock.
  drive(field, squad, 1, 0, 265);
  const after = field.snapshot(squad);
  assert.notEqual(after.region, before);
  assert.equal(after.spawn, 1);
  assert.equal(after.mine.length, 5);
  assert.ok(field.world.tick >= 265);
  assert.ok(length(squad.center, start) > 800);
  // Simulate enemies no longer being near the center, so every mind regroups.
  for (const f of field.actors) if (f.mon) { f.st = 'dead'; f.hp = 0; }
  const refreshSpawns = field.refreshSpawns;
  field.refreshSpawns = () => {};
  drive(field, squad, 0, 0, 180);
  field.refreshSpawns = refreshSpawns;
  assert.ok(squad.members.every(({ f }) => length(f, squad.center) < QUEST_RADIUS + 35));
});

test('nearby players see the same enemy health and both contributors earn regular XP', () => {
  const field = new QuestWorld(10);
  const a = field.addSquad('a', [spec(1)]);
  const b = field.addSquad('b', [spec(2)]);
  const far = field.addSquad('far', [spec(3)]);
  occupy(field, a, 0, 0);
  occupy(field, b, 180, 40);
  occupy(field, far, -8000, 8000);
  const m = spawnMonster(field.world, 'saltcrab', 95, 0, 0);
  field.world.indexBodies();
  const hpOn = (s) => s.snap.f[s.ids.indexOf(m.side)][3];
  const before = hpOn(field.snapshot(a));
  applyDamage(field.world, m, a.members[0].f, 11, 1, 0, 0, 0, 'sword');
  field.studyCombat(field.world.events.splice(0));
  const actual = field.snapshot(a);
  assert.ok(hpOn(actual) < before);
  assert.equal(hpOn(actual), hpOn(field.snapshot(b)));
  assert.ok(!field.snapshot(far).ids.includes(m.side));
  assert.ok(actual.ids.includes(b.members[0].f.side));
  assert.equal(actual.guides.length, 1);

  const roster = new Map(actual.metadata);
  const view = dungeonView(actual.snap, actual.ids.map((id) => roster.get(id)), { hw: QUEST_HALF, hh: QUEST_HALF, props: [], traps: [] });
  assert.equal(view.fighters[actual.ids.indexOf(m.side)].hp, hpOn(actual));

  applyDamage(field.world, m, b.members[0].f, 9000, 1, 0, 0, 0, 'sword');
  field.studyCombat(field.world.events.splice(0));
  const reward = field.takeRewards(a);
  assert.ok(reward.xp > 0);
  assert.equal(field.takeRewards(b).xp, reward.xp);
  assert.equal(field.takeRewards(far).xp, 0);
  assert.equal(field.takeRewards(a).xp, 0);

  const save = loadState({ progress: { xp: 700 }, quest: { xp: 10_000 } });
  const settle = () => { save.progress.xp += reward.xp; return { xp: reward.xp }; };
  battleReceipt(save, 'quest-field:test', settle);
  battleReceipt(save, 'quest-field:test', settle);
  assert.equal(save.progress.xp, 700 + reward.xp);
  assert.equal(save.quest, undefined);
});

test('nearby Quest guides carry the account name while the HUD roster stays local', () => {
  let now = 0;
  const wire = [];
  const quest = createQuest({
    send: (client, message) => wire.push({ client, ...message }),
    cleanVessel: (v) => v,
    accountName: () => 'Marsh Scout',
    clock: () => now,
    pump: false,
  });
  const account = { ws: { open: true }, account: 'scout' };
  const guest = { ws: { open: true } };
  quest.onMessage(account, { t: 'qHello' });
  quest.onMessage(account, { t: 'qEnter', vessels: [spec(1), spec(2)] });
  quest.onMessage(guest, { t: 'qHello', key: 'e'.repeat(32) });
  quest.onMessage(guest, { t: 'qEnter', vessels: [spec(3)] });
  const guestStart = wire.at(-1);
  assert.equal(guestStart.t, 'qStart');
  assert.deepEqual(guestStart.guides.map((guide) => guide[3]), ['Marsh Scout']);
  assert.deepEqual(guestStart.mine, [guest.questSession.squad.members[0].f.side]);
  assert.equal(guestStart.roster.length, 1);
  assert.ok(account.questSession.squad.members.every(({ f }) => guestStart.ids.includes(f.side)));

  quest.renameAccount(account.account, 'Lantern Scout');
  for (let i = 0; i < 8; i++) quest.advance(now += 17);
  assert.deepEqual(wire.findLast((m) => m.client === guest && m.t === 'qSnap').guides.map((guide) => guide[3]), ['Lantern Scout']);
  assert.deepEqual(wire.findLast((m) => m.client === account && m.t === 'qSnap').guides.map((guide) => guide[3]), ['Guest']);

  occupy(quest.world, account.questSession.squad, -8000, 8000);
  for (let i = 0; i < 8; i++) quest.advance(now += 17);
  assert.deepEqual(wire.findLast((m) => m.client === guest && m.t === 'qSnap').guides, []);
});

test('ordinary Quest combat improves the deployed vessel’s existing Draft mind', () => {
  const save = loadState(null);
  const slot = save.slots[0];
  slot.mind.params = createMind(makeRng(20));
  const fieldspec = { ...vesselForFight(slot), botId: slot.vessel.id, params: slot.mind.params };
  const field = new QuestWorld(90);
  const squad = field.addSquad('a', [fieldspec]);
  field.refreshSpawns = () => {};
  for (const f of field.actors) if (f.mon) field.remove(f.side);
  occupy(field, squad, 0, 0);
  spawnMonster(field.world, 'saltcrab', 0, -103, 0);
  const before = slot.mind.params.slice();
  for (let i = 0; !squad.killed && i < 3000; i++) field.tick();
  const trained = field.takeRewards(squad);
  assert.ok(trained.xp > 0);
  const [[id, lessons]] = trained.lessons;
  assert.equal(id, slot.vessel.id);
  assert.ok(learnFromCombat(save, combatContext(slot), lessons));
  assert.notDeepEqual(slot.mind.params, before);
});

function approachCamp(field, squad, camp) {
  const distance = QUEST_CAMP_RADIUS + 75;
  const approach = [[0, 1], [1, 0], [0, -1], [-1, 0]].find(([dx, dy]) =>
    field.map.cut(camp.x + dx * distance, camp.y + dy * distance, camp.x, camp.y, 24) === 1);
  assert.ok(approach, 'camp has a clear approach');
  const [dx, dy] = approach;
  occupy(field, squad, camp.x + dx * distance, camp.y + dy * distance);
  assert.ok(!squad.camps.has(camp.id));
  drive(field, squad, -dx, -dy, 48);
  assert.ok(squad.camps.has(camp.id));
}

test('a wipe uses the nearest discovered camp and keeps earned XP', () => {
  const found = [];
  const field = new QuestWorld(42, { onCampDiscovered: (s, camp) => found.push([s.key, camp.id]) });
  const haven = questCampById('reedcross');
  const locked = questCampById('herons-rest');
  assert.equal(field.addSquad('locked', [spec()], '', { start: haven.id }), null);
  const squad = field.addSquad('a', [spec()]);
  assert.deepEqual(squad.center, { x: QUEST_START_CAMP.x, y: QUEST_START_CAMP.y });
  assert.deepEqual([...squad.camps], [QUEST_START_CAMP.id]);
  const fighter = squad.members[0].f;
  applyDamage(field.world, fighter, null, 9000, 1, 0, 0, 0, 'sword');
  assert.ok(fighter.hp > 0, 'camps shelter their occupants');

  approachCamp(field, squad, haven);
  assert.deepEqual(found, [['a', haven.id]]);
  const fallen = field.map.place({ x: locked.x - QUEST_CAMP_RADIUS - 85, y: locked.y });
  assert.ok(!questCamp(fallen.x, fallen.y));
  occupy(field, squad, fallen.x, fallen.y);
  squad.xp = 41;
  applyDamage(field.world, squad.members[0].f, null, 9000, 1, 0, 0, 0, 'sword');
  field.tick();
  assert.equal(field.snapshot(squad).respawnCamp, haven.id);
  field.input(squad.key, squad.seq + 1, 1, 0);
  for (let i = 0; i < 240; i++) field.tick();
  assert.equal(squad.spawnCount, 2);
  assert.deepEqual(squad.center, { x: haven.x, y: haven.y });
  assert.deepEqual([...squad.camps], [QUEST_START_CAMP.id, haven.id]);
  assert.equal(field.takeRewards(squad).xp, 41);
  assert.ok(squad.members[0].f.hp > 0);
});

test('Quest rejects a locked departure and restores camp discoveries from the player journal', () => {
  const journal = new Map(), wire = [];
  const makeServer = () => createQuest({
    send: (client, message) => wire.push({ client, ...message }),
    cleanVessel: (v) => v,
    journal,
    pump: false,
  });
  const account = { ws: { open: true }, account: 'test-account' };
  const camp = questCampById('reedcross');
  const fakeDiscovery = [QUEST_START_CAMP.id, camp.id];
  const hello = { t: 'qHello', key: 'a'.repeat(32), camps: fakeDiscovery };
  const enter = { t: 'qEnter', vessels: [spec()], camps: fakeDiscovery };
  const first = makeServer();
  first.onMessage(account, hello);
  assert.deepEqual(wire.at(-1).camps, [QUEST_START_CAMP.id]);
  first.onMessage(account, { t: 'qCamps', camps: fakeDiscovery });
  first.onMessage(account, { ...enter, camp: camp.id });
  assert.equal(wire.at(-1).t, 'qError');
  assert.equal(first.world.players.size, 0);

  first.onMessage(account, enter);
  assert.equal(wire.at(-1).t, 'qStart');
  approachCamp(first.world, account.questSession.squad, camp);
  assert.equal(wire.at(-1).t, 'qCamps');
  assert.equal(wire.at(-1).discovered, camp.id);
  first.onMessage(account, { t: 'qLeave' });

  const restarted = makeServer();
  const guest = { ws: { open: true } }, sameAccount = { ws: { open: true }, account: account.account };
  restarted.onMessage(guest, hello);
  assert.deepEqual(wire.at(-1).camps, [QUEST_START_CAMP.id]);
  restarted.onMessage(sameAccount, { ...hello, key: 'b'.repeat(32) });
  assert.deepEqual(wire.at(-1).camps, fakeDiscovery);
  restarted.onMessage(sameAccount, { ...enter, camp: camp.id });
  assert.equal(wire.at(-1).t, 'qStart');
  assert.deepEqual(wire.at(-1).center, [camp.x, camp.y]);
});

test('completed Tidestones survive leaving and restarting without repeating the reward', () => {
  const camp = questCampById('reedcross');
  const campIds = [QUEST_START_CAMP.id, camp.id];
  const account = { ws: { open: true }, account: 'stone-account' };
  const journal = new Map([[account.account, { questCamps: campIds }]]);
  const wire = [];
  const makeServer = () => createQuest({
    send: (client, message) => wire.push({ client, ...message }),
    cleanVessel: (v) => v,
    journal,
    pump: false,
  });
  const stone = QUEST_TIDESTONES[0];
  const otherStone = QUEST_TIDESTONES[1];
  const hello = { t: 'qHello', key: 'a'.repeat(32), stones: [stone.id] };
  const enter = { t: 'qEnter', vessels: [spec()], camp: camp.id, stones: [stone.id] };
  const first = makeServer();
  first.onMessage(account, hello);
  assert.deepEqual(wire.at(-1).camps, campIds);
  assert.deepEqual(wire.at(-1).stones, []);
  first.onMessage(account, enter);
  assert.deepEqual(wire.at(-1).goals.stones, []);

  const squad = account.questSession.squad;
  occupy(first.world, squad, stone.x, stone.y);
  const fighter = squad.members[0].f;
  fighter.hp = 10;
  for (let i = 0; i < 10; i++) first.world.attune(squad);
  assert.equal(fighter.hp, fighter.maxHp);
  assert.deepEqual(wire.at(-1), { client: account, t: 'qStones', stones: [stone.id] });
  assert.deepEqual(journal.get(account.account), { questCamps: campIds, questStones: [stone.id] });
  occupy(first.world, squad, otherStone.x, otherStone.y);
  first.world.attune(squad);
  first.onMessage(account, { t: 'qLeave' });
  assert.equal(wire.at(-2).t, 'qReward');
  assert.equal(wire.at(-2).xp, 60);

  first.onMessage(account, enter);
  assert.deepEqual(wire.at(-1).goals.stones, [stone.id]);

  const restarted = makeServer();
  const returning = { ws: { open: true }, account: account.account }, guest = { ws: { open: true } };
  restarted.onMessage(guest, hello);
  assert.deepEqual(wire.at(-1).stones, []);
  restarted.onMessage(returning, { ...hello, key: 'b'.repeat(32) });
  assert.deepEqual(wire.at(-1).stones, [stone.id]);
  restarted.onMessage(returning, enter);
  assert.deepEqual(wire.at(-1).goals.stones, [stone.id]);
  const restored = returning.questSession.squad;
  occupy(restarted.world, restored, stone.x, stone.y);
  restored.members[0].f.hp = 10;
  for (let i = 0; i < 10; i++) restarted.world.attune(restored);
  assert.equal(restored.members[0].f.hp, 10);
  assert.equal(restarted.world.takeRewards(restored).xp, 0);
});

test('Quest keeps the same squad on reconnect and resends earned XP until acknowledged', () => {
  let now = 0;
  const wire = [];
  const quest = createQuest({
    send: (client, message) => wire.push({ client, ...message }),
    cleanVessel: (v) => v,
    clock: () => now,
    pump: false,
  });
  const hello = (client, extra = {}) => quest.onMessage(client, { t: 'qHello', key: 'a'.repeat(32), ...extra });
  const first = { ws: { open: true } };
  hello(first);
  quest.onMessage(first, { t: 'qEnter', vessels: [spec(1), spec(1)] });
  assert.equal(wire.at(-1).t, 'qError');
  quest.onMessage(first, { t: 'qEnter', vessels: [spec()] });
  const entry = wire.at(-1);
  assert.equal(entry.t, 'qStart');
  assert.equal(entry.mine.length, 1);
  assert.equal(entry.roster[0].botId, '1');
  const original = first.questSession.squad;
  original.xp = 17;
  quest.onClose(first);
  const second = { ws: { open: true } };
  hello(second, { resume: true, instance: entry.instance });
  const resume = wire.at(-2), reward = wire.at(-1);
  assert.equal(resume.t, 'qStart');
  assert.equal(resume.instance, entry.instance);
  assert.equal(second.questSession.squad, original);
  assert.equal(reward.t, 'qReward');
  assert.equal(reward.xp, 17);
  quest.onMessage(second, { t: 'qAck', id: reward.id });
  hello(second);
  assert.equal(wire.at(-1).t, 'qWelcome');

  quest.onMessage(second, { t: 'qMove', seq: 3, x: 1, y: 0 });
  quest.onMessage(second, { t: 'qMove', seq: 2, x: -1, y: 0 });
  for (let i = 0; i < 10; i++) quest.advance(now += 17);
  const next = wire.findLast(({ t }) => t === 'qSnap');
  assert.ok(next.center[0] > entry.center[0]);
  assert.equal(next.seq, 3);
  assert.deepEqual(next.metadata, []);
  quest.onMessage(second, { t: 'qLeave' });
  assert.equal(wire.at(-1).t, 'qExit');
  assert.equal(quest.world.players.size, 0);
  assert.equal(quest.world.actors.size, 0);
});

test('a closed Quest tab can resume its saved squad after the reconnect window and a server restart', () => {
  let now = 0;
  const wire = [];
  const journal = new Map();
  const makeServer = () => createQuest({
    send: (client, message) => wire.push({ client, ...message }), cleanVessel: (v) => v,
    journal: {
      get: (key) => journal.get(key),
      set: (key, data) => journal.set(key, JSON.parse(JSON.stringify(data))),
    },
    clock: () => now, pump: false,
  });
  const account = { account: 'account', ws: { open: true } };
  const first = makeServer();
  first.onMessage(account, { t: 'qHello', resume: true });
  first.onMessage(account, { t: 'qEnter', vessels: [spec(1), spec(2)] });
  const { instance, center } = wire.at(-1);
  const squad = account.questSession.squad;
  squad.hunt.have = 3;
  squad.members[0].f.hp = 42;
  squad.xp = 17;
  first.onClose(account);
  first.advance(now += 26_000);
  assert.equal(first.world.players.size, 0);
  assert.equal(first.hasRun(account), true);

  const restarted = makeServer();
  const returning = { account: account.account, ws: { open: true } };
  restarted.onMessage(returning, { t: 'qHello', resume: true });
  const resumed = wire.at(-2);
  const reward = wire.at(-1);
  assert.equal(resumed.t, 'qStart');
  assert.equal(resumed.instance, instance);
  assert.deepEqual(resumed.center, center);
  assert.deepEqual(resumed.roster.map(({ botId }) => botId), ['1', '2']);
  assert.equal(returning.questSession.squad.hunt.have, 3);
  assert.equal(returning.questSession.squad.members[0].f.hp, 42);
  assert.equal(reward.t, 'qReward');
  assert.equal(reward.xp, 17);
  restarted.onMessage(returning, { t: 'qAck', id: reward.id });
  restarted.onMessage(returning, { t: 'qLeave' });
  assert.equal(wire.at(-1).t, 'qExit');
  assert.equal(restarted.hasRun(returning), false);
  makeServer().onMessage(returning, { t: 'qHello', resume: true, instance });
  assert.equal(wire.at(-1).t, 'qExit');
});

test('the squad circle slides along walls, takes gates and still crosses rough terrain', () => {
  const map = new Tidelands();
  const hold = QUEST_STRONGHOLDS[0];
  const wall = strongholdWalls(hold).find((b) => b.w > 600);
  assert.ok(map.blocked(wall.x, wall.y, 23), 'stronghold walls are solid');
  const start = { x: wall.x, y: wall.y - 150 };
  const pressed = questMarch(map, start, { x: 0, y: 1 }, 2);
  assert.ok(pressed.y > start.y && pressed.y <= wall.y - wall.h / 2 - QUEST_RADIUS);
  const slid = questMarch(map, pressed, questMoveInput(1, 1), 0.5);
  assert.ok(slid.x > pressed.x && slid.y <= wall.y - wall.h / 2 - QUEST_RADIUS);
  const gate = { x: hold.x, y: hold.y + HOLD_HALF_H + 150 };
  const inside = questMarch(map, gate, { x: 0, y: -1 }, 1.2);
  assert.ok(inside.y < hold.y + HOLD_HALF_H, 'the entry gate stays open');
  const stoneFort = QUEST_STRONGHOLDS.find(({ region }) => region === 'chalk');
  const stoneWall = strongholdWalls(stoneFort).find((b) => b.w > 600);
  assert.ok(map.wallBetween({ x: stoneWall.x, y: stoneWall.y - 120 }, { x: stoneWall.x, y: stoneWall.y + 120 }, 18));

  const tileProps = [];
  map.forTiles(0, 2100, 4800, (tile) => tileProps.push(...tile.solids.filter(({ kind }) => kind === 'pool' || kind === 'boulder')));
  const obstacle = tileProps.find(({ x, y, h }) => !map.wallBetween({ x, y: y - h - 60 }, { x, y: y + h + 60 }, QUEST_RADIUS));
  const onGround = { x: obstacle.x, y: obstacle.y - obstacle.h / 2 - 50 };
  assert.ok(map.blocked(obstacle.x, obstacle.y, 23));
  const crossed = questMarch(map, onGround, { x: 0, y: 1 }, (obstacle.h + 115) / 212);
  assert.ok(crossed.y > obstacle.y + obstacle.h / 2);

  const heart = strongholdHeart(hold);
  const points = [];
  map.forTiles(hold.x, hold.y, 1500, (tile) => points.push(...tile.points.filter((p) => String(p.key).startsWith('hold:'))));
  assert.equal(points.filter((p) => p.boss).length, 1);
  assert.ok(points.length > 12 && points.every((p) => !map.blocked(p.x, p.y, 30)));
  assert.ok(!map.blocked(heart.x, heart.y, 60));
});

test('a vessel cannot recall straight through a stronghold wall', () => {
  const field = new QuestWorld();
  field.refreshSpawns = () => {};
  const squad = field.addSquad('scout', [spec()]);
  const wall = strongholdWalls(QUEST_STRONGHOLDS[0]).find((b) => b.w > 600);
  occupy(field, squad, wall.x, wall.y - 240);
  const unit = squad.members[0];
  const oldY = unit.f.y;
  squad.center = { x: wall.x, y: wall.y + 130 };
  unit.lost = 170;
  field.act(squad, unit, false);
  assert.equal(unit.f.y, oldY);
});

test('raised blades let squads fight, and camps stay safe', () => {
  const field = new QuestWorld(7);
  field.refreshSpawns = () => {};
  const a = field.addSquad('a', [spec(1)], 'Ash');
  const b = field.addSquad('b', [spec(2)], 'Birch');
  occupy(field, a, 0, 0);
  occupy(field, b, 70, 0);
  const [fa, fb] = [a, b].map((squad) => squad.members[0].f);
  fa.iframes = fb.iframes = 0;
  applyDamage(field.world, fb, fa, 5, 1, 0, 0, 0, 'sword');
  field.studyCombat(field.world.events.splice(0));
  assert.equal(field.snapshot(a).foes.length, 0);
  assert.equal(a.feudAt < 0, true, 'squads at peace do not start feuds');

  assert.ok(field.setStance('a', true));
  assert.notEqual(fa.team, fb.team);
  const view = field.snapshot(b);
  assert.deepEqual(view.foes, [fa.side]);
  assert.equal(view.guides[0][5], 1);
  assert.deepEqual(field.roster(b)[0].slice(2, 4), ['Ash', 1]);
  fa.hp = fb.hp = 30;
  for (let i = 0; i < 9000 && fb.st !== 'dead' && fa.st !== 'dead'; i++) field.tick();
  assert.ok(fa.st === 'dead' || fb.st === 'dead', 'the squads fight it out');
  assert.equal(a.duels + b.duels, 1);
  if (fa.st === 'dead') {
    field.tick();
    assert.equal(a.hostile, false, 'a wipe sheathes blades');
  } else {
    assert.ok(!field.setStance('a', false), 'a feud keeps blades raised');
    field.world.tick += QUEST_FEUD_TICKS;
    assert.ok(field.setStance('a', false));
  }
  for (let i = 0; i < 240; i++) field.tick();
  assert.equal(a.members[0].f.team, b.members[0].f.team);

  field.setStance('a', true);
  occupy(field, b, QUEST_START_CAMP.x, QUEST_START_CAMP.y);
  const sheltered = b.members[0].f;
  sheltered.iframes = 0;
  applyDamage(field.world, sheltered, a.members[0].f, 9000, 1, 0, 0, 0, 'sword');
  assert.equal(sheltered.hp, sheltered.maxHp);
});

test('tidestones and raids reward the squad that shows up', () => {
  const field = new QuestWorld(11);
  field.refreshSpawns = () => {};
  const squad = field.addSquad('a', [spec(1)]);

  const stone = QUEST_TIDESTONES[0];
  occupy(field, squad, stone.x, stone.y);
  squad.members[0].f.hp = 10;
  for (let i = 0; i < 200; i++) field.tick();
  const attuned = field.snapshot(squad);
  assert.deepEqual(attuned.goals.stones, [stone.id]);
  assert.ok(attuned.news.some((line) => line.startsWith('Tidestone attuned')));
  assert.equal(squad.members[0].f.hp, squad.members[0].f.maxHp);
  assert.ok(field.takeRewards(squad).xp >= 60);

  field.world.tick = field.nextRaid;
  field.world.tick -= field.world.tick % 15;
  field.tick();
  for (let i = 0; i < 15 && !field.raid; i++) field.tick();
  assert.ok(field.raid, 'a raid is called');
  const site = field.raid.site;
  assert.ok(QUEST_RAID_SITES.includes(site));
  assert.equal(field.snapshot(squad).raid[1], 0);
  occupy(field, squad, site.x, site.y);
  const hp = squad.members[0].f;
  for (let wave = 1; wave <= QUEST_RAID_WAVES; wave++) {
    for (let i = 0; i < 40 && field.raid?.wave !== wave; i++) field.updateRaid();
    assert.equal(field.raid.wave, wave);
    const host = [...field.actors].filter((f) => f.mon?.raid === field.raid.id && f.st !== 'dead');
    assert.equal(host.length, field.raid.left);
    assert.equal(host.some((f) => f.mon.boss), wave === QUEST_RAID_WAVES);
    for (const f of host) { f.hidden = false; f.mon.spawnT = 0; applyDamage(field.world, f, hp, 90000, 1, 0, 0, 0, 'sword'); }
    field.studyCombat(field.world.events.splice(0));
    assert.equal(field.raid.left, 0);
  }
  field.updateRaid();
  assert.equal(field.raid, null);
  assert.equal(squad.raids, 1);
  assert.ok(field.snapshot(squad).news.some((line) => line.startsWith('Raid broken')));
  assert.ok(field.takeRewards(squad).xp >= 450);
});

test('world chat reaches every squad as clean text and is rate limited', () => {
  let now = 0;
  const wire = [];
  const quest = createQuest({ send: (client, message) => wire.push({ client, ...message }), cleanVessel: (v) => v, clock: () => now, pump: false });
  const a = { ws: { open: true } }, b = { ws: { open: true } };
  quest.onMessage(a, { t: 'qHello', key: 'a'.repeat(32) });
  quest.onMessage(a, { t: 'qEnter', vessels: [spec(1)] });
  quest.onMessage(b, { t: 'qHello', key: 'b'.repeat(32) });
  quest.onMessage(b, { t: 'qEnter', vessels: [spec(2)] });
  assert.equal(wire.at(-1).players.length, 1);
  now = 5000;
  quest.onMessage(a, { t: 'qChat', text: '  hello\n\u0007 <b>there</b>  ' + 'x'.repeat(300) });
  quest.onMessage(a, { t: 'qChat', text: 'too soon' });
  quest.onMessage(a, { t: 'qChat', text: '   ' });
  const lines = wire.filter((m) => m.t === 'qChat');
  assert.equal(lines.length, 2);
  assert.deepEqual(new Set(lines.map((m) => m.client)), new Set([a, b]));
  assert.equal(lines[0].id, a.questSession.squad.id);
  assert.ok(lines[0].text.startsWith('hello <b>there</b> x') && lines[0].text.length === 140);

  quest.onMessage(a, { t: 'qStance', hostile: true });
  assert.ok(a.questSession.squad.hostile);
});

test('changing Quest bots at camp keeps the run, existing fighters, and their Draft gear', () => {
  const wire = [];
  const quest = createQuest({ send: (client, message) => wire.push(message), cleanVessel: (v) => v, pump: false });
  const client = { ws: { open: true } };
  const send = (t, fields) => quest.onMessage(client, { t, ...fields });
  const lead = spec(1);
  const spell = { ...spec(2), loadout: { ...spec(2).loadout, spell: 'wall' } };
  send('qHello', { key: 'a'.repeat(32) });
  send('qEnter', { vessels: [lead, spell] });
  const { id, squad } = client.questSession;
  const [retained, removed] = squad.members;
  retained.f.hp = 42;
  squad.hunt.have = 3;
  squad.xp = 15;
  for (const vessels of [[], ['1', '1'], ['unknown'], [lead, spell, spec(3), spec(4), spec(5), spec(6)]]) {
    send('qSquad', { vessels });
    assert.equal(wire.at(-1).t, 'qError');
  }
  send('qSquad', { vessels: [{ ...lead, loadout: spell.loadout }, spec(3)] });
  assert.equal(client.questSession.id, id);
  assert.equal(squad.members[0], retained);
  assert.equal(squad.members[0].f.hp, 42);
  assert.equal(squad.members[0].f.loadout.spell, lead.loadout.spell);
  assert.equal(squad.hunt.have, 3);
  assert.equal(quest.world.actors[removed.f.side], undefined);
  assert.equal(wire.at(-2).xp, 15);
  assert.equal(wire.at(-1).rosterChanged, true);
  assert.deepEqual(wire.at(-1).roster.map(({ botId }) => botId), ['1', '3']);

  const stone = QUEST_TIDESTONES[0];
  occupy(quest.world, squad, stone.x, stone.y);
  send('qSquad', { vessels: ['1', spell] });
  assert.match(wire.at(-1).text, /camp/);
  assert.deepEqual(squad.members.map(({ spec }) => spec.botId), ['1', '3']);
});

test('Quest cards affect only the selected standing bot and ground cards need a nearby mark', () => {
  const field = new QuestWorld(11);
  const vessel = { ...spec(1), cards: [{ name: 'Hold', target: 'spot', sigil: 'ring' }] };
  const squad = field.addSquad('a', [vessel, { ...spec(2), cards: [] }]);
  const [first, second] = squad.members;
  const mark = { x: squad.center.x + 60, y: squad.center.y - 50 };
  assert.equal(field.setCommand(squad, '2', 0, mark.x, mark.y), false);
  assert.equal(field.setCommand(squad, '1', 0, mark.x + 5000, mark.y), false);
  assert.equal(field.setCommand(squad, '1', 0), false);
  assert.equal(field.setCommand(squad, '1', 0, mark.x, mark.y), true);
  assert.equal(first.f.cmd, 0);
  assert.deepEqual(first.f.mark, mark);
  assert.equal(second.f.cmd, -1);

  const saved = JSON.parse(JSON.stringify(field.saveSquad(squad)));
  const restored = new QuestWorld(11).loadSquad('a', saved, '', [...squad.camps], [...squad.stones]);
  assert.equal(restored.members[0].f.cmd, 0);
  assert.deepEqual(restored.members[0].f.mark, mark);
  field.world.tick = first.command.until;
  field.act(squad, first, false);
  assert.equal(first.f.cmd, -1);
  assert.equal(first.f.mark, null);
  first.f.st = 'dead';
  assert.equal(field.setCommand(squad, '1', 0, mark.x, mark.y), false);
});
