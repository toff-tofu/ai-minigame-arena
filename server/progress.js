import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountId, onlineAccount } from './accounts.js';
import { decodeParams } from '../public/js/sim/brain.js';
import { MAX_VESSELS } from '../public/js/store.js';

// Big minds (up to about 90k weights each, twelve vessels and eight rivals) fit with room to spare.
const MAX_SAVE_BYTES = 24 * 1024 * 1024;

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

function writeProgress(file, save) {
  const revision = randomUUID();
  writeFileSync(file + '.tmp', JSON.stringify({ revision, save }), { mode: 0o600 });
  renameSync(file + '.tmp', file);
  return revision;
}

export function level30GrantAccounts(dataDir, ladderAccounts) {
  const snapshot = join(dataDir, 'level-30-accounts.json');
  if (existsSync(snapshot)) return new Set(JSON.parse(readFileSync(snapshot, 'utf8')));

  const accountIdPattern = /^google-[\w-]{43}$/;
  const progressDir = join(dataDir, 'progress');
  const files = existsSync(progressDir) ? readdirSync(progressDir, { withFileTypes: true }) : [];
  const accounts = new Set(ladderAccounts.filter((id) => accountIdPattern.test(id)));
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith('.json')) continue;
    const id = file.name.slice(0, -5);
    if (accountIdPattern.test(id)) accounts.add(id);
  }

  mkdirSync(dataDir, { recursive: true });
  writeFileSync(snapshot + '.tmp', JSON.stringify([...accounts]), { mode: 0o600 });
  renameSync(snapshot + '.tmp', snapshot);
  return accounts;
}

export async function handleProgress(req, res, dataDir) {
  res.setHeader('Cache-Control', 'no-store');
  const id = accountId(req);
  if (!id) return res.writeHead(401).end();
  const expected = req.headers['x-relay-save-account'];
  if ((expected || req.method === 'PUT') && expected !== id) return res.writeHead(412).end();
  const dir = join(dataDir, 'progress');
  const file = join(dir, id + '.json');
  if (req.method === 'GET') {
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(readProgress(file)));
  }
  if (req.method !== 'PUT') return res.writeHead(405, { Allow: 'GET, PUT' }).end();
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

  const current = readProgress(file);
  if ((req.headers['x-relay-save-revision'] || null) !== current.revision) return res.writeHead(409).end();
  mkdirSync(dir, { recursive: true });
  const revision = writeProgress(file, save);
  return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ revision }));
}
