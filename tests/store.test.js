import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshVessel, loadState, removeCard, resetMind, saveState, SAVE_KEY, setAccountSave, vesselForFight } from '../public/js/store.js';
import { encodeParams } from '../public/js/sim/brain.js';
import { LOOK, STARTER, levelFor, levelXp, unlockLevel } from '../public/js/sim/constants.js';

function browserSave(t, initial = null) {
  const items = new Map(initial ? [[SAVE_KEY, JSON.stringify(initial)]] : []);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: items.get.bind(items), setItem: items.set.bind(items) },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  return items;
}

test('each vessel slot round-trips its own build, mind and training', (t) => {
  browserSave(t);
  const state = loadState();
  const [first] = state.slots;
  const second = freshVessel(state.slots);
  state.slots.push(second);
  state.activeSlot = 1;
  state.progress.xp = 321;
  first.vessel.name = 'Cinder';
  first.vessel.look.kind = 'fox';
  first.vessel.loadout = { weapon: 'dagger', spell: 'dash', cloak: 'bell' };
  first.cards[0].name = 'Rush';
  first.cards[0].practice = false;
  first.praise.hit = 0;
  first.rules.swing = 'never';
  first.training.partners.push('mirror');
  first.training.selectedCards = [-1, 0, 2];
  first.training.settings.ring = !second.training.settings.ring;
  first.training.arena = 'crypt';
  first.training.pace = 'watch';
  first.mind.rounds = 2;
  first.mind.combat = 4;
  first.mind.boutsTried = 48;
  first.mind.params[0] = 0.125;
  first.mind.opt.m[0] = 0.25;
  first.history.push({ r: 2, fit: 3, dealt: 4, taken: 0 });

  saveState(state);
  const restored = loadState();
  assert.equal(restored.activeSlot, 1);
  assert.equal(restored.progress.xp, 321);
  assert.deepEqual(restored.slots, state.slots);
  assert.equal(restored.slots[0].vessel.name, 'Cinder');
  assert.equal(vesselForFight(restored.slots[0], 'PublicName').name, 'PublicName');
  // A bot fights under its own name and carries a stable id for its own rating.
  assert.equal(vesselForFight(restored.slots[0]).name, 'Cinder');
  assert.match(vesselForFight(restored.slots[0]).id, /^[a-f0-9]{16}$/);
  assert.notEqual(restored.slots[0].vessel.id, restored.slots[1].vessel.id);
  assert.equal(vesselForFight(restored.slots[0]).cards[0].practice, false);
  assert.equal(restored.slots[1].cards[0].name, 'Press');
  assert.deepEqual(restored.slots[1].training.partners, ['straw']);
  resetMind(restored.slots[1]);
  assert.equal(restored.slots[0].mind.rounds, 2);
  assert.equal(restored.slots[1].mind.rounds, 0);
});

test('new vessels roll a look they have unlocked and never take a house rival\'s name', (t) => {
  const slots = [];
  while (slots.length < 12) slots.push(freshVessel(slots));
  const rivals = JSON.parse(readFileSync(new URL('../public/rivals/index.json', import.meta.url)))
    .map(({ file }) => JSON.parse(readFileSync(new URL('../public/rivals/' + file, import.meta.url))).name);
  const names = slots.map((slot) => slot.vessel.name);
  assert.equal(new Set(names).size, 12);
  assert.deepEqual(names.filter((name) => rivals.includes(name)), []);
  assert.ok(new Set(slots.map((slot) => JSON.stringify(slot.vessel.look))).size > 1);
  for (const { vessel: { look } } of slots) {
    for (const part of Object.keys(LOOK)) assert.ok(STARTER[part === 'cloak' ? 'cloakDye' : part].includes(look[part]), part);
  }
  // A save from before a part existed keeps the look it always had.
  browserSave(t, { vessel: { name: 'Old', look: { kind: 'fox' } } });
  assert.equal(loadState().slots[0].vessel.look.horns, 'curl');
});

test('removing a card preserves the other training picks', () => {
  const vessel = freshVessel();
  vessel.training.selectedCards = [-1, 0, 2];
  const last = vessel.cards[2];
  removeCard(vessel, 0);
  assert.deepEqual(vessel.training.selectedCards, [-1, 1]);
  assert.equal(vessel.cards[1], last);
  removeCard(vessel, 1);
  assert.deepEqual(vessel.training.selectedCards, [-1]);
});

