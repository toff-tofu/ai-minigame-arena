// Bigger squads, bots in Delve, per-bot ratings, and the hall of saved bots.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeRng } from '../public/js/sim/rng.js';
import { createMind, encodeParams } from '../public/js/sim/brain.js';
import { Match } from '../public/js/sim/match.js';
import { ARENA_R } from '../public/js/sim/constants.js';

async function startServer(t, env = {}) {
  const port = 7000 + Math.floor(Math.random() * 900);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: mkdtempSync(join(tmpdir(), 'skirry-')), SKIRRY_BOT_AFTER: '600', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => server.kill());
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
    setTimeout(() => reject(new Error('server did not start')), 5000);
  });
  return port;
}

const hex = (n) => n.toString(16).padStart(16, '0');
const vessel = (name, seed) => ({ id: hex(seed), name, look: {}, loadout: {}, cards: [], params: encodeParams(createMind(makeRng(seed))), rounds: 10 });

function connect(t, port, name, seed, identity = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const seen = [];
    t.after(() => ws.close());
    ws.onmessage = (e) => seen.push(JSON.parse(e.data));
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', vessel: vessel(name, seed), ...identity })); resolve({ ws, seen, send: (m) => ws.send(JSON.stringify(m)) }); };
    ws.onerror = reject;
  });
}

// Waits for a message of type t that arrives after `after` messages were already seen.
const waitFor = (c, type, ok = () => true, after = 0, ms = 12000) => new Promise((resolve, reject) => {
  const iv = setInterval(() => {
    const m = c.seen.slice(after).find((x) => x.t === type && ok(x));
    if (m) { clearInterval(iv); clearTimeout(timer); resolve(m); }
  }, 20);
  const timer = setTimeout(() => { clearInterval(iv); reject(new Error(`no ${type}`)); }, ms);
});

