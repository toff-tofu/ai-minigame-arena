import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { encodeParams, PARAM_COUNT } from '../public/js/sim/brain.js';

test('signed-in players regain their seats and get results that finished while disconnected', { timeout: 20_000 }, async (t) => {
  const port = 8000 + Math.floor(Math.random() * 500);
  const origin = `http://127.0.0.1:${port}`;
  const data = mkdtempSync(join(tmpdir(), 'skirry-return-'));
  const secret = 'battle-return-test';
  const constants = new URL('../public/js/sim/constants.js', import.meta.url);
  const dungeon = new URL('../public/js/sim/dungeon.js', import.meta.url);
  const entry = new URL('../server/server.js', import.meta.url);
  const server = spawn(process.execPath, ['--input-type=module', '--eval', `
    import { FIGHT } from ${JSON.stringify(constants.href)};
    import { DELVE, Dungeon } from ${JSON.stringify(dungeon.href)};
    Object.assign(FIGHT, { intro: 0.1, limit: 1.5, suddenDur: 0.1, burnDps: 2000 });
    Object.assign(DELVE, { reveal: 0.1, enter: 0.1 });
    const update = Dungeon.prototype.update;
    Dungeon.prototype.update = function (dt, out) {
      const events = update.call(this, dt, out);
      if (!this.result && this.totalTime > 1.5) {
        this.roomsCleared = 1;
        this.xp = this.rewards.room;
        this.finish(false, events);
      }
      return events;
    };
    await import(${JSON.stringify(entry.href)});
  `], {
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port), SKIRRY_DATA: data,
      APP_ORIGIN: origin, GOOGLE_CLIENT_ID: 'skirry-test', GOOGLE_CLIENT_SECRET: secret,
      RAILWAY_ENVIRONMENT_NAME: '', SKIRRY_REJOIN_GRACE: '0',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const sockets = [];
  t.after(async () => {
    for (const ws of sockets) ws.close();
    if (server.exitCode === null && server.signalCode === null) {
      const exit = once(server, 'exit');
      server.kill();
      await exit;
    }
    rmSync(data, { recursive: true, force: true });
  });
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  const params = encodeParams(new Float32Array(PARAM_COUNT));

  async function connect(user, delve, activity) {
    const session = `${user.repeat(43)}.${Date.now() + 60_000}`;
    const mac = createHmac('sha256', secret).update('relay-session:' + session).digest('base64url');
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { Origin: origin, Cookie: `relay_session=${session}.${mac}` },
    });
    sockets.push(ws);
    const messages = [];
    ws.addEventListener('message', ({ data }) => messages.push(JSON.parse(data)));
    const send = (t, fields) => ws.send(JSON.stringify({ t, ...fields }));
    async function wait(type, matches = () => true) {
      const signal = AbortSignal.timeout(8000);
      while (!signal.aborted) {
        const index = messages.findIndex((m) => m.t === type && matches(m));
        if (index >= 0) return messages.splice(index, 1)[0];
        await delay(10);
      }
      assert.fail(`Timed out waiting for ${type}`);
    }
    await once(ws, 'open', { signal: AbortSignal.timeout(3000) });
    send('hello', { activity, delve, vessel: { name: user, params } });
    assert.equal((await wait('welcome')).id, 'google-' + user.repeat(43));
    return { ws, send, wait };
  }

  async function disconnect(client) {
    const closed = once(client.ws, 'close', { signal: AbortSignal.timeout(2000) });
    client.ws.close();
    await closed;
  }

  await t.test('one account can play only one combat mode at a time', async () => {
    const quest = await connect('q', false);
    const fight = await connect('q', false);
    const delve = await connect('q', true);
    const opponent = await connect('p', false);
    const partner = await connect('r', true);
    const vessels = [{ id: 'a'.repeat(16), name: 'Walker', params }];
    quest.send('qHello', { resume: true });
    await quest.wait('qWelcome');
    quest.send('qEnter', { vessels });
    await quest.wait('qStart');
    fight.send('queue');
    assert.match((await fight.wait('error')).text, /Leave Quest/);
    delve.send('dqJoin', { dungeon: 'grove' });
    assert.match((await delve.wait('error')).text, /Leave Quest/);
    await delve.wait('dqState', (m) => m.phase === 'idle');
    quest.send('qLeave');
    await quest.wait('qExit');

    fight.send('queue');
    opponent.send('queue');
    const fightRun = await fight.wait('start');
    quest.send('qEnter', { vessels });
    assert.match((await quest.wait('qError')).text, /Leave Fight/);
    delve.send('dqJoin', { dungeon: 'grove' });
    assert.match((await delve.wait('error')).text, /Leave Fight/);
    fight.send('leave', { activity: fightRun.activity });
    await opponent.wait('opponentLeft');

    delve.send('dpCreate', { dungeon: 'grove' });
    const { code } = await delve.wait('dparty');
    partner.send('dpJoin', { code });
    const { revision } = await delve.wait('dparty', (m) => m.members.length === 2);
    delve.send('dpReady', { ready: true, revision });
    partner.send('dpReady', { ready: true, revision });
    await delve.wait('dstart');
    quest.send('qEnter', { vessels });
    assert.match((await quest.wait('qError')).text, /Leave Delve/);
    fight.send('queue');
    assert.match((await fight.wait('error')).text, /Leave Delve/);
    await Promise.all([quest, fight, delve, opponent, partner].map(disconnect));
  });

  for (const delve of [false, true]) {
    const start = delve ? 'dstart' : 'start';
    const over = delve ? 'dover' : 'over';
    const missing = delve ? 'dresumeMissing' : 'resumeMissing';
    let a = await connect('a', delve);
    const b = await connect('b', delve);
    if (delve) {
      a.send('dpCreate', { dungeon: 'grove' });
      const { code } = await a.wait('dparty');
      b.send('dpJoin', { code });
      const { revision } = await a.wait('dparty', (m) => m.members.length === 2);
      a.send('dpReady', { ready: true, revision });
      b.send('dpReady', { ready: true, revision });
    } else {
      a.send('queue');
      b.send('queue');
    }

    const initial = await a.wait(start);
    await disconnect(a);
    await delay(200);
    a = await connect('a', delve, initial.activity);
    const live = await a.wait(start);
    assert.equal(live.resumed, true);
    assert.equal(live.completed, undefined);
    assert.equal(live.side, initial.side);
    assert.equal(live.activity, initial.activity);
    assert.ok(live.snap.k > initial.snap.k);

    await disconnect(a);
    const finished = await b.wait(over);
    const otherAccount = await connect('c', delve, initial.activity);
    await otherAccount.wait(missing);

    a = await connect('a', delve, initial.activity);
    assert.equal((await a.wait(start)).completed, true);
    const replayed = await a.wait(over);
    assert.equal(replayed.activity, initial.activity);
    assert.equal(replayed.side, initial.side);
    assert.deepEqual(replayed.result, finished.result);
    if (delve) assert.ok(replayed.result.xp > 0);
    else assert.equal(replayed.profile.fights, 1);
    a.send(delve ? 'dleave' : 'leave', { activity: initial.activity });
    await disconnect(a);
    a = await connect('a', delve, initial.activity);
    await a.wait(missing);
    await Promise.all([disconnect(a), disconnect(b), disconnect(otherAccount)]);
  }
});
