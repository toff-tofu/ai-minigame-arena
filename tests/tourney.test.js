// The weekend tournament: its calendar, the bracket, entries, and a server
// that sleeps or restarts in the middle.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeRng } from '../public/js/sim/rng.js';
import { createMind, encodeParams } from '../public/js/sim/brain.js';
import { seasonOf, titleOf } from '../public/js/sim/today.js';
import { bracketSize, firstRound, matchWinner, nextRound, nextTourney, roundStart, runOf, tourneyStart, tourneyXp } from '../public/js/sim/tourney.js';
import { openStore } from '../server/db.js';
import { createTourney } from '../server/tourney.js';

const hex = (n) => n.toString(16).padStart(16, '0');
const params = (seed) => encodeParams(createMind(makeRng(seed)));
const vessel = (name, seed) => ({ id: hex(seed), name, look: {}, loadout: {}, cards: [{ name: 'Rush' }], params: params(seed), rounds: 10 });
const profile = (n, extra = {}) => ({ id: hex(n), key: `key-${n}`, name: `P${n}`, look: null, rating: 1000, best: 1000, wins: 0, losses: 0, draws: 0, fights: 0, kos: 0, dealt: 0, taken: 0, streak: 0, history: [], season: seasonOf().id, ...extra });

test('a tournament starts every Saturday, and the next one opens at once', () => {
  assert.equal(nextTourney(Date.UTC(2026, 11, 30)), '2027-01-02');
  assert.equal(nextTourney(Date.UTC(2027, 0, 2, 19, 59)), '2027-01-02');
  assert.equal(nextTourney(Date.UTC(2027, 0, 2, 20)), '2027-01-09');
  assert.equal(nextTourney(Date.UTC(2027, 0, 3)), '2027-01-09');
  assert.equal(new Date(tourneyStart('2027-01-02')).getUTCDay(), 6);
  assert.equal(roundStart('2027-01-02', 2) - tourneyStart('2027-01-02'), 2 * 3600_000);
});

test('every bracket size seats each bot once and keeps the top two apart until the final', () => {
  for (let count = 1; count <= 32; count++) {
    let round = firstRound(count);
    const seats = round.flatMap((m) => [m.a, m.b]).filter((s) => s !== null).sort((a, b) => a - b);
    assert.deepEqual(seats, Array.from({ length: count }, (_, i) => i));
    assert.equal(round.length * 2, bracketSize(count));
    // The better seed always wins, so the final must be first against second.
    while (round.length > 1) {
      for (const m of round) m.win ??= m.b === null ? m.a : Math.min(m.a, m.b);
      round = nextRound(round);
    }
    if (count > 1) assert.deepEqual([round[0].a, round[0].b].sort(), [0, 1], `${count} seats`);
  }
});

test('a match is the best of three, draws are fought again, and it always ends', () => {
  const m = (...wins) => matchWinner({ a: 4, b: 2, bouts: wins.map((win) => ({ win })) });
  assert.equal(m(4), null);
  assert.equal(m(4, 2), null);
  assert.equal(m(4, 2, 2), 2);
  assert.equal(m(4, 4), 4);
  assert.equal(m(4, null, null), null);
  assert.equal(m(4, null, null, null, null), 4);
  assert.equal(m(null, null, null, null, null), 2, 'the better seed goes through');
});

test('prizes count matches fought, not byes', () => {
  const bout = (win) => ({ win });
  const rounds = [[{ a: 0, b: null, win: 0, bouts: [] }, { a: 1, b: 2, win: 1, bouts: [bout(1), bout(1)] }], [{ a: 0, b: 1, win: 1, bouts: [bout(1), bout(1)] }]];
  assert.deepEqual(runOf(rounds, 0), { wins: 0, fell: 1 });
  assert.deepEqual(runOf(rounds, 1), { wins: 2, fell: 0 });
  assert.deepEqual(runOf(rounds, 2), { wins: 0, fell: 2 });
  assert.ok(tourneyXp({ wins: 2, fell: 0 }) > tourneyXp({ wins: 1, fell: 1 }));
  assert.equal(titleOf({ tourneys: 1, wins: 3 }), 'Tournament champion');
});

