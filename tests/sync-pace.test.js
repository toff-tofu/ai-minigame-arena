import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAVE_KEY, setAccountSave } from '../public/js/store.js';

const account = 'google-pace';
const key = `${SAVE_KEY}.${account}`;
const saveAt = (rounds) => ({ vessel: { id: '2222222222222222', name: 'Fern' }, mind: { rounds }, progress: { xp: 5000 } });

// Fingerprints are worked out on another thread, so count the ones under way.
let hashing = 0;
const digest = crypto.subtle.digest.bind(crypto.subtle);
crypto.subtle.digest = (...args) => { hashing++; return digest(...args).finally(() => { hashing--; }); };

// Waits until the page has nothing left to do except wait for a timer.
async function settle() {
  for (let quiet = 0; quiet < 40; quiet++) {
    await new Promise((resolve) => setImmediate(resolve));
    if (hashing) quiet = 0;
  }
}

// One browser. `cloud` is the account's save and can be shared between pages.
async function openPage(t, name, cloud, items = new Map()) {
  const elements = new Map(), listeners = {}, puts = [];
  let asked = 0;
  const listen = (type, run) => { (listeners[type] ||= []).push(run); };
  const element = () => ({ addEventListener(type, run) { if (type === 'close') this.close = run; }, querySelector: () => ({}), showModal() { asked++; this.returnValue = 'later'; this.close(); } });
  const page = { hidden: false, addEventListener: listen, getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); } };
  const globals = {
    document: page,
    localStorage: { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) },
    location: { href: 'https://skirry.test/' },
    window: { addEventListener: listen },
    fetch: async (url, { method, headers, body } = {}) => {
      if (url === '/api/account') return Response.json({ signedIn: true, enabled: true, account });
      if (method !== 'PUT') return Response.json({ revision: cloud.revision, save: cloud.save });
      if ((headers['X-Relay-Save-Revision'] || null) !== cloud.revision) return new Response(null, { status: 409 });
      cloud.save = JSON.parse(body);
      cloud.revision = `r${++cloud.n}`;
      puts.push(cloud.save.slots[0].mind.rounds);
      return Response.json({ revision: cloud.revision });
    },
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  t.after(() => { setAccountSave(null); for (const k of Object.keys(globals)) if (k !== 'fetch') delete globalThis[k]; });
  let write;
  const { initAccount } = await import(`../public/js/account.js?pace=${encodeURIComponent(name)}`);
  const store = await import('../public/js/store.js');
  const { progress } = await initAccount();
  // Drives the real saveState, so the game's own save path reaches the account.
  const state = store.loadState(progress.save ?? saveAt(0));
  write = (rounds) => { state.slots[0].mind.rounds = rounds; store.saveState(state); };
  return { progress, puts, items, write, asked: () => asked, connect(flush = () => {}) { progress.connect(flush, () => false, () => {}); }, fire(type) { for (const run of listeners[type] || []) run(); }, page };
}
const cloudAt = () => ({ n: 0, revision: 'r0', save: null });

test('steady changes upload at once, then every two minutes, and none is lost', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1e12 });
  const cloud = cloudAt(), page = await openPage(t, t.name, cloud);
  for (let s = 0; s < 600; s += 4) { page.write(s + 1); await settle(); t.mock.timers.tick(4000); await settle(); }
  assert.ok(page.puts.length >= 5 && page.puts.length <= 6, `${page.puts.length} uploads in ten minutes`);
  t.mock.timers.tick(120_000);
  await settle();
  assert.equal(cloud.save.slots[0].mind.rounds, 597);
});

test('leaving the page uploads the newest change without waiting', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1e12 });
  const cloud = cloudAt(), page = await openPage(t, t.name, cloud);
  page.write(1); await settle();
  page.write(2); await settle();
  assert.equal(cloud.save.slots[0].mind.rounds, 1);
  page.connect(() => page.write(3));
  page.page.hidden = true;
  page.fire('visibilitychange');
  await settle();
  assert.equal(cloud.save.slots[0].mind.rounds, 3);
});

test('progress that had not uploaded when the page closed carries on without a question', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1e12 });
  const cloud = cloudAt(), first = await openPage(t, t.name, cloud);
  first.write(1); await settle();
  first.write(9); await settle();
  assert.equal(cloud.save.slots[0].mind.rounds, 1);
  const second = await openPage(t, t.name + ' again', cloud, first.items);
  await settle();
  assert.equal(second.asked(), 0);
  assert.equal(second.progress.save.slots[0].mind.rounds, 9);
  assert.equal(cloud.save.slots[0].mind.rounds, 9);
});

test('progress another device saved meanwhile is never replaced without asking', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1e12 });
  const cloud = cloudAt(), first = await openPage(t, t.name, cloud);
  first.write(1); await settle();
  first.write(9); await settle();
  cloud.save = { ...cloud.save, slots: cloud.save.slots.map((s) => ({ ...s, mind: { ...s.mind, rounds: 50 } })) };
  cloud.revision = 'other';
  const second = await openPage(t, t.name + ' again', cloud, first.items);
  await settle();
  assert.equal(second.asked(), 1);
  assert.equal(cloud.save.slots[0].mind.rounds, 50);
});

test('an old tab cannot pass its save off as newer than the one another tab uploaded', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1e12 });
  const cloud = cloudAt(), first = await openPage(t, t.name, cloud);
  first.write(20); await settle();
  // The old tab's save lands on this device next to the first tab's records.
  const old = structuredClone(cloud.save);
  old.slots[0].mind.rounds = 3;
  first.items.set(key, JSON.stringify(old));
  const second = await openPage(t, t.name + ' again', cloud, first.items);
  await settle();
  assert.equal(second.asked(), 1);
  assert.equal(cloud.save.slots[0].mind.rounds, 20);
});
