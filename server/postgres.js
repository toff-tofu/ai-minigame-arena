import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';

const GRANT = 'level-40-accounts.json';
const RESET_LEVEL_200 = new URL('../supabase/migrations/20261211021515_cap_account_level_and_reset_quest.sql', import.meta.url);
export const IMPORTED = 'railway-import';

export function supabasePool(value = process.env.SKIRRY_DATABASE_URL) {
  if (!value) throw new Error('Set SKIRRY_DATABASE_URL to connect to Supabase.');
  const url = new URL(value);
  for (const key of ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert']) url.searchParams.delete(key);
  const pool = new pg.Pool({
    connectionString: url.href,
    ssl: { ca: readFileSync(new URL('./supabase-ca.pem', import.meta.url)), rejectUnauthorized: true },
    max: 4,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });
  pool.on('error', (err) => console.error('Idle Supabase connection failed:', err.code ?? err.name));
  return pool;
}

export async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    try {
      const result = await work(client);
      await client.query('commit');
      return result;
    } catch (err) {
      await client.query('rollback').catch(() => {});
      throw err;
    }
  } finally {
    client.release();
  }
}

async function writeRecords(db, kind, records) {
  for (const [id, body] of records) {
    await db.query(
      `insert into skirry.records (kind,id,body) values ($1,$2,$3)
       on conflict (kind,id) do update set body=excluded.body, version=records.version+1
       where records.body is distinct from excluded.body`,
      [kind, id, body],
    );
  }
}

export async function openSupabaseStore(pool) {
  const deadline = Date.now() + 25 * 60_000;
  let waiting = false;
  while (true) {
    const { rowCount } = await pool.query("select 1 from skirry.records where kind='meta' and id=$1", [IMPORTED]);
    if (rowCount) break;
    if (Date.now() >= deadline) throw new Error('Timed out waiting for the verified Railway import.');
    if (!waiting) console.log('Waiting for the verified Railway import before accepting traffic.');
    waiting = true;
    await delay(1000);
  }
  // The journal reset must complete before the server loads Quest progress.
  await transaction(pool, async (db) => {
    await db.query("set local statement_timeout = '90s'");
    await db.query(readFileSync(RESET_LEVEL_200, 'utf8'));
  });
  const { rows } = await pool.query("select kind,id,body from skirry.records where kind <> 'progress'");
  const meta = new Map(rows.filter((row) => row.kind === 'meta').map(({ id, body }) => [id, body]));
  if (!meta.has(GRANT)) throw new Error('Supabase is missing the level 40 rollout record.');
  const readRecords = (kind) => Object.fromEntries(rows.filter((row) => row.kind === kind)
    .map(({ id, body }) => [id, JSON.parse(JSON.parse(body).data)]));
  const profiles = readRecords('profile');
  for (const { kind, id, body } of rows) {
    if (kind === 'username' && Object.hasOwn(profiles, id)) profiles[id].username = JSON.parse(body).username;
  }
  const { startedAt, ids } = JSON.parse(meta.get(GRANT));
  return {
    profiles,
    hall: readRecords('hall'),
    level40Grant: { startedAt, accounts: new Set(ids) },
    async saveProfiles(profiles, hall = {}) {
      const updated = Date.now();
      return transaction(pool, async (db) => {
        await writeRecords(db, 'profile', profiles.map((profile) => [
          profile.id, JSON.stringify({ data: JSON.stringify(profile), updated }),
        ]));
        await writeRecords(db, 'hall', Object.entries(hall).map(([id, entry]) => [
          id, JSON.stringify({ data: JSON.stringify(entry), updated }),
        ]));
      });
    },
    async saveUsername(profile, username) {
      const updated = Date.now();
      return transaction(pool, async (db) => {
        await writeRecords(db, 'profile', [[profile.id, JSON.stringify({
          data: JSON.stringify({ ...profile, username }), updated,
        })]]);
        await writeRecords(db, 'username', [[profile.id, JSON.stringify({ username, updated })]]);
      });
    },
    async readProgress(id) {
      const { rows: [row] } = await pool.query(
        "select body,version from skirry.records where kind='progress' and id=$1", [id],
      );
      return row ? { state: JSON.parse(row.body), version: row.version } : { state: { revision: null, save: null }, version: null };
    },
    async saveProgress(id, version, state) {
      const body = JSON.stringify(state);
      const { rowCount } = version === null
        ? await pool.query(
          "insert into skirry.records(kind,id,body) values ('progress',$1,$2) on conflict (kind,id) do nothing",
          [id, body],
        )
        : await pool.query(
          "update skirry.records set body=$2,version=version+1 where kind='progress' and id=$1 and version=$3",
          [id, body, version],
        );
      return rowCount === 1;
    },
    close: () => pool.end(),
  };
}
