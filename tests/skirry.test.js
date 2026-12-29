import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { once } from 'node:events';
import { get } from 'node:http';
import { fileURLToPath } from 'node:url';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { makeRng } from '../public/js/sim/rng.js';
import { createMind, encodeParams, decodeParams, PARAM_COUNT, copyHead, DEFAULT_ARCH, ARCHS, archOf, makeBrain, N_IN, N_OUT, HEADS, TOKENS, TOKEN_DIM } from '../public/js/sim/brain.js';
import { isDrill } from '../public/js/sim/drills.js';
import { runEpisode, readSkills } from '../public/js/sim/episode.js';
import { makeOptimizer, trainRound, DEFAULT_SETTINGS, centeredRanks, planRound } from '../public/js/sim/es.js';
import { Match } from '../public/js/sim/match.js';
import { DEFAULT_PRAISE, CARD_TEMPLATES, DECIDE_EVERY, DT, levelXp } from '../public/js/sim/constants.js';

// The ladder as the server stored it in its database, keyed by profile id.
function storedLadder(dir) {
  const db = new DatabaseSync(join(dir, 'skirry.db'));
  try {
    const out = Object.fromEntries(db.prepare('SELECT id, data FROM profiles').all().map((r) => [r.id, JSON.parse(r.data)]));
    for (const { account, username } of db.prepare('SELECT account, username FROM usernames').all()) if (out[account]) out[account].username = username;
    return out;
  } finally { db.close(); }
}

