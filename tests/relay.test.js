import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeRng } from '../public/js/sim/rng.js';
import { createMind, encodeParams, decodeParams, PARAM_COUNT, copyHead, LAYOUT } from '../public/js/sim/brain.js';
import { runEpisode, readSkills } from '../public/js/sim/episode.js';
import { makeOptimizer, trainRound, DEFAULT_SETTINGS, centeredRanks } from '../public/js/sim/es.js';
import { Match } from '../public/js/sim/match.js';
import { DEFAULT_PRAISE, CARD_TEMPLATES } from '../public/js/sim/constants.js';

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

test('a new card head starts as a copy of the usual head', () => {
  const p = createMind(makeRng(4));
  p[LAYOUT.heads[2].start] = 99;
  copyHead(p, 0, 2);
  assert.equal(p[LAYOUT.heads[2].start], p[LAYOUT.heads[0].start]);
});

test('ranks only care about order', () => {
  assert.deepEqual(Array.from(centeredRanks([10, -5, 3])), [0.5, -0.5, 0]);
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

test('two players can find each other and fight online', async () => {
  const port = 4300 + Math.floor(Math.random() * 500);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
