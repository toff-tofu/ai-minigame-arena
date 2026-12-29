// What brings players back: away reports, replays, stand-in bots, the daily
// challenge, quests, the flame, titles, friend links and seasons.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeRng } from '../public/js/sim/rng.js';
import { createMind, encodeParams } from '../public/js/sim/brain.js';
import { Match } from '../public/js/sim/match.js';
import { LOOK, MAX_HP } from '../public/js/sim/constants.js';
import { createJournal } from '../server/journal.js';
import { SEASON_DYES, TWISTS, applyTwist, dailyDelveFor, dailyFor, dailyScore, dayKey, feedFlame, flameOn, noteFeats, questsFor, seasonOf, softReset, titleOf } from '../public/js/sim/today.js';
import { openStore } from '../server/db.js';

const HOUR = 3600_000;
const hex = (n) => n.toString(16).padStart(16, '0');
const params = (seed) => encodeParams(createMind(makeRng(seed)));
const vessel = (name, seed) => ({ id: hex(seed), name, look: {}, loadout: {}, cards: [], params: params(seed), rounds: 10 });
const record = (extra) => ({ rating: 1000, best: 1000, wins: 0, losses: 0, draws: 0, fights: 0, ...extra });
const profile = (n, extra = {}) => ({ id: hex(n), key: `key-${n}`, name: `P${n}`, look: null, kos: 0, dealt: 0, taken: 0, streak: 0, history: [], season: seasonOf().id, ...record(), ...extra });
const hallEntry = (pid, name, seed) => ({ pid, botId: hex(seed), vessel: { ...vessel(name, seed), look: undefined, loadout: undefined }, savedAt: 1 });

function seedData(profiles, hall = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'skirry-'));
  const store = openStore(dir);
  store.saveProfiles(profiles, hall);
  store.close();
  return dir;
}

async function startServer(t, data, env = {}) {
  const port = 8000 + Math.floor(Math.random() * 900);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: data, SKIRRY_BOT_AFTER: '0.1', ...env }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => server.kill());
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
    setTimeout(() => reject(new Error('server did not start')), 5000);
  });
  return port;
}

async function connect(t, port, name, seed, who) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const seen = [];
  t.after(() => ws.close());
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (e) => seen.push(JSON.parse(e.data));
  const send = (m) => ws.send(JSON.stringify(m));
  const c = {
    ws, seen, send,
    async wait(type, ok = () => true, after = 0, ms = 20000) {
      for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 20))) {
        const m = seen.slice(after).find((x) => x.t === type && ok(x));
        if (m) return m;
      }
      throw new Error(`no ${type}`);
    },
  };
  send({ t: 'hello', vessel: vessel(name, seed), id: who?.id, key: who?.key });
  await c.wait('welcome');
  return c;
}

// Leaving makes an anonymous player's fight finish at once.
async function fightAndLeave(c, msg) {
  const at = c.seen.length;
  c.send(msg);
  const start = await c.wait('start', () => true, at);
  c.send({ t: 'leave' });
  await c.wait('online', (m) => m.fights === 0, c.seen.indexOf(start));
  return start;
}

test('everyone gets the same daily challenge, and a win always beats a loss', () => {
  const rivals = ['a', 'b', 'c'], arenas = ['x', 'y'];
  assert.deepEqual(dailyFor('2027-02-03', rivals, arenas), dailyFor('2027-02-03', rivals, arenas));
  const week = Array.from({ length: TWISTS.length }, (_, i) => dailyFor(dayKey(Date.UTC(2027, 0, 1 + i)), rivals, arenas).twist.id);
  assert.equal(new Set(week).size, TWISTS.length, 'no twist repeats until all have come up');
  const worstWin = dailyScore({ won: true, hp: 0, time: 200, dealt: 0, foeHp: MAX_HP });
  const bestLoss = dailyScore({ won: false, hp: 0, time: 1, dealt: MAX_HP * 9, foeHp: MAX_HP });
  assert.ok(worstWin > bestLoss);
  assert.equal(questsFor('2027-02-03', 'me').length, 3);
  assert.equal(new Set(questsFor('2027-02-03', 'me')).size, 3);
});

