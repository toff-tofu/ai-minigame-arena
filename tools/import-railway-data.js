import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { IMPORTED, supabasePool, transaction } from '../server/postgres.js';
import { copyToRailway, prepareRailwayBackup, railwayBackupPool } from '../server/railway-backup.js';

const [mode, file] = process.argv.slice(2);
if (!['stage', 'final', 'verify'].includes(mode) || !file) {
  throw new Error('Usage: node tools/import-railway-data.js <stage|final|verify> <export.ndjson>');
}
const hash = (value) => createHash('sha256').update(value).digest('hex');
const key = ({ kind, id }) => JSON.stringify([kind, id]);
const lines = readFileSync(file, 'utf8').trimEnd().split('\n');
const manifest = JSON.parse(lines.pop());
const records = lines.map((line) => JSON.parse(line));
const counts = {};
const source = new Map();
const kinds = ['profile', 'username', 'hall', 'meta', 'progress'];
for (const row of records) {
  if (!kinds.includes(row.kind) || typeof row.id !== 'string' || typeof row.body !== 'string'
      || source.has(key(row)) || (row.kind === 'meta' && row.id === IMPORTED)) {
    throw new Error('Invalid or duplicate source record.');
  }
  counts[row.kind] = (counts[row.kind] ?? 0) + 1;
  source.set(key(row), hash(row.body));
}
if (manifest.sha256 !== hash(lines.join('\n') + '\n') || JSON.stringify(manifest.counts) !== JSON.stringify(counts)
    || !source.has(key({ kind: 'meta', id: 'level-40-accounts.json' }))) {
  throw new Error('Export checksum, counts, or rollout record is invalid.');
}

const primary = supabasePool();
const backup = process.env.SKIRRY_RAILWAY_BACKUP_URL ? railwayBackupPool(process.env.SKIRRY_RAILWAY_BACKUP_URL) : null;
const lockImport = (db) => db.query("select pg_advisory_xact_lock(hashtext('skirry.railway-import'))");
const readDigests = (db) => db.query("select kind,id,encode(sha256(convert_to(body,'UTF8')),'hex') as digest from skirry.records");

function verify(rows) {
  const data = rows.filter((row) => !(row.kind === 'meta' && row.id === IMPORTED));
  if (data.length !== source.size || data.some((row) => source.get(key(row)) !== row.digest)) {
    throw new Error('Destination row count or SHA-256 differs from the export.');
  }
}

try {
  await transaction(primary, async (db) => {
    await lockImport(db);
    const { rows: [imported] } = await db.query("select body from skirry.records where kind='meta' and id=$1", [IMPORTED]);
    if (mode !== 'verify') {
      if (imported) throw new Error('Supabase is already active. Refusing to overwrite player data.');
      const { rows: existing } = await db.query('select kind,id from skirry.records');
      if (existing.some((row) => !source.has(key(row)))) {
        throw new Error('The new snapshot omits records from the staged copy. Check the active Railway deployment.');
      }
      for (const { kind, id, body } of records) {
        await db.query(`
          insert into skirry.records (kind,id,body) values ($1,$2,$3)
          on conflict (kind,id) do update set body=excluded.body,version=records.version+1
          where records.body is distinct from excluded.body
        `, [kind, id, body]);
      }
    }
    const { rows } = await readDigests(db);
    verify(rows);
  });
  if (backup) {
    await prepareRailwayBackup(backup);
    await copyToRailway(primary, backup);
    const { rows } = await backup.query("select kind,id,encode(sha256(convert_to(body,'UTF8')),'hex') as digest from skirry_backup.records");
    verify(rows);
  }
  if (mode === 'final') {
    await transaction(primary, async (db) => {
      await lockImport(db);
      const { rows } = await readDigests(db);
      verify(rows);
      await db.query("insert into skirry.records(kind,id,body) values ('meta',$1,$2)", [IMPORTED, JSON.stringify(manifest)]);
    });
  }
  console.log(JSON.stringify({ mode, counts, sha256: manifest.sha256, railwayBackupVerified: Boolean(backup) }));
} finally {
  await Promise.all([primary.end(), backup?.end()]);
}
