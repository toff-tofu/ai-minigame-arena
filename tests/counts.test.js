import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEvents } from '../server/counts.js';
import { openStore } from '../server/db.js';
import { dayKey } from '../public/js/sim/today.js';

const DAY_MS = 24 * 3600_000;
const now = Date.now(), today = dayKey(now);

test('counts accept known names and small numbers, and date only a new player’s steps', () => {
  const yesterday = dayKey(now - DAY_MS);
  assert.deepEqual(readEvents({ events: [
    ['visit', 1, '2020-01-01'], ['dungeon.grove.rooms', 7], ['new.win', 1, yesterday],
    ['new.win', 1], ['new.win', 1, dayKey(now + 2 * DAY_MS)], ['new.win', 1, dayKey(now - 200 * DAY_MS)],
    ['anything', 1], ['visit', 0], ['visit', 1e9], ['visit', 1.5], ['__proto__', 1], 'visit', null,
  ] }, now), [[today, 'visit', 1], [today, 'dungeon.grove.rooms', 7], [yesterday, 'new.win', 1]]);
  assert.equal(readEvents({}), null);
});

test('saved counts add up', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'skirry-'));
  const store = openStore(dir);
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  store.addCounts(today, { visit: 2 });
  store.addCounts(today, { visit: 1, 'mode.train': 1 });
  assert.deepEqual(store.readCounts(), { [today]: { visit: 3, 'mode.train': 1 } });
});

test('only the owner can read the counts, and they survive a restart', async (t) => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  const data = mkdtempSync(join(tmpdir(), 'skirry-')), origin = `http://127.0.0.1:${port}`, secret = 'skirry-test-secret';
  let server;
  const start = async (owner) => {
    server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], {
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data, SKIRRY_DATABASE_URL: '', APP_ORIGIN: origin,
        GOOGLE_CLIENT_ID: 'skirry-test', GOOGLE_CLIENT_SECRET: secret, SKIRRY_OWNER_EMAIL: owner },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  };
  const stop = async () => { const exit = once(server, 'exit'); server.kill(); await exit; };
  t.after(async () => { if (server.exitCode === null) await stop(); rmSync(data, { recursive: true, force: true }); });
  const mac = (value) => createHmac('sha256', secret).update(value).digest('base64url');
  const cookie = (email) => {
    const session = `${'a'.repeat(43)}.${now + 30 * DAY_MS}${email ? `.o${mac('relay-owner:' + email)}` : ''}`;
    return { Cookie: `relay_session=${session}.${mac('relay-session:' + session)}` };
  };
  const url = origin + '/api/counts';
  const post = (from) => fetch(url, { method: 'POST', headers: { Origin: from }, body: JSON.stringify({ events: [['visit', 1]] }) });

  await start('Boss@Example.com, second@example.com');
  assert.equal((await post(origin)).status, 204);
  assert.equal((await post(origin)).status, 204);
  assert.equal((await post('https://elsewhere.example')).status, 403);
  assert.equal((await fetch(url)).status, 404);
  assert.equal((await fetch(url, { headers: cookie() })).status, 404);
  assert.equal((await fetch(url, { headers: cookie('someone@example.com') })).status, 404);
  const read = await fetch(url, { headers: cookie('boss@example.com') });
  assert.equal(read.status, 200);
  assert.equal((await read.json()).days[today].visit, 2);
  const about = async (headers) => (await fetch(origin + '/api/account', { headers })).json();
  assert.equal((await about(cookie('boss@example.com'))).owner, true);
  assert.equal('owner' in await about(cookie()), false);
  assert.equal((await fetch(origin + '/stats')).status, 200);

  await post(origin);
  await stop();
  await start('second@example.com');
  assert.equal((await fetch(url, { headers: cookie('boss@example.com') })).status, 404, 'a removed owner loses access at once');
  const again = await (await fetch(url, { headers: cookie('second@example.com') })).json();
  assert.equal(again.days[today].visit, 3);
});
