// Dungeon drills: training bouts inside one dungeon room instead of the ring.
// The vessel fights real monsters with their real attacks, traps and
// telegraphs, so minds can practice packs, red marks, bolts and bosses before
// a delve. Which dungeon depends on the arena picked for training.

import { DUNGEONS, DUNGEON_BY_ID, MONSTERS } from './bestiary.js';
import { planDrillRoom } from './dungeon.js';
import { createWorld } from './sim.js';
import { initDungeonWorld, spawnMonster } from './monsters.js';
import { makeRng } from './rng.js';

export const DRILLS = {
  den: {
    name: 'Monster den',
    blurb: 'A dungeon room with a pack of monsters and its traps. Teaches fighting several foes, reading telegraphs and using the room.',
  },
  gauntlet: {
    name: 'Trap gauntlet',
    blurb: 'A room packed with traps and guarded by monsters that shoot. Teaches predicting shots and stepping out of red marks.',
  },
  boss: {
    name: 'Boss drill',
    blurb: 'A weakened boss in its own room, so every phase comes quickly. Teaches surviving big attack patterns.',
  },
};
export const DRILL_ORDER = ['den', 'gauntlet', 'boss'];
export const isDrill = (kind) => Object.hasOwn(DRILLS, kind);

// Bouts in a room run a little longer than in the ring: rooms are bigger.
export const drillDuration = (duration) => Math.max(16, duration * 1.25);

const RANGED = new Set(['bolt', 'rain', 'lob', 'beam', 'nova', 'spiral', 'lance', 'wave']);
const shooters = (D) => D.enemies.filter((id) => MONSTERS[id].attacks.some((a) => RANGED.has(a.kind)));

// The dungeon whose look matches a training arena.
export function drillDungeon(arena) {
  return (DUNGEONS.find((d) => d.arena === arena) || DUNGEONS[0]).id;
}

// The monster a drill card shows, for the partner picker.
export function drillFace(kind, arena) {
  const D = DUNGEON_BY_ID[drillDungeon(arena)];
  if (kind === 'boss') return D.bosses[0];
  if (kind === 'gauntlet') return shooters(D)[0] || D.enemies[0];
  return D.enemies[1] || D.enemies[0];
}

// Monsters are softened for training: bouts are short and nobody gets back up.
const SCALE = { hp: 0.75, bossHp: 0.32, dmg: 0.7, adds: 0.45, count: 1 };

/** Builds a drill room with the vessel (`spec`) as fighter 0. */
export function makeDrillWorld(kind, dungeonId, seed, spec, hp) {
  const rng = makeRng(seed);
  const D = DUNGEON_BY_ID[dungeonId] || DUNGEONS[0];
  const R = planDrillRoom(D.id, rng.seed(), kind);
  const x = rng.range(-R.hw * 0.5, R.hw * 0.5), y = R.hh - 80 - rng.range(0, R.hh * 0.35);
  const world = createWorld({
    fighters: [{ ...spec, team: 0, hp, x, y, aim: -Math.PI / 2 + rng.range(-0.6, 0.6) }],
    seed: rng.seed(), hitstop: false,
  });
  world.room = { hw: R.hw, hh: R.hh };
  world.borderR = 99999;
  world.burnDps = 12;
  world.traps = R.traps.map((t) => ({ ...t }));
  world.props = R.props.map((p) => ({ ...p }));
  initDungeonWorld(world, SCALE);
  let list;
  if (kind === 'boss') {
    spawnMonster(world, R.boss, 0, -R.hh * 0.32, 0.8);
    list = [];
  } else if (kind === 'gauntlet') {
    const pool = shooters(D);
    list = Array.from({ length: 2 + rng.int(2) }, () => rng.pick(pool.length ? pool : D.enemies));
  } else {
    list = (R.waves[0] || []).slice(0, 4);
    if (!list.length) list = [rng.pick(D.enemies)];
  }
  list.forEach((type, k) => {
    let mx = 0, my = 0;
    for (let tries = 0; tries < 12; tries++) {
      mx = rng.range(-R.hw + 70, R.hw - 70);
      my = rng.range(-R.hh + 70, R.hh * 0.2);
      const near = Math.hypot(mx - x, my - y) < 260;
      const onTrap = world.traps.some((t) => Math.hypot(t.x - mx, t.y - my) < 60);
      if (!near && !onTrap) break;
    }
    spawnMonster(world, type, mx, my, 0.5 + k * 0.12);
  });
  world.events.length = 0;
  world.drill = { kind, dungeon: D.id, monsters: world.fighters.length - 1, layout: { i: R.i, hw: R.hw, hh: R.hh } };
  return world;
}
