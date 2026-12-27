import { openAccountCache } from './account-cache.js';
import { readSave, SAVE_KEY } from './store.js';

// The newest guest save on this device. IndexedDB holds every size of roster.
// localStorage keeps a second copy while it fits, because it is written at
// once even as a page closes, so either copy can be the newer one.
export async function readGuestSave(cache) {
  const local = readSave();
  let stored = null;
  try { stored = JSON.parse(await cache.read(SAVE_KEY)); } catch { /* unreadable copy */ }
  const newest = (local?.savedAt ?? 0) > (stored?.savedAt ?? 0) ? local : stored ?? local;
  if (!newest) return null;
  const { savedAt, ...save } = newest;
  return save;
}

export async function openGuestSave(onResult) {
  const cache = await openAccountCache();
  return {
    save: await readGuestSave(cache),
    async write(serialized, pristine) {
      if (pristine) {
        // A tab with a starter must leave another tab's progress intact.
        await cache.write(SAVE_KEY, serialized, { ifMissing: true }).catch(() => {});
        return;
      }
      let kept = false;
      try { localStorage.setItem(SAVE_KEY, serialized); kept = true; } catch { /* too large for localStorage */ }
      try { await cache.write(SAVE_KEY, serialized); kept = true; } catch { /* storage full or unavailable */ }
      onResult(kept);
    },
  };
}