// A tournament with its fights replaced by a rule: the lower rating wins, or `result`.
function stage({ players = 3, result } = {}) {
  const ladder = Object.fromEntries(Array.from({ length: players }, (_, i) => [hex(i + 1), profile(i + 1, { bots: { [hex(i + 11)]: { name: `B${i + 1}`, rating: 1000 + i * 100, fights: 2 } } })]));
  const s = { ladder, clock: Date.UTC(2027, 0, 1), fought: [], sent: [], awards: [], news: [], down: false };
  const clean = (v) => (v?.params ? { ...v, botId: v.id } : null);
  s.open = () => createTourney({
    ladder, rivals: ['easy', 'mid', 'hard'].map((name) => ({ name, look: {}, loadout: {}, params: 'x' })), clients: new Map(),
    replays: { save: async () => {} }, send: (c, m) => s.sent.push(m), saveLadder() {}, writeLadder: async (work) => work(),
    cleanVessel: clean, hallVessel: ({ id, botId, ...v }) => v, freshBot: (v) => ({ name: v.name, rating: 1000 }), profileName: (p) => p.name, now: () => s.clock,
    journal: {
      titleFor: () => null, sendToday() {}, sendAway() {}, put: (p, item) => s.news.push({ p: p.id, ...item }), award: (p, xp) => s.awards.push({ p: p.id, xp }),
      async runBout(job) {
        if (s.down) return { error: 'down' };
        s.fought.push(job);
        return { result: { winner: result ? result(job) : 0 }, replay: new Uint8Array() };
      },
    },
  });
  s.t = s.open();
  s.client = (i) => ({ profile: ladder[hex(i)], ws: { open: true } });
  s.enter = (i, extra) => s.t.onMessage(s.client(i), { t: 'tourneyEnter', vessel: { id: hex(i + 10), name: `B${i}`, params: 'x', ...extra } });
  s.view = (i) => { s.t.onMessage(s.client(i), { t: 'tourney' }); return s.sent.at(-1); };
  return s;
}

test('rounds wait for their hour, house rivals fill the bracket, and prizes go out once', async () => {
  const s = stage();
  for (const i of [1, 2, 3]) s.enter(i);
  s.enter(2, { name: 'Newer' });
  assert.equal(s.view(2).next.entered, 3, 'entering again replaces the entry');
  assert.equal(s.view(2).next.mine.name, 'Newer');
  await s.t.tick();
  assert.equal(s.view(1).bracket, null, 'nothing before Saturday');

  s.clock = tourneyStart('2027-01-02');
  await s.t.tick();
  const { bracket, next } = s.view(1);
  assert.deepEqual(bracket.seats.map((x) => x.name), ['B3', 'Newer', 'B1', 'hard', 'mid', 'easy'], 'best rated first');
  assert.equal(bracket.rounds.length, 2, 'only the first round');
  assert.ok(bracket.rounds[1].every((m) => !m.bouts.length));
  assert.equal(bracket.total, 3);
  assert.equal(next.id, '2027-01-09');
  assert.equal(next.entered, 0);

  s.enter(1);
  s.clock += 5 * 3600_000;
  await s.t.tick();
  await s.t.tick();
  const done = s.view(1);
  assert.ok(done.bracket.done);
  assert.equal(s.awards.length, 3);
  assert.deepEqual(s.news.map((n) => n.kind), ['tourney', 'tourney', 'tourney']);
  const champion = done.bracket.seats[done.bracket.rounds.at(-1)[0].win];
  assert.equal(done.champions[0].name, champion.name);
  if (!champion.house) assert.equal(Object.values(s.ladder).flatMap((p) => Object.values(p.bots || {})).filter((b) => b.tourneys).length, 1);
  assert.equal(done.next.mine.name, 'B1', 'the entry for next week is untouched');
  assert.equal(Object.values(s.ladder).filter((r) => r.entered === '2027-01-02').length, 0, 'old minds are not kept');
});

test('a failing bout is tried again, then counts as a draw instead of holding everyone up', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const s = stage();
  s.enter(1);
  s.clock = tourneyStart('2027-01-02');
  s.down = true;
  await s.t.tick();
  assert.equal(s.view(1).bracket.rounds[0].flatMap((m) => m.bouts).length, 0);
  s.clock += 61_000;
  s.down = false;
  await s.t.tick();
  assert.equal(s.view(1).bracket.rounds.length, 2, 'the round finished on the second try');
  s.down = true;
  s.clock += 9 * 3600_000;
  for (let i = 0; i < 60; i++) { await s.t.tick(); s.clock += 61_000; }
  assert.ok(s.view(1).bracket.done);
});

