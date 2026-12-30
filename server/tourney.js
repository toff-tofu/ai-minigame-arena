// The weekend tournament. Players enter a copy of a bot during the week, and
// from Saturday the server fights one round of the bracket an hour.
//
// Everything is kept in the ladder's own records, the way Quest keeps its
// journals, so it needs no table of its own:
//   tourney-<date>           the bracket, saved after every bout
//   tourney-entry-<0|1>-<id> the bot a player entered, for odd and even weeks
// A server that slept or restarted carries on from the last saved bout, and
// fights any rounds it missed.

import { ARENAS } from '../public/js/sim/constants.js';
import { hashString } from '../public/js/sim/rng.js';
import {
  ENTRY_XP, MATCH_XP, FINALIST_XP, CHAMPION_XP, ROUND_MS, TOURNEY_MAX, bracketSize, firstRound, matchWinner, nextRound,
  nextTourney, roundStart, runOf, tourneyStart, tourneyXp,
} from '../public/js/sim/tourney.js';
import { REPLAY_DAYS, replayId, shownVessel } from './replays.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const RETRY_MS = 60_000;
const MAX_FAILS = 3; // a bout that cannot be run this often counts as a draw

const recordId = (id) => `tourney-${id}`;
// Two entries for each player, so a late tournament keeps its bots while the next one fills.
const entryId = (id, pid) => `tourney-entry-${Math.floor(tourneyStart(id) / (7 * 24 * 3600 * 1000)) % 2}-${pid}`;

