// Reasons to come back: what a player's bots did while they were away, the
// daily challenge, quests, the flame, rivalries, friend links and seasons.
//
// Everything lives in profile.journal, which is only ever changed in place.
// A ranked result is saved from a shallow copy of the profile, so replacing the
// object could lose changes made while that save was running.

import { randomBytes } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { ARENAS, MAX_HP } from '../public/js/sim/constants.js';
import {
  ALL_QUESTS_XP, DAILY_TRIES, DELVE_TRIES, dailyDelveFor, delveScore, QUESTS, SEASON_FIGHTS, dailyFor, dailyScore, dayKey, feedFlame, flameOn, flameXp,
  nextDay, questsFor, seasonById, seasonOf, softReset, titleOf, titlesOf,
} from '../public/js/sim/today.js';
import { replayId, shownVessel } from './replays.js';

const INBOX = 20;
const AWAY_HOURS = Number(process.env.SKIRRY_AWAY_HOURS ?? 3); // away this long earns one bout, up to AWAY_BOUTS
const AWAY_BOUTS = 3;
const AWAY_WIN_XP = 40;
const RIVALS = 40;
const SOLO_ROOMS = 20;
const SOLO_ROOM = /^[\w-]{1,64}:\d{1,2}$/;
const LINK = /^[a-f0-9]{16}$/;

