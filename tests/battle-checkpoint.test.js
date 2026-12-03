import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadActivity, saveActivity } from '../public/js/activity-checkpoint.js';
import { captureBattle, restoreBattle } from '../public/js/sim/battle-checkpoint.js';
import { createMind } from '../public/js/sim/brain.js';
import { DT } from '../public/js/sim/constants.js';
import { Dungeon } from '../public/js/sim/dungeon.js';
import { Match } from '../public/js/sim/match.js';
import { makeRng } from '../public/js/sim/rng.js';
import { captureCombatContext, combatContext, freshVessel, learnFromCombat, localBattleReceipt, restoreCombatContext } from '../public/js/store.js';

const vessel = (name, seed) => ({
  name, loadout: { weapon: 'sword', spell: 'blast' },
  cards: [{ name: 'Hold here', target: 'spot' }],
  params: createMind(makeRng(seed), 'echo'),
});

function roundTrip(screen, battle, action) {
  const stored = new Map();
  const host = { sessionStorage: { setItem: (key, value) => stored.set(key, value), getItem: (key) => stored.get(key) } };
  saveActivity('account', screen, captureBattle(battle), host);
  assert.equal(loadActivity('other account', screen, host), null);
  return restoreBattle(screen, loadActivity('account', screen, host), action);
}

test('a reloaded practice fight preserves its tick, marker, mind memory, and direct controls', () => {
  const action = (_fighter, time) => ({ attack: true, mf: time < 7 ? 1 : 0, aimAt: 0 });
  const original = new Match({ vessels: [vessel('Ash', 2), vessel('Birch', 4)], seed: 9, playerAction: action, learn: [1], arena: 'grove' });
  original.setCommand(1, 0, 60, 45);
  for (let i = 0; i < 520; i++) original.update(DT);

  const restored = roundTrip('fight', original, action);
  assert.equal(restored.playerAction, action);
  assert.deepEqual(restored.marks, original.marks);
  assert.deepEqual(restored.snapshot(), original.snapshot());
  assert.deepEqual(restored.controllers[1].brain.cols, original.controllers[1].brain.cols);
  for (let i = 0; i < 240; i++) assert.deepEqual(restored.update(DT), original.update(DT));
  assert.deepEqual(restored.snapshot(), original.snapshot());
  assert.deepEqual(restored.experience.lessonsFor(1), original.experience.lessonsFor(1));
});

test('a reloaded delve keeps its current room, boss and attack state and continues identically', () => {
  const original = new Dungeon({ vessels: [vessel('Ash', 6), vessel('Birch', 8)], seed: 20, rooms: 2, learn: [0] });
  original.roomsCleared = 2;
  original.xp = 24;
  original.vesselState[0].hp = 67;
  original.enterRoom(2, []);
  for (let i = 0; i < 2500; i++) {
    original.update(DT);
    const attack = original.boss?.mon.data;
    if (original.world.strikes.includes(attack?.strike) || original.world.tells.includes(attack?.tell)) break;
  }
  const attack = original.boss?.mon.data;
  const strikeIndex = original.world.strikes.indexOf(attack?.strike);
  const tellIndex = original.world.tells.indexOf(attack?.tell);
  assert.ok(strikeIndex >= 0 || tellIndex >= 0, 'the boss has an attack in progress');

  const restored = roundTrip('delve', original);
  assert.equal(restored.roomsCleared, 2);
  assert.equal(restored.xp, 24);
  assert.equal(restored.boss, restored.world.fighters[original.boss.side]);
  if (strikeIndex >= 0) assert.equal(restored.boss.mon.data.strike, restored.world.strikes[strikeIndex]);
  if (tellIndex >= 0) assert.equal(restored.boss.mon.data.tell, restored.world.tells[tellIndex]);
  assert.ok(restored.boss.mon.data.hit instanceof Set);
  assert.deepEqual(restored.snapshot(true), original.snapshot(true));
  for (let i = 0; i < 300; i++) assert.deepEqual(restored.update(DT), original.update(DT));
  assert.deepEqual(restored.snapshot(true), original.snapshot(true));
  assert.deepEqual(restored.experience.lessonsFor(0), original.experience.lessonsFor(0));
});

test('restoring a completed battle reads its receipt without granting the rewards again', () => {
  const state = { progress: { xp: 0 } };
  const award = () => { state.progress.xp += 25; return { xp: 25, learned: true }; };
  const receipt = localBattleReceipt(state, 'completed', award);
  const reloaded = JSON.parse(JSON.stringify(state));
  assert.deepEqual(localBattleReceipt(reloaded, 'completed', () => assert.fail('already awarded')), receipt);
  assert.equal(reloaded.progress.xp, 25);
});

test('a reloaded battle keeps the combat study tied to its original equipment', () => {
  const slot = freshVessel();
  const saved = captureCombatContext(combatContext(slot));
  const loadedSlot = structuredClone(slot);
  const state = { slots: [loadedSlot] };
  assert.equal(restoreCombatContext(state, saved).slot, loadedSlot);
  loadedSlot.vessel.loadout.weapon = 'bow';
  const study = restoreCombatContext(state, saved);
  assert.equal(study.loadout.weapon, saved.loadout.weapon);
  assert.equal(learnFromCombat(state, study, [[0, 0, 0.1, [1]]]), false);
});