const spec = { name: 'Test', look: null, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' } };
const profiles = [DEFAULT_PRAISE, ...CARD_TEMPLATES.map((c) => c.praise)];

test('the same seed replays the same bout', () => {
  const params = createMind(makeRng(1));
  const a = runEpisode({ params, spec, partner: 'brawler', profiles, seed: 42, duration: 10, ring: true });
  const b = runEpisode({ params, spec, partner: 'brawler', profiles, seed: 42, duration: 10, ring: true });
  assert.equal(a.fitness, b.fitness);
  assert.deepEqual(a.stats, b.stats);
});

test('weights survive encoding for the network', () => {
  const p = createMind(makeRng(3));
  const back = decodeParams(encodeParams(p));
  assert.equal(back.length, PARAM_COUNT);
  assert.deepEqual(Array.from(back), Array.from(p));
  assert.equal(decodeParams('AAAA'), null);
});

// Minds saved before shapes existed read 52 senses and drove 6 actions.
const OLD_IN = 52, OLD_OUT = 6;
function oldMind(hidden, seed) {
  const sizes = [OLD_IN, ...hidden], rng = makeRng(seed);
  let n = 0;
  for (let l = 0; l < hidden.length; l++) n += sizes[l] * sizes[l + 1] + sizes[l + 1];
  const last = sizes[sizes.length - 1];
  n += HEADS * (last * OLD_OUT + OLD_OUT) + OLD_IN * OLD_OUT;
  const old = Float32Array.from({ length: n }, () => rng.gauss() * 0.4);
  const forward = (x, head) => {
    let off = 0, a = x;
    for (let l = 0; l < hidden.length; l++) {
      const nIn = sizes[l], nOut = sizes[l + 1], y = new Float32Array(nOut);
      const skip = l >= 2 && nOut <= nIn;
      for (let j = 0; j < nOut; j++) {
        let s = old[off + nIn * nOut + j];
        for (let i = 0; i < nIn; i++) s += old[off + j * nIn + i] * a[i];
        y[j] = skip ? a[j] + Math.tanh(s) : Math.tanh(s);
      }
      off += nIn * nOut + nOut; a = y;
    }
    const h = off + head * (last * OLD_OUT + OLD_OUT), reflex = off + HEADS * (last * OLD_OUT + OLD_OUT);
    return Array.from({ length: OLD_OUT }, (_, j) => {
      let s = old[h + last * OLD_OUT + j];
      for (let i = 0; i < last; i++) s += old[h + j * last + i] * a[i];
      for (let i = 0; i < OLD_IN; i++) s += old[reflex + i * OLD_OUT + j] * x[i];
      return Math.tanh(s);
    });
  };
  return { old, forward, n };
}

for (const [name, hidden] of [['first two-tier', [32, 24]], ['three-tier funnel', [48, 32, 24]]]) {
  test(`a mind saved in the ${name} format grows into the Large funnel and acts the same`, () => {
    const { old, forward, n } = oldMind(hidden, 9);
    const grown = decodeParams(encodeParams(old));
    assert.equal(grown.length, PARAM_COUNT);
    assert.equal(archOf(grown).id, 'funnel:large');
    assert.deepEqual(Array.from(decodeParams(encodeParams(old))), Array.from(grown), 'grows the same way every time');
    assert.equal(decodeParams(encodeParams(old), false).length, n, 'optimizer state is left for growMoments');
    const brain = makeBrain(grown), x = new Float32Array(N_IN), rng = makeRng(10);
    for (let t = 0; t < 200; t++) {
      // New senses carry signal too; the old mind must not hear them yet.
      for (let i = 0; i < N_IN; i++) x[i] = rng.gauss();
      const head = t % HEADS, want = forward(x, head), got = brain.forward(x, head);
      for (let j = 0; j < OLD_OUT; j++) assert.ok(Math.abs(want[j] - got[j]) < 1e-5, `output ${j} matches`);
      for (let j = OLD_OUT; j < N_OUT; j++) assert.equal(got[j], 0, `new action ${j} starts silent`);
    }
  });
}

test('every shape and size has its own length and survives the network', () => {
  const lengths = new Set(ARCHS.map((A) => A.total));
  assert.equal(lengths.size, ARCHS.length);
  for (const A of ARCHS) {
    const p = createMind(makeRng(2), A.shape, A.size);
    assert.equal(archOf(p), A);
    const back = decodeParams(encodeParams(p));
    assert.deepEqual(Array.from(back), Array.from(p));
    const out = makeBrain(back).forward(new Float32Array(N_IN).fill(0.3), 1);
    assert.equal(out.length, N_OUT);
    assert.ok(Array.from(out).every(Number.isFinite), `${A.id} outputs are finite`);
  }
});

test('the Echo shape remembers and the Watcher shape reads its threat list', () => {
  const echo = makeBrain(createMind(makeRng(4), 'echo', 'small'));
  const x = new Float32Array(N_IN).fill(0.5), quiet = new Float32Array(N_IN);
  const first = Array.from(echo.forward(quiet, 0));
  echo.forward(x, 0); echo.forward(x, 0);
  const after = Array.from(echo.forward(quiet, 0));
  assert.notDeepEqual(after, first, 'the same senses read differently after a different past');
  echo.reset();
  assert.deepEqual(Array.from(echo.forward(quiet, 0)), first, 'reset forgets');

  const watcher = makeBrain(createMind(makeRng(5), 'watcher', 'small'));
  const none = Array.from(watcher.forward(x, 0, Object.assign(new Float32Array(TOKENS * TOKEN_DIM), { count: 0 })));
  const tokens = Object.assign(new Float32Array(TOKENS * TOKEN_DIM), { count: 2 });
  tokens.set([1, 1, 0.5, -0.2, -0.8, 0.1, 0.9, 1, 1, -1, -0.3, 0.4, 0, 0, 0.6, 1]);
  const seen = Array.from(watcher.forward(x, 0, tokens));
  assert.notDeepEqual(seen, none);
});

test('every shape fights in the ring and in each dungeon drill', () => {
  for (const A of ARCHS.filter((a) => a.size === 'small')) {
    const params = createMind(makeRng(6), A.shape, A.size);
    for (const partner of ['volley', 'den', 'gauntlet', 'boss']) {
      const r = runEpisode({ params, spec, partner, profiles, seed: 8, duration: 10, ring: true, dungeon: 'frost' });
      assert.ok(Number.isFinite(r.fitness), `${A.id} vs ${partner}`);
      if (isDrill(partner)) assert.ok(r.stats.ticks > 0);
    }
  }
});

test('higher-level moves steer: a mind that only sidesteps takes fewer arrows', () => {
  const A = DEFAULT_ARCH;
  const still = new Float32Array(PARAM_COUNT);
  const evader = new Float32Array(PARAM_COUNT);
  for (let h = 0; h < HEADS; h++) evader[A.heads[h].b + 8] = 3; // "Sidestep shots" always on
  const taken = (params) => {
    let sum = 0;
    for (let seed = 1; seed <= 10; seed++) sum += runEpisode({ params, spec, partner: 'volley', profiles, seed, duration: 10, ring: false }).stats.taken;
    return sum;
  };
  const a = taken(still), b = taken(evader);
  assert.ok(b < a * 0.8, `sidestepping should take fewer hits: ${a} standing still vs ${b} sidestepping`);
});

test('a new card head starts as a copy of the usual head', () => {
  const p = createMind(makeRng(4));
  p[DEFAULT_ARCH.heads[2].start] = 99;
  copyHead(p, 0, 2);
  assert.equal(p[DEFAULT_ARCH.heads[2].start], p[DEFAULT_ARCH.heads[0].start]);
});

test('ranks only care about order', () => {
  assert.deepEqual(Array.from(centeredRanks([10, -5, 3])), [0.5, -0.5, 0]);
});

test('focused training uses only selected cards and can train Usual on its own', () => {
  const rng = makeRng(37);
  const settings = { ...DEFAULT_SETTINGS, experiments: 4 };
  const plan = (rotation, cardsOnly) => planRound(rng, settings, ['straw'], [101], rotation, [], cardsOnly);
  const commands = (round) => round.tasks[0].schedules.flatMap((schedule) => schedule.map((seg) => seg.cmd));
  const seen = new Set();
  for (let i = 0; i < 20; i++) {
    const focused = plan([0, 2], true);
    for (const cmd of commands(focused)) seen.add(cmd);
    assert.equal(focused.frozen[DEFAULT_ARCH.heads[0].start], 1, 'Usual is excluded');
    assert.equal(focused.frozen[DEFAULT_ARCH.heads[2].start], 1, 'the unselected card is excluded');
  }
  assert.deepEqual(seen, new Set([0, 2]));
  const usual = plan([-1], true);
  assert.ok(commands(usual).every((cmd) => cmd === -1));
  assert.equal(usual.frozen[DEFAULT_ARCH.heads[0].start], 0);
  const mixed = new Set(Array.from({ length: 20 }, () => commands(plan([0, 1, 2], false))).flat());
  assert.deepEqual(mixed, new Set([-1, 0, 1, 2]));
});

test('a fresh mind learns to beat the straw dummy', () => {
  const rng = makeRng(7);
  const theta = createMind(rng);
  const state = {
    theta, opt: makeOptimizer(PARAM_COUNT), settings: { ...DEFAULT_SETTINGS, experiments: 32, bouts: 2 },
    partners: ['straw'], probeSeeds: [11, 22, 33, 44],
    shared: { spec, profiles, rotation: [], duration: 14, ring: true },
  };
  const first = trainRound(state, rng);
  let last = first;
  for (let g = 0; g < 60; g++) last = trainRound(state, rng);
  const before = readSkills(first.probe.stats), after = readSkills(last.probe.stats);
  assert.ok(after.dealtPerMin > before.dealtPerMin + 100, `damage should rise: ${before.dealtPerMin} -> ${after.dealtPerMin}`);
  assert.ok(last.probe.fitness > first.probe.fitness, 'score should rise');
});

test('a deathmatch always ends', () => {
  const vessel = (seed) => ({ ...spec, params: createMind(makeRng(seed)), cards: [] });
  const m = new Match({ vessels: [vessel(1), vessel(2)], seed: 9 });
  let guard = 0;
  while (!m.result && guard++ < 60 * 140) m.update(1 / 60);
  assert.ok(m.result, 'match should finish within the time limit plus sudden death');
  assert.ok(['ko', 'time'].includes(m.result.reason));
});

test('a practice match samples the player between bot decisions and after the countdown', () => {
  const bot = { ...spec, params: createMind(makeRng(2)), cards: [] };
  let read = 0, attack = false;
  const match = new Match({
    vessels: [spec, bot],
    playerAction: () => { read++; return { mx: 1, my: 0, attack }; },
  });
  const player = match.world.fighters[0];
  const start = player.x;
  while (match.phase === 'intro') match.update(DT);
  assert.equal(read, 0);
  assert.equal(player.x, start);
  while (match.world.tick % DECIDE_EVERY === 0) match.update(DT);
  attack = true;
  match.update(DT);
  assert.ok(player.x > start);
  assert.equal(player.st, 'attack', 'a single attack is processed even between bot decisions');
  assert.ok(match.controllers[1], 'the opponent still runs its trained mind');
});

test('two players can find each other and fight online', async () => {
  const port = 4300 + Math.floor(Math.random() * 500);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: mkdtempSync(join(tmpdir(), 'skirry-')) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
      server.on('exit', () => reject(new Error('server exited')));
      setTimeout(() => reject(new Error('server did not start')), 5000);
    });
    const vessel = { name: 'Netty', look: {}, loadout: { weapon: 'dagger', spell: 'dash', cloak: 'moth' }, cards: [{ name: 'Press', sigil: 'fang' }], params: encodeParams(createMind(makeRng(5))), rounds: 10 };
    const client = () => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const seen = [];
      ws.onmessage = (e) => { seen.push(JSON.parse(e.data)); };
      ws.onopen = () => resolve({ ws, seen });
      ws.onerror = reject;
    });
    const a = await client(), b = await client();
    for (const c of [a, b]) {
      c.ws.send(JSON.stringify({ t: 'hello', vessel }));
      c.ws.send(JSON.stringify({ t: 'queue' }));
    }
    const waitFor = (c, t) => new Promise((resolve, reject) => {
      const iv = setInterval(() => { const m = c.seen.find((x) => x.t === t); if (m) { clearInterval(iv); resolve(m); } }, 20);
      setTimeout(() => { clearInterval(iv); reject(new Error(`no ${t}`)); }, 5000);
    });
    const startA = await waitFor(a, 'start');
    const startB = await waitFor(b, 'start');
    assert.notEqual(startA.side, startB.side);
    a.ws.send(JSON.stringify({ t: 'cmd', card: 0 }));
    const snap = await waitFor(b, 'snap');
    assert.equal(snap.s.f.length, 2);
    a.ws.close();
    b.ws.close();
  } finally {
    server.kill();
  }
});

