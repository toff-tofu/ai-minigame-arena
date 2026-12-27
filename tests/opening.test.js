import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeHalf, decodeParams } from '../public/js/sim/brain.js';
import { evaluateTasks } from '../public/js/sim/es.js';
import { FirstLesson, firstMatch } from '../public/js/sim/first-lesson.js';
import { makeRng } from '../public/js/sim/rng.js';
import { unlockLevel } from '../public/js/sim/constants.js';
import { loadState, SAVE_KEY, setGuestSave } from '../public/js/store.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url)));
const raised = read('newcomer.json');
const bramble = read('rivals/bramble.json');
const wick = () => ({ ...raised, cards: [], params: decodeHalf(raised.params) });
const foe = { ...bramble, cards: [], params: decodeParams(bramble.params) };

function fight(me) {
  const match = firstMatch(me, foe);
  while (!match.result) match.tick([]);
  return match.result;
}

function setGlobals(t, globals) {
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    });
  }
}

// localStorage whose keys are its own properties, as in a browser.
function fakeStorage(items = {}) {
  const store = { ...items };
  Object.defineProperties(store, {
    getItem: { value: (key) => store[key] ?? null },
    setItem: { value: (key, value) => { store[key] = String(value); } },
  });
  return store;
}

test('the new player\'s vessel uses only gear and looks that are unlocked at level 1', () => {
  for (const [kind, id] of [...Object.entries(raised.loadout), ...Object.entries(raised.look)]) {
    assert.equal(unlockLevel(kind === 'cloak' && id.startsWith('#') ? 'cloakDye' : kind, id), 1, `${kind} ${id}`);
  }
});

test('it loses the first fight without using its weapon', () => {
  const result = fight(wick());
  assert.equal(result.winner, 1);
  assert.equal(result.stats[0].swings, 0);
});

test('the lesson wins the rematch, however its experiments turn out', async () => {
  for (const seed of [1, 2, 3, 4]) {
    const me = wick(), before = me.params.slice();
    const lesson = new FirstLesson(me, foe, makeRng(seed));
    for (let round = 0; round < 7; round++) await lesson.round(async (shared, tasks) => evaluateTasks(shared, tasks), 3);
    const seen = await lesson.test();
    const result = fight(me);
    assert.equal(result.winner, 0, `seed ${seed}`);
    assert.deepEqual(seen, { won: true, hits: result.stats[0].hits });
    const changed = before.reduce((n, value, i) => n + (value !== me.params[i]), 0);
    assert.ok(changed > 0 && changed <= lesson.weights.length);
  }
});

test('only someone new to the device and signed out sees the opening', async (t) => {
  const { isNewcomer } = await import('../public/js/newcomer.js');
  const check = (items, session, href = 'https://skirry.test/') => {
    setGlobals(t, {
      localStorage: fakeStorage(items), indexedDB: undefined, location: { href },
      fetch: async () => { if (!session) throw new Error('down'); return Response.json(session); },
    });
    return isNewcomer();
  };
  const signedOut = { signedIn: false, enabled: true };
  assert.deepEqual(await check({}, signedOut), { canSignIn: true });
  assert.equal(await check({ [SAVE_KEY]: '{"pristine":true}' }, signedOut), false);
  assert.equal(await check({ 'relay.save.v1': '{"vessel":{}}' }, signedOut), false);
  assert.equal(await check({ 'skirry.username.google-1': 'Ada' }, signedOut), false);
  assert.equal(await check({}, { signedIn: true, enabled: true }), false);
  assert.equal(await check({}, null), false);
  assert.equal(await check({}, signedOut, 'https://skirry.test/?signin=failed'), false);
});

test('the taught vessel is kept, and never replaces a game saved meanwhile', async (t) => {
  t.after(() => setGuestSave(null));
  setGlobals(t, { localStorage: fakeStorage(), indexedDB: undefined });
  const { keepVessel } = await import('../public/js/newcomer.js');
  const me = wick();
  const keep = () => keepVessel({ vessel: me, params: me.params, rounds: 6, bouts: 96, sound: false });
  const saved = () => JSON.parse(localStorage.getItem(SAVE_KEY));

  await (await keep()).rename('Biscuit');
  let state = loadState(saved());
  assert.equal(state.slots.length, 1);
  assert.equal(state.slots[0].vessel.name, 'Biscuit');
  assert.equal(state.slots[0].mind.rounds, raised.rounds + 6);
  assert.deepEqual(state.slots[0].mind.params, me.params);
  assert.equal(state.settings.sound, false);
  assert.equal(state.seenIntro, true);
  assert.ok(state.progress.xp > 0);
  assert.equal(saved().pristine, undefined);

  await keep();
  state = loadState(saved());
  assert.deepEqual(state.slots.map((slot) => slot.vessel.name), ['Biscuit', 'Wick']);
  assert.equal(state.activeSlot, 1);
});