test('a legacy save keeps its current vessel and converts its personal echoes once', (t) => {
  const original = freshVessel();
  const params = encodeParams(original.mind.params);
  const items = browserSave(t, {
    ...original,
    mind: { params, rounds: 32 },
    training: { partners: ['wander', 'echo:self'], autoEcho: true },
    settings: { arena: 'crypt', sound: false },
    progress: { xp: 750 },
    echoes: [
      { id: 'self', name: 'Old Vessel', params, rounds: 12, look: { kind: 'fox' }, loadout: { weapon: 'dagger' }, rules: [{ swing: 'never' }] },
      { name: 'Auto Vessel', source: 'auto', params, rounds: 10 },
      { name: 'Rival', source: 'rival', params },
      { name: 'Invalid', params: 'bad' },
    ],
  });
  const state = loadState();
  const [current, past, auto] = state.slots;
  assert.equal(state.slots.length, 3);
  assert.equal(state.activeSlot, 0);
  assert.equal(state.settings.sound, false);
  assert.equal(current.vessel.name, original.vessel.name);
  assert.equal(current.mind.rounds, 32);
  assert.equal(current.training.arena, 'crypt');
  assert.deepEqual(current.training.partners, ['wander']);
  assert.deepEqual(current.training.selectedCards, []);
  assert.equal(past.vessel.name, 'Old Vessel');
  assert.equal(past.vessel.look.kind, 'fox');
  assert.equal(past.vessel.loadout.weapon, 'dagger');
  assert.equal(past.rules.swing, 'never');
  assert.equal(past.mind.rounds, 12);
  assert.equal(encodeParams(past.mind.params), params);
  assert.equal(auto.mind.rounds, 10);

  saveState(state);
  assert.equal(Object.hasOwn(JSON.parse(items.get(SAVE_KEY)), 'echoes'), false);
  assert.deepEqual(loadState(), state);
});

test('an untouched starter stays pristine across reloads until the player makes a change', (t) => {
  const items = browserSave(t);
  const starter = loadState();
  assert.equal(starter.progress.xp, 0);
  assert.equal(levelFor(starter.progress.xp), 1);
  starter.seenIntro = true;
  saveState(starter);
  assert.equal(JSON.parse(items.get(SAVE_KEY)).pristine, true);

  const restored = loadState();
  saveState(restored);
  assert.equal(JSON.parse(items.get(SAVE_KEY)).pristine, true);

  restored.slots[0].vessel.name = 'Cinder';
  saveState(restored);
  assert.equal(JSON.parse(items.get(SAVE_KEY)).pristine, undefined);
});

test('a save from before dungeons opened one at a time keeps the dungeon it last chose', () => {
  const older = loadState({ progress: { xp: 90_000 }, settings: { delve: { dungeon: 'frost' } } });
  assert.deepEqual(older.progress.delve, { open: 2, beaten: [] });
  const current = loadState({ progress: { xp: 90_000, delve: { open: 1, beaten: ['grove'] } }, settings: { delve: { dungeon: 'frost' } } });
  assert.deepEqual(current.progress.delve, { open: 1, beaten: ['grove'] });
});

test('loading an older account save does not queue an upload until progress changes', (t) => {
  const uploads = [];
  setAccountSave((save) => uploads.push(JSON.parse(save)));
  t.after(() => setAccountSave(null));
  const slot = freshVessel();
  const state = loadState({
    vessel: slot.vessel,
    mind: { params: encodeParams(slot.mind.params), rounds: 21 },
    progress: { xp: 700 },
  });

  state.seenIntro = true;
  saveState(state);
  assert.equal(uploads.length, 0);

  state.progress.xp = 850;
  saveState(state);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].progress.xp, 850);
  assert.equal(uploads[0].slots[0].mind.rounds, 21);
});

test('a foe kept from a fight round-trips and spars as its own mind', async (t) => {
  browserSave(t);
  const { addSparring, removeSparring, MAX_SPARRING } = await import('../public/js/store.js');
  const { runEpisode } = await import('../public/js/sim/episode.js');
  const state = loadState();
  const foe = { ...vesselForFight(freshVessel()), name: 'Gloam', loadout: { weapon: 'dagger', spell: 'dash', cloak: 'bell' } };
  const rival = addSparring(state, foe);
  const id = `rival:${rival.id}`;
  state.slots[0].training.partners.push(id);
  saveState(state);

  const back = loadState();
  assert.equal(back.sparring.length, 1);
  assert.equal(back.sparring[0].name, 'Gloam');
  assert.deepEqual(back.sparring[0].loadout, foe.loadout);
  assert.ok(back.slots[0].training.partners.includes(id));

  const r = back.sparring[0];
  const out = runEpisode({ params: back.slots[0].mind.params, spec: back.slots[0].vessel, partner: id, rival: r, profiles: [back.slots[0].praise], seed: 7, duration: 3 });
  assert.ok(Number.isFinite(out.fitness));

  for (let i = 0; i < MAX_SPARRING + 2; i++) addSparring(back, foe);
  assert.equal(back.sparring.length, MAX_SPARRING);
  assert.ok(!back.slots[0].training.partners.includes(id), 'evicting a rival drops it from training');
  removeSparring(back, back.sparring[0].id);
  assert.equal(back.sparring.length, MAX_SPARRING - 1);
});

test('players who had Seekers keep them now that they unlock later', () => {
  const late = unlockLevel('spell', 'seeker');
  assert.ok(late > 6);
  const kept = (xp, extra = {}) => loadState({ progress: { xp, ...extra } }).progress.kept;
  assert.deepEqual(kept(levelXp(10)), ['seeker'], 'an older save that had reached them');
  assert.deepEqual(kept(levelXp(3)), [], 'an older save that had not');
  assert.deepEqual(kept(levelXp(late)), [], 'a level that opens them anyway');
  assert.deepEqual(kept(levelXp(10), { kept: [] }), [], 'a newer save has to earn them');
  assert.deepEqual(loadState(null).progress.kept, [], 'a new player');
});