test('two drafted squads fight three against three and each player is rated once', { timeout: 15_000 }, async () => {
  const port = 4300 + Math.floor(Math.random() * 500);
  const data = mkdtempSync(join(tmpdir(), 'skirry-'));
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
      server.on('exit', () => reject(new Error('server exited')));
      setTimeout(() => reject(new Error('server did not start')), 5000);
    });
    const rivalFile = JSON.parse(readFileSync(new URL('../public/rivals/index.json', import.meta.url), 'utf8'))[0].file;
    const rivalName = JSON.parse(readFileSync(new URL(`../public/rivals/${rivalFile}`, import.meta.url), 'utf8')).name;
    const vessel = (name, seed) => ({ name, look: {}, loadout: { weapon: 'dagger', spell: 'dash', cloak: 'moth' }, cards: [{ name: 'Press', sigil: 'fang' }], params: encodeParams(createMind(makeRng(seed))), rounds: 10, study: seed });
    const client = () => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const seen = [];
      ws.onmessage = (e) => { seen.push(JSON.parse(e.data)); };
      ws.onopen = () => resolve({ ws, seen });
      ws.onerror = reject;
    });
    const waitFor = (c, pick) => new Promise((resolve, reject) => {
      const iv = setInterval(() => { const m = c.seen.find(pick); if (m) { clearInterval(iv); resolve(m); } }, 20);
      setTimeout(() => { clearInterval(iv); reject(new Error('timed out')); }, 5000);
    });
    const a = await client(), b = await client();
    a.ws.send(JSON.stringify({ t: 'hello', vessel: vessel('Ana', 1) }));
    b.ws.send(JSON.stringify({ t: 'hello', vessel: vessel('Bo', 2) }));
    // Too small a squad is turned away.
    a.ws.send(JSON.stringify({ t: 'queue', mode: 'squad', squad: [vessel('A1', 11)] }));
    await waitFor(a, (m) => m.t === 'error');
    a.ws.send(JSON.stringify({ t: 'queue', mode: 'squad', squad: [vessel('A1', 11), vessel('A2', 12), { rival: rivalName }] }));
    b.ws.send(JSON.stringify({ t: 'queue', mode: 'squad', squad: [vessel('B1', 21), vessel('B2', 22), vessel('B3', 23)] }));
    const startA = await waitFor(a, (m) => m.t === 'start');
    const startB = await waitFor(b, (m) => m.t === 'start');
    assert.equal(startA.mode, 'squad');
    assert.equal(startA.vessels.length, 6);
    assert.deepEqual(startA.vessels.map((v) => v.team).sort(), [0, 0, 0, 1, 1, 1]);
    assert.equal(startA.own.length, 3);
    assert.deepEqual(startA.own.map((s) => startA.vessels[s].name), ['A1', 'A2', rivalName]);
    assert.deepEqual(startA.studies, [11, 12, null], 'drafted house rivals do not learn');
    assert.ok(startA.rated);
    assert.ok(!startA.own.some((s) => startB.own.includes(s)));
    // A player may call cards for its own puppets, never for the other squad.
    const mine = startA.own[1], theirs = startB.own[1];
    a.ws.send(JSON.stringify({ t: 'cmd', card: 0, side: mine }));
    a.ws.send(JSON.stringify({ t: 'cmd', card: 0, side: theirs }));
    const snap = await waitFor(b, (m) => m.t === 'snap' && m.s.f[mine][11] === 0);
    assert.equal(snap.s.f.length, 6);
    assert.equal(snap.s.f[theirs][11], -1);
    // Leaving finishes the fight at once; it still counts once per player.
    a.ws.close();
    b.ws.close();
    let ladder = {};
    for (let i = 0; i < 100 && Object.values(ladder).filter((p) => p.fights).length < 2; i++) {
      await new Promise((r) => setTimeout(r, 100));
      try { ladder = storedLadder(data); } catch { /* not written yet */ }
    }
    const rated = Object.values(ladder).filter((p) => p.fights);
    assert.equal(rated.length, 2);
    for (const p of rated) {
      assert.equal(p.fights, 1);
      assert.equal(p.history[0].mode, 'squad');
      assert.equal(p.history[0].vs.length, 1, 'the history names the other player, not its three vessels');
    }
  } finally {
    server.kill();
  }
});

test('a restart keeps the latest Elo and match history in the data directory', { timeout: 10_000 }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'skirry-redeploy-'));
  const volume = join(root, 'volume');
  const releases = ['old', 'new'].map((name) => join(root, name));
  for (const path of [volume, ...releases]) mkdirSync(path);
  const port = 7400 + Math.floor(Math.random() * 300);
  const entry = fileURLToPath(new URL('../server/server.js', import.meta.url));
  const startServer = (cwd) => spawn(process.execPath, [entry], {
    cwd,
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_BOT_AFTER: '600',
      SKIRRY_DATA: volume,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let server = startServer(releases[0]);
  const sockets = [];
  async function stopServer() {
    if (server.exitCode !== null || server.signalCode !== null) return;
    const exit = once(server, 'exit');
    server.kill('SIGKILL');
    await exit;
  }
  t.after(async () => {
    for (const ws of sockets) ws.close();
    await stopServer();
    rmSync(root, { recursive: true, force: true });
  });
  const send = (ws, message) => ws.send(JSON.stringify(message));
  const waitFor = (ws, pick) => new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(3000);
    const receive = ({ data }) => {
      const message = JSON.parse(data);
      if (!pick(message)) return;
      ws.removeEventListener('message', receive);
      resolve(message);
    };
    ws.addEventListener('message', receive, { signal });
    signal.addEventListener('abort', () => reject(new Error('Timed out waiting for the server')), { once: true });
  });
  async function connect(name, seed, identity) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    sockets.push(ws);
    await once(ws, 'open', { signal: AbortSignal.timeout(3000) });
    const welcome = waitFor(ws, (m) => m.t === 'welcome');
    send(ws, { t: 'hello', ...identity, vessel: { name, params: encodeParams(createMind(makeRng(seed))) } });
    const { id, key } = await welcome;
    return { ws, id, key };
  }
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(3000) });
  const [a, b] = await Promise.all([connect('Ash', 1), connect('Birch', 2)]);
  const starts = [a, b].map(({ ws }) => waitFor(ws, (m) => m.t === 'start'));
  for (const { ws } of [a, b]) send(ws, { t: 'queue' });
  assert.ok((await Promise.all(starts)).every((m) => m.rated));
  const finished = waitFor(a.ws, (m) => m.t === 'online' && m.fights === 0);
  for (const { ws } of [a, b]) send(ws, { t: 'leave' });
  await finished;
  // Replace the server immediately, before a deferred ladder write could run.
  await stopServer();
  const file = join(volume, 'skirry.db');
  const stored = storedLadder(volume);
  assert.equal(stored[a.id].fights, 1);
  assert.equal(stored[b.id].fights, 1);
  server = startServer(releases[1]);
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(3000) });
  const returning = await connect('Ash', 1, { id: a.id, key: a.key });
  assert.equal(returning.id, a.id);
  const loaded = waitFor(returning.ws, (m) => m.t === 'ladder');
  send(returning.ws, { t: 'ladder' });
  const { me, top } = await loaded;
  assert.equal(me.rating, stored[a.id].rating);
  assert.deepEqual(me.history, stored[a.id].history);
  assert.deepEqual(new Set(top.map((p) => p.id)), new Set([a.id, b.id]));

  await stopServer();
  for (const suffix of ['-wal', '-shm']) rmSync(file + suffix, { force: true });
  writeFileSync(file, 'corrupt data');
  server = startServer(releases[1]);
  const stderr = [];
  server.stderr.on('data', (chunk) => stderr.push(chunk));
  const [code] = await once(server, 'close', { signal: AbortSignal.timeout(3000) });
  assert.notEqual(code, 0);
  assert.match(Buffer.concat(stderr).toString(), /Could not load the leaderboard/);
  assert.equal(readFileSync(file, 'utf8'), 'corrupt data');
});

