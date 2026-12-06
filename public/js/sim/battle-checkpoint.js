import { decodeParams, encodeParams } from './brain.js';
import { Dungeon } from './dungeon.js';
import { Match } from './match.js';
import { QuestRun } from './quest.js';
import { rngFromState } from './rng.js';

function saveWorld({ rng, ext, events, ...world }) {
  return { ...world, rng: rng.state() };
}

function restoreWorld(world, ext) {
  return { ...world, rng: rngFromState(...world.rng), events: [], ...(ext && { ext }) };
}

function mapClips(clips, mapWorld) {
  return clips.map((clip) => ({
    ...clip, trials: clip.trials.map((trial) => ({ ...trial, world: mapWorld(trial.world) })),
  }));
}

export function captureBattle(battle) {
  const { world, experience, controllers, vessels, playerAction, D, rng, ...state } = battle;
  return {
    state,
    world: saveWorld(world),
    ...(rng && { randomState: rng.state() }),
    vessels: vessels.map((vessel) => ({ ...vessel, params: encodeParams(vessel.params) })),
    experience: experience && { ...experience, clips: mapClips(experience.clips.filter((clip) => !clip.done), saveWorld) },
    controllers: controllers.map((controller) => {
      if (!controller) return null;
      const { brain, mem: { pool, list, ...memory } } = controller;
      return { memory, head: brain.head, cols: brain.cols.map((col) => Array.from(col)), feat: Array.from(brain.feat) };
    }),
  };
}

export function restoreBattle(screen, saved, playerAction = null) {
  const { state, world, experience, controllers } = saved;
  const vessels = saved.vessels.map((vessel) => ({ ...vessel, params: decodeParams(vessel.params) }));
  if (!vessels.length || vessels.some((vessel) => !vessel.params) || !world.fighters?.length) throw new Error('Invalid battle checkpoint');
  const learn = experience?.pupils.map((pupil) => pupil.side) || [];
  let battle;
  if (screen === 'quest') {
    battle = new QuestRun({ vessels, mission: state.plan.mission.id, seed: state.seed, profiles: state.profiles });
    battle.rng = rngFromState(...saved.randomState);
  } else if (screen === 'delve') {
    battle = new Dungeon({ vessels, dungeon: state.plan.dungeon, seed: state.seed, learn });
  } else battle = new Match({ vessels, arena: state.arena, playerAction, learn });
  const { ext } = battle.world;
  Object.assign(battle, state, { world: restoreWorld(world, ext) });
  if (experience) Object.assign(battle.experience, {
    ...experience, clips: mapClips(experience.clips, (trial) => restoreWorld(trial, ext)),
  });
  battle.controllers.forEach((controller, side) => {
    if (!controller) return;
    const { brain } = controller;
    const { memory, head, cols, feat } = controllers[side];
    Object.assign(controller.mem, memory);
    brain.head = head;
    brain.cols.forEach((col, index) => col.set(cols[index]));
    brain.feat.set(feat);
  });
  return battle;
}
