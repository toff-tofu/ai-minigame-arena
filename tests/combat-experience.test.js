import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_ARCH, PARAM_COUNT } from '../public/js/sim/brain.js';
import { Dungeon } from '../public/js/sim/dungeon.js';
import { Match } from '../public/js/sim/match.js';
import { CombatRoster, freshVessel, learnFromCombat, resetMind, vesselForFight } from '../public/js/store.js';

const playerAction = () => ({ attack: true, mf: 1, aimAt: 0 });

for (const mode of ['Fight', 'Free-for-All', 'Vs. You', 'Delve']) {
  test(`${mode} teaches the active vessel without changing the live result`, () => {
    const slot = freshVessel();
    slot.mind.params.fill(0);
    const vessel = { ...vesselForFight(slot), params: new Float32Array(PARAM_COUNT) };
    const side = mode === 'Free-for-All' ? 2 : mode === 'Vs. You' ? 1 : 0;
    const vessels = mode === 'Free-for-All' ? [vessel, vessel, vessel] : [vessel, vessel];
    const make = (learn) => mode === 'Delve'
      ? new Dungeon({ vessels: [vessel], seed: 20, rooms: 1, learn })
      : new Match({ vessels, seed: 20, playerAction: mode === 'Vs. You' ? playerAction : null, learn });
    const watched = make([side]), original = make([]);
    // Call the first card in both encounters so the lesson targets that head.
    watched.setCommand(side, 0);
    original.setCommand(side, 0);
    for (let i = 0; i < 60 * 240 && !watched.result; i++) {
      watched.tick([]);
      original.tick([]);
    }
    assert.ok(watched.result);
    assert.deepEqual(watched.result, original.result);
    assert.ok(vessel.params.every((weight) => weight === 0));
    const lessons = watched.experience.lessonsFor(side);
    assert.ok(lessons.length > 0);
    assert.ok(lessons.every(([head]) => head === 1));
    assert.deepEqual(watched.experience.lessonsFor(1 - side), []);

    const other = freshVessel();
    const roster = new CombatRoster();
    const sent = roster.prepare(slot);
    roster.prepare(other);
    const state = { slots: [slot, other], activeSlot: 1 };
    assert.equal(learnFromCombat(state, roster.get(sent.study), JSON.parse(JSON.stringify(lessons))), true);
    assert.equal(slot.mind.combat, 1);
    assert.equal(other.mind.combat, 0);
    assert.equal(slot.mind.rounds, 0);
    const { start, end } = DEFAULT_ARCH.heads[1];
    assert.ok(slot.mind.params.subarray(start, end).some((weight) => weight !== 0));
    assert.ok(slot.mind.params.subarray(0, start).every((weight) => weight === 0));
    assert.ok(slot.mind.params.subarray(end).every((weight) => weight === 0));

    resetMind(slot);
    assert.equal(learnFromCombat(state, roster.get(sent.study), lessons), false);
    assert.equal(slot.mind.combat, 0);
  });
}