test('Render uses its public address for Google sign-in and refuses to start without the database', { timeout: 10_000 }, async (t) => {
  const port = 6700 + Math.floor(Math.random() * 400);
  const data = mkdtempSync(join(tmpdir(), 'skirry-render-'));
  const publicUrl = 'https://skirry.onrender.com';
  const entry = fileURLToPath(new URL('../server/server.js', import.meta.url));
  const startServer = (extra) => spawn(process.execPath, [entry], {
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data, SKIRRY_DATABASE_URL: '',
      APP_ORIGIN: '', RENDER_EXTERNAL_URL: publicUrl,
      GOOGLE_CLIENT_ID: 'skirry-test', GOOGLE_CLIENT_SECRET: 'skirry-test-secret', ...extra,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const server = startServer({});
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const exit = once(server, 'exit');
      server.kill();
      await exit;
    }
    rmSync(data, { recursive: true, force: true });
  });
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(3000) });
  const request = (path) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual' });

  const signIn = await request('/auth/google');
  assert.equal(signIn.status, 303);
  const google = new URL(signIn.headers.get('location'));
  assert.equal(google.hostname, 'accounts.google.com');
  assert.equal(google.searchParams.get('redirect_uri'), `${publicUrl}/auth/google/callback`);
  const failed = await request('/auth/google/callback?error=access_denied');
  assert.equal(failed.status, 303);
  assert.equal(failed.headers.get('location'), `${publicUrl}/?signin=failed`);

  const unsaved = startServer({ RENDER: 'true' });
  const stderr = [];
  unsaved.stderr.on('data', (chunk) => stderr.push(chunk));
  const [code] = await once(unsaved, 'close', { signal: AbortSignal.timeout(3000) });
  assert.notEqual(code, 0);
  assert.match(Buffer.concat(stderr).toString(), /Set SKIRRY_DATABASE_URL on Render/);
});

test('the one-time level 40 grant preserves higher XP and excludes new accounts across restarts', { timeout: 10_000 }, async (t) => {
  const port = 7100 + Math.floor(Math.random() * 300);
  const origin = `http://127.0.0.1:${port}`;
  const data = mkdtempSync(join(tmpdir(), 'skirry-level-40-'));
  const secret = 'skirry-test-secret';
  const lowId = 'a'.repeat(43);
  const highId = 'b'.repeat(43);
  const signedInId = 'c'.repeat(43);
  const newId = 'd'.repeat(43);
  const maxId = 'e'.repeat(43);
  const params = encodeParams(createMind(makeRng(1)));
  const saveAt = (xp) => ({ vessel: { name: 'Fern' }, mind: { params, rounds: 23 }, progress: { xp } });
  const lowSave = saveAt(levelXp(25));
  const highSave = saveAt(levelXp(51) + 123);
  const maxSave = {
    slots: [{ ...saveAt(0), vessel: { id: '1234567890abcdef', name: 'Wick', loadout: { spell: 'tempest' } } }],
    activeSlot: 0, progress: { xp: levelXp(200) },
  };
  const journalId = (id) => 'quest-' + createHash('sha256').update('google-' + id).digest('base64url');
  const journal = { questCamps: ['old-camp'], questStones: ['old-stone'], questPassages: ['sluice'], questRun: { id: 'old-run', rewards: ['old-reward'] } };
  writeFileSync(join(data, 'ladder.json'), JSON.stringify({
    [journalId(maxId)]: { id: journalId(maxId), ...journal },
    [journalId(highId)]: { id: journalId(highId), ...journal },
    ['google-' + maxId]: { id: 'google-' + maxId, bots: { '1234567890abcdef': { rating: 1340 } } },
  }));
  mkdirSync(join(data, 'progress'));
  writeFileSync(join(data, '.level-30-granted'), '');
  for (const [id, save] of [[lowId, lowSave], [highId, highSave], [maxId, maxSave]]) {
    writeFileSync(join(data, 'progress', `google-${id}.json`), JSON.stringify({ revision: 'original', save }));
  }

  let server;
  async function startServer() {
    server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], {
      env: {
        ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data,
        APP_ORIGIN: origin,
        GOOGLE_CLIENT_ID: 'skirry-test', GOOGLE_CLIENT_SECRET: secret,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(3000) });
  }
  async function stopServer() {
    if (!server || server.exitCode !== null || server.signalCode !== null) return;
    const exit = once(server, 'exit');
    server.kill();
    await exit;
  }
  t.after(async () => {
    await stopServer();
    rmSync(data, { recursive: true, force: true });
  });
  const signedInBefore = Date.now() - 10_000;
  await startServer();
  const signedInAfter = Date.now();

  function headers(id, signedInAt, suffix = '') {
    const session = `${id}.${signedInAt + 30 * 24 * 60 * 60 * 1000}${suffix}`;
    const signature = createHmac('sha256', secret).update('relay-session:' + session).digest('base64url');
    return { Origin: origin, Cookie: `relay_session=${session}.${signature}`, 'X-Relay-Save-Account': `google-${id}` };
  }
  const url = origin + '/api/account/progress';
  async function read(id, signedInAt = signedInAfter) {
    const response = await fetch(url, { headers: headers(id, signedInAt) });
    assert.equal(response.status, 200);
    return response.json();
  }
  const put = (id, save, revision, signedInAt = signedInAfter) => fetch(url, {
    method: 'PUT', body: JSON.stringify(save),
    headers: { ...headers(id, signedInAt), 'Content-Type': 'application/json', 'X-Relay-Save-Revision': revision ?? '' },
  });
  const boosted = await read(lowId);
  assert.deepEqual(boosted.save, { ...lowSave, progress: { xp: levelXp(40) } });
  assert.notEqual(boosted.revision, 'original');
  assert.deepEqual(await read(highId), { revision: 'original', save: highSave });
  assert.equal((await put(lowId, lowSave, 'original')).status, 409);
  assert.equal((await read(signedInId, signedInBefore)).level40GrantAvailable, true);
  const claimed = await put(signedInId, saveAt(levelXp(40)), null, signedInBefore);
  assert.equal(claimed.status, 200);
  assert.equal((await read(signedInId, signedInBefore)).level40GrantAvailable, undefined);
  assert.equal((await read(newId)).level40GrantAvailable, undefined);
  assert.equal((await put(newId, lowSave, null)).status, 200);
  assert.equal((await fetch(url)).status, 401);

  const reset = await read(maxId);
  assert.notEqual(reset.revision, 'original');
  assert.deepEqual(reset.save, { ...maxSave, progress: { xp: levelXp(115) } });
  assert.equal((await put(maxId, maxSave, reset.revision)).status, 422);
  assert.deepEqual(await read(maxId), reset);
  const ladder = storedLadder(data);
  assert.deepEqual(ladder[journalId(maxId)], { id: journalId(maxId) });
  assert.deepEqual(ladder[journalId(highId)], { id: journalId(highId), ...journal });
  assert.equal(ladder['google-' + maxId].bots['1234567890abcdef'].rating, 1340);
  const account = await (await fetch(origin + '/api/account', { headers: headers(maxId, signedInAfter, '.max') })).json();
  assert.ok(account.signedIn);
  assert.equal(account.maxed, undefined);

  // Even an older client holding the current revision cannot replace a
  // trained save with a new device's untrained vessel.
  const starter = { vessel: { name: 'New vessel' }, mind: { params }, progress: { xp: levelXp(40) } };
  assert.equal((await put(lowId, starter, boosted.revision)).status, 409);
  assert.deepEqual(await read(lowId), boosted);

  const originalRoster = {
    slots: Array.from({ length: 8 }, (_, index) => saveAt(levelXp(69))),
    activeSlot: 0, progress: { xp: levelXp(69) },
  };
  const originalWrite = await put(highId, originalRoster, 'original');
  assert.equal(originalWrite.status, 200);
  const { revision: rosterRevision } = await originalWrite.json();
  const olderRoster = { ...originalRoster, slots: originalRoster.slots.slice(0, 2), progress: { xp: levelXp(40) } };
  assert.equal((await put(highId, olderRoster, rosterRevision)).status, 409);
  assert.deepEqual(await read(highId), { revision: rosterRevision, save: originalRoster });

  // Selecting an older save after the grant does not trigger another award.
  assert.equal((await put(lowId, lowSave, boosted.revision)).status, 200);
  await stopServer();
  await startServer();
  assert.deepEqual((await read(lowId)).save, lowSave);
  assert.deepEqual((await read(newId)).save, lowSave);
  assert.deepEqual(await read(maxId), reset);
});

