// Durable storage for the ladder, account usernames and the hall of bots.
// One SQLite file (skirry.db) in the data directory, using Node's built-in
// driver, so the server still has no dependencies. Every write is a
// transaction: a crash or redeploy mid-write leaves the previous rows intact.

import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { addTotals } from './counts.js';

export const DB_NAME = 'skirry.db';

export function openStore(dir) {
  const file = join(dir, DB_NAME);
  let db;
  try {
    mkdirSync(dir, { recursive: true });
    db = new DatabaseSync(file);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS usernames (account TEXT PRIMARY KEY, username TEXT NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS hall (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS extras (kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (kind, id));
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
  } catch (err) {
    throw new Error('Could not load the leaderboard at ' + file, { cause: err });
  }

  const putProfile = db.prepare('INSERT INTO profiles (id, data, updated) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated');
  const putUsername = db.prepare('INSERT INTO usernames (account, username, updated) VALUES (?, ?, ?) ON CONFLICT(account) DO UPDATE SET username = excluded.username, updated = excluded.updated');
  const putHall = db.prepare('INSERT INTO hall (key, data, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated = excluded.updated');
  const getMeta = db.prepare('SELECT value FROM meta WHERE key = ?');
  const putMeta = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // One-time import of the JSON files earlier versions wrote. The originals are
  // kept beside the database as *.imported, never deleted.
  function importJson(name, put, { required }) {
    if (getMeta.get('imported:' + name)) return;
    const path = join(dir, name);
    if (!existsSync(path)) { putMeta.run('imported:' + name, 'none'); return; }
    let data;
    try {
      data = JSON.parse(readFileSync(path, 'utf8'));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Expected an object');
    } catch (err) {
      if (required) throw new Error('Could not load the leaderboard at ' + path, { cause: err });
      console.warn(`Could not import ${name}; it was left in place:`, err.message);
      return;
    }
    const now = Date.now();
    transaction(() => {
      for (const [key, value] of Object.entries(data)) {
        put.run(key, JSON.stringify(value), now);
        if (name === 'ladder.json' && typeof value?.username === 'string') putUsername.run(key, value.username, now);
      }
      putMeta.run('imported:' + name, String(now));
    });
    renameSync(path, path + '.imported');
    console.warn(`Imported ${Object.keys(data).length} entries from ${name} into ${DB_NAME}.`);
  }
  importJson('ladder.json', putProfile, { required: true });
  importJson('hall.json', putHall, { required: false });

  return {
    file,
    // Every profile, keyed by id, with its saved username applied.
    loadProfiles() {
      const out = {};
      for (const { id, data } of db.prepare('SELECT id, data FROM profiles').all()) out[id] = JSON.parse(data);
      for (const { account, username } of db.prepare('SELECT account, username FROM usernames').all()) {
        if (out[account]) out[account].username = username;
      }
      return out;
    },
    loadHall() {
      const out = {};
      for (const { key, data } of db.prepare('SELECT key, data FROM hall').all()) out[key] = JSON.parse(data);
      return out;
    },
    username(account) {
      return db.prepare('SELECT username FROM usernames WHERE account = ?').get(account)?.username ?? null;
    },
    saveProfiles(profiles, hall = {}) {
      const now = Date.now();
      transaction(() => {
        for (const p of profiles) putProfile.run(p.id, JSON.stringify(p), now);
        for (const [key, entry] of Object.entries(hall)) putHall.run(key, JSON.stringify(entry), now);
      });
    },
    saveUsername(profile, username) {
      const now = Date.now();
      transaction(() => {
        putUsername.run(profile.id, username, now);
        putProfile.run(profile.id, JSON.stringify({ ...profile, username }), now);
      });
    },
    // Replays and friend links: read one at a time, never loaded at startup.
    saveExtra(kind, id, data) {
      db.prepare('INSERT INTO extras (kind, id, data) VALUES (?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data').run(kind, id, data);
    },
    readExtra(kind, id) {
      return db.prepare('SELECT data FROM extras WHERE kind = ? AND id = ?').get(kind, id)?.data ?? null;
    },
    // Drops everything before the id `before`, then all but the newest `keep`.
    pruneExtra(kind, before, keep) {
      db.prepare('DELETE FROM extras WHERE kind = ? AND (id < ? OR id NOT IN (SELECT id FROM extras WHERE kind = ? ORDER BY id DESC LIMIT ?))').run(kind, before, kind, keep);
    },
    // Daily player counts. Adding, not replacing, so nothing already saved is lost.
    addCounts(day, more) {
      transaction(() => {
        const id = 'counts:' + day;
        putMeta.run(id, JSON.stringify(addTotals(JSON.parse(getMeta.get(id)?.value ?? '{}'), more)));
      });
    },
    readCounts() {
      return Object.fromEntries(db.prepare("SELECT key, value FROM meta WHERE key LIKE 'counts:%'").all()
        .map(({ key, value }) => [key.slice(7), JSON.parse(value)]));
    },
    close() { db.close(); },
  };
}
