import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { addTotals } from './counts.js';

const GRANT = 'level-40-accounts.json';
const EXTRAS = new URL('../supabase/migrations/20261224200000_replays_and_friend_links.sql', import.meta.url);
const RESET_LEVEL_200 = new URL('../supabase/migrations/20261211021515_cap_account_level_and_reset_quest.sql', import.meta.url);
// The production database already holds this marker, so keep its original name.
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

const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');

// Keeps the account saves this server last read or wrote, so only what changed
// has to cross the network. The database always decides whether a copy is
// current, so an old one is never trusted.
const MAX_COPIES = 48 * 1024 * 1024;
function saveCopies() {
  const copies = new Map();
  let size = 0;
  function drop(id) {
    size -= copies.get(id)?.bytes.length ?? 0;
    copies.delete(id);
  }
  return {
    drop,
    get: (id) => copies.get(id),
    keep(id, version, bytes, hash = md5(bytes)) {
      drop(id);
      if (bytes.length > MAX_COPIES) return;
      copies.set(id, { version, bytes, hash });
      size += bytes.length;
      while (size > MAX_COPIES) drop(copies.keys().next().value);
    },
  };
}

// The bytes that two saves share at the start and at the end.
function sharedEnds(a, b) {
  const most = Math.min(a.length, b.length);
  let head = 0, tail = 0;
  while (head < most && a[head] === b[head]) head++;
  while (tail < most - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return { head, tail };
}

export async function openSupabaseStore(pool) {
  const { rowCount } = await pool.query("select 1 from skirry.records where kind='meta' and id=$1", [IMPORTED]);
  if (!rowCount) throw new Error('This Supabase database has no completed Skirry import. Check that SKIRRY_DATABASE_URL points to the production project.');
  // The journal reset must complete before the server loads Quest progress.
  await transaction(pool, async (db) => {
    await db.query("set local statement_timeout = '90s'");
    await db.query(readFileSync(RESET_LEVEL_200, 'utf8'));
  });
  // Replays and friend links have a table of their own. Without it the game
  // still runs: replays last until the server restarts, and links are refused.
  let extras = true;
  try {
    const { rows: [{ found }] } = await pool.query("select to_regclass('skirry.extras') is not null as found");
    if (!found) await transaction(pool, (db) => db.query(readFileSync(EXTRAS, 'utf8')));
  } catch (err) {
    extras = false;
    console.warn('Replays and friend links will not be saved. Run supabase/migrations/20261224200000_replays_and_friend_links.sql in Supabase.', err.code ?? err.name);
  }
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
  const copies = saveCopies();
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
      const copy = copies.get(id);
      const { rows: [row] } = await pool.query(
        `select version, case when version=$2 and md5(convert_to(body,'UTF8'))=$3 then null else body end as body
         from skirry.records where kind='progress' and id=$1`, [id, copy?.version ?? null, copy?.hash ?? null],
      );
      if (!row) { copies.drop(id); return { state: { revision: null, save: null }, version: null }; }
      if (row.body !== null) copies.keep(id, row.version, Buffer.from(row.body));
      return { state: JSON.parse(row.body ?? copy.bytes.toString()), version: row.version };
    },
    // Open tabs ask for this every 30 seconds, so the save itself stays put.
    async readRevision(id) {
      const { rows: [row] } = await pool.query(
        "select body::json->>'revision' as revision from skirry.records where kind='progress' and id=$1", [id],
      );
      return row?.revision ?? null;
    },
    async saveProgress(id, version, state) {
      const body = JSON.stringify(state), bytes = Buffer.from(body);
      const copy = copies.get(id);
      copies.drop(id);
      let result;
      if (version === null) {
        result = await pool.query(
          "insert into skirry.records(kind,id,body) values ('progress',$1,$2) on conflict (kind,id) do nothing returning version",
          [id, body],
        );
      } else if (copy?.version === version) {
        // Send only the part that changed. The hash proves that the database
        // holds the exact save this part was cut from.
        const { head, tail } = sharedEnds(copy.bytes, bytes);
        result = await pool.query(
          `update skirry.records set version=version+1, body=convert_from(
             substring(convert_to(body,'UTF8') from 1 for $4::int) || $2::bytea || substring(convert_to(body,'UTF8') from $5::int), 'UTF8')
           where kind='progress' and id=$1 and version=$3 and md5(convert_to(body,'UTF8'))=$6 returning version`,
          [id, bytes.subarray(head, bytes.length - tail), version, head, copy.bytes.length - tail + 1, copy.hash],
        );
      } else {
        result = await pool.query(
          "update skirry.records set body=$2,version=version+1 where kind='progress' and id=$1 and version=$3 returning version",
          [id, body, version],
        );
      }
      if (result.rowCount !== 1) return false;
      copies.keep(id, result.rows[0].version, bytes);
      return true;
    },
    async saveExtra(kind, id, data) {
      if (!extras) { if (kind === 'replay') return; throw new Error('The extras table is missing.'); }
      await pool.query(
        `insert into skirry.extras (kind,id,data) values ($1,$2,$3)
         on conflict (kind,id) do update set data=excluded.data`, [kind, id, data],
      );
    },
    async readExtra(kind, id) {
      if (!extras) return null;
      const { rows: [row] } = await pool.query('select data from skirry.extras where kind=$1 and id=$2', [kind, id]);
      return row?.data ?? null;
    },
    async pruneExtra(kind, before, keep) {
      if (!extras) return;
      await pool.query(
        `delete from skirry.extras where kind=$1 and (id < $2 or id not in (
           select id from skirry.extras where kind=$1 order by id desc limit $3))`, [kind, before, keep],
      );
    },
    // Daily player counts live beside the rollout records, so they need no new
    // table. Locking the row keeps two servers from losing each other's counts
    // while a new version takes over.
    async addCounts(day, more) {
      const id = 'counts:' + day;
      await transaction(pool, async (db) => {
        await db.query("insert into skirry.records (kind,id,body) values ('meta',$1,'{}') on conflict (kind,id) do nothing", [id]);
        const { rows: [row] } = await db.query("select body from skirry.records where kind='meta' and id=$1 for update", [id]);
        await db.query("update skirry.records set body=$2,version=version+1 where kind='meta' and id=$1", [id, JSON.stringify(addTotals(JSON.parse(row.body), more))]);
      });
    },
    async readCounts() {
      const { rows } = await pool.query("select id,body from skirry.records where kind='meta' and id like 'counts:%'");
      return Object.fromEntries(rows.map(({ id, body }) => [id.slice(7), JSON.parse(body)]));
    },
    close: () => pool.end(),
  };
}
