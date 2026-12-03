// Signed-in rosters can exceed the localStorage quota. Keep their saves in
// IndexedDB and read the old keys until each save has been copied over.
export async function openAccountCache() {
  function readLegacy(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('skirry', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('progress');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(() => null);
  db?.addEventListener('versionchange', () => db.close());

  return {
    async read(key) {
      if (db) {
        const value = await new Promise((resolve, reject) => {
          const request = db.transaction('progress').objectStore('progress').get(key);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        }).catch(() => undefined);
        if (value !== undefined) return value;
      }
      return readLegacy(key);
    },
    async write(key, value, { ifMissing = false } = {}) {
      if (ifMissing && readLegacy(key) !== null) return;
      if (!db) {
        localStorage.setItem(key, value);
        return;
      }
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('progress', 'readwrite');
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        const store = transaction.objectStore('progress');
        if (ifMissing) {
          const request = store.get(key);
          request.onsuccess = () => {
            if (request.result === undefined) store.put(value, key);
          };
        } else {
          store.put(value, key);
        }
      });
    },
  };
}