test('every twist holds in a real fight', () => {
  const mind = (seed) => createMind(makeRng(seed));
  for (const twist of TWISTS) {
    const me = applyTwist({ name: 'me', look: {}, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' }, cards: [{ name: 'c' }], params: mind(1) }, twist);
    const foes = Array.from({ length: twist.foes || 1 }, (_, i) => ({ ...applyTwist({ name: 'foe', look: {}, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' }, cards: [], params: mind(2 + i) }, twist, true), team: 1 }));
    const m = new Match({ vessels: [{ ...me, team: 0 }, ...foes], seed: 5, arena: 'grove' });
    m.setCommand(0, 0);
    for (let i = 0; i < 1500 && !m.result; i++) m.update(1 / 60);
    if (twist.rules?.cast) assert.ok(m.stats.every((s) => s.casts === 0), twist.id);
    if (twist.rules?.swing) assert.ok(m.stats.every((s) => s.swings === 0), twist.id);
    assert.equal(m.world.fighters[1].maxHp, MAX_HP * (twist.foeHealth || 1));
  }
});

test('the flame forgives one missed day and never drops to nothing at once', () => {
  let f;
  for (const d of ['2027-01-01', '2027-01-02', '2027-01-02', '2027-01-03']) f = feedFlame(f, d);
  assert.equal(f.n, 3);
  assert.equal(feedFlame(f, '2027-01-05').n, 4, 'one missed day is free');
  const long = { n: 40, best: 40, last: '2027-01-01' };
  assert.equal(flameOn(long, '2027-01-09'), 28, 'seven missed days cost twelve');
  assert.equal(flameOn(long, '2027-06-01'), 0);
});

test('feats turn into titles and scars', () => {
  const b = record({ wins: 1 });
  assert.equal(titleOf(record()), null);
  assert.equal(titleOf(b), 'the Blooded');
  for (let i = 0; i < 5; i++) noteFeats(b, { score: 1, hp: 5, time: 30, rating: 1000, foeRating: 1200 });
  assert.equal(b.scars, 3, 'three scars at most');
  assert.equal(titleOf(b), 'Giant-slayer');
  assert.equal(titleOf({ ...b, wear: 'lucky' }), 'the Unlikely');
  assert.match(titleOf(b, ['the Thaw']), /Champion of the Thaw/);
  for (const dye of SEASON_DYES) assert.ok(LOOK.cloak.includes(dye));
});

test('seasons start in January 2027 and pull ratings halfway back', () => {
  assert.equal(seasonOf(Date.UTC(2026, 11, 30)).id, 'pre');
  assert.equal(seasonOf(Date.UTC(2027, 0, 1)).number, 1);
  assert.equal(seasonOf(Date.UTC(2028, 0, 1)).number, 13);
  assert.equal(softReset(1400), 1200);
  assert.equal(softReset(800), 900);
});

test('a lone player gets a rated fight against a saved bot, whose owner hears about it and takes revenge', { timeout: 90_000 }, async (t) => {
  const owner = profile(1, { bots: { [hex(11)]: record({ name: 'Moss', fights: 2 }) }, journal: { left: Date.now() - HOUR } });
  const dir = seedData([owner], { [`${owner.id}.${hex(11)}`]: hallEntry(owner.id, 'Moss', 11) });
  const port = await startServer(t, dir);
  const c = await connect(t, port, 'Cedar', 3);
  let defeats = 0;
  for (let i = 0; i < 2; i++) {
    const start = await fightAndLeave(c, { t: 'queue', mode: 'duel' });
    assert.ok(start.rated && !start.vsBots, 'saved bots make it a rated fight');
    assert.ok(start.vessels[1].ghost);
  }
  const o = await connect(t, port, 'Moss', 11, owner);
  const away = await o.wait('away');
  assert.equal(away.items.length, 2);
  assert.ok(away.items.every((i) => i.kind === 'defense' && i.bot === 'Moss' && i.byBot === 'Cedar' && !('byKey' in i && i.byKey)));

  // The replay plays from the first moment to the result, without anyone's mind.
  const replay = await (await fetch(`http://127.0.0.1:${port}/api/replay/${away.items[0].replay}`)).json();
  assert.equal(replay.vessels.length, 2);
  assert.ok(replay.frames.length > 20);
  assert.equal(replay.frames.at(-1)[1].ph, 'end');
  assert.ok(replay.vessels.every((v) => !v.params && !v.rules));
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/replay/nope`)).status, 404);

  const lost = away.items.find((i) => i.score === 0);
  defeats = away.items.filter((i) => i.score === 0).length;
  if (lost) {
    assert.ok(lost.revenge && lost.spar);
    o.send({ t: 'spar', item: lost.id });
    assert.equal((await o.wait('spar')).vessel.name, 'Cedar');
    const start = await fightAndLeave(o, { t: 'challenge', revenge: lost.id });
    assert.equal(start.vessels.find((v) => v.ghost).name, 'Cedar');
    const at = o.seen.length;
    o.send({ t: 'challenge', revenge: lost.id });
    await o.wait('error', () => true, at);
  }
  o.send({ t: 'awaySeen' });
  o.ws.close();
  const again = await connect(t, port, 'Moss', 11, owner);
  await again.wait('today');
  assert.ok(!again.seen.some((m) => m.t === 'away' && m.items.length > defeats), 'seen news is not repeated');
});

test('a bot spars while its owner is away for hours', { timeout: 60_000 }, async (t) => {
  const me = profile(1, { bots: { [hex(11)]: record({ fights: 2 }) }, journal: { left: Date.now() - 7 * HOUR } });
  const foe = profile(2, { username: 'Birch', bots: { [hex(12)]: record({ fights: 2 }) } });
  const dir = seedData([me, foe], { [`${me.id}.${hex(11)}`]: hallEntry(me.id, 'Moss', 11), [`${foe.id}.${hex(12)}`]: hallEntry(foe.id, 'Fern', 12) });
  const port = await startServer(t, dir);
  const c = await connect(t, port, 'Moss', 11, me);
  const away = await c.wait('away');
  assert.deepEqual(away.items.map((i) => [i.kind, i.bot, i.byBot]), [['away', 'Moss', 'Fern'], ['away', 'Moss', 'Fern']], 'one bout for each three hours');
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/replay/${away.items[0].replay}`)).status, 200);
  c.send({ t: 'ladder' });
  const { me: mine } = await c.wait('ladder');
  assert.equal(mine.rating, 1000, 'away bouts never move a rating');
});

test('the daily challenge allows three tries, keeps the best and feeds the flame once', { timeout: 60_000 }, async (t) => {
  const port = await startServer(t, seedData([]));
  const c = await connect(t, port, 'Ash', 1);
  for (let i = 0; i < 3; i++) {
    const start = await fightAndLeave(c, { t: 'daily' });
    assert.equal(start.mode, 'daily');
    assert.equal(start.rated, false);
  }
  const at = c.seen.length;
  c.send({ t: 'daily' });
  await c.wait('error', (m) => /all of today/.test(m.text), at);
  c.send({ t: 'today' });
  const today = await c.wait('today', () => true, at);
  assert.equal(today.daily.tries, 3);
  assert.equal(today.daily.rank, 1);
  assert.ok(today.daily.best >= 0);
  assert.ok(today.quests[0].done);
  assert.equal(today.flame.n, 1);
  const awards = c.seen.filter((m) => m.t === 'award');
  assert.equal(awards.length, 2, 'one for the quest and one for the flame');
  c.send({ t: 'awardGot', id: awards[0].id });
  const again = c.seen.find((m) => m.t === 'welcome');
  c.ws.close();
  const back = await connect(t, port, 'Ash', 1, again);
  await back.wait('today');
  assert.deepEqual(back.seen.filter((m) => m.t === 'award').map((a) => a.id), [awards[1].id], 'an unconfirmed award is offered again');
});

test('the daily delve allows three tries, alone in the day’s dungeon', { timeout: 60_000 }, async (t) => {
  const port = await startServer(t, seedData([]));
  const c = await connect(t, port, 'Ash', 1);
  const day = dailyDelveFor(dayKey());
  for (let tries = 1; tries <= 3; tries++) {
    const at = c.seen.length;
    c.send({ t: 'ddayStart' });
    const start = await c.wait('dstart', () => true, at);
    assert.ok(start.daily && start.vessels.length === 1);
    assert.deepEqual([start.dungeon, start.seed, start.tier], [day.dungeon, day.seed, 'crypt']);
    assert.equal((await c.wait('dday', () => true, at)).tries, tries);
    c.send({ t: 'dleave', activity: start.activity });
  }
  const at = c.seen.length;
  c.send({ t: 'ddayStart' });
  await c.wait('error', (m) => /no tries left/.test(m.text), at);
  const view = await c.wait('dday', () => true, at);
  assert.deepEqual([view.tries, view.best, view.players], [3, null, 0], 'a run you leave has no score');
});

test('quest progress reaches an open page, and solo Delve rooms count once each', async (t) => {
  const day = dayKey();
  const id = Array.from({ length: 200 }, (_, i) => hex(i + 1)).find((x) => questsFor(day, x).includes('rooms'));
  const port = await startServer(t, seedData([profile(1, { id, key: 'k', season: seasonOf().id })]));
  const c = await connect(t, port, 'Ash', 1, { id, key: 'k' });
  await c.wait('today');
  const rooms = (m) => m.quests.find((q) => /Delve/.test(q.text));
  const at = c.seen.length;
  for (const room of ['run-a:0', 'run-a:0', 'run-a:1', 'run-b:0', '<bad>', 7]) c.send({ t: 'soloRoom', room });
  const three = await c.wait('today', (m) => rooms(m).n === 3, at);
  assert.equal(three.flame.n, 1);
  c.send({ t: 'soloRoom', room: 'run-b:1' });
  c.send({ t: 'soloRoom', room: 'run-b:2' });
  const done = await c.wait('today', (m) => rooms(m).done, at);
  assert.equal(rooms(done).n, 5);
  await c.wait('award', (m) => /Clear 5 rooms/.test(m.text), at);
});

test('a friend link serves the bot without an account and tells its owner', async (t) => {
  const port = await startServer(t, seedData([]));
  const c = await connect(t, port, 'Ash', 1);
  c.send({ t: 'link' });
  const { code } = await c.wait('link');
  const body = await (await fetch(`http://127.0.0.1:${port}/api/duel/${code}`)).json();
  assert.equal(body.vessel.name, 'Ash');
  assert.ok(body.vessel.params);
  await fetch(`http://127.0.0.1:${port}/api/duel/${code}`);
  const at = c.seen.length;
  c.send({ t: 'today' });
  const { recent } = await c.wait('today', () => true, at);
  assert.equal(recent[0].kind, 'link');
  assert.equal(recent[0].n, 2);
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/duel/${'0'.repeat(16)}`)).status, 404);
});

test('a new season rewards the last one and resets everyone halfway, once', async (t) => {
  const old = '2027-01', ended = seasonOf(Date.UTC(2027, 0, 5));
  const champ = profile(1, { rating: 1600, fights: 9, season: old, seasonFights: 9, bots: { [hex(11)]: record({ rating: 1400, fights: 9 }) } });
  const idle = profile(2, { rating: 1500, fights: 30, season: old, seasonFights: 0 });
  const early = profile(3, { rating: 1300, fights: 4, season: 'pre' });
  const dir = seedData([champ, idle, early]);
  for (let boot = 0; boot < 2; boot++) await startServer(t, dir);
  const store = openStore(dir);
  t.after(() => store.close());
  const saved = store.loadProfiles();
  assert.equal(saved[champ.id].rating, 1300);
  assert.equal(saved[champ.id].bots[hex(11)].rating, 1200);
  assert.deepEqual(saved[champ.id].journal.dyes, [ended.dye]);
  assert.deepEqual(saved[champ.id].journal.crowns, [ended.name]);
  assert.equal(saved[idle.id].rating, 1250);
  assert.equal(saved[idle.id].journal, undefined, 'no reward without a fight');
  assert.equal(saved[early.id].rating, 1300, 'preseason ratings carry over');
});

// Starts a server whose clock is a few seconds short of a season's first moment.
function beforeSeason(t, at, data) {
  const clock = `const R=Date,o=${Date.parse(at) - 4000 - Date.now()};globalThis.Date=class extends R{constructor(...a){a.length?super(...a):super(R.now()+o)}static now(){return R.now()+o}}`;
  return startServer(t, data, { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(clock)}` });
}

test('Season 1 starts for a player who is online, with their rating kept and a fresh fight count', async (t) => {
  const port = await beforeSeason(t, '2027-01-01', seedData([profile(1, { rating: 1400, fights: 7, season: 'pre', seasonFights: 7 })]));
  const c = await connect(t, port, 'Ash', 1, { id: hex(1), key: 'key-1' });
  assert.equal((await c.wait('today')).season.id, 'pre');
  const first = await c.wait('today', (m) => m.season.number === 1);
  assert.equal(first.season.fights, 0, 'preseason fights never count');
  assert.equal((await c.wait('ladder')).me.season, '2027-01');
  assert.equal(c.seen.filter((m) => m.t === 'ladder').at(-1).me.rating, 1400);
  assert.ok(!c.seen.some((m) => m.t === 'award' && /finished/.test(m.text)));
});

test('a player who is online when a season ends sees the reset and their rewards at once', async (t) => {
  const bots = { [hex(11)]: record({ name: 'Ash', rating: 1400, fights: 9 }) };
  const port = await beforeSeason(t, '2027-02-01', seedData([profile(1, { rating: 1600, fights: 9, season: '2027-01', seasonFights: 9, bots })]));
  const c = await connect(t, port, 'Ash', 1, { id: hex(1), key: 'key-1' });
  await c.wait('award', (m) => m.text === 'You finished the Frost Moon in place 1.');
  const { me } = await c.wait('ladder', (m) => m.me.season === '2027-02');
  assert.deepEqual([me.rating, me.bots[hex(11)].rating], [1300, 1200]);
  const today = await c.wait('today', (m) => m.dyes.length);
  assert.equal(today.season.fights, 0);
  assert.equal((await c.wait('away')).items[0].kind, 'season');
});

test('a season that cannot be saved changes nothing, then closes once', async () => {
  const season = seasonOf().id === '2027-01' ? '2027-02' : '2027-01';
  const p = profile(1, { rating: 1600, season, seasonFights: 5, journal: { inbox: [] } });
  const kept = p.journal, before = structuredClone(p), saves = [];
  let down = true;
  const journal = createJournal({
    ladder: { [p.id]: p }, clients: new Map(), writeLadder: async (work) => work(),
    store: { async saveProfiles(list) { if (down) throw new Error('down'); saves.push(structuredClone(list)); } },
  });
  await journal.rollSeasons();
  assert.deepEqual(p, before);
  down = false;
  await journal.rollSeasons();
  await journal.rollSeasons();
  assert.equal(p.rating, 1300);
  assert.equal(p.journal, kept, 'the journal is changed in place');
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0][0], p);
});

test('replays are pruned by age and by number', () => {
  const store = openStore(mkdtempSync(join(tmpdir(), 'skirry-')));
  for (const id of ['a1', 'b1', 'b2', 'b3']) store.saveExtra('replay', id, id);
  store.saveExtra('link', 'a0', 'kept');
  store.pruneExtra('replay', 'b', 2);
  assert.deepEqual(['a1', 'b1', 'b2', 'b3'].map((id) => store.readExtra('replay', id)), [null, null, 'b2', 'b3']);
  assert.equal(store.readExtra('link', 'a0'), 'kept');
  store.close();
});