test('a bot keeps its own name, shown under its owner\'s public username', { timeout: 10_000 }, async (t) => {
  const port = 6300 + Math.floor(Math.random() * 400);
  const origin = `http://127.0.0.1:${port}`;
  const data = mkdtempSync(join(tmpdir(), 'skirry-username-'));
  const secret = 'skirry-test-secret';
  const id = 'a'.repeat(43);
  const session = `${id}.${Date.now() + 60_000}`;
  const signature = createHmac('sha256', secret).update('relay-session:' + session).digest('base64url');
  const account = 'google-' + id;
  const headers = { Origin: origin, Cookie: `relay_session=${session}.${signature}` };
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], {
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data, SKIRRY_BOT_AFTER: '600',
      APP_ORIGIN: origin, GOOGLE_CLIENT_ID: 'skirry-test', GOOGLE_CLIENT_SECRET: secret,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const exit = once(server, 'exit');
      server.kill();
      await exit;
    }
    rmSync(data, { recursive: true, force: true });
  });
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(3000) });
  const getAccount = async () => (await fetch(origin + '/api/account', { headers })).json();
  const saveUsername = (username, sessionHeaders = headers) => fetch(origin + '/api/account/username', {
    method: 'PUT', headers: { ...sessionHeaders, 'Content-Type': 'application/json', 'X-Skirry-Account': account },
    body: JSON.stringify({ username }),
  });
  assert.match((await getAccount()).username, /^[A-Z][a-z]+ [A-Z][a-z]+ \d{3}$/);
  assert.equal((await saveUsername('Bad<name')).status, 400);
  assert.equal((await saveUsername('Moon Fern', {})).status, 401);
  const saved = await saveUsername(' Moon Fern ');
  assert.deepEqual(await saved.json(), { username: 'Moon Fern' });
  assert.equal((await getAccount()).username, 'Moon Fern');
  assert.equal(storedLadder(data)[account].username, 'Moon Fern');

  // Nobody else can take the name or a lookalike, even when two ask at once.
  const other = (letter) => {
    const theirs = `${letter.repeat(43)}.${Date.now() + 60_000}`;
    const mac = createHmac('sha256', secret).update('relay-session:' + theirs).digest('base64url');
    return (username) => fetch(origin + '/api/account/username', {
      method: 'PUT', body: JSON.stringify({ username }),
      headers: { Origin: origin, Cookie: `relay_session=${theirs}.${mac}`, 'Content-Type': 'application/json', 'X-Skirry-Account': 'google-' + letter.repeat(43) },
    });
  };
  const [second, third] = [other('b'), other('c')];
  for (const copy of ['Moon Fern', 'moon fern', 'MOON_FERN', 'Moon\u034f Fern', 'Ｍoon Fern']) {
    assert.equal((await second(copy)).status, 409, copy);
  }
  assert.deepEqual((await Promise.all([second('Ash'), third('ash')])).map((r) => r.status).sort(), [200, 409]);
  assert.equal((await saveUsername('MOON fern')).status, 200, 'the owner can change its capitals');
  assert.equal((await saveUsername('Moon Fern')).status, 200);

  async function connect(clientHeaders) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: clientHeaders });
    t.after(() => ws.close());
    await once(ws, 'open', { signal: AbortSignal.timeout(3000) });
    return ws;
  }
  function waitFor(ws, type) {
    const signal = AbortSignal.timeout(3000);
    return new Promise((resolve, reject) => {
      ws.addEventListener('message', function receive(event) {
        const message = JSON.parse(event.data);
        if (message.t !== type) return;
        ws.removeEventListener('message', receive);
        resolve(message);
      }, { signal });
      signal.addEventListener('abort', () => reject(new Error(`No ${type} message`)), { once: true });
    });
  }
  const send = (ws, message) => ws.send(JSON.stringify(message));
  const params = encodeParams(createMind(makeRng(6)));
  const [player, rival] = await Promise.all([connect(headers), connect({})]);
  for (const name of ['Private Fox', 'Private Hare']) {
    const welcome = waitFor(player, 'welcome');
    send(player, { t: 'hello', vessel: { name, params } });
    assert.equal((await welcome).profile.name, 'Moon Fern');
  }
  const start = waitFor(rival, 'start');
  send(rival, { t: 'hello', vessel: { name: 'Rival', params } });
  send(rival, { t: 'queue', mode: 'duel' });
  send(player, { t: 'queue', mode: 'duel' });
  const started = await start;
  assert.deepEqual(started.vessels.map((v) => v.name).sort(), ['Private Hare', 'Rival']);
  assert.equal(started.vessels.find((v) => v.name === 'Private Hare').owner, 'Moon Fern');
  const left = waitFor(rival, 'opponentLeft');
  send(player, { t: 'leave', activity: started.activity });
  await left;

  const circle = waitFor(player, 'dparty');
  send(player, { t: 'dpCreate', dungeon: 'grove' });
  const { members: [seat], revision } = await circle;
  assert.deepEqual([seat.name, seat.owner], ['Private Hare', 'Moon Fern']);
  const descent = waitFor(player, 'dstart');
  send(player, { t: 'dpReady', ready: true, revision });
  const first = (await descent).vessels[0];
  assert.deepEqual([first.name, first.owner], ['Private Hare', 'Moon Fern']);
});

// ---------------------------------------------------------------- rules, targets, teams, cloaks

import { markPoint, applyRules } from '../public/js/sim/rules.js';
import { createWorld, step, applyDamage } from '../public/js/sim/sim.js';
import { DEFAULT_PRAISE as DP, levelFor, unlockLevel } from '../public/js/sim/constants.js';

