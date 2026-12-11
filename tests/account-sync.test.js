import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SAVE_KEY, setAccountSave } from '../public/js/store.js';
import { levelXp } from '../public/js/sim/constants.js';

const account = 'google-test';
const key = `${SAVE_KEY}.${account}`;
const starter = {
  vessel: { id: '1111111111111111', name: 'New vessel' },
  mind: { rounds: 0 }, progress: { xp: levelXp(40) }, settings: { sound: false },
};
const trained = {
  vessel: { id: '2222222222222222', name: 'Fern' },
  mind: { rounds: 23 }, progress: { xp: levelXp(40) },
};

async function openAccount(t, device, cloud, deviceKey = key, wasSynced = false) {
  const items = new Map(device ? [[deviceKey, JSON.stringify(device)]] : []);
  if (wasSynced) items.set(key + '.synced', createHash('sha256').update(JSON.stringify(device)).digest('hex'));
  const puts = [];
  const elements = new Map();
  const globals = {
    document: { getElementById(id) {
      if (!elements.has(id)) elements.set(id, {});
      return elements.get(id);
    } },
    localStorage: {
      getItem: (name) => items.get(name) ?? null,
      setItem: (name, value) => items.set(name, value),
    },
    location: { href: 'https://skirry.test/' },
    window: { addEventListener() {} },
    fetch: async (url, options) => {
      if (url === '/api/account') return Response.json({ signedIn: true, enabled: true, account });
      assert.equal(url, '/api/account/progress');
      if (options.method === 'PUT') {
        assert.equal(options.headers['X-Relay-Save-Revision'], 'cloud');
        puts.push(JSON.parse(options.body));
        return Response.json({ revision: 'restored' });
      }
      return Response.json({ revision: 'cloud', save: cloud });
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
  t.after(() => setAccountSave(null));
  const { initAccount } = await import(`../public/js/account.js?test=${encodeURIComponent(t.name)}`);
  const { progress } = await initAccount();
  return { progress, puts, items };
}

test('a legacy level 25 starter loads the trained account save', async (t) => {
  const legacyStarter = { ...starter, progress: { xp: levelXp(25) } };
  const { progress, puts } = await openAccount(t, legacyStarter, trained, SAVE_KEY);
  assert.deepEqual(progress.save, trained);
  assert.deepEqual(puts, []);
});

test('a level 1 starter keeps an existing level 25 account save', async (t) => {
  const existing = { ...starter, progress: { xp: levelXp(25) } };
  const fresh = { ...starter, progress: { xp: 0 } };
  const { progress, puts } = await openAccount(t, fresh, existing, SAVE_KEY);
  assert.deepEqual(progress.save, existing);
  assert.deepEqual(puts, []);
});

test('a starter from a second device loads the trained account save at the same level', async (t) => {
  const { progress, puts, items } = await openAccount(t, starter, trained, SAVE_KEY);
  assert.deepEqual(progress.save, trained);
  assert.deepEqual(JSON.parse(items.get(key)), trained);
  assert.deepEqual(puts, []);
});

test('the original device restores its trained save over a starter already synced by another device', async (t) => {
  const { progress, puts } = await openAccount(t, trained, starter);
  assert.deepEqual(progress.save, trained);
  assert.deepEqual(puts, [trained]);
});

test('the original device restores a larger, higher-level roster after an older trained save synced', async (t) => {
  const original = {
    slots: Array.from({ length: 8 }, (_, index) => ({
      vessel: { id: String(index).repeat(16), name: `Vessel ${index + 1}` },
      mind: { rounds: 50 + index },
    })),
    activeSlot: 0,
    progress: { xp: levelXp(69) },
  };
  const older = { ...original, slots: original.slots.slice(0, 2), progress: { xp: levelXp(40) } };
  const { progress, puts } = await openAccount(t, original, older);
  assert.deepEqual(progress.save, original);
  assert.deepEqual(puts, [original]);
});

test('a synced level 200 device save accepts the Quest reset without a save conflict', async (t) => {
  const device = { ...trained, progress: { xp: levelXp(200) } };
  const cloud = { progress: { xp: levelXp(115) }, mind: trained.mind, vessel: trained.vessel };
  const { progress, puts, items } = await openAccount(t, device, cloud, key, true);
  assert.deepEqual(progress.save, cloud);
  assert.deepEqual(JSON.parse(items.get(key)), cloud);
  assert.deepEqual(puts, []);
});
