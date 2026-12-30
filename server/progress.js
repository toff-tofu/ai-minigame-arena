import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountSession, onlineAccount } from './accounts.js';
import { decodeParams } from '../public/js/sim/brain.js';
import { hasLegacyMaxXp, levelXp } from '../public/js/sim/constants.js';
import { MAX_VESSELS } from '../public/js/store.js';
import { normalizeSaveXp, wouldLoseProgress } from '../public/js/save-progress.js';

// Big minds (up to about 90k weights each, twelve vessels and eight rivals) fit with room to spare.
const MAX_SAVE_BYTES = 24 * 1024 * 1024;
const LEVEL_40_XP = levelXp(40);

function validVessel(slot) {
  const params = slot?.mind?.params;
  return slot?.vessel && typeof params === 'string' && decodeParams(params);
}

function validSave(save) {
  if (!save?.progress) return false;
  if (!Array.isArray(save.slots)) return validVessel(save);
  return save.slots.length > 0 && save.slots.length <= MAX_VESSELS
    && Number.isInteger(save.activeSlot) && save.activeSlot >= 0 && save.activeSlot < save.slots.length
    && save.slots.every(validVessel);
}

function readProgress(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); }
  catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return { revision: null, save: null };
  }
}

function writeJson(file, record) {
  writeFileSync(file + '.tmp', JSON.stringify(record), { mode: 0o600 });
  renameSync(file + '.tmp', file);
}

export function resetFileProgress(dataDir, resetQuest) {
  const dir = join(dataDir, 'progress');
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !/^google-[\w-]{43}\.json$/.test(entry.name)) continue;
    const file = join(dir, entry.name);
    let record;
    try { record = readProgress(file); }
    catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
      console.warn('Could not read a local save for the level 200 reset.');
      continue;
    }
    if (!hasLegacyMaxXp(record.save?.progress?.xp)) continue;
    // Clear Quest before replacing the XP so an interrupted reset can be retried.
    resetQuest(entry.name.slice(0, -5));
    writeJson(file, { ...record, revision: randomUUID(), save: normalizeSaveXp(record.save) });
  }
}

function grantLevel40(current) {
  if (!current.save?.progress || current.level40Granted) return current;
  const { save } = current;
  const record = { ...current, level40Granted: true };
  if (!(Number(save.progress.xp) >= LEVEL_40_XP)) {
    record.revision = randomUUID();
    record.save = { ...save, progress: { ...save.progress, xp: LEVEL_40_XP } };
  }
  return record;
}

export function fileProgressStore(dataDir) {
  const dir = join(dataDir, 'progress');
  const path = (id) => join(dir, id + '.json');
  const version = ({ revision, level40Granted }) => revision + ':' + Boolean(level40Granted);
  return {
    readProgress(id) {
      const state = readProgress(path(id));
      return { state, version: version(state) };
    },
    readRevision: (id) => readProgress(path(id)).revision,
    saveProgress(id, expected, state) {
      if (version(readProgress(path(id))) !== expected) return false;
      mkdirSync(dir, { recursive: true });
      writeJson(path(id), { ...state, save: normalizeSaveXp(state.save) });
      return true;
    },
  };
}

export function openLevel40Grant(dataDir, ladderAccounts) {
  const snapshot = join(dataDir, 'level-40-accounts.json');
  if (existsSync(snapshot)) {
    const { startedAt, ids } = JSON.parse(readFileSync(snapshot, 'utf8'));
    return { startedAt, accounts: new Set(ids) };
  }

  const startedAt = Date.now();
  const accountIdPattern = /^google-[\w-]{43}$/;
  const progressDir = join(dataDir, 'progress');
  const files = existsSync(progressDir) ? readdirSync(progressDir, { withFileTypes: true }) : [];
  const accounts = new Set(ladderAccounts.filter((id) => accountIdPattern.test(id)));
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith('.json')) continue;
    const id = file.name.slice(0, -5);
    if (!accountIdPattern.test(id)) continue;
    accounts.add(id);
    const path = join(progressDir, file.name);
    try {
      const current = readProgress(path);
      const granted = grantLevel40(current);
      if (granted !== current) writeJson(path, granted);
    }
    catch (err) { console.warn('Could not apply the level 40 grant to an account save.', err.message); }
  }

  mkdirSync(dataDir, { recursive: true });
  writeJson(snapshot, { startedAt, ids: [...accounts] });
  return { startedAt, accounts };
}

// `seen` hears about every save an account loads or stores.
export async function handleProgress(req, res, store, level40Grant, seen = () => {}) {
  res.setHeader('Cache-Control', 'no-store');
  const session = accountSession(req);
  if (!session) return res.writeHead(401).end();
  const { id, signedInAt } = session;
  // A player already signed in at rollout may have never saved or fought.
  const eligible = level40Grant.accounts.has(id) || signedInAt < level40Grant.startedAt;
  const expected = req.headers['x-relay-save-account'];
  if ((expected || req.method === 'PUT') && expected !== id) return res.writeHead(412).end();
  if (req.method === 'HEAD') {
    const revision = await store.readRevision(id);
    if (revision) res.setHeader('X-Relay-Save-Revision', revision);
    return res.writeHead(200).end();
  }
  if (req.method === 'GET') {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { state, version } = await store.readProgress(id);
      const next = eligible ? grantLevel40(state) : state;
      if (next !== state && !await store.saveProgress(id, version, next)) continue;
      const { revision, save, level40Granted } = next;
      const level40GrantAvailable = eligible && !level40Granted;
      seen(id, save);
      return res.writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ revision, save: normalizeSaveXp(save), ...(level40GrantAvailable && { level40GrantAvailable }) }));
    }
    return res.writeHead(503).end();
  }
  if (req.method !== 'PUT') return res.writeHead(405, { Allow: 'GET, HEAD, PUT' }).end();
  if (!onlineAccount(req)) return res.writeHead(403).end();
  if (req.headers['content-type'] !== 'application/json') return res.writeHead(415).end();

  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_SAVE_BYTES) {
      req.resume();
      return res.writeHead(413).end();
    }
    chunks.push(chunk);
  }
  let save;
  try {
    save = JSON.parse(Buffer.concat(chunks).toString());
    if (!validSave(save)) return res.writeHead(400).end();
  } catch {
    return res.writeHead(400).end();
  }

  if (hasLegacyMaxXp(save.progress.xp)) return res.writeHead(422).end();
  save = normalizeSaveXp(save);
  const { state: current, version } = await store.readProgress(id);
  if ((req.headers['x-relay-save-revision'] || null) !== current.revision || wouldLoseProgress(save, current.save)) {
    return res.writeHead(409).end();
  }
  const revision = randomUUID();
  const level40Granted = current.level40Granted || (eligible && Number(save.progress.xp) >= LEVEL_40_XP);
  if (!await store.saveProgress(id, version, { revision, save, ...(level40Granted && { level40Granted }) })) {
    return res.writeHead(409).end();
  }
  seen(id, save);
  return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ revision }));
}