test('strict rules hold no matter what the mind wants', () => {
  const params = createMind(makeRng(3));
  const rules = [{ swing: 'never', cast: 'never', roll: 'never', aim: 'foe', step: 'free', ring: 'free' }];
  const r = runEpisode({ params, spec: { name: 'a', loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' } }, partner: 'brawler', profiles: [DP], rotation: [], seed: 4, duration: 10, ring: false, rules });
  assert.equal(r.stats.swings, 0);
  assert.equal(r.stats.casts, 0);
  assert.equal(r.stats.rolls, 0);
  assert.ok(r.stats.aimOn / r.stats.ticks > 0.8, 'aim lock keeps it facing the foe');
});

test('card targets put the marker where they say', () => {
  const w = createWorld({ fighters: [{ x: -100, y: 0 }, { x: 100, y: 0 }] });
  const flank = markPoint(w, 0, 'flank', null, null);
  assert.ok(flank.x > 100, 'behind the foe is past the foe');
  const edge = markPoint(w, 0, 'edge', null, null);
  assert.ok(edge.x > 400 && Math.abs(edge.y) < 1, 'the dark behind the foe sits on the ring edge');
  assert.deepEqual(markPoint(w, 0, 'center'), { x: 0, y: 0 });
  const act = { turn: 0, mf: 0, mr: 0, attack: true, roll: false, cast: true };
  applyRules(w, 0, act, { swing: 'never', cast: 'free', roll: 'free', aim: 'free', step: 'free', ring: 'free' });
  assert.equal(act.attack, false);
});

test('a two against two fight ends with a winning team', () => {
  const v = (s, team) => ({ name: `V${s}`, look: {}, loadout: { weapon: 'sword', spell: 'seeker', cloak: 'tide' }, cards: [], params: createMind(makeRng(s)), team });
  const m = new Match({ vessels: [v(1, 0), v(2, 0), v(3, 1), v(4, 1)], seed: 5 });
  let guard = 0;
  while (!m.result && guard++ < 60 * 150) m.update(1 / 60);
  assert.ok(m.result);
  assert.equal(m.world.fighters.length, 4);
  assert.ok([-1, 0, 1].includes(m.result.winner));
});

test('cloaks change the numbers they promise', () => {
  const w = createWorld({ fighters: [{ loadout: { cloak: 'bone' } }, { loadout: { cloak: 'ash' } }], hitstop: false });
  const [a, b] = w.fighters;
  const hp = a.hp;
  a.iframes = 0;
  w.fighters[1].x = 0;
  // Bone softens hits; ash softens the dark.
  applyDamage(w, a, b, 10, 1, 0, 0, 0, 'melee');
  assert.ok(Math.abs(hp - a.hp - 8.6) < 0.01);
  const bh = b.hp;
  applyDamage(w, b, null, 10, 0, 0, 0, 0, 'burn');
  assert.ok(Math.abs(bh - b.hp - 4) < 0.01);
  assert.equal(levelFor(0), 1);
  assert.equal(unlockLevel('weapon', 'sword'), 1);
  assert.ok(unlockLevel('weapon', 'spear') > 1);
});

test('a party of two finds another pair online', async () => {
  const port = 4900 + Math.floor(Math.random() * 400);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: mkdtempSync(join(tmpdir(), 'skirry-')) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
      setTimeout(() => reject(new Error('server did not start')), 5000);
    });
    const vessel = { name: 'Netty', look: {}, loadout: { weapon: 'spear', spell: 'grasp', cloak: 'raven' }, cards: [], params: encodeParams(createMind(makeRng(5))), rounds: 10 };
    const client = () => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const seen = [];
      ws.onmessage = (e) => seen.push(JSON.parse(e.data));
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', vessel })); resolve({ ws, seen }); };
      ws.onerror = reject;
    });
    const waitFor = (c, t) => new Promise((resolve, reject) => {
      const iv = setInterval(() => { const m = c.seen.find((x) => x.t === t && (t !== 'party' || x.code)); if (m) { clearInterval(iv); resolve(m); } }, 20);
      setTimeout(() => { clearInterval(iv); reject(new Error(`no ${t}`)); }, 5000);
    });
    const [a, b, c, d] = await Promise.all([client(), client(), client(), client()]);
    a.ws.send(JSON.stringify({ t: 'partyCreate' }));
    const party = await waitFor(a, 'party');
    b.ws.send(JSON.stringify({ t: 'partyJoin', code: party.code }));
    await new Promise((r) => setTimeout(r, 100));
    a.ws.send(JSON.stringify({ t: 'queue', mode: 'team' }));
    c.ws.send(JSON.stringify({ t: 'queue', mode: 'team' }));
    d.ws.send(JSON.stringify({ t: 'queue', mode: 'team' }));
    const starts = await Promise.all([a, b, c, d].map((x) => waitFor(x, 'start')));
    assert.ok(starts.every((s) => s.vessels.length === 4));
    assert.equal(starts[0].team, starts[1].team, 'party members share a team');
    assert.notEqual(starts[0].team, starts[2].team);
    for (const x of [a, b, c, d]) x.ws.close();
  } finally {
    server.kill();
  }
});

import { Autopilot, planCard, PlanQueue } from '../public/js/sim/planner.js';

test('autoplay picks one of its own cards by imagining ahead', () => {
  const load = (id) => { const r = JSON.parse(readFileSync(new URL(`../public/rivals/${id}.json`, import.meta.url))); return { ...r, params: decodeParams(r.params) }; };
  const m = new Match({ vessels: [load('bramble'), load('gloam')], seed: 9 });
  for (let i = 0; i < 360; i++) m.update(1 / 60);
  const before = JSON.stringify(m.world.fighters.map((f) => [f.x, f.y, f.hp]));
  const plan = planCard({ src: m.world, vessels: m.vessels, side: 0, ring: m.world.ring });
  assert.ok(plan.card >= -1 && plan.card < m.vessels[0].cards.length);
  assert.ok(plan.scores.length > m.vessels[0].cards.length, 'every card was tried');
  assert.equal(JSON.stringify(m.world.fighters.map((f) => [f.x, f.y, f.hp])), before, 'planning does not touch the real fight');
  m.vessels[0].cards[0].practice = false;
  const practice = planCard({ src: m.world, vessels: m.vessels, side: 0, ring: m.world.ring, practicedOnly: true });
  assert.deepEqual([...new Set(practice.scores.map(({ card }) => card))], [-1, ...m.vessels[0].cards.slice(1).map((_, i) => i + 1)]);
});

test('bots on the server take turns thinking and never hold up a tick', () => {
  const load = (id) => { const r = JSON.parse(readFileSync(new URL(`../public/rivals/${id}.json`, import.meta.url))); return { ...r, params: decodeParams(r.params) }; };
  const m = new Match({ vessels: [load('bramble'), load('gloam')], seed: 9 });
  for (let i = 0; i < 360; i++) m.update(1 / 60);
  const args = (side) => ({ src: m.world, vessels: m.vessels, side, ring: m.world.ring });
  const queue = new PlanQueue({ budget: 0 }); // one step at a time
  const chosen = [];
  const pilots = [0, 1].map((side) => {
    const pilot = new Autopilot();
    const choose = pilot.choose.bind(pilot);
    pilot.choose = (plan, a) => { chosen.push(side); assert.ok(plan.card >= -1 && plan.card < m.vessels[side].cards.length); return choose(plan, a); };
    return pilot;
  });
  pilots.forEach((pilot, side) => { queue.add(pilot, args(side), () => true, () => {}); queue.add(pilot, args(side), () => true, () => {}); });
  assert.equal(queue.jobs.length, 2, 'a bot that is still thinking is not queued twice');
  let runs = 0;
  while (queue.jobs.length && runs < 5000) { queue.run(); runs++; m.update(1 / 60); }
  assert.deepEqual(chosen, [0, 1], 'both had a turn, in order');
  assert.ok(runs > 50, `thinking was spread over ${runs} ticks`);
  queue.add(pilots[0], args(0), () => false, () => assert.fail('a finished fight needs no card'));
  queue.run();
  assert.equal(queue.jobs.length, 0);
});

