// Friends: asking, answering, what each side may see, and what everyone else may not.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeParams, PARAM_COUNT } from '../public/js/sim/brain.js';
import { levelXp } from '../public/js/sim/constants.js';
import { progressOf } from '../server/friends.js';

const params = encodeParams(new Float32Array(PARAM_COUNT));
const secret = 'skirry-friends-test';

async function game(t) {
  const port = 9000 + Math.floor(Math.random() * 500);
  const origin = `http://127.0.0.1:${port}`;
  const data = mkdtempSync(join(tmpdir(), 'skirry-friends-'));
  let server;
  const start = async () => {
    server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], {
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data, SKIRRY_BOT_AFTER: '600', APP_ORIGIN: origin, GOOGLE_CLIENT_ID: 'skirry-test', GOOGLE_CLIENT_SECRET: secret },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  };
  const stop = async () => {
    const exit = once(server, 'exit');
    server.kill();
    await exit;
  };
  t.after(async () => { await stop(); rmSync(data, { recursive: true, force: true }); });
  await start();

  function player(letter) {
    const session = `${letter.repeat(43)}.${Date.now() + 600_000}`;
    const mac = createHmac('sha256', secret).update('relay-session:' + session).digest('base64url');
    const id = 'google-' + letter.repeat(43);
    const headers = { Origin: origin, Cookie: `relay_session=${session}.${mac}`, 'X-Skirry-Account': id, 'X-Relay-Save-Account': id };
    const json = { ...headers, 'Content-Type': 'application/json' };
    const read = async (response) => ({ status: response.status, ...await response.json().catch(() => ({})) });
    return {
      id, headers,
      name: (username) => fetch(origin + '/api/account/username', { method: 'PUT', headers: json, body: JSON.stringify({ username }) }),
      save: (save) => fetch(origin + '/api/account/progress', { method: 'PUT', headers: json, body: JSON.stringify(save) }),
      list: async () => read(await fetch(origin + '/api/friends', { headers })),
      see: async (other) => read(await fetch(`${origin}/api/friends/${other.id}`, { headers })),
      do: async (act, extra) => read(await fetch(origin + '/api/friends', { method: 'POST', headers: json, body: JSON.stringify({ act, ...extra }) })),
      async connect(vessel) {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
        t.after(() => ws.close());
        const seen = [];
        ws.addEventListener('message', ({ data: raw }) => seen.push(JSON.parse(raw)));
        await once(ws, 'open', { signal: AbortSignal.timeout(3000) });
        const send = (type, fields) => ws.send(JSON.stringify({ t: type, ...fields }));
        const wait = async (type, ok = () => true) => {
          for (const end = Date.now() + 15_000; Date.now() < end; await new Promise((r) => { setTimeout(r, 15); })) {
            const m = seen.find((x) => x.t === type && ok(x));
            if (m) return m;
          }
          return assert.fail(`no ${type}`);
        };
        send('hello', { vessel: { name: vessel, params } });
        await wait('welcome');
        return { ws, send, wait };
      },
    };
  }
  return { origin, player, restart: async () => { await stop(); await start(); } };
}

const ids = (list) => list.map((p) => p.id);

test('progress shared with friends holds counts, never slot names', () => {
  const save = {
    slots: [{ vessel: { name: 'Private Fox' }, mind: { rounds: 12, combat: 3 } }, { vessel: { name: 'Hare' }, mind: { rounds: 5 } }],
    progress: { xp: levelXp(9), delve: { open: 1, beaten: ['grove', 'nowhere'] } }, settings: {},
  };
  assert.deepEqual(progressOf(save), { level: 9, vessels: 2, rounds: 17, lessons: 3, delve: { open: 1, beaten: ['grove'] } });
  assert.deepEqual(progressOf({ vessel: {}, mind: { rounds: 'x' } }), { level: 1, vessels: 1, rounds: 0, lessons: 0, delve: { open: 0, beaten: [] } });
});