test('a full bracket turns away new bots but still updates old ones', () => {
  const s = stage({ players: 33 });
  for (let i = 1; i <= 33; i++) s.enter(i);
  assert.match(s.sent.at(-1).text, /full with 32/);
  s.enter(5, { name: 'Again' });
  assert.equal(s.view(5).next.mine.name, 'Again');
  s.t.onMessage(s.client(5), { t: 'tourneyLeave' });
  assert.equal(s.view(5).next.mine, null);
  s.enter(33);
  assert.equal(s.view(33).next.mine.name, 'B33');
});

// ---------------------------------------------------------------- the real server

async function startServer(t, data) {
  const port = 9100 + Math.floor(Math.random() * 800);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => server.kill());
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
    setTimeout(() => reject(new Error('server did not start')), 5000);
  });
  return { port, server };
}

async function connect(t, port, n) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const seen = [];
  t.after(() => ws.close());
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (e) => seen.push(JSON.parse(e.data));
  const send = (m) => ws.send(JSON.stringify(m));
  send({ t: 'hello', vessel: vessel(`Bot ${n}`, n + 10), id: hex(n), key: `key-${n}` });
  return {
    seen, send,
    async wait(type, ok = () => true, ms = 50_000) {
      for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 20))) {
        const m = seen.find((x) => x.t === type && ok(x));
        if (m) return m;
      }
      throw new Error(`no ${type}`);
    },
  };
}

test('a server that slept through Saturday fights the bracket when it wakes, and survives being killed halfway', { timeout: 110_000 }, async (t) => {
  const last = new Date(tourneyStart(nextTourney()) - 7 * 24 * 3600_000).toISOString().slice(0, 10);
  const parity = Math.floor(tourneyStart(last) / (7 * 24 * 3600_000)) % 2;
  const dir = mkdtempSync(join(tmpdir(), 'skirry-'));
  const store = openStore(dir);
  store.saveProfiles([1, 2].flatMap((n) => [profile(n), {
    id: `tourney-entry-${parity}-${hex(n)}`, entered: last, pid: hex(n), botId: hex(n + 10), at: n, vessel: vessel(`Bot ${n}`, n + 10),
  }]));
  store.close();

  const first = await startServer(t, dir);
  const a = await connect(t, first.port, 1);
  const bouts = (b) => b.rounds.flat().flatMap((m) => m.bouts);
  const early = await a.wait('tourney', (m) => m.bracket && bouts(m.bracket).length);
  assert.ok(!early.bracket.done);
  assert.equal(early.bracket.seats.length, 8, 'six house rivals join');
  await new Promise((r) => setTimeout(r, 1500)); // the ladder saves once a second
  first.server.kill('SIGKILL');
  await once(first.server, 'exit');

  const second = await startServer(t, dir);
  const b = await connect(t, second.port, 1);
  const back = await b.wait('tourney', (m) => m.bracket);
  assert.deepEqual(bouts(back.bracket)[0], bouts(early.bracket)[0], 'finished bouts are kept');
  const { bracket } = await b.wait('tourney', (m) => m.bracket?.done);
  assert.deepEqual(bracket.rounds.map((r) => r.length), [4, 2, 1]);
  await b.wait('award', (m) => /tournament/.test(m.text));
  await b.wait('away', (m) => m.items.some((i) => i.kind === 'tourney'));
  for (const id of [bouts(bracket)[0].replay, bouts(bracket).at(-1).replay]) {
    const tape = await (await fetch(`http://127.0.0.1:${second.port}/api/replay/${id}`)).json();
    assert.equal(tape.mode, 'tourney');
    assert.ok(tape.frames.length > 10);
  }
  b.send({ t: 'tourneyEnter', vessel: vessel('Bot 1', 11) });
  const entered = await b.wait('tourney', (m) => m.next.mine);
  assert.equal(entered.next.entered, 1);
  assert.ok(!JSON.stringify(b.seen.filter((m) => m.t === 'tourney')).includes('params'), 'minds stay private');
});