test('nobody fights themselves, and house rivals fill in unrated', async () => {
  const port = 5400 + Math.floor(Math.random() * 400);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: mkdtempSync(join(tmpdir(), 'skirry-')), SKIRRY_BOT_AFTER: '3' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
      setTimeout(() => reject(new Error('server did not start')), 5000);
    });
    const vessel = { name: 'Twin', look: {}, loadout: {}, cards: [], params: encodeParams(createMind(makeRng(3))), rounds: 10 };
    const client = (ident) => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const seen = [];
      ws.onmessage = (e) => seen.push(JSON.parse(e.data));
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', vessel, ...ident })); resolve({ ws, seen }); };
      ws.onerror = reject;
    });
    const waitFor = (c, t, ms = 8000) => new Promise((resolve, reject) => {
      const iv = setInterval(() => { const m = c.seen.find((x) => x.t === t); if (m) { clearInterval(iv); resolve(m); } }, 20);
      setTimeout(() => { clearInterval(iv); reject(new Error(`no ${t}`)); }, ms);
    });
    const a = await client({});
    const welcome = await waitFor(a, 'welcome');
    // The same player in a second tab.
    const b = await client({ id: welcome.id, key: welcome.key });
    await waitFor(b, 'welcome');
    a.ws.send(JSON.stringify({ t: 'queue', mode: 'duel' }));
    b.ws.send(JSON.stringify({ t: 'queue', mode: 'duel' }));
    const [sa, sb] = await Promise.all([waitFor(a, 'start'), waitFor(b, 'start')]);
    assert.ok(sa.vsBots && sb.vsBots, 'each tab got a house rival, not the other tab');
    assert.equal(sa.rated, false);
    // Leaving lets the server play the fight out at once; then check the record.
    a.ws.send(JSON.stringify({ t: 'leave' }));
    b.ws.send(JSON.stringify({ t: 'leave' }));
    await new Promise((r) => setTimeout(r, 1500));
    a.ws.send(JSON.stringify({ t: 'ladder' }));
    const ladder = await waitFor(a, 'ladder');
    assert.equal(ladder.me.fights, 0, 'house rival fights leave the record alone');
    assert.equal(ladder.me.rating, 1000);
    a.ws.close(); b.ws.close();
  } finally {
    server.kill();
  }
});

test('beating the same player again is worth less', async () => {
  const port = 5800 + Math.floor(Math.random() * 400);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: mkdtempSync(join(tmpdir(), 'skirry-')), SKIRRY_BOT_AFTER: '600' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
      setTimeout(() => reject(new Error('server did not start')), 5000);
    });
    const client = (name, seed) => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const seen = [];
      ws.onmessage = (e) => seen.push(JSON.parse(e.data));
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', vessel: { name, look: {}, loadout: {}, cards: [], params: encodeParams(createMind(makeRng(seed))), rounds: 10 } })); resolve({ ws, seen }); };
      ws.onerror = reject;
    });
    const waitFor = (c, t, after = 0) => new Promise((resolve, reject) => {
      const iv = setInterval(() => { const m = c.seen.slice(after).find((x) => x.t === t); if (m) { clearInterval(iv); resolve(m); } }, 20);
      setTimeout(() => { clearInterval(iv); reject(new Error(`no ${t}`)); }, 8000);
    });
    const a = await client('Ash', 1), b = await client('Birch', 2);
    await Promise.all([waitFor(a, 'welcome'), waitFor(b, 'welcome')]);
    const swings = [];
    for (let round = 0; round < 2; round++) {
      const mark = a.seen.length;
      a.ws.send(JSON.stringify({ t: 'queue', mode: 'duel' }));
      b.ws.send(JSON.stringify({ t: 'queue', mode: 'duel' }));
      await Promise.all([waitFor(a, 'start', mark), waitFor(b, 'start', mark)]);
      // Both leave, so the server plays the fight out at once and settles it.
      a.ws.send(JSON.stringify({ t: 'leave' }));
      b.ws.send(JSON.stringify({ t: 'leave' }));
      await new Promise((r) => setTimeout(r, 1500));
      const lm = a.seen.length;
      a.ws.send(JSON.stringify({ t: 'ladder' }));
      const ladder = await waitFor(a, 'ladder', lm);
      swings.push({ delta: Math.abs(ladder.me.history[0].delta), repeat: ladder.me.history[0].repeat });
    }
    assert.equal(swings[0].repeat, 0);
    assert.equal(swings[1].repeat, 1);
    assert.ok(swings[1].delta < swings[0].delta || swings[0].delta === 0, `second fight moved less (${swings[0].delta} then ${swings[1].delta})`);
    a.ws.close(); b.ws.close();
  } finally {
    server.kill();
  }
});

test('a free-for-all keeps going until one vessel is left', () => {
  const v = (s) => ({ name: `V${s}`, look: {}, loadout: { weapon: 'sword', spell: 'seeker', cloak: 'tide' }, cards: [], params: createMind(makeRng(s)) });
  const m = new Match({ vessels: [v(1), v(2), v(3), v(4)], seed: 7 });
  // Everyone stands around the ring, apart from each other.
  const fs = m.world.fighters;
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) assert.ok(Math.hypot(fs[i].x - fs[j].x, fs[i].y - fs[j].y) > 150);
  // The first knockout does not end it.
  fs[0].hp = 0.01;
  let guard = 0;
  while (!m.result && fs[0].st !== 'dead' && guard++ < 60 * 150) m.update(1 / 60);
  if (fs[0].st === 'dead') assert.equal(m.result, null, 'three still stand');
  while (!m.result && guard++ < 60 * 200) m.update(1 / 60);
  assert.ok(m.result);
  assert.ok([-1, 0, 1, 2, 3].includes(m.result.winner));
  if (m.result.reason === 'ko' && m.result.winner >= 0) assert.equal(fs.filter((f) => f.st !== 'dead').length, 1);
});

