// Run against the active Railway container. The export contains private account data.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = process.argv[2];
if (!dir) throw new Error('Pass the production data directory.');

const hash = createHash('sha256');
const counts = {};
async function output(line) {
  if (!process.stdout.write(line + '\n')) {
    await new Promise((resolve, reject) => {
      process.stdout.once('drain', resolve);
      process.stdout.once('error', reject);
    });
  }
}
async function emit(kind, id, body) {
  const line = JSON.stringify({ kind, id, body });
  hash.update(line + '\n');
  counts[kind] = (counts[kind] ?? 0) + 1;
  await output(line);
}

const db = new DatabaseSync(join(dir, 'skirry.db'), { readOnly: true });
db.exec('PRAGMA busy_timeout = 5000; BEGIN');
try {
  const [integrity] = db.prepare('PRAGMA quick_check').all();
  if (integrity?.quick_check !== 'ok') throw new Error('Production SQLite integrity check failed.');
  for (const { id, data, updated } of db.prepare('SELECT * FROM profiles ORDER BY id').iterate()) {
    await emit('profile', id, JSON.stringify({ data, updated }));
  }
  for (const { account, username, updated } of db.prepare('SELECT * FROM usernames ORDER BY account').iterate()) {
    await emit('username', account, JSON.stringify({ username, updated }));
  }
  for (const { key, data, updated } of db.prepare('SELECT * FROM hall ORDER BY key').iterate()) {
    await emit('hall', key, JSON.stringify({ data, updated }));
  }
  for (const { key, value } of db.prepare('SELECT * FROM meta ORDER BY key').iterate()) {
    await emit('meta', key, value);
  }
} finally {
  db.close();
}

const grant = readFileSync(join(dir, 'level-40-accounts.json'), 'utf8');
const { startedAt, ids } = JSON.parse(grant);
if (!Number.isSafeInteger(startedAt) || !Array.isArray(ids)) throw new Error('Invalid level 40 rollout record.');
await emit('meta', 'level-40-accounts.json', grant);

let files = [];
try {
  files = readdirSync(join(dir, 'progress')).sort();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
for (const name of files) {
  if (!name.endsWith('.json')) continue;
  const id = name.slice(0, -5);
  if (!/^google-[\w-]{43}$/.test(id)) throw new Error('Unexpected account save filename.');
  const body = readFileSync(join(dir, 'progress', name), 'utf8');
  const { revision, save } = JSON.parse(body);
  if (typeof revision !== 'string' || !save) throw new Error('Invalid production account save.');
  await emit('progress', id, body);
}
await output(JSON.stringify({ counts, sha256: hash.digest('hex') }));