export function createTourney({ ladder, rivals, replays, journal, send, saveLadder, writeLadder, clients, cleanVessel, hallVessel, freshBot, profileName, now = Date.now }) {
  const all = () => Object.values(ladder);
  const brackets = () => all().filter((r) => DATE.test(r.tourney)).sort((a, b) => (a.tourney < b.tourney ? 1 : -1));
  const entries = (id) => all().filter((r) => r.entered === id && r.vessel && ladder[r.pid]);
  const botOf = (e) => ladder[e.pid]?.bots?.[e.botId];

  // ---------------------------------------------------------------- entries

  // The oldest tournament that has started and is not over.
  function due() {
    const ids = all().flatMap((r) => {
      if (DATE.test(r.tourney)) return r.done ? [] : [r.tourney];
      return r.entered && r.vessel && !ladder[recordId(r.entered)] ? [r.entered] : [];
    }).filter((id) => tourneyStart(id) <= now());
    return ids.sort()[0] ?? null;
  }

  function enter(c, raw) {
    const p = c.profile, v = cleanVessel(raw);
    if (!v?.botId) { send(c, { t: 'error', text: 'That bot could not be read. Train it once and try again.' }); return; }
    const id = nextTourney(now()), key = entryId(id, p.id), old = ladder[key];
    // Only after weeks asleep: its bots are still needed for a bracket that is about to run.
    if (old?.vessel && old.entered !== id && !ladder[recordId(old.entered)]?.done) {
      send(c, { t: 'error', text: 'The last tournament is still being fought. Try again in a few minutes.' });
      return;
    }
    const mine = old?.entered === id && old.vessel;
    if (!mine && entries(id).length >= TOURNEY_MAX) { send(c, { t: 'error', text: `This weekend's bracket is full with ${TOURNEY_MAX} bots. Entries for the next one open when it starts.` }); return; }
    ladder[key] = { id: key, entered: id, pid: p.id, botId: v.botId, at: mine ? old.at : now(), saved: now(), vessel: hallVessel(v) };
    saveLadder(key);
    changed();
  }

  function withdraw(c) {
    const key = entryId(nextTourney(now()), c.profile.id);
    if (!ladder[key]?.vessel || ladder[key].entered !== nextTourney(now())) return;
    ladder[key] = { id: key };
    saveLadder(key);
    changed();
  }

  // ---------------------------------------------------------------- the bracket

  // Best rated first, then house rivals from the hardest down until the bracket is full.
  function draw(id) {
    const rating = (e) => botOf(e)?.rating ?? 1000;
    const list = entries(id).sort((a, b) => rating(b) - rating(a) || a.at - b.at);
    const seats = list.map((e) => {
      const { name, look, loadout } = cleanVessel({ ...e.vessel, id: e.botId });
      const bot = botOf(e);
      return { pid: e.pid, botId: e.botId, name, look: bot?.scars ? { ...look, scars: bot.scars } : look, loadout, rating: rating(e), title: bot ? journal.titleFor(ladder[e.pid], bot) : null };
    });
    for (const r of [...rivals].reverse().slice(0, bracketSize(seats.length) - seats.length)) {
      seats.push({ house: true, name: r.name, look: r.look, loadout: r.loadout });
    }
    const record = { id: recordId(id), tourney: id, seats, rounds: [firstRound(seats.length)] };
    ladder[record.id] = record;
    saveLadder(record.id);
    return record;
  }

  function fighter(record, n) {
    const s = record.seats[n];
    if (s.house) return rivals.find((r) => r.name === s.name);
    const e = ladder[entryId(record.tourney, s.pid)];
    const v = e?.entered === record.tourney && e.vessel && cleanVessel({ ...e.vessel, id: e.botId });
    return v ? { ...v, look: s.look, owner: profileName(ladder[s.pid]), title: s.title } : null;
  }

  // One bout. Its arena and seed come from its place in the bracket, so a bout
  // lost to a crash is fought again the same way.
  async function fight(record, r, n) {
    const m = record.rounds[r][n], k = m.bouts.length;
    const sides = k % 2 ? [m.b, m.a] : [m.a, m.b];
    const vessels = sides.map((seat, team) => ({ ...fighter(record, seat), team }));
    const seed = hashString(`tourney ${record.tourney} ${r} ${n} ${k}`);
    const missing = vessels.findIndex((v) => !v.params);
    if (missing >= 0) { m.bouts.push({ win: sides[1 - missing] }); return; }
    const at = now();
    const out = await journal.runBout({
      vessels, seed: seed % 2 ** 31, arena: ARENAS[seed % ARENAS.length].id, cards: true, gentle: true,
      about: { mode: 'tourney', at, vessels: vessels.map(shownVessel) },
    });
    if (out.error || !out.result) throw new Error(out.error || 'The bout has no result');
    const replay = replayId(at);
    await replays.save(replay, Buffer.from(out.replay));
    m.bouts.push({ win: out.result.winner < 0 ? null : sides[out.result.winner], replay });
  }

  // Prizes and titles go out inside the ladder's write queue, so no rated fight
  // is saving an older copy of the same bots.
  const finish = (record) => writeLadder(async () => {
    if (record.done) return;
    record.done = now();
    record.seats.forEach((s, n) => {
      const p = !s.house && ladder[s.pid];
      if (!p) return;
      const run = runOf(record.rounds, n), champion = run.fell === 0;
      if (champion) {
        const bots = p.bots ||= {};
        const bot = bots[s.botId] ||= freshBot(s);
        bot.tourneys = (bot.tourneys || 0) + 1;
      }
      journal.put(p, { kind: 'tourney', bot: s.name, wins: run.wins, fell: run.fell });
      journal.award(p, tourneyXp(run), champion ? `${s.name} won the weekend tournament!` : `${s.name} fought in the weekend tournament.`);
      saveLadder(p.id);
      const key = entryId(record.tourney, s.pid);
      if (ladder[key]?.entered === record.tourney) { ladder[key] = { id: key }; saveLadder(key); }
    });
    saveLadder(record.id);
  });

  const fails = new Map();
  async function run() {
    for (let id = due(); id; id = due()) {
      const record = ladder[recordId(id)] || draw(id);
      changed();
      while (!record.done) {
        const r = record.rounds.length - 1, round = record.rounds[r];
        if (roundStart(id, r) > now()) return;
        for (const [n, m] of round.entries()) {
          while (m.win === undefined) {
            const key = `${id} ${r} ${n} ${m.bouts.length}`;
            try { await fight(record, r, n); }
            catch (err) {
              fails.set(key, (fails.get(key) || 0) + 1);
              if (fails.get(key) < MAX_FAILS) throw err;
              m.bouts.push({ win: null });
            }
            const win = matchWinner(m);
            if (win !== null) m.win = win;
            saveLadder(record.id);
          }
          changed();
        }
        if (round.length > 1) { record.rounds.push(nextRound(round)); saveLadder(record.id); } else await finish(record);
        changed();
      }
      for (const c of clients.values()) if (c.keeper && c.profile) { journal.sendToday(c); journal.sendAway(c); }
    }
  }

  let running = null, retryAt = 0;
  // Call often: it does nothing until a round is due.
  function tick() {
    if (running || now() < retryAt) return running;
    running = run().catch((err) => {
      retryAt = now() + RETRY_MS;
      console.warn('The tournament paused and will carry on in a minute:', err.message);
    }).finally(() => { running = null; });
    return running;
  }

  // ---------------------------------------------------------------- what players see

  function bracketView(record, p) {
    const { tourney: id, rounds, done } = record;
    const fresh = now() - (done || now()) < REPLAY_DAYS * 24 * 3600 * 1000;
    const r = rounds.length - 1, last = rounds[r];
    return {
      id, start: tourneyStart(id), done: !!done, roundAt: roundStart(id, r), roundMs: ROUND_MS, total: r + Math.log2(last.length) + 1,
      seats: record.seats.map((s) => ({
        name: s.name, look: s.look, loadout: s.loadout, title: s.title, rating: s.rating, house: s.house,
        owner: ladder[s.pid] ? profileName(ladder[s.pid]) : undefined, me: !!p && s.pid === p.id,
      })),
      rounds: rounds.map((round) => round.map((m) => ({ ...m, bouts: m.bouts.map((b) => ({ win: b.win, replay: fresh ? b.replay : undefined })) }))),
    };
  }

  function view(p) {
    const id = nextTourney(now()), list = entries(id), mine = list.find((e) => e.pid === p.id);
    const past = brackets();
    return {
      t: 'tourney', next: { id, start: tourneyStart(id), entered: list.length, max: TOURNEY_MAX, mine: mine ? { botId: mine.botId, name: mine.vessel.name, rounds: mine.vessel.rounds } : null },
      bracket: past[0] ? bracketView(past[0], p) : null,
      champions: past.filter((b) => b.done).slice(0, 5).map((b) => {
        const s = b.seats[b.rounds.at(-1)[0].win];
        return { id: b.tourney, name: s.name, owner: ladder[s.pid] ? profileName(ladder[s.pid]) : null, look: s.look };
      }),
      xp: { entry: ENTRY_XP, match: MATCH_XP, finalist: FINALIST_XP, champion: CHAMPION_XP },
    };
  }

  const show = (c) => { if (c.profile && c.ws.open) send(c, view(c.profile)); };
  let queued = false;
  // Tells everyone on the Fight page, once for each batch of changes.
  function changed() {
    if (queued) return;
    queued = true;
    setImmediate(() => { queued = false; for (const c of clients.values()) if (c.keeper) show(c); });
  }

  function onMessage(c, msg) {
    if (!c.profile) return false;
    switch (msg.t) {
      case 'tourney': show(c); return true;
      case 'tourneyEnter': enter(c, msg.vessel); return true;
      case 'tourneyLeave': withdraw(c); return true;
    }
    return false;
  }

  return { onMessage, show, tick };
}