test('the Gate hosts rated free-for-all circles and queues three distinct players', async () => {
  const port = 6200 + Math.floor(Math.random() * 400);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: mkdtempSync(join(tmpdir(), 'skirry-')), SKIRRY_BOT_AFTER: '600' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
      setTimeout(() => reject(new Error('server did not start')), 5000);
    });
    const client = (name, seed, identity) => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const seen = [];
      ws.onmessage = (e) => seen.push(JSON.parse(e.data));
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', ...identity, vessel: { name, look: {}, loadout: {}, cards: [], params: encodeParams(createMind(makeRng(seed))), rounds: 10, study: seed } })); resolve({ ws, seen }); };
      ws.onerror = reject;
    });
    const waitFor = (c, t, ok = () => true) => new Promise((resolve, reject) => {
      const iv = setInterval(() => {
        const m = c.seen.find((x) => x.t === t && ok(x));
        if (m) { clearInterval(iv); clearTimeout(timer); resolve(m); }
      }, 20);
      const timer = setTimeout(() => { clearInterval(iv); reject(new Error(`no ${t}`)); }, 8000);
    });
    const cs = [await client('Ash', 1), await client('Birch', 2), await client('Cedar', 3)];
    await Promise.all(cs.map((c) => waitFor(c, 'welcome')));
    cs[0].ws.send(JSON.stringify({ t: 'host', mode: 'ffa' }));
    const room = await waitFor(cs[0], 'ffaRoom');
    assert.ok(room.host && room.max === 6);
    cs[1].ws.send(JSON.stringify({ t: 'join', code: room.code, mode: 'ffa' }));
    await waitFor(cs[0], 'ffaRoom', (m) => m.members?.length === 2);
    cs[0].ws.send(JSON.stringify({ t: 'ffaStart' }));
    await waitFor(cs[0], 'error', (m) => m.text.includes('at least three'));
    cs[2].ws.send(JSON.stringify({ t: 'join', code: room.code, mode: 'ffa' }));
    await waitFor(cs[0], 'ffaRoom', (m) => m.members?.length === 3);
    // Only the host can start.
    cs[1].ws.send(JSON.stringify({ t: 'ffaStart' }));
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(!cs[1].seen.some((m) => m.t === 'start'));
    cs[0].ws.send(JSON.stringify({ t: 'ffaStart' }));
    const starts = await Promise.all(cs.map((c) => waitFor(c, 'start')));
    assert.ok(starts.every((s) => s.mode === 'ffa' && s.rated && !s.vsBots && s.vessels.length === 3));
    assert.deepEqual(new Set(starts.map((s) => s.team)).size, 3, 'everyone fights on their own');
    assert.deepEqual(starts.map((s) => s.study), [1, 2, 3], 'each player gets its own study ID');
    for (const c of cs) c.ws.send(JSON.stringify({ t: 'leave' }));
    await waitFor(cs[0], 'online', (m) => m.fights === 0 && cs[0].seen.indexOf(m) > cs[0].seen.indexOf(starts[0]));
    for (const c of cs) c.ws.send(JSON.stringify({ t: 'ladder' }));
    const profiles = await Promise.all(cs.map(async (c) => (await waitFor(c, 'ladder')).me));
    assert.ok(profiles.every((p) => p.fights === 1 && p.history[0].mode === 'ffa' && p.history[0].vs.length === 2));
    if (profiles[0].draws) {
      assert.deepEqual(profiles.map((p) => p.rating), [1000, 1000, 1000]);
    } else {
      // A loss costs 80% of the same swing: -40 becomes -32.
      assert.deepEqual(profiles.map((p) => p.rating).sort((a, b) => a - b), [968, 968, 1080]);
      assert.equal(profiles.filter((p) => p.wins === 1).length, 1);
      assert.equal(profiles.filter((p) => p.losses === 1).length, 2);
    }

    const { id, key } = await waitFor(cs[0], 'welcome');
    const tab = await client('Ash', 4, { id, key });
    await waitFor(tab, 'welcome');
    cs[0].ws.send(JSON.stringify({ t: 'queue', mode: 'ffa' }));
    await waitFor(cs[0], 'queued', (m) => m.mode === 'ffa');
    for (const c of [tab, cs[1]]) c.ws.send(JSON.stringify({ t: 'queue', mode: 'ffa' }));
    await waitFor(tab, 'online', (m) => m.waiting.ffa === 3);
    assert.ok(!tab.seen.some((m) => m.t === 'start'), 'two tabs on one profile cannot complete a group');
    cs[2].ws.send(JSON.stringify({ t: 'queue', mode: 'ffa' }));
    for (const [i, c] of cs.entries()) await waitFor(c, 'start', (m) => m !== starts[i] && m.mode === 'ffa' && m.rated);
    assert.ok(!tab.seen.some((m) => m.t === 'start'));
    tab.ws.close();
    for (const c of cs) c.ws.close();
  } finally {
    server.kill();
  }
});

test('a swing lands on a foe pressed against the vessel, even off to the side', () => {
  // Bodies are pushed apart to exactly two radii, so "too close" means touching.
  // A foe there at 60 degrees off the aim is outside the dagger's arc but must
  // still be caught, and the "only in reach" rule must let the swing happen.
  const a = Math.PI / 3;
  for (const weapon of ['dagger', 'sword', 'spear']) {
    const w = createWorld({ fighters: [{ x: 0, y: 0, aim: 0, loadout: { weapon } }, { x: Math.cos(a) * 40, y: Math.sin(a) * 40, aim: Math.PI }], hitstop: false });
    const rules = { swing: 'reach', cast: 'free', aim: 'free', step: 'free', ring: 'free' };
    let hit = false;
    for (let t = 0; t < 60 && !hit; t++) {
      const act = applyRules(w, 0, { turn: 0, mf: 0, mr: 0, attack: true, cast: false }, rules);
      if (t === 0) assert.ok(act.attack, `${weapon}: rule blocked a swing at contact range`);
      hit = step(w, [act, {}]).some((e) => e.type === 'hit' && e.by === 0);
    }
    assert.ok(hit, `${weapon}: swing at contact range whiffed`);
  }
});

test('usernames and the ladder survive a restart, and an old ladder.json is imported once', { timeout: 10_000 }, async (t) => {
  const port = 7700 + Math.floor(Math.random() * 200);
  const origin = `http://127.0.0.1:${port}`;
  const data = mkdtempSync(join(tmpdir(), 'skirry-restart-'));
  const secret = 'skirry-test-secret';
  const id = 'd'.repeat(43);
  const account = 'google-' + id;
  const session = `${id}.${Date.now() + 60_000}`;
  const signature = createHmac('sha256', secret).update('relay-session:' + session).digest('base64url');
  const headers = { Origin: origin, Cookie: `relay_session=${session}.${signature}` };
  // A leaderboard written by an earlier version of the server.
  const guest = 'ab12cd34ef567890';
  writeFileSync(join(data, 'ladder.json'), JSON.stringify({
    [account]: { id: account, username: 'Old Name', rating: 1234, fights: 3, history: [] },
    [guest]: { id: guest, key: 'k', name: 'Guest', rating: 1100, fights: 2, history: [] },
  }));
  let server;
  const start = async () => {
    server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], {
      env: {
        ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data,
        APP_ORIGIN: origin, GOOGLE_CLIENT_ID: 'skirry-test', GOOGLE_CLIENT_SECRET: secret,
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
      server.on('exit', () => reject(new Error('server exited')));
    });
  };
  const stop = async () => {
    if (server.exitCode !== null || server.signalCode !== null) return;
    const exit = once(server, 'exit');
    server.kill();
    await exit;
  };
  t.after(async () => { await stop(); rmSync(data, { recursive: true, force: true }); });
  const getAccount = async () => (await fetch(origin + '/api/account', { headers })).json();

  await start();
  let me = await getAccount();
  assert.equal(me.username, 'Old Name', 'the username comes over from ladder.json');
  assert.equal(me.usernameSet, true);
  assert.ok(readFileSync(join(data, 'ladder.json.imported'), 'utf8'), 'the old file is kept as a backup');
  const renamed = await fetch(origin + '/api/account/username', {
    method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json', 'X-Skirry-Account': account },
    body: JSON.stringify({ username: 'Moon Fern' }),
  });
  assert.equal(renamed.status, 200);

  // Restart twice: once politely, once killed outright.
  await stop();
  await start();
  assert.equal((await getAccount()).username, 'Moon Fern');
  server.kill('SIGKILL');
  await once(server, 'exit');
  await start();
  me = await getAccount();
  assert.equal(me.username, 'Moon Fern');
  const stored = storedLadder(data);
  assert.equal(stored[account].rating, 1234);
  assert.equal(stored[guest].rating, 1100, 'guest standings are kept too');
});
