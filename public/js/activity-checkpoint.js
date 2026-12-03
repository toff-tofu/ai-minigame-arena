import { openAccountCache } from './account-cache.js';

const KEY = 'skirry.activity.v1';
const SPECIAL = [undefined, Infinity, -Infinity, NaN, -0];

export const newActivityId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join('');

// A monster's current attack can point to the same strike or tell as the world.
// Keep those shared references, as well as the sets and maps that track hits.
function encode(data) {
  const ids = new Map(), records = [];
  function pack(value) {
    const special = SPECIAL.findIndex((item) => Object.is(value, item));
    if (special !== -1) return [~special];
    if (value === null || typeof value !== 'object') return value;
    if (ids.has(value)) return [ids.get(value)];
    const id = records.length;
    ids.set(value, id);
    records.push(null);
    if (Array.isArray(value)) records[id] = ['array', value.map(pack)];
    else if (value instanceof Set) records[id] = ['set', Array.from(value, pack)];
    else if (value instanceof Map) records[id] = ['map', Array.from(value, ([key, item]) => [pack(key), pack(item)])];
    else records[id] = ['object', Object.entries(value).map(([key, item]) => [key, pack(item)])];
    return [id];
  }
  return { root: pack(data), records };
}

function decode({ root, records }) {
  const containers = { array: () => [], set: () => new Set(), map: () => new Map(), object: () => ({}) };
  const values = records.map(([type]) => containers[type]());
  const unpack = (value) => Array.isArray(value) ? (value[0] < 0 ? SPECIAL[~value[0]] : values[value[0]]) : value;
  records.forEach(([type, items], index) => {
    const value = values[index];
    if (type === 'array') for (const item of items) value.push(unpack(item));
    else if (type === 'set') for (const item of items) value.add(unpack(item));
    else if (type === 'map') for (const [key, item] of items) value.set(unpack(key), unpack(item));
    else for (const [key, item] of items) Object.defineProperty(value, key, {
      value: unpack(item), enumerable: true, writable: true, configurable: true,
    });
  });
  return unpack(root);
}

export function saveActivity(account, screen, data, host = globalThis) {
  const saved = JSON.stringify({ account, at: Date.now(), data: data ? encode(data) : null });
  try {
    host.sessionStorage.setItem(`${KEY}.${screen}`, saved);
  } catch (err) {
    console.warn('Could not save the current activity.', err);
  }
  return saved;
}

function readSaved(account, read) {
  try {
    const saved = JSON.parse(read());
    if (saved?.account === account) return { at: saved.at ?? 0, data: saved.data ? decode(saved.data) : null };
  } catch (err) {
    console.warn('Could not read the saved activity.', err);
  }
  return null;
}

export function loadActivity(account, screen, host = globalThis) {
  return readSaved(account, () => host.sessionStorage.getItem(`${KEY}.${screen}`))?.data ?? null;
}

export async function openActivityStore(account, screens) {
  const cache = await openAccountCache();
  const key = (screen) => `${KEY}.${account}.${screen}`;
  const entries = await Promise.all(screens.map(async (screen) => {
    const durable = await cache.read(key(screen));
    const fromDisk = readSaved(account, () => durable);
    const fromTab = readSaved(account, () => sessionStorage.getItem(`${KEY}.${screen}`));
    return [screen, fromTab && (!fromDisk || fromTab.at >= fromDisk.at) ? fromTab : fromDisk];
  }));
  return {
    entries: entries.filter(([, saved]) => saved?.data).sort((a, b) => b[1].at - a[1].at),
    save(screen, data) {
      // Session storage handles immediate reloads and IndexedDB survives closing the tab.
      const saved = saveActivity(account, screen, data);
      void cache.write(key(screen), saved).catch((err) => console.warn('Could not save the activity across visits.', err));
    },
  };
}

export const battleTimestamp = (time) => Date.now() - Math.max(0, performance.now() - time);
export const restoreBattleTime = (timestamp) => performance.now() - Math.max(0, Date.now() - (timestamp ?? Date.now()));
