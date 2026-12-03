import pg from 'pg';
import { transaction } from './postgres.js';

const COPY_INTERVAL = 5 * 60_000;

export function railwayBackupPool(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000, statement_timeout: 25000 });
  pool.on('error', (err) => console.error('Idle Railway backup connection failed:', err.code ?? err.name));
  return pool;
}

export async function prepareRailwayBackup(pool) {
  await transaction(pool, (db) => db.query(`
    create schema if not exists skirry_backup;
    revoke all on schema skirry_backup from public;
    create table if not exists skirry_backup.records (
      kind text not null, id text not null, body text not null, version bigint not null,
      primary key (kind,id)
    );
    revoke all on table skirry_backup.records from public;
  `));
}

export async function copyToRailway(primary, backup) {
  await transaction(backup, async (db) => {
    // Only one deployment refreshes the backup at a time.
    await db.query("select pg_advisory_xact_lock(hashtext('skirry_backup.records'))");
    const { rows: existing } = await db.query('select kind,id,version from skirry_backup.records');
    const versions = new Map(existing.map(({ kind, id, version }) => [kind + ':' + id, version]));
    const { rows } = await primary.query('select kind,id,version from skirry.records order by kind,id');
    for (const { kind, id, version } of rows) {
      if (versions.get(kind + ':' + id) === version) continue;
      const { rows: [row] } = await primary.query(
        'select body,version from skirry.records where kind=$1 and id=$2', [kind, id],
      );
      if (!row) continue;
      await db.query(`
        insert into skirry_backup.records (kind,id,body,version) values ($1,$2,$3,$4)
        on conflict (kind,id) do update set body=excluded.body, version=excluded.version
        where skirry_backup.records.version < excluded.version
      `, [kind, id, row.body, row.version]);
    }
  });
}

export function startRailwayBackup(primary, connectionString) {
  const backup = railwayBackupPool(connectionString);
  let prepared = false;
  let current;
  function refresh() {
    if (current) return;
    current = (async () => {
      if (!prepared) {
        await prepareRailwayBackup(backup);
        prepared = true;
      }
      await copyToRailway(primary, backup);
    })().catch((err) => console.error('Could not refresh the Railway backup:', err.code ?? err.name))
      .finally(() => { current = null; });
  }
  refresh();
  const timer = setInterval(refresh, COPY_INTERVAL);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await current;
    await backup.end();
  };
}