export function createJournal({ ladder, hall, store, replays, send, saveLadder, writeLadder, clients, rivals, cleanVessel, profileName, hallKey, hallVessel, sendStanding }) {
  const newId = () => randomBytes(8).toString('hex');
  const isPlayer = (p) => Number.isFinite(p.rating);

  function of(p) {
    const j = p.journal ||= {};
    j.inbox ||= [];
    j.awards ||= [];
    j.rivals ||= {};
    j.crowns ||= [];
    j.dyes ||= [];
    const day = dayKey();
    if (j.quests?.day !== day) j.quests = { day, counts: {}, done: [] };
    if (j.daily?.day !== day) j.daily = { day, tries: 0, best: null };
    if (j.delve?.day !== day) j.delve = { day, tries: 0, best: null };
    return j;
  }

  // Sends a player's Today page again after progress, once for each batch of changes.
  const stale = new Set();
  function refresh(p) {
    if (!stale.size) setImmediate(() => {
      const due = [...stale];
      stale.clear();
      for (const c of clients.values()) if (c.keeper && due.includes(c.profile)) sendToday(c);
    });
    stale.add(p);
  }

  const clientOf = (p) => [...clients.values()].find((c) => c.profile === p && c.ws.open && c.keeper);

  // ---------------------------------------------------------------- awards

  // XP lives in the player's own save, so the page adds it. An award waits here
  // until the page confirms it, and its id keeps it from counting twice.
  function award(p, xp, text) {
    const j = of(p);
    const a = { id: newId(), xp, text };
    j.awards = [...j.awards, a].slice(-30);
    const c = clientOf(p);
    if (c) send(c, { t: 'award', ...a });
  }

  function count(p, event, n = 1) {
    const { quests } = of(p);
    if (n <= 0 || quests.done.includes(event)) return;
    const mine = questsFor(quests.day, p.id);
    if (!mine.includes(event)) return;
    const quest = QUESTS[event];
    quests.counts[event] = Math.min(quest.goal, (quests.counts[event] || 0) + n);
    refresh(p);
    if (quests.counts[event] < quest.goal) return;
    quests.done.push(event);
    award(p, quest.xp, `Quest done: ${quest.text}.`);
    if (quests.done.length === mine.length) award(p, ALL_QUESTS_XP, 'All of today\'s quests are done.');
  }

  function played(p) {
    const j = of(p), day = dayKey();
    if (j.flame?.last === day) return;
    j.flame = feedFlame(j.flame, day);
    refresh(p);
    award(p, flameXp(j.flame.n), `Your flame burns for ${j.flame.n} ${j.flame.n === 1 ? 'day' : 'days'}.`);
  }

  // Solo delves run in the player's browser, which reports each cleared room.
  // Rooms are remembered by id, because a restored run can clear one again.
  function soloRoom(p, room) {
    if (typeof room !== 'string' || !SOLO_ROOM.test(room)) return;
    const { quests } = of(p);
    const seen = quests.solo ||= [];
    if (seen.includes(room)) return;
    quests.solo = [...seen, room].slice(-SOLO_ROOMS);
    played(p);
    count(p, 'rooms');
    saveLadder(p.id);
  }

  function put(p, item) {
    const j = of(p);
    j.inbox = [{ id: newId(), at: Date.now(), ...item }, ...j.inbox].slice(0, INBOX);
  }

  // ---------------------------------------------------------------- daily challenge

  let today = null;
  function daily() {
    const day = dayKey();
    if (today?.day !== day) today = dailyFor(day, rivals.map((r) => r.name), ARENAS.map((a) => a.id));
    return today;
  }

  function dailyBoard(day = dayKey()) {
    return Object.values(ladder)
      .filter((p) => p.journal?.daily?.day === day && p.journal.daily.best !== null)
      .sort((a, b) => b.journal.daily.best - a.journal.daily.best || a.journal.daily.at - b.journal.daily.at);
  }

  function startDaily(p) {
    const j = of(p);
    if (!rivals.length || j.daily.tries >= DAILY_TRIES) return null;
    j.daily.tries += 1;
    saveLadder(p.id);
    return daily();
  }

  // ---------------------------------------------------------------- daily delve

  function delveBoard(day = dayKey()) {
    return Object.values(ladder)
      .filter((p) => p.journal?.delve?.day === day && p.journal.delve.best !== null)
      .sort((a, b) => b.journal.delve.best - a.journal.delve.best || a.journal.delve.at - b.journal.delve.at);
  }

  function delveView(p) {
    const d = dailyDelveFor(dayKey()), mine = of(p).delve, board = delveBoard();
    return {
      number: d.number, dungeon: d.dungeon, tier: d.tier, ends: nextDay(d.day),
      tries: mine.tries, max: DELVE_TRIES, best: mine.best, won: !!mine.won, rank: board.indexOf(p) + 1 || null, players: board.length,
      top: board.slice(0, 10).map((o, i) => ({ rank: i + 1, name: profileName(o), look: o.look, best: o.journal.delve.best, won: !!o.journal.delve.won, me: o === p })),
    };
  }

  function startDelve(p) {
    const mine = of(p).delve;
    if (mine.tries >= DELVE_TRIES) return null;
    mine.tries += 1;
    saveLadder(p.id);
    return dailyDelveFor(mine.day);
  }

  // Returns the run's score. One that began before midnight is too late for the board.
  function finishDelve(p, day, result) {
    const mine = of(p).delve, score = delveScore(result);
    if (mine.day === day && (mine.best === null || score > mine.best)) {
      Object.assign(mine, { best: score, won: result.won, at: Date.now() });
      saveLadder(p.id);
    }
    return score;
  }

  // ---------------------------------------------------------------- fights

  const add = (a, b) => a + b;

  // Called once for each finished fight, after its ratings are saved.
  function finished(m) {
    const r = m.match.result;
    if (!r || !(m.rated || m.vsBots)) return;
    const { teams, vessels, teamIds } = m.match;
    const seats = m.players.map((c, side) => ({ c, side, team: teams[side], profile: m.profiles[side], ghost: c.ghost, owner: c.owner }));
    for (const s of seats) {
      if (!s.profile) continue;
      const own = seats.filter((o) => o.c === s.c || o.owner === s.c).map((o) => r.stats[o.side]);
      const total = (key) => own.map((st) => st[key] || 0).reduce(add, 0);
      const won = r.winner === s.team;
      played(s.profile);
      if (m.mode === 'daily') {
        const d = of(s.profile).daily;
        count(s.profile, 'daily');
        // A fight that began before midnight belongs to the day it started.
        if (d.day !== m.day) { saveLadder(s.profile.id); continue; }
        const foes = vessels.filter((_, i) => teams[i] !== s.team);
        const score = dailyScore({ won, hp: r.hp[s.side], time: r.time, dealt: r.stats[s.side].dealt, foeHp: foes.map((v) => v.maxHp || MAX_HP).reduce(add, 0) });
        m.dailyScore = score;
        if (d.best === null || score > d.best) Object.assign(d, { best: score, won, time: r.time, at: Date.now(), replay: m.replay });
      } else {
        count(s.profile, 'fights');
        if (won) count(s.profile, 'win');
        if (own.length > 1) count(s.profile, 'squad');
        count(s.profile, 'ko', total('kos'));
        count(s.profile, 'damage', Math.round(total('dealt')));
        count(s.profile, 'hits', total('hits'));
        count(s.profile, 'spells', total('spellHits'));
      }
      saveLadder(s.profile.id);
    }
    if (!m.rated) return;
    for (const s of seats) {
      if (!s.ghost) continue;
      const owner = ladder[s.ghost.pid];
      const foe = seats.find((o) => o.profile && o.team !== s.team) || seats.find((o) => o.profile);
      if (!owner || !foe) continue;
      put(owner, {
        kind: 'defense', bot: vessels[s.side].name, ally: foe.team === s.team, mode: m.mode,
        by: profileName(foe.profile), byBot: vessels[foe.side].name, byKey: vessels[foe.side].botId ? hallKey(foe.profile.id, vessels[foe.side].botId) : null,
        score: r.winner < 0 ? 0.5 : r.winner === s.team ? 1 : 0, delta: m.defences?.[s.side] ?? 0, replay: m.replay,
      });
      saveLadder(owner.id);
    }
    // Rivalries grow only from fights with two sides.
    if (teamIds.length !== 2) return;
    const people = seats.flatMap((s) => {
      const pid = s.profile?.id ?? s.ghost?.pid;
      return pid && ladder[pid] ? [{ pid, team: s.team }] : [];
    });
    for (const a of people) {
      const met = new Set(people.filter((b) => b.team !== a.team && b.pid !== a.pid).map((b) => b.pid));
      for (const pid of met) {
        const book = of(ladder[a.pid]).rivals;
        const e = book[pid] ||= { w: 0, l: 0, d: 0 };
        if (r.winner < 0) e.d++; else if (r.winner === a.team) e.w++; else e.l++;
        e.at = Date.now();
        const ids = Object.keys(book);
        if (ids.length > RIVALS) delete book[ids.reduce((old, id) => (book[id].at < book[old].at ? id : old))];
        saveLadder(a.pid);
      }
    }
  }

  function rivalry(p) {
    const rows = Object.entries(of(p).rivals).filter(([pid]) => ladder[pid])
      .map(([pid, e]) => ({ name: profileName(ladder[pid]), wins: e.w, losses: e.l, draws: e.d, met: e.w + e.l + e.d, rating: ladder[pid].rating }))
      .filter((e) => e.met >= 2).sort((a, b) => b.met - a.met || b.losses - a.losses);
    return rows.slice(0, 5).map((e) => ({ ...e, nemesis: e.losses >= 2 && e.losses > e.wins }));
  }

  // ---------------------------------------------------------------- while you were away

  let worker = null;
  const bouts = new Map();

  function runBout(job) {
    return new Promise((resolve) => {
      if (!worker) {
        worker = new Worker(new URL('./bout-worker.js', import.meta.url));
        worker.unref();
        worker.on('message', (m) => { bouts.get(m.id)?.(m); bouts.delete(m.id); });
        const fail = (err) => {
          worker = null;
          if (err) console.warn('Away bouts stopped:', err.message ?? err);
          for (const done of bouts.values()) done({ error: 'stopped' });
          bouts.clear();
        };
        worker.on('error', fail);
        worker.on('exit', () => { if (worker) fail(); });
      }
      const id = newId();
      bouts.set(id, resolve);
      worker.postMessage({ id, ...job });
    });
  }

  // Bots a player saved to the hall keep sparring while they are away. These
  // bouts are unrated: they make a story and a little XP, never a rating.
  async function awayBouts(p, n) {
    const mine = Object.entries(hall).filter(([, e]) => e.pid === p.id).sort((a, b) => b[1].savedAt - a[1].savedAt).slice(0, AWAY_BOUTS);
    if (!mine.length || bouts.size > 12) return;
    const rating = (e) => ladder[e.pid]?.bots?.[e.botId]?.rating ?? 1000;
    for (let i = 0; i < n; i++) {
      const [, me] = mine[i % mine.length];
      const near = Object.entries(hall).filter(([, e]) => e.pid !== p.id && ladder[e.pid])
        .sort((a, b) => Math.abs(rating(a[1]) - rating(me)) - Math.abs(rating(b[1]) - rating(me))).slice(0, 6);
      const [key, foe] = near.length ? near[Math.floor(Math.random() * near.length)] : [null, null];
      const house = foe ? null : rivals[Math.floor(Math.random() * rivals.length)];
      const a = cleanVessel(me.vessel), b = foe ? cleanVessel(foe.vessel) : house;
      if (!a || !b) continue;
      const seat = (v, owner, team) => ({ ...v, owner, team });
      const vessels = [seat(a, profileName(p), 0), seat(b, foe ? profileName(ladder[foe.pid]) : undefined, 1)];
      const at = Date.now();
      const out = await runBout({ vessels, seed: Math.floor(Math.random() * 2 ** 31), arena: ARENAS[Math.floor(Math.random() * ARENAS.length)].id, about: { mode: 'away', at, vessels: vessels.map(shownVessel) } });
      if (out.error || !out.result) { console.warn('An away bout failed:', out.error); return; }
      const replay = replayId(at);
      await replays.save(replay, Buffer.from(out.replay));
      const { winner } = out.result;
      put(p, { kind: 'away', bot: a.name, by: foe ? profileName(ladder[foe.pid]) : null, byBot: b.name, byKey: key, score: winner < 0 ? 0.5 : winner === 0 ? 1 : 0, replay });
      if (winner === 0) award(p, AWAY_WIN_XP, `${a.name} beat ${b.name} while you were away.`);
      saveLadder(p.id);
    }
  }

  const itemView = (i) => ({ ...i, byKey: undefined, revenge: i.score === 0 && !i.avenged && !i.ally && !!hall[i.byKey], spar: !!hall[i.byKey] });

  function sendAway(c) {
    if (!c.ws.open || !c.profile) return;
    const j = of(c.profile);
    const items = j.inbox.filter((i) => i.at > (j.seen || 0));
    if (items.length) send(c, { t: 'away', items: items.map(itemView) });
  }

  function hello(c) {
    c.keeper = true;
    const p = c.profile, j = of(p), now = Date.now();
    const away = j.left ? (now - j.left) / 3600_000 : 0;
    j.left = now;
    saveLadder(p.id);
    for (const a of j.awards) send(c, { t: 'award', ...a });
    sendToday(c);
    const n = AWAY_HOURS > 0 ? Math.min(AWAY_BOUTS, Math.floor(away / AWAY_HOURS)) : 0;
    if (!n) { sendAway(c); return; }
    awayBouts(p, n).catch((err) => console.warn('Away bouts failed:', err.message)).finally(() => { sendAway(c); sendToday(c); });
  }

  function left(c) {
    if (!c.keeper || !c.profile || clientOf(c.profile)) return;
    of(c.profile).left = Date.now();
    saveLadder(c.profile.id);
  }

  const item = (p, id) => of(p).inbox.find((i) => i.id === id);

  // The bot to take revenge on, once for each defeat.
  function takeRevenge(p, id) {
    const i = item(p, id);
    if (!i || i.score !== 0 || i.avenged || i.ally || !hall[i.byKey]) return null;
    i.avenged = true;
    saveLadder(p.id);
    return i.byKey;
  }

  function sparringFoe(p, id) {
    const e = hall[item(p, id)?.byKey];
    return e ? e.vessel : null;
  }

  // ---------------------------------------------------------------- friend links

  // A link anyone can open, without an account, to fight a copy of this vessel.
  async function makeLink(c) {
    const { vessel: v, profile: p } = c;
    if (!v?.botId) return;
    const j = of(p);
    const links = j.links ||= {};
    const code = links[v.botId] || newId();
    try { await store.saveExtra('link', code, JSON.stringify({ pid: p.id, botId: v.botId, vessel: hallVessel(v) })); }
    catch (err) {
      console.warn('Could not save a friend link:', err.code ?? err.message);
      send(c, { t: 'error', text: 'Friend links are not working right now. Try again later.' });
      return;
    }
    links[v.botId] = code;
    saveLadder(p.id);
    send(c, { t: 'link', code, name: v.name });
  }

  async function serveLink(req, res, code) {
    if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end();
    const saved = LINK.test(code) ? await store.readExtra('link', code) : null;
    const link = saved && JSON.parse(saved);
    const p = link && ladder[link.pid];
    if (!p) return res.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
    const j = of(p);
    // One line in the owner's report, however many friends turn up.
    const seen = j.inbox.find((i) => i.kind === 'link' && i.code === code && i.at > (j.seen || 0));
    if (seen) seen.n += 1;
    else put(p, { kind: 'link', code, bot: link.vessel.name, n: 1 });
    saveLadder(p.id);
    const bot = p.bots?.[link.botId];
    const vessel = { ...link.vessel, look: { ...link.vessel.look, scars: bot?.scars || 0 } };
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify({ vessel, owner: profileName(p), title: titleOf(bot, j.crowns), wins: bot?.wins || 0, losses: bot?.losses || 0 }));
  }

  // ---------------------------------------------------------------- seasons

  // Closes a finished season for everyone at once: rewards, then a soft reset.
  // Must run in the ladder's write queue so no fight is being saved meanwhile.
  // Profiles change only once the save has worked, so a failed one can be retried.
  async function closeSeason() {
    const now = seasonOf();
    const due = Object.values(ladder).filter((p) => isPlayer(p) && p.season !== now.id);
    if (!due.length) return;
    const results = new Map();
    const standings = new Map();
    for (const p of due) if (seasonById(p.season) && p.seasonFights) standings.set(p.season, [...(standings.get(p.season) || []), p]);
    for (const list of standings.values()) list.sort((a, b) => b.rating - a.rating);
    for (const p of due) {
      const ended = seasonById(p.season), list = standings.get(ended?.id) || [], place = list.indexOf(p) + 1;
      if (!place) continue;
      const enough = p.seasonFights >= SEASON_FIGHTS, crown = place <= 3 && enough;
      results.set(p, {
        ended, crown, dye: enough && !p.journal?.dyes?.includes(ended.dye),
        item: { id: newId(), at: Date.now(), kind: 'season', season: ended.name, place, of: list.length, rating: p.rating, crown },
        award: { id: newId(), xp: 300 + (crown ? 300 : 0), text: `You finished ${ended.name} in place ${place}.` },
      });
    }
    // Changes the profile it is given: a copy to save first, then the real one.
    const close = (target, p) => {
      const won = results.get(p);
      if (won) {
        const j = of(target);
        if (won.dye) j.dyes.push(won.ended.dye);
        if (won.crown && !j.crowns.includes(won.ended.name)) j.crowns.push(won.ended.name);
        j.inbox = [{ ...won.item, dye: won.dye }, ...j.inbox].slice(0, INBOX);
        j.awards = [...j.awards, won.award].slice(-30);
      }
      if (seasonById(target.season)) {
        target.rating = softReset(target.rating);
        for (const b of Object.values(target.bots || {})) b.rating = softReset(b.rating);
      }
      target.season = now.id;
      target.seasonFights = 0;
      return target;
    };
    await store.saveProfiles(due.map((p) => close(structuredClone(p), p)));
    for (const p of due) close(p, p);
    // Whoever is playing right now sees the new season, their reset rating and their rewards.
    for (const c of clients.values()) {
      if (!c.keeper || !c.profile || !c.ws.open) continue;
      const won = results.get(c.profile);
      if (won) send(c, { t: 'award', ...won.award });
      sendStanding(c);
      sendToday(c);
      if (won) sendAway(c);
    }
  }

  let rolling = null;
  function rollSeasons() {
    rolling ||= writeLadder(closeSeason)
      .catch((err) => console.warn('Could not start the new season yet:', err.code ?? err.name))
      .finally(() => { rolling = null; });
    return rolling;
  }

  // ---------------------------------------------------------------- the Today page

  function todayView(p) {
    const j = of(p), d = daily(), season = seasonOf();
    const board = dailyBoard();
    const row = (o, i) => ({ rank: i + 1, name: profileName(o), look: o.look, best: o.journal.daily.best, won: !!o.journal.daily.won, me: o === p, replay: o.journal.daily.replay });
    const place = board.indexOf(p);
    return {
      t: 'today', day: d.day, ends: nextDay(d.day),
      daily: {
        number: d.number, twist: { name: d.twist.name, line: d.twist.line }, arena: d.arena, tries: j.daily.tries, max: DAILY_TRIES, best: j.daily.best, won: !!j.daily.won,
        rank: place + 1 || null, players: board.length, top: board.slice(0, 10).map(row),
        foes: d.foes.map((name) => { const r = rivals.find((x) => x.name === name); return { name, look: r.look, loadout: { ...r.loadout, ...d.twist.loadout } }; }),
      },
      quests: questsFor(d.day, p.id).map((id) => ({ text: QUESTS[id].text, goal: QUESTS[id].goal, xp: QUESTS[id].xp, n: j.quests.counts[id] || 0, done: j.quests.done.includes(id) })),
      allXp: ALL_QUESTS_XP,
      flame: { n: flameOn(j.flame, d.day), best: j.flame?.best || 0, fed: j.flame?.last === d.day },
      season: { ...season, fights: (p.season === season.id && p.seasonFights) || 0, need: SEASON_FIGHTS },
      dyes: j.dyes, rivals: rivalry(p), recent: j.inbox.slice(0, 8).map(itemView),
    };
  }

  function sendToday(c) { if (c.profile && c.ws.open) send(c, todayView(c.profile)); }

  function onMessage(c, msg) {
    const p = c.profile;
    if (!p) return false;
    switch (msg.t) {
      case 'today': sendToday(c); return true;
      case 'soloRoom': soloRoom(p, msg.room); return true;
      case 'awaySeen': of(p).seen = Date.now(); saveLadder(p.id); return true;
      case 'awardGot': {
        const j = of(p);
        j.awards = j.awards.filter((a) => a.id !== msg.id);
        saveLadder(p.id);
        return true;
      }
      case 'spar': {
        const vessel = sparringFoe(p, msg.item);
        send(c, vessel ? { t: 'spar', vessel } : { t: 'error', text: 'That bot is no longer in the hall.' });
        return true;
      }
      case 'link': void makeLink(c); return true;
      case 'wear': {
        const bot = p.bots?.[msg.bot];
        if (bot && titlesOf(bot, of(p).crowns).some((t) => t.id === msg.title)) { bot.wear = msg.title; saveLadder(p.id); }
        return true;
      }
    }
    return false;
  }

  return { of, put, award, runBout, sendAway, count, played, finished, startDaily, delveView, startDelve, finishDelve, hello, left, takeRevenge, onMessage, sendToday, rollSeasons, closeSeason, serveLink, titleFor: (p, bot) => titleOf(bot, p?.journal?.crowns) };
}
