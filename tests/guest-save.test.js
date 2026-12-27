import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAVE_KEY, setAccountSave, setGuestSave } from '../public/js/store.js';

// Just enough IndexedDB for the save cache.
function fakeIndexedDB(items) {
  const request = (result) => {
    const r = { result };
    queueMicrotask(() => r.onsuccess?.());
    return r;
  };
  const db = {
    addEventListener() {},
    transaction() {
      const tx = { objectStore: () => ({
        get: (key) => request(items.get(key)),
        put: (value, key) => { items.set(key, value); },
      }) };
      setTimeout(() => tx.oncomplete?.());
      return tx;
    },
  };
  return { open: () => request(db) };
}

async function openGuest(t, { local = null, stored = null, room = 1000, indexed = true, responses = [] } = {}) {
  const items = new Map(local ? [[SAVE_KEY, JSON.stringify(local)]] : []);
  const saved = new Map(stored ? [[SAVE_KEY, JSON.stringify(stored)]] : []);
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, { removeAttribute() {} });
    return elements.get(id);
  };
  let checks = 0;
  const globals = {
    document: { getElementById: element },
    localStorage: {
      getItem: (name) => items.get(name) ?? null,
      setItem: (name, value) => {
        if (value.length > room) throw new Error('QuotaExceededError');
        items.set(name, value);
      },
    },
    indexedDB: indexed ? fakeIndexedDB(saved) : undefined,
    location: { href: 'https://skirry.test/' },
    window: { addEventListener() {} },
    fetch: async () => {
      const reply = responses[checks++] ?? { signedIn: false, enabled: true };
      if (reply instanceof Error) throw reply;
      return Response.json(reply);
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    });
  }
  t.after(() => { setAccountSave(null); setGuestSave(null); });
  const { initAccount } = await import(`../public/js/account.js?guest=${encodeURIComponent(t.name)}`);
  const { openGuestSave } = await import('../public/js/guest-save.js');
  return { initAccount, openGuestSave, items, saved, element, checks: () => checks };
}

test('a guest save too large for localStorage is still kept', async (t) => {
  const { openGuestSave, saved } = await openGuest(t, { local: { name: 'old' } });
  const results = [];
  const guest = await openGuestSave((kept) => results.push(kept));
  assert.deepEqual(guest.save, { name: 'old' });
  const big = JSON.stringify({ name: 'big', filler: 'x'.repeat(2000), savedAt: 5 });
  await guest.write(big);
  assert.equal(saved.get(SAVE_KEY), big);
  assert.deepEqual(results, [true]);
  assert.equal((await openGuestSave(() => {})).save.name, 'big');
});

test('the newer of the two guest copies is loaded', async (t) => {
  const { openGuestSave } = await openGuest(t, { local: { name: 'closing tab', savedAt: 9 }, stored: { name: 'earlier', savedAt: 4 } });
  assert.deepEqual((await openGuestSave(() => {})).save, { name: 'closing tab' });
});

test('a new starter does not replace saved guest progress', async (t) => {
  const { openGuestSave, saved, items } = await openGuest(t);
  const guest = await openGuestSave(() => {});
  await guest.write(JSON.stringify({ name: 'trained', savedAt: 1 }));
  await guest.write(JSON.stringify({ name: 'starter', pristine: true, savedAt: 2 }), true);
  assert.equal(JSON.parse(saved.get(SAVE_KEY)).name, 'trained');
  assert.equal(JSON.parse(items.get(SAVE_KEY)).name, 'trained');
});

test('a guest is told when nothing can be saved', async (t) => {
  const { openGuestSave } = await openGuest(t, { room: 0, indexed: false });
  const results = [];
  await (await openGuestSave((kept) => results.push(kept))).write('{}');
  assert.deepEqual(results, [false]);
});

test('the sign-in check tries again after a failure', async (t) => {
  const { initAccount, checks } = await openGuest(t, { local: { name: 'kept' }, responses: [new Error('slow')] });
  const { session, progress } = await initAccount();
  assert.equal(checks(), 2);
  assert.equal(session, null);
  assert.deepEqual(progress.save, { name: 'kept' });
});

test('a failed sign-in check asks before opening a guest game', async (t) => {
  const down = new Error('down');
  const { initAccount, element, checks } = await openGuest(t, { responses: [down, down, down] });
  let opened = false;
  const opening = initAccount().then(() => { opened = true; });
  while (!element('account-check-guest').onclick) await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert.equal(opened, false);
  assert.equal(checks(), 3);
  assert.equal(element('account-check').hidden, false);
  element('account-check-guest').onclick();
  await opening;
  assert.equal(element('account-check').hidden, true);
});