test('players become friends only when both agree, then see progress and replays', { timeout: 60_000 }, async (t) => {
  const { origin, player, restart } = await game(t);
  const [ash, birch, crow] = [player('a'), player('b'), player('c')];
  for (const [p, name] of [[ash, 'Ash Fern'], [birch, 'Birch'], [crow, 'Crow']]) assert.equal((await p.name(name)).status, 200);
  assert.equal((await birch.save({ slots: [{ vessel: { name: 'Secret Slot' }, mind: { params, rounds: 40 } }], activeSlot: 0, progress: { xp: levelXp(12) } })).status, 200);

  await t.test('only the signed-in account, on our own page, can use it', async () => {
    assert.equal((await fetch(origin + '/api/friends')).status, 401);
    assert.equal((await fetch(origin + '/api/friends', { headers: { ...ash.headers, 'X-Skirry-Account': birch.id } })).status, 412);
    const elsewhere = { ...ash.headers, Origin: 'https://example.com', 'Content-Type': 'application/json' };
    assert.equal((await fetch(origin + '/api/friends', { method: 'POST', headers: elsewhere, body: '{"act":"add","name":"Birch"}' })).status, 403);
    assert.equal((await ash.do('add', { name: 'x'.repeat(2000) })).status, 400);
    for (const id of ['__proto__', 'constructor', 7, null, 'google-' + 'z'.repeat(43)]) assert.equal((await ash.do('accept', { id })).status, 404);
  });

  await t.test('asking and answering', async () => {
    assert.equal((await ash.do('add', { name: 'Nobody' })).status, 404);
    assert.equal((await ash.do('add', { name: 'ash fern' })).status, 400);
    const sent = await ash.do('add', { name: ' BIRCH ' });
    assert.equal(sent.status, 200);
    assert.deepEqual([ids(sent.asked), ids(sent.friends)], [[birch.id], []]);
    assert.equal((await ash.do('add', { name: 'Birch' })).status, 409);
    assert.equal((await ash.see(birch)).status, 404, 'asking alone shows nothing');
    assert.equal((await birch.see(ash)).status, 404);
    assert.equal((await crow.do('accept', { id: ash.id })).status, 409, 'nobody can accept a request that was not made');
    assert.deepEqual(ids((await birch.list()).requests), [ash.id]);
    const accepted = await birch.do('accept', { id: ash.id });
    assert.deepEqual([ids(accepted.friends), accepted.requests], [[ash.id], []]);
    assert.deepEqual(ids((await ash.list()).friends), [birch.id]);
  });

  await t.test('a declined request stays away, and the asker is not told', async () => {
    await crow.do('add', { name: 'Birch' });
    assert.deepEqual((await birch.do('decline', { id: crow.id })).requests, []);
    await crow.do('cancel', { id: birch.id });
    await crow.do('add', { name: 'Birch' });
    assert.deepEqual((await birch.list()).requests, []);
    assert.deepEqual(ids((await crow.list()).asked), [birch.id]);
    assert.equal((await crow.see(birch)).status, 404);
    // The one who declined can still change their mind.
    assert.deepEqual(ids((await birch.do('add', { name: 'crow' })).friends).sort(), [ash.id, crow.id]);
    await birch.do('remove', { id: crow.id });
  });

  await t.test('progress, whereabouts and replays', async () => {
    let seen = await ash.see(birch);
    assert.equal(seen.progress.level, 12);
    assert.equal(seen.progress.rounds, 40);
    assert.equal(seen.doing, null);
    assert.ok(!JSON.stringify(seen).includes('Secret Slot'));
    const [b, c] = [await birch.connect('Moss'), await crow.connect('Soot')];
    assert.equal((await ash.see(birch)).doing, 'online');
    b.send('queue', { mode: 'duel' });
    c.send('queue', { mode: 'duel' });
    await b.wait('start');
    assert.equal((await ash.see(birch)).doing, 'fight');
    b.send('leave');
    c.send('leave');
    await b.wait('leftOver');
    seen = await ash.see(birch);
    assert.equal(seen.fights, 1);
    assert.equal(seen.recent.length, 1);
    assert.deepEqual(seen.recent[0].vs, ['Soot']);
    const { feed } = await ash.list();
    assert.deepEqual([feed.length, feed[0].by, feed[0].replay], [1, 'Birch', seen.recent[0].replay]);
    const replay = await fetch(`${origin}/api/replay/${feed[0].replay}`);
    assert.equal(replay.status, 200);
    assert.ok((await replay.json()).frames.length > 5);
    for (const secretKey of ['key', 'challenged', 'journal', 'params']) assert.ok(!(secretKey in seen), secretKey);
    b.ws.close();
  });

  await t.test('friendships outlast a restart, and either side can end one', async () => {
    await restart();
    assert.deepEqual(ids((await ash.list()).friends), [birch.id]);
    assert.equal((await ash.see(birch)).progress.level, 12);
    await birch.do('remove', { id: ash.id });
    const after = await ash.list();
    assert.deepEqual([after.friends, after.asked, after.requests, after.feed], [[], [], [], []]);
    assert.equal((await ash.see(birch)).status, 404);
  });
});