test('a five-vessel line still stands inside the ring', () => {
  const vessels = Array.from({ length: 10 }, (_, i) => ({ name: `v${i}`, look: {}, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' }, params: createMind(makeRng(i + 1)), team: i < 5 ? 0 : 1 }));
  const m = new Match({ vessels, seed: 2 });
  for (const f of m.world.fighters) assert.ok(Math.hypot(f.x, f.y) < ARENA_R - 100, 'everyone spawns well inside the ring');
});

test('a 5v5 squad fight seats five vessels a side and rival fills a lone squad', async (t) => {
  const port = await startServer(t, { SKIRRY_BOT_AFTER: '0.1' });
  const a = await connect(t, port, 'Ash', 1);
  await waitFor(a, 'welcome');
  a.send({ t: 'queue', mode: 'squad5', squad: [vessel('A1', 11)] });
  await waitFor(a, 'error', (m) => /Draft 5/.test(m.text));
  a.send({ t: 'queue', mode: 'squad5', squad: [11, 12, 13, 14, 15].map((s) => vessel(`A${s}`, s)) });
  const start = await waitFor(a, 'start');
  assert.equal(start.mode, 'squad5');
  assert.equal(start.vessels.length, 10);
  assert.equal(start.own.length, 5, 'you command all five of your own');
  assert.equal(start.vessels.filter((v) => v.team === start.team).length, 5);
});

test('all squad sizes prefer a waiting player over house rivals at the fallback deadline', async (t) => {
  const modes = [['squad', 3], ['squad4', 4], ['squad5', 5]];
  const data = mkdtempSync(join(tmpdir(), 'skirry-'));
  const profiles = modes.flatMap(([, size]) => [1000, 1800].map((rating, i) => ({
    id: hex(size * 2 + i), key: `key-${i}`, rating, best: rating,
    wins: 0, losses: 0, draws: 0, kos: 0, dealt: 0, taken: 0, fights: 0, streak: 0, history: [],
  })));
  writeFileSync(join(data, 'ladder.json'), JSON.stringify(Object.fromEntries(profiles.map((p) => [p.id, p]))));
  const port = await startServer(t, { SKIRRY_DATA: data, SKIRRY_BOT_AFTER: '1' });

  for (const [i, [mode, size]] of modes.entries()) {
    const a = await connect(t, port, 'Ash', 1, profiles[i * 2]);
    const b = await connect(t, port, 'Birch', 2, profiles[i * 2 + 1]);
    const [ash, birch] = await Promise.all([waitFor(a, 'welcome'), waitFor(b, 'welcome')]);
    assert.equal(birch.profile.rating - ash.profile.rating, 800);
    const draft = (name, seed) => Array.from({ length: size }, (_, i) => vessel(`${name}${i + 1}`, seed + i));
    a.send({ t: 'queue', mode, squad: draft('Ash', 11) });
    b.send({ t: 'queue', mode, squad: draft('Birch', 21) });

    const [startA, startB] = await Promise.all([waitFor(a, 'start'), waitFor(b, 'start')]);
    assert.equal(startA.activity, startB.activity, `${mode} should put both players in the same fight`);
    assert.ok(startA.rated && !startA.vsBots);
    assert.equal(startA.vessels.length, size * 2);
    assert.equal(startA.own.length, size);
    assert.equal(startB.own.length, size);
    a.ws.close();
    b.ws.close();
  }
});

test('players bring up to two bots into a delve, and the circle still holds six', async (t) => {
  const port = await startServer(t);
  const a = await connect(t, port, 'Ash', 1), b = await connect(t, port, 'Birch', 2);
  await Promise.all([waitFor(a, 'welcome'), waitFor(b, 'welcome')]);
  a.send({ t: 'dpCreate', dungeon: 'grove' });
  const p = await waitFor(a, 'dparty', (m) => m.code);
  a.send({ t: 'dpBots', bots: [vessel('Helper', 21), vessel('Second', 22), vessel('Third', 23)] });
  const withBots = await waitFor(a, 'dparty', (m) => m.members?.length === 3);
  assert.deepEqual(withBots.members.map((m) => [m.name, !!m.bot]), [['Ash', false], ['Helper', true], ['Second', true]], 'at most two bots each');
  b.send({ t: 'dpJoin', code: p.code });
  b.send({ t: 'dpBots', bots: [vessel('Bramble', 31), vessel('Thorn', 32)] });
  const { revision } = await waitFor(a, 'dparty', (m) => m.members?.length === 6);
  a.send({ t: 'dpReady', ready: true, revision });
  b.send({ t: 'dpReady', ready: true, revision });
  const start = await waitFor(b, 'dstart');
  assert.deepEqual(start.vessels.map((v) => v.name), ['Ash', 'Birch', 'Helper', 'Second', 'Bramble', 'Thorn'], 'players first, then their bots');
  assert.deepEqual(start.vessels.map((v) => v.bot), [false, false, true, true, true, true]);
  assert.equal(start.side, 1);
});

test('each bot keeps its own rating, is saved after two rated fights, and can be challenged once per player, picked at random', { timeout: 90_000 }, async (t) => {
  const port = await startServer(t);
  const a = await connect(t, port, 'Ash', 1), b = await connect(t, port, 'Birch', 2);
  await Promise.all([waitFor(a, 'welcome'), waitFor(b, 'welcome')]);
  // Two rated duels: both players leave at once so each finishes instantly.
  for (let i = 0; i < 2; i++) {
    const ma = a.seen.length, mb = b.seen.length;
    a.send({ t: 'queue', mode: 'duel' });
    b.send({ t: 'queue', mode: 'duel' });
    await Promise.all([waitFor(a, 'start', () => true, ma), waitFor(b, 'start', () => true, mb)]);
    a.send({ t: 'leave' }); b.send({ t: 'leave' });
    await waitFor(a, 'online', (m) => m.fights === 0, ma);
    // Both left early, so both hear how it ended and what it cost or earned.
    const [endA, endB] = await Promise.all([waitFor(a, 'leftOver', () => true, ma), waitFor(b, 'leftOver', () => true, mb)]);
    assert.equal(endA.profile.fights, i + 1);
    assert.equal(endA.profile.history[0].delta, endA.delta);
    assert.equal(endA.result.winner < 0 ? 0 : Math.sign(endA.delta * endB.delta), endA.result.winner < 0 ? 0 : -1);
  }
  const ml = a.seen.length;
  a.send({ t: 'hall' });
  const mine = await waitFor(a, 'hall', () => true, ml);
  assert.equal(mine.mine.length, 1);
  assert.equal(mine.mine[0].name, 'Ash');
  assert.equal(mine.mine[0].fights, 2);
  assert.ok(mine.mine[0].saved, 'saved to the hall after two rated fights');
  assert.deepEqual(mine.others.map((o) => o.name), ['Birch']);

  // A third player challenges both saved bots.
  const c = await connect(t, port, 'Cedar', 3);
  await waitFor(c, 'welcome');
  c.send({ t: 'hall' });
  const hall = await waitFor(c, 'hall');
  const ash = hall.others.find((o) => o.name === 'Ash');
  assert.ok(ash.ready);
  assert.equal(hall.left, 2, 'Ash and Birch are both unfought');
  const before = ash.rating;
  const foes = [];
  for (let i = 0; i < 2; i++) {
    const mc = c.seen.length;
    c.send({ t: 'challenge', key: ash.key }); // the key is ignored: the hall picks
    const start = await waitFor(c, 'start', () => true, mc);
    assert.equal(start.mode, 'challenge');
    assert.ok(start.rated && !start.vsBots, 'a challenge is rated');
    foes.push(start.vessels.find((v) => v.ghost).name);
    c.send({ t: 'leave' });
    await waitFor(c, 'online', (m) => m.fights === 0, c.seen.indexOf(start));
  }
  assert.deepEqual(foes.sort(), ['Ash', 'Birch'], 'each bot once, never repeated');
  c.send({ t: 'challenge' });
  await waitFor(c, 'error', (m) => /dueled every bot/.test(m.text));
  const mc = c.seen.length;
  c.send({ t: 'hall' });
  const h2 = await waitFor(c, 'hall', () => true, mc);
  const after = h2.others.find((o) => o.name === 'Ash');
  assert.equal(after.ready, false);
  assert.equal(h2.left, 0);
  assert.equal(after.fights, 3);
  assert.notEqual(after.rating, before, 'the defending bot\'s rating moved');
  assert.equal(h2.mine.find((o) => o.name === 'Cedar')?.saved, true, 'Cedar joins the hall after two rated challenges');
  c.send({ t: 'ladder' });
  const me = (await waitFor(c, 'ladder')).me;
  assert.equal(me.history[0].mode, 'challenge');
  const ma = a.seen.length;
  // Ash can draw either of the other players' saved bots.
  a.send({ t: 'challenge' });
  const own = await waitFor(a, 'start', () => true, ma);
  const opponent = own.vessels.find((v) => v.ghost)?.name;
  assert.ok(['Birch', 'Cedar'].includes(opponent), `expected Birch or Cedar, got ${opponent}`);
});
