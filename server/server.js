// Skirry server: serves the game, pairs players, and referees online fights.
// Run with `npm start`, then open http://localhost:4173.

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accountId, handleAccount, isOwner, onlineAccount } from './accounts.js';
import { fileProgressStore, handleProgress, openLevel40Grant, resetFileProgress } from './progress.js';
import { defaultUsername } from './usernames.js';
import { createAssets } from './assets.js';
import { handleUpgrade } from './ws.js';
import { createDelve } from './delve.js';
import { createQuest } from './quest.js';
import { createJournal } from './journal.js';
import { createFriends } from './friends.js';
import { createCounts } from './counts.js';
import { createTourney } from './tourney.js';
import { createReplays, replayId, shownVessel, Tape } from './replays.js';
import { openStore } from './db.js';
import { openSupabaseStore, supabasePool } from './postgres.js';
import { Match } from '../public/js/sim/match.js';
import { combatPraise } from '../public/js/sim/combat-experience.js';
import { decodeParams, encodeParams } from '../public/js/sim/brain.js';
import { Autopilot, PlanQueue } from '../public/js/sim/planner.js';
import { applyTwist, dayKey, noteFeats, seasonOf, titlesOf } from '../public/js/sim/today.js';
import { WEAPONS, SPELLS, CLOAKS, LOOK, DEFAULT_LOOK, CARD_SIGILS, MAX_CARDS, FFA_MIN, FFA_MAX, ARENAS, cardTarget, cleanRules, cleanText } from '../public/js/sim/constants.js';

const ROOT = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '0.0.0.0';

const serveAsset = createAssets(ROOT);

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    if (await handleAccount(req, res, url, accountUsername, (id) => typeof ladder[id]?.username === 'string')) return;
    if (url.pathname === '/api/account/username') return await updateUsername(req, res);
    if (url.pathname === '/api/account/progress') return await handleProgress(req, res, progressStore, level40Grant, friends.noteProgress);
    if (url.pathname === '/api/friends' || url.pathname.startsWith('/api/friends/')) return await friends.serve(req, res, url.pathname.slice(13));
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, online: clients.size, matches: matches.size, waiting: waitingCounts() }));
      return;
    }
    if (url.pathname === '/api/counts') return await counts.serve(req, res);
    if (url.pathname === '/stats') url.pathname = '/stats.html';
    if (url.pathname.startsWith('/api/replay/')) return await replays.serve(req, res, url.pathname.slice(12));
    if (url.pathname.startsWith('/api/duel/')) return await journal.serveLink(req, res, url.pathname.slice(10));
    await serveAsset(req, res, url.pathname);
  } catch (err) {
    res.writeHead(500).end('Server error');
    console.error(err);
  }
});

// ---------------------------------------------------------------- ladder

function dataDirectory() {
  const configured = process.env.SKIRRY_DATA || process.env.RELAY_DATA;
  return configured ? resolve(configured) : fileURLToPath(new URL('./data', import.meta.url));
}

const START_RATING = 1000;
// Render's free disk is wiped whenever the service sleeps, restarts or redeploys.
if (process.env.RENDER && !process.env.SKIRRY_DATABASE_URL) {
  throw new Error('Set SKIRRY_DATABASE_URL on Render. Saves on its local disk would be lost.');
}
const database = process.env.SKIRRY_DATABASE_URL ? supabasePool() : null;
const dataDir = database ? null : dataDirectory();
const store = database ? await openSupabaseStore(database) : openStore(dataDir);
const ladder = database ? store.profiles : store.loadProfiles();
const hall = database ? store.hall : store.loadHall();
function questJournalId(key) {
  const id = `quest-${createHash('sha256').update(key).digest('base64url')}`;
  const resetId = id + '-level-200-reset';
  return Object.hasOwn(ladder, resetId) ? resetId : id;
}
if (!database) resetFileProgress(dataDir, (account) => {
  const id = questJournalId(account);
  const { questCamps, questStones, questPassages, questRun, ...profile } = ladder[id] ?? { id };
  store.saveProfiles([profile]);
  ladder[id] = profile;
});
const level40Grant = database ? store.level40Grant : openLevel40Grant(dataDir, Object.keys(ladder));
const progressStore = database ? store : fileProgressStore(dataDir);
const dirtyProfiles = new Set();
let pendingWrites = Promise.resolve();
let ladderTimer = 0;
let shuttingDown = false;

function writeLadder(work) {
  const write = pendingWrites.then(work);
  pendingWrites = write.catch(() => {});
  return write;
}

async function flushLadder() {
  clearTimeout(ladderTimer);
  ladderTimer = 0;
  await writeLadder(async () => {
    const ids = [...dirtyProfiles];
    dirtyProfiles.clear();
    if (!ids.length) return;
    try {
      await store.saveProfiles(ids.map((id) => ladder[id]));
    } catch (err) {
      for (const id of ids) dirtyProfiles.add(id);
      console.warn('Could not save the ladder:', err.code ?? err.name);
      if (!shuttingDown && !ladderTimer) ladderTimer = setTimeout(flushLadder, 1000);
    }
  });
}

function saveLadder(id) {
  dirtyProfiles.add(id);
  if (ladderTimer) return;
  ladderTimer = setTimeout(flushLadder, 1000);
}

const token = (n) => randomBytes(n).toString('hex');
function profileFor(id, key) {
  const p = typeof id === 'string' && /^[a-f0-9]{16}$/.test(id) ? ladder[id] : null;
  if (p && p.key === key) return p;
  return createProfile(token(8), token(16));
}

function createProfile(id, key) {
  const fresh = { id, key, name: 'Vessel', look: null, rating: START_RATING, best: START_RATING, wins: 0, losses: 0, draws: 0, kos: 0, dealt: 0, taken: 0, fights: 0, streak: 0, history: [], joined: Date.now(), season: seasonOf().id };
  ladder[fresh.id] = fresh;
  saveLadder(fresh.id);
  return fresh;
}

function accountUsername(id) {
  return ladder[id]?.username ?? defaultUsername(id);
}

function profileName(p) {
  return p.id.startsWith('google-') ? accountUsername(p.id) : p.name;
}

// Names that look alike count as the same name, so nobody can pass for someone
// else on the ladder: capitals, spaces, hyphens and underscores are ignored.
const nameKey = (name) => name.normalize('NFKC').toLowerCase().replace(/[\s_-]|\p{Default_Ignorable_Code_Point}/gu, '');

function usernameTaken(username, id) {
  const key = nameKey(username);
  return Object.keys(ladder).some((other) => other !== id && other.startsWith('google-') && nameKey(accountUsername(other)) === key);
}

async function updateUsername(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'PUT') return res.writeHead(405, { Allow: 'PUT' }).end();
  const id = accountId(req);
  if (!id) return res.writeHead(401).end();
  if (!onlineAccount(req)) return res.writeHead(403).end();
  if (req.headers['x-skirry-account'] !== id) return res.writeHead(412).end();
  if (req.headers['content-type'] !== 'application/json') return res.writeHead(415).end();

  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 1024) {
      req.resume();
      return res.writeHead(413).end();
    }
    chunks.push(chunk);
  }
  let username;
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (typeof body?.username === 'string') username = body.username.normalize('NFC').trim();
  } catch {
    return res.writeHead(400).end();
  }
  if (!username || username.length > 18 || !/^[\p{L}\p{M}\p{N}_ -]+$/u.test(username) || !/[\p{L}\p{N}]/u.test(username)) {
    return res.writeHead(400).end();
  }

  const p = ladder[id] ?? createProfile(id);
  // Writes run one at a time, so two players cannot claim a name at once. An
  // account that already shared its name before this check can keep it.
  let taken = false;
  try {
    await writeLadder(async () => {
      taken = username !== p.username && usernameTaken(username, id);
      if (taken) return;
      await store.saveUsername(p, username);
      p.username = username;
    });
  } catch (err) {
    console.error('Could not save a username:', err.message);
    return res.writeHead(503).end();
  }
  if (taken) return res.writeHead(409).end();
  quest.renameAccount(id, username);
  for (const c of clients.values()) {
    if (c.account !== id || !c.vessel) continue;
    c.vessel = { ...c.vessel, owner: username };
    if (c.party) partyState(c.party);
    const room = rooms.get(c.room);
    if (room) roomState(room);
    delve.refresh(c);
  }
  return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ username }));
}

function rankOf(p) {
  if (!p.fights) return null;
  return 1 + Object.values(ladder).filter((o) => o.fights && o.rating > p.rating).length;
}

function publicProfile(p) {
  const { key, met, username, challenged, journal: kept, ...rest } = p;
  return { ...rest, name: profileName(p), rank: rankOf(p), players: Object.values(ladder).filter((o) => o.fights).length };
}

function ladderTop(n = 25) {
  return Object.values(ladder).filter((p) => p.fights).sort((a, b) => b.rating - a.rating).slice(0, n)
    .map((p, i) => ({ rank: i + 1, id: p.id, name: profileName(p), look: p.look, rating: p.rating, wins: p.wins, losses: p.losses, draws: p.draws, fights: p.fights }));
}

function sendStanding(c) {
  send(c, { t: 'ladder', top: ladderTop(), bots: botLadder(), me: c.profile ? publicProfile(c.profile) : null });
}

// ---------------------------------------------------------------- bots: ratings and the hall

// Each vessel slot (a "bot") keeps its own rating inside its owner's profile:
// profile.bots[botId] = { name, look, loadout, rating, best, fights, wins, losses, draws }.
// After HALL_AFTER rated fights a bot is saved to the hall, where other players
// may duel it once a day each. The hall picks the foe at random; players do not
// choose, except to take revenge once on a bot that beat theirs.
// Its rating, and its owner's, rides on those duels.
const HALL_AFTER = 2;
const DEFENSE_SHARE = 0.5; // an owner's own rating moves half as much while their bot defends

const botRecord = (profile, botId) => (botId && profile?.bots?.[botId]) || null;
const freshBot = (v) => ({ name: v.name, look: v.look, loadout: v.loadout, rating: START_RATING, best: START_RATING, fights: 0, wins: 0, losses: 0, draws: 0 });
const hallKey = (pid, botId) => `${pid}.${botId}`;
// profile.challenged[key] is the day this player last dueled a hall bot.
const dueled = (profile, key) => profile?.challenged?.[key] === dayKey();

// What the hall keeps of a vessel: enough to field it again.
const hallVessel = (v) => ({ name: v.name, look: v.look, loadout: v.loadout, cards: v.cards, rules: v.rules, rounds: v.rounds, params: v.paramsB64 });

function hallEntryView(key, e, viewer) {
  const owner = ladder[e.pid];
  const b = botRecord(owner, e.botId);
  if (!owner || !b) return null;
  return {
    key, name: b.name, owner: profileName(owner), look: b.look, loadout: b.loadout, rounds: e.vessel.rounds,
    rating: b.rating, wins: b.wins, losses: b.losses, draws: b.draws, fights: b.fights, title: journal.titleFor(owner, b), scars: b.scars || 0,
    mine: viewer?.id === e.pid, ready: !dueled(viewer, key),
  };
}

function hallList(viewer) {
  const all = Object.entries(hall).map(([k, e]) => hallEntryView(k, e, viewer)).filter(Boolean);
  const others = all.filter((e) => !e.mine).sort((a, b) => b.rating - a.rating).slice(0, 40);
  // Your bots, saved or still on their way to the hall.
  const mine = Object.entries(viewer?.bots || {}).map(([botId, b]) => ({
    botId, name: b.name, look: b.look, loadout: b.loadout, rating: b.rating, wins: b.wins, losses: b.losses, draws: b.draws, fights: b.fights,
    title: journal.titleFor(viewer, b), titles: titlesOf(b, viewer.journal?.crowns).map(({ id, name }) => ({ id, name })), scars: b.scars || 0,
    saved: !!hall[hallKey(viewer.id, botId)], toGo: Math.max(0, HALL_AFTER - b.fights),
  })).sort((a, b) => b.rating - a.rating);
  const left = all.filter((e) => !e.mine && e.ready).length;
  return { t: 'hall', others, mine, after: HALL_AFTER, left };
}

function botLadder(n = 25) {
  const rows = [];
  for (const p of Object.values(ladder)) {
    for (const [botId, b] of Object.entries(p.bots || {})) {
      if (b.fights) rows.push({ id: hallKey(p.id, botId), name: b.name, owner: profileName(p), look: b.look, rating: b.rating, wins: b.wins, losses: b.losses, fights: b.fights, saved: !!hall[hallKey(p.id, botId)] });
    }
  }
  return rows.sort((a, b) => b.rating - a.rating).slice(0, n).map((r, i) => ({ ...r, rank: i + 1 }));
}

// A saved bot takes a seat of its own, calling its cards like a house rival.
function ghostSeat(key) {
  const e = hall[key], owner = e && ladder[e.pid];
  const v = e && cleanVessel({ ...e.vessel, id: e.botId });
  if (!v || !owner) return null;
  v.study = null;
  v.owner = profileName(owner);
  return { id: nextId++, ws: { open: false, send() {} }, vessel: v, profile: null, bot: true, ghost: { key, pid: e.pid, botId: e.botId }, autopilot: new Autopilot(), match: null, side: 0, team: 0, party: null, lastMatch: null };
}

// ---------------------------------------------------------------- players

const clients = new Map(); // id -> client
const queue = []; // entries: { unit: [clients], mode: 'duel' | 'team' | 'ffa' | 'squad', since }
// Squad fights: each player drafts this many of their own vessels.
const SQUAD_SIZES = { squad: 3, squad4: 4, squad5: 5 };
const isSquad = (mode) => !!SQUAD_SIZES[mode];
const rooms = new Map(); // invite code -> { code, mode: 'duel' | 'ffa', members: [clients] }
const parties = new Map(); // party code -> { code, members: [clients] }
const matches = new Set();
let nextId = 1;

const send = (c, msg) => { if (c.ws.open) c.ws.send(JSON.stringify(msg)); };

function cleanVessel(v) {
  if (!v || typeof v !== 'object') return null;
  const params = typeof v.params === 'string' ? decodeParams(v.params) : null;
  if (!params) return null;
  const look = { ...DEFAULT_LOOK };
  for (const k of Object.keys(LOOK)) if (LOOK[k].includes(v.look?.[k])) look[k] = v.look[k];
  const l = v.loadout || {};
  const loadout = {
    weapon: WEAPONS[l.weapon] ? l.weapon : 'sword',
    spell: SPELLS[l.spell] ? l.spell : 'blast',
    cloak: CLOAKS[l.cloak] && !CLOAKS[l.cloak].hidden ? l.cloak : 'moth',
  };
  const cards = Array.isArray(v.cards) ? v.cards.slice(0, MAX_CARDS).map((c, i) => ({
    name: cleanText(c?.name, 14, `Card ${i + 1}`),
    sigil: CARD_SIGILS.includes(c?.sigil) ? c.sigil : CARD_SIGILS[i % CARD_SIGILS.length],
    target: cardTarget(c),
    rules: cleanRules(c?.rules),
    practice: c?.practice !== false,
  })) : [];
  return {
    name: cleanText(v.name, 18, 'Vessel'),
    botId: typeof v.id === 'string' && /^[a-f0-9]{16}$/.test(v.id) ? v.id : null,
    look, loadout, cards, params, rules: cleanRules(v.rules),
    praise: combatPraise(v.praise),
    cardPraise: cards.map((_, i) => combatPraise(v.cardPraise?.[i])),
    study: Number.isSafeInteger(v.study) && v.study > 0 ? v.study : null,
    rounds: Math.max(0, Math.min(1e9, Math.floor(Number(v.rounds) || 0))),
    paramsB64: encodeParams(params), // re-encoded so older mind formats reach everyone already grown
  };
}

// The vessel a seat fights with: a squad's lead fights with its first draft pick.
const seatVessel = (c) => c.fightVessel || c.vessel;

function publicVessel(c, team) {
  const v = seatVessel(c), owner = c.owner || c;
  const bot = c.ghost ? botRecord(ladder[c.ghost.pid], c.ghost.botId) : botRecord(owner.profile, v.botId);
  const profile = c.ghost ? ladder[c.ghost.pid] : owner.profile;
  return { name: v.name, title: bot ? journal.titleFor(profile, bot) : null, maxHp: v.maxHp, owner: v.owner ?? owner.vessel?.owner, look: bot?.scars ? { ...v.look, scars: bot.scars } : v.look, loadout: v.loadout, cards: v.cards, rules: v.rules, rounds: v.rounds, params: v.paramsB64, team, rating: owner.profile?.rating ?? START_RATING, botRating: bot?.rating, pid: owner.profile?.id, ghost: !!c.ghost };
}

// A squad's second and third vessels take seats of their own. Like house
// rivals they call cards on autopilot, but their owner can take over, and they
// carry no profile, so a squad is rated once, through its owner.
function makePuppet(owner, vessel) {
  return { id: nextId++, ws: { open: false, send() {} }, vessel, profile: null, puppet: true, owner, autopilot: new Autopilot(), manualUntil: 0, match: null, side: 0, team: 0, party: null, lastMatch: null };
}

// Reads a drafted squad: vessels from the player's own slots, or house rivals by name.
function cleanSquad(list, size) {
  if (!Array.isArray(list) || list.length !== size) return null;
  const squad = [];
  for (const pick of list) {
    const v = typeof pick?.rival === 'string' ? rivals.find((r) => r.name === pick.rival) : cleanVessel(pick);
    if (!v) return null;
    squad.push(pick?.rival ? { ...v, study: null } : v);
  }
  return squad;
}

// ---------------------------------------------------------------- house rivals

// When nobody else is looking, a house rival steps in after a short wait.
// Those fights never count toward the ladder.
const BOT_AFTER = Number(process.env.SKIRRY_BOT_AFTER ?? process.env.RELAY_BOT_AFTER ?? 20) * 1000;
const rivals = (() => {
  try {
    const idx = JSON.parse(readFileSync(join(ROOT, 'rivals', 'index.json'), 'utf8'));
    return idx.map((r) => cleanVessel(JSON.parse(readFileSync(join(ROOT, 'rivals', r.file), 'utf8')))).filter(Boolean);
  } catch (err) {
    console.warn('No house rivals found:', err.message);
    return [];
  }
})();

function makeBot(avoid = []) {
  const pool = rivals.filter((r) => !avoid.includes(r.name));
  const v = (pool.length ? pool : rivals)[Math.floor(Math.random() * (pool.length || rivals.length))];
  return { id: nextId++, ws: { open: false, send() {} }, vessel: v, profile: null, bot: true, autopilot: new Autopilot(), match: null, side: 0, team: 0, party: null, lastMatch: null };
}

// Other players' saved bots to stand in for missing opponents, closest in
// rating first and rarely the same one twice. Null when the hall has too few.
const GHOST_MEETINGS = 3; // a day against the same player's bots before house rivals take over
function standIns(units, count) {
  const now = Date.now();
  const players = units.flat();
  const mine = new Set(profileIds(players));
  const target = unitRating(players);
  const open = Object.entries(hall).flatMap(([key, e]) => {
    const bot = botRecord(ladder[e.pid], e.botId);
    if (!bot || mine.has(e.pid)) return [];
    const met = Math.max(...players.map((c) => (c.profile ? recentMeetings(c.profile, [e.pid], now) : 0)));
    return met >= GHOST_MEETINGS ? [] : [{ key, cost: Math.abs(bot.rating - target) + met * 150 + Math.random() * 60 }];
  }).sort((a, b) => a.cost - b.cost);
  const seats = [];
  for (const { key } of open) {
    if (seats.length === count) break;
    const seat = ghostSeat(key);
    if (seat) seats.push(seat);
  }
  return seats.length === count ? seats : null;
}

const unitOf = (c) => (c.party ? c.party.members : [c]);
const unitRating = (unit) => unit.reduce((a, c) => a + (c.profile?.rating ?? START_RATING), 0) / unit.length;

function leaveQueue(c) {
  for (let i = queue.length - 1; i >= 0; i--) {
    if (queue[i].unit.includes(c)) {
      for (const o of queue[i].unit) if (o !== c) send(o, { t: 'cancelled', why: `${c.vessel?.name || 'Your partner'} stopped looking.` });
      queue.splice(i, 1);
    }
  }
  leaveRoom(c);
}

// ---------------------------------------------------------------- invite rooms

function roomState(r) {
  if (r.mode !== 'ffa') return;
  for (const c of r.members) {
    send(c, {
      t: 'ffaRoom', code: r.code, host: r.members[0] === c, max: FFA_MAX,
      members: r.members.map((m) => ({ name: m.vessel?.name || 'Vessel', owner: m.vessel?.owner, look: m.vessel?.look, loadout: m.vessel?.loadout, you: m === c })),
    });
  }
}

function leaveRoom(c) {
  const r = c.room && rooms.get(c.room);
  c.room = null;
  if (!r) return;
  r.members = r.members.filter((m) => m !== c);
  send(c, { t: r.mode === 'ffa' ? 'ffaRoom' : 'room', code: null });
  if (!r.members.length) { rooms.delete(r.code); return; }
  for (const m of r.members) send(m, { t: 'note', text: `${c.vessel?.name || 'A vessel'} left the circle.` });
  roomState(r);
}

function waitingCounts() {
  const w = { duel: 0, team: 0, ffa: 0, squad: 0, squad4: 0, squad5: 0 };
  for (const e of queue) w[e.mode] += e.unit.length;
  return w;
}

function broadcastOnline() {
  const msg = { t: 'online', count: clients.size, waiting: waitingCounts(), fights: matches.size };
  for (const c of clients.values()) send(c, msg);
}

function makeCode(taken) {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) code += letters[Math.floor(Math.random() * letters.length)];
    if (!taken.has(code)) return code;
  }
}

// ---------------------------------------------------------------- parties

function partyState(p) {
  for (const c of p.members) {
    send(c, {
      t: 'party', code: p.code, leader: p.members[0] === c,
      members: p.members.map((m) => ({ name: m.vessel?.name || 'Vessel', owner: m.vessel?.owner, look: m.vessel?.look, loadout: m.vessel?.loadout, rating: m.profile?.rating ?? START_RATING, you: m === c })),
    });
  }
}

function leaveParty(c) {
  const p = c.party;
  if (!p) return;
  leaveQueue(c);
  p.members = p.members.filter((m) => m !== c);
  c.party = null;
  send(c, { t: 'party', code: null, members: [] });
  if (!p.members.length) parties.delete(p.code);
  else { for (const m of p.members) send(m, { t: 'note', text: `${c.vessel?.name || 'Your partner'} left the party.` }); partyState(p); }
}

// ---------------------------------------------------------------- matchmaking

function enqueue(c, mode, draft) {
  if (!c.vessel || c.match) return;
  if (isSquad(mode)) {
    if (c.party?.members.length > 1) { send(c, { t: 'error', text: 'Squad fights are one player a side. Leave the party to draft a squad.' }); return; }
    const squad = cleanSquad(draft, SQUAD_SIZES[mode]);
    if (!squad) { send(c, { t: 'error', text: `Draft ${SQUAD_SIZES[mode]} vessels before looking for a ${SQUAD_SIZES[mode]}v${SQUAD_SIZES[mode]} squad fight.` }); return; }
    for (const v of squad) v.owner ??= c.vessel.owner;
    c.squad = squad;
    leaveLastMatches(c);
    leaveQueue(c);
    queue.push({ unit: [c], mode, since: Date.now() });
    send(c, { t: 'queued', mode, since: Date.now() });
    tryMatch();
    broadcastOnline();
    return;
  }
  const unit = mode === 'ffa' ? [c] : unitOf(c);
  if (unit.some((m) => blocked(m, 'fight', false))) { send(c, { t: 'error', text: 'Everyone must leave their active run before looking for a fight.' }); return; }
  if (mode !== 'ffa' && c.party && c.party.members[0] !== c) { send(c, { t: 'error', text: 'Only the party leader can start looking.' }); return; }
  if (unit.some((m) => !m.vessel || m.match)) { send(c, { t: 'error', text: 'Your partner is still in a fight. Wait for it to end.' }); return; }
  if (unit.length > 1) mode = 'team';
  if (mode !== 'team' && mode !== 'ffa') mode = 'duel';
  leaveLastMatches(...unit);
  for (const m of unit) leaveQueue(m);
  queue.push({ unit, mode, since: Date.now() });
  for (const m of unit) send(m, { t: 'queued', mode, since: Date.now() });
  tryMatch();
  broadcastOnline();
}

// Pairs the longest-waiting entry with the closest rating it can find. The
// allowed rating gap widens the longer someone waits.
// Two units may not fight if they share a profile (the same player in two tabs).
const profileIds = (unit) => unit.map((c) => c.profile?.id).filter(Boolean);
const clash = (a, b) => { const ids = new Set(profileIds(a)); return profileIds(b).some((id) => ids.has(id)); };

function tryMatch() {
  for (let i = queue.length - 1; i >= 0; i--) {
    const { unit } = queue[i];
    if (!unit.some((c) => blocked(c, 'fight', false))) continue;
    queue.splice(i, 1);
    for (const c of unit) send(c, { t: 'cancelled' });
  }
  const now = Date.now();
  const allow = (e) => {
    const waited = now - e.since;
    // A squad can face any waiting player before the house-rival fallback runs.
    if (isSquad(e.mode) && waited >= BOT_AFTER) return Infinity;
    return 100 + waited / 1000 * 12;
  };
  // Duels and squad fights are both one player a side.
  for (const mode of ['duel', ...Object.keys(SQUAD_SIZES)]) {
    const duels = queue.filter((e) => e.mode === mode && e.unit.every((c) => c.ws.open));
    while (duels.length >= 2) {
      const a = duels.shift();
      let best = -1, gap = Infinity;
      duels.forEach((b, i) => {
        if (clash(a.unit, b.unit)) return;
        const g = Math.abs(unitRating(a.unit) - unitRating(b.unit));
        if (g <= Math.max(allow(a), allow(b)) && g < gap) { gap = g; best = i; }
      });
      if (best < 0) continue;
      const [b] = duels.splice(best, 1);
      startMatch([a.unit, b.unit], mode, [a, b]);
    }
  }
  // Give each queued player their own team. A second tab on the same profile
  // stays in the queue until it can face a different set of players.
  const circles = queue.filter((e) => e.mode === 'ffa' && e.unit[0].ws.open);
  while (circles.length >= FFA_MIN) {
    const group = [], players = [];
    for (const entry of circles) {
      if (clash(players, entry.unit)) continue;
      group.push(entry);
      players.push(...entry.unit);
      if (group.length === FFA_MIN) break;
    }
    if (group.length < FFA_MIN) break;
    for (const entry of group) circles.splice(circles.indexOf(entry), 1);
    startMatch(group.map((e) => e.unit), 'ffa', group);
  }
  // Team fights: parties are teams; lone players are paired into teams.
  const teams = queue.filter((e) => e.mode === 'team' && e.unit.every((c) => c.ws.open));
  const units = teams.filter((e) => e.unit.length === 2).map((e) => ({ members: e.unit, entries: [e] }));
  const solos = teams.filter((e) => e.unit.length === 1);
  while (solos.length >= 2) {
    const a = solos.shift();
    const i = solos.findIndex((b) => !clash(a.unit, b.unit));
    if (i < 0) continue;
    const [b] = solos.splice(i, 1);
    units.push({ members: [...a.unit, ...b.unit], entries: [a, b] });
  }
  while (units.length >= 2) {
    const a = units.shift();
    const i = units.findIndex((b) => !clash(a.members, b.members));
    if (i < 0) continue;
    const [b] = units.splice(i, 1);
    startMatch([a.members, b.members], 'team', [...a.entries, ...b.entries]);
  }
  // Anyone left waiting too long faces other players' saved bots, for a rating,
  // or house rivals when the hall cannot fill the fight.
  const late = (e) => now - e.since >= BOT_AFTER && e.unit.every((c) => c.ws.open);
  const waiting = queue.filter((e) => e.mode === 'ffa' && late(e));
  while (waiting.length) {
    const first = waiting.shift();
    const group = [first, ...waiting.filter((e) => !clash(first.unit, e.unit))].slice(0, FFA_MIN - 1);
    const bots = standIns(group.map((e) => e.unit), FFA_MIN - group.length);
    for (const e of group.slice(1)) waiting.splice(waiting.indexOf(e), 1);
    if (bots) startMatch([...group.map((e) => e.unit), ...bots.map((b) => [b])], 'ffa', group);
  }
  for (const e of [...queue]) {
    if (e.mode === 'ffa' || !late(e)) continue;
    const size = SQUAD_SIZES[e.mode] || 1;
    const partner = e.mode === 'team' && e.unit.length === 1 ? 1 : 0;
    const ghosts = standIns([e.unit], partner + (e.mode === 'team' ? 2 : size));
    if (ghosts) {
      startMatch([[...e.unit, ...ghosts.splice(0, partner)], ghosts], e.mode, [e]);
      continue;
    }
    if (!rivals.length) continue;
    const names = e.unit.map((c) => c.vessel.name);
    const bot = () => { const b = makeBot(names); names.push(b.vessel.name); return b; };
    if (e.mode === 'duel') startMatch([e.unit, [bot()]], 'duel', [e]);
    else if (isSquad(e.mode)) {
      for (const v of e.unit[0].squad) names.push(v.name);
      startMatch([e.unit, Array.from({ length: SQUAD_SIZES[e.mode] }, bot)], e.mode, [e]);
    } else startMatch([e.unit.length > 1 ? e.unit : [...e.unit, bot()], [bot(), bot()]], 'team', [e]);
  }
}
setInterval(tryMatch, 2000);

function startMatch(sides, mode, entries = [], daily = null) {
  for (const e of entries) { const i = queue.indexOf(e); if (i >= 0) queue.splice(i, 1); }
  const humans = sides.flat().filter((c) => !c.bot);
  if (humans.some((c) => blocked(c, 'fight', false))) {
    for (const c of humans) {
      if (entries.length) send(c, { t: 'cancelled' });
      send(c, { t: 'error', text: 'Everyone must leave their active run before starting a fight.' });
    }
    return;
  }
  const players = [];
  sides.forEach((unit, team) => unit.forEach((c) => {
    leaveQueue(c); c.lastMatch = null; c.team = team; players.push(c);
    // In a squad fight each player brings three vessels: the lead seat plus two puppets.
    c.fightVessel = isSquad(mode) && c.squad ? c.squad[0] : null;
    if (daily) c.fightVessel = { ...applyTwist(c.vessel, daily.twist, c.bot), study: null };
    else if (c.fightVessel) for (const v of c.squad.slice(1)) { const p = makePuppet(c, v); p.team = team; players.push(p); }
  }));
  const seed = daily?.seed ?? Math.floor(Math.random() * 2 ** 31);
  const vessels = players.map((c) => ({ ...seatVessel(c), team: c.team }));
  const learn = vessels.flatMap((v, i) => v.study !== null && !players[i].bot ? [i] : []);
  // Every queued fight takes place in a random clearing, each with its own shape and traps.
  const arena = daily?.arena ?? ARENAS[Math.floor(Math.random() * ARENAS.length)].id;
  const match = new Match({ vessels, seed, learn, arena });
  // A saved player bot (a challenge) is rated; house rivals are not.
  const vsBots = players.some((c) => c.bot && !c.ghost);
  const m = { match, players, profiles: players.map((c) => c.profile), mode, vsBots, arena, seed, rated: mode !== 'friendly' && !vsBots, last: performance.now(), sendAcc: 0, events: [], doneAt: 0, rematch: players.map(() => false), id: nextId++, activity: randomUUID() };
  if (m.rated || daily) Object.assign(m, { tape: new Tape(), replay: replayId(), day: daily?.day });
  matches.add(m);
  m.vessels = players.map((c) => publicVessel(c, c.team));
  players.forEach((c, side) => { c.match = m; c.side = side; });
  const snap = match.snapshot();
  players.forEach((c) => {
    if (c.account) fightResults.delete(c.account);
    send(c, matchStart(m, c, snap));
  });
  console.log(`[match ${m.id}] ${mode}: ${sides.map((u) => u.map((c) => c.squad && isSquad(mode) ? c.squad.map((v) => v.name).join(' + ') : c.vessel.name).join(' + ')).join(' vs ')}`);
  broadcastOnline();
}

// The seats a player controls: its own, plus its squad's puppets.
const ownSides = (m, c) => m.players.flatMap((o, i) => (o === c || o.owner === c ? [i] : []));

const fightResults = new Map();

function leaveFight(c) {
  const m = c.match;
  if (!m) { leaveLastMatches(c); return; }
  c.match = null;
  c.lastMatch = null;
  if (m.rated) (m.leavers ||= []).push({ c, side: c.side, team: c.team });
  for (const o of m.players) if (o !== c && o.match === m) send(o, { t: 'opponentLeft', name: c.vessel.name, ally: o.team === c.team });
}

function dismissFight(c, activity) {
  if (!activity || !c.account) return;
  if (fightResults.get(c.account)?.end.activity === activity) fightResults.delete(c.account);
  for (const m of matches) {
    if (m.activity !== activity) continue;
    const seat = m.players.find((p) => p.account === c.account && p.match === m);
    if (seat) leaveFight(seat);
    return;
  }
}

function matchStart(m, c, snap, resumed = false) {
  const own = ownSides(m, c);
  const studies = own.map((s) => m.match.vessels[s].study);
  return { t: 'start', activity: m.activity, resumed, side: c.side, own, studies, study: studies[0], team: c.team, mode: m.mode, rated: m.rated, vsBots: m.vsBots, seed: m.seed, arena: m.arena, vessels: m.vessels, snap };
}

// Leave short disconnects unannounced. A signed-in player's seat lasts the whole fight.
const REJOIN_GRACE_MS = Number(process.env.SKIRRY_REJOIN_GRACE ?? 20) * 1000;
const holdingSeat = (c, now) => !c.ws.open && c.leftAt && now - c.leftAt < REJOIN_GRACE_MS;

function resumeMatch(c, activity) {
  if (!c.account || c.match) return false;
  for (const m of matches) {
    const side = m.players.findIndex((o) => o.match === m && o.account === c.account && (!o.ws.open || m.activity === activity));
    if (side < 0) continue;
    const old = m.players[side];
    leaveQueue(c);
    leaveParty(c);
    m.players[side] = c;
    for (const o of m.players) if (o.owner === old) o.owner = c;
    Object.assign(c, { match: m, side, team: old.team, fightVessel: old.fightVessel, squad: old.squad, lastMatch: null });
    old.match = null;
    if (old.leftNotified) for (const o of m.players) if (o !== c && o.match === m) send(o, { t: 'note', text: `${seatVessel(c).name} is back.` });
    send(c, matchStart(m, c, m.match.snapshot(), true));
    console.log(`[match ${m.id}] ${seatVessel(c).name} rejoined`);
    broadcastOnline();
    return true;
  }
  const completed = fightResults.get(c.account);
  if (completed) {
    send(c, completed.start);
    send(c, completed.end);
    // Reattach to the rematch only if the old connection has gone away.
    const m = completed.match.deref();
    const old = m?.players[completed.start.side];
    if (old && !old.ws.open) {
      m.players[old.side] = c;
      Object.assign(c, { side: old.side, team: old.team, lastMatch: m });
    }
    if (!c.lastMatch || stillHere(m).length < (m.mode === 'ffa' ? FFA_MIN : 2)) send(c, { t: 'opponentGone' });
    return true;
  }
  return false;
}

// Elo on team averages: beating a stronger team moves you further.
// Beating the same player again and again is worth less each time: rating
// changes shrink with every rated fight against them in the last day.
const REPEAT_WINDOW = 24 * 3600 * 1000;
const repeatFactor = (n) => Math.max(0.1, 0.6 ** n);
// Ranked is meant to measure skill: a loss now costs most of what a win earns.
const LOSS_SHARE = 0.8;
const RANK_SCALE = 3;
const kFor = (fights) => (fights < 10 ? 40 : 24) * RANK_SCALE;

function recentMeetings(p, oppIds, now) {
  const met = p.met || {};
  let n = 0;
  for (const id of oppIds) n = Math.max(n, (met[id] || []).filter((t) => now - t < REPEAT_WINDOW).length);
  return n;
}

function noteMeetings(p, oppIds, now) {
  const met = p.met = p.met || {};
  for (const id of oppIds) met[id] = [...(met[id] || []).filter((t) => now - t < REPEAT_WINDOW), now];
  for (const id of Object.keys(met)) if (!met[id].some((t) => now - t < REPEAT_WINDOW)) delete met[id];
}

// Normalized Elo expectations across any number of teams. For two teams this
// is the usual duel expectation.
function expectations(ratings) {
  const highest = Math.max(...ratings);
  const strengths = ratings.map((rating) => 10 ** ((rating - highest) / 400));
  const total = strengths.reduce((a, b) => a + b, 0);
  return strengths.map((strength) => strength / total);
}

const eloDelta = (k, outcome, expected, factor = 1) => {
  const raw = k * (outcome - expected) * factor;
  return Math.round(raw < 0 ? raw * LOSS_SHARE : raw);
};

function tally(rec, score) {
  rec.fights += 1;
  if (score === 1) rec.wins++; else if (score === 0) rec.losses++; else rec.draws++;
}

function settle(m, tickTime) {
  if (m.settled) return true;
  const r = m.match.result;
  if (!r || !m.rated) {
    m.settled = true;
    return true;
  }
  if (shuttingDown || m.saving || tickTime < (m.saveRetryAt ?? 0)) return false;
  m.saving = true;
  // A fight that ends after the month turns belongs to the new season.
  writeLadder(async () => { await journal.closeSeason(); await saveMatchResult(m, r); }).catch((err) => {
    console.error(`Could not save ranked match ${m.id}:`, err.code ?? err.name);
    m.saveRetryAt = performance.now() + 1000;
  }).finally(() => { m.saving = false; });
  return false;
}

async function saveMatchResult(m, r) {
  const { teamIds, teams, vessels } = m.match;
  // A seat's owner: itself, or the player a squad puppet belongs to.
  const ownerOf = (side) => m.players[side].owner || m.players[side];
  const ghostOwner = (side) => m.players[side].ghost && ladder[m.players[side].ghost.pid];
  // Bot ratings, seat by seat: your own vessels, a saved bot, or a fresh rating for house rivals.
  const seatBot = (side) => {
    const g = m.players[side].ghost;
    if (g) return botRecord(ladder[g.pid], g.botId);
    return m.players[side].bot ? null : botRecord(ownerOf(side).profile, vessels[side].botId);
  };
  const ratings = teamIds.map((team) => {
    // Puppet seats carry no profile: their owner already speaks for them.
    // A saved bot stands in with its own rating.
    const members = m.profiles.flatMap((p, side) => {
      if (teams[side] !== team || (!p && m.players[side].puppet)) return [];
      return [p?.rating ?? seatBot(side)?.rating ?? START_RATING];
    });
    return members.reduce((sum, x) => sum + x, 0) / Math.max(1, members.length);
  });
  const botRatings = teamIds.map((team) => {
    const sides = teams.flatMap((t, side) => (t === team ? [side] : []));
    return sides.reduce((sum, side) => sum + (seatBot(side)?.rating ?? START_RATING), 0) / Math.max(1, sides.length);
  });
  const expected = expectations(ratings);
  const botExpected = expectations(botRatings);
  const now = Date.now();
  const defences = {};
  const outcomeOf = (team) => (r.winner < 0 ? 1 / ratings.length : r.winner === team ? 1 : 0);
  const scoreOf = (team) => (r.winner < 0 ? 0.5 : r.winner === team ? 1 : 0);
  // Work on copies so a failed save can be retried without applying Elo twice.
  const copies = new Map();
  const copyOf = (profile) => {
    if (!copies.has(profile)) copies.set(profile, { ...profile, met: { ...profile.met }, bots: { ...profile.bots }, history: [...(profile.history || [])] });
    return copies.get(profile);
  };
  const results = m.profiles.flatMap((profile, side) => {
    if (!profile) return [];
    const team = teams[side];
    const p = copyOf(profile);
    // Saved bots count as meetings with their owner, so one weak bot cannot be farmed.
    const opponents = m.players.flatMap((o, i) => (teams[i] === team ? [] : [m.profiles[i]?.id ?? o.ghost?.pid ?? []].flat()));
    const repeat = recentMeetings(p, opponents, now);
    // A squad's stats are the sum of all of its vessels.
    const st = ownSides(m, m.players[side]).map((s) => r.stats[s]).reduce((a, b) => ({ kos: (a.kos || 0) + (b.kos || 0), dealt: a.dealt + b.dealt, taken: a.taken + b.taken }));
    const score = scoreOf(team);
    // Ranked swings are tripled: 120 while a player is new, then 72.
    const delta = eloDelta(kFor(p.fights), outcomeOf(team), expected[team], repeatFactor(repeat));
    p.rating += delta;
    p.best = Math.max(p.best, p.rating);
    tally(p, score);
    p.seasonFights = (p.seasonFights || 0) + 1;
    if (score === 1) p.streak = Math.max(1, p.streak + 1); else if (score === 0) p.streak = Math.min(-1, p.streak - 1); else p.streak = 0;
    p.kos += st.kos || 0;
    p.dealt += Math.round(st.dealt);
    p.taken += Math.round(st.taken);
    if (!m.players[side].account) p.name = vessels[side].name;
    p.look = vessels[side].look;
    const vs = isSquad(m.mode)
      ? m.players.filter((o, i) => !o.puppet && teams[i] !== team).map((o) => (o.profile ? profileName(o.profile) : seatVessel(o).name))
      : vessels.filter((v) => v.team !== team).map((v) => (v.owner && m.players[vessels.indexOf(v)].ghost ? `${v.name} (${v.owner})` : v.name));
    p.history = [{ at: now, mode: m.mode, score, vs, delta, repeat, rating: p.rating, reason: r.reason, time: r.time, replay: m.replay }, ...p.history].slice(0, 12);
    noteMeetings(p, opponents, now);
    return [{ side, profile, updated: p, delta, repeat }];
  });
  // A saved bot's rating, and its owner's, move less when the same player keeps coming back.
  const ghostRepeat = Math.max(0, ...results.map((x) => x.repeat));
  // Each of a player's own vessels, and a saved bot, moves its own rating.
  const botChanges = {};
  const saved = [];
  m.players.forEach((seat, side) => {
    const g = seat.ghost;
    const profile = g ? ladder[g.pid] : seat.bot ? null : ownerOf(side).profile;
    const botId = g ? g.botId : vessels[side].botId;
    if (!profile || !botId) return;
    const p = copyOf(profile);
    const team = teams[side];
    const rec = { ...(p.bots[botId] || freshBot(vessels[side])) };
    const delta = eloDelta(kFor(rec.fights), outcomeOf(team), botExpected[team], m.players.some((o) => o.ghost) ? repeatFactor(ghostRepeat) : 1);
    const foeSides = teams.flatMap((x, i) => (x === team ? [] : [seatBot(i)?.rating ?? START_RATING]));
    noteFeats(rec, { score: scoreOf(team), hp: r.hp[side], time: r.time, rating: rec.rating - delta, foeRating: foeSides.reduce((a, b) => a + b, 0) / Math.max(1, foeSides.length), defending: !!g });
    rec.rating += delta;
    rec.best = Math.max(rec.best, rec.rating);
    tally(rec, scoreOf(team));
    if (!g) { rec.name = vessels[side].name; rec.look = vessels[side].look; rec.loadout = vessels[side].loadout; }
    p.bots[botId] = rec;
    botChanges[side] = { name: rec.name, delta, rating: rec.rating, fights: rec.fights, toGo: Math.max(0, HALL_AFTER - rec.fights) };
    if (!g && rec.fights >= HALL_AFTER) saved.push({ side, key: hallKey(profile.id, botId), pid: profile.id, botId, vessel: hallVessel(vessels[side]) });
    // Its owner was not in this fight: they defend through their bot at half weight.
    if (g) {
      const score = scoreOf(team);
      const own = eloDelta(kFor(p.fights) * DEFENSE_SHARE, outcomeOf(team), expected[team], repeatFactor(ghostRepeat));
      defences[side] = own;
      p.rating += own;
      p.best = Math.max(p.best, p.rating);
      const challenger = m.players.filter((o, i) => teams[i] !== team).map((o) => (o.profile ? profileName(o.profile) : seatVessel(o).name));
      p.history = [{ at: now, mode: 'defense', score, vs: challenger, delta: own, bot: rec.name, rating: p.rating, reason: r.reason, time: r.time, replay: m.replay }, ...p.history].slice(0, 12);
      results.push({ side: -1, profile, updated: p, delta: own, repeat: 0 });
    }
  });
  // Puppets' owners may already have a copy; make sure every copy is written.
  for (const [profile, updated] of copies) if (!results.some((x) => x.profile === profile)) results.push({ side: -1, profile, updated, delta: 0, repeat: 0 });
  // Bots that have proven themselves are saved (or refreshed) in the hall.
  const hallChanges = {};
  for (const e of saved) {
    const fresh = !hall[e.key];
    hallChanges[e.key] = { pid: e.pid, botId: e.botId, vessel: e.vessel, savedAt: now };
    if (fresh) botChanges[e.side].savedNow = true;
  }
  await store.saveProfiles(results.map((x) => x.updated), hallChanges);
  for (const { profile, updated } of results) {
    // A hall challenge can be queued while the ratings are being written.
    const { challenged, ...ratingChanges } = updated;
    Object.assign(profile, ratingChanges);
  }
  Object.assign(hall, hallChanges);
  m.ratingChanges = Object.fromEntries(results.filter((x) => x.side >= 0).map(({ side, delta, repeat }) => [side, { delta, repeat }]));
  m.botChanges = botChanges;
  m.defences = defences;
  m.settled = true;
}

function keepReplay(m) {
  const about = { mode: m.mode, arena: m.arena, at: Date.now(), result: m.match.result, vessels: m.vessels.map(shownVessel) };
  m.tape.pack(about).then((body) => replays.save(m.replay, body)).catch((err) => console.warn('Could not keep a replay:', err.message));
}

function endMatch(m) {
  matches.delete(m);
  const snap = m.match.snapshot();
  const watched = m.players.filter((c) => c.match === m);
  journal.finished(m);
  if (m.replay && m.match.result) keepReplay(m);
  for (const c of m.players) {
    if (c.match === m) {
      const lessons = m.match.experience?.lessonsFor(c.side);
      const own = ownSides(m, c);
      const squadLessons = own.length > 1 ? own.map((s) => ({ study: m.match.vessels[s].study, lessons: m.match.experience?.lessonsFor(s) || [] })) : undefined;
      const { delta = 0, repeat = 0 } = m.ratingChanges?.[c.side] || {};
      const bots = own.map((s) => m.botChanges?.[s]).filter(Boolean);
      const end = { t: 'over', activity: m.activity, result: m.match.result, lessons, squadLessons, side: c.side, team: c.team, rated: m.rated, delta, repeat, bots, replay: m.replay, score: m.dailyScore, profile: c.profile ? publicProfile(c.profile) : null };
      if (c.account) fightResults.set(c.account, { start: { ...matchStart(m, c, snap, true), completed: true }, end, match: new WeakRef(m) });
      send(c, end);
      c.match = null;
      c.lastMatch = m;
    }
  }
  for (const c of watched) journal.sendToday(c);
  // Whoever left still gets the rating change, so tell them how it ended.
  for (const { c, side, team } of m.match.result ? m.leavers ?? [] : []) {
    const seat = c.ws.open ? c : [...clients.values()].find((o) => c.account && o.account === c.account && o.keeper && o.ws.open);
    if (!seat) continue;
    send(seat, { t: 'leftOver', activity: m.activity, result: m.match.result, team, delta: m.ratingChanges?.[side]?.delta ?? 0, profile: publicProfile(m.profiles[side]) });
    journal.sendToday(seat);
  }
  if (m.mode === 'ffa') {
    const here = stillHere(m);
    if (here.length < FFA_MIN) for (const c of here) send(c, { t: 'opponentGone' });
  }
  const r = m.match.result;
  console.log(`[match ${m.id}] over: ${r ? (r.winner < 0 ? 'draw' : `team ${r.winner} wins`) : 'abandoned'} (${r?.reason ?? 'left'})`);
  broadcastOnline();
}

const STEP_MS = 1000 / 60;
// Bots think a little on each tick. One whole plan can take 50 ms or more, and
// on a small server that would freeze every fight and page load.
const plans = new PlanQueue({ budget: 1 });
const FINISH_MS = 2; // spent per tick on an abandoned fight while others are being watched
const unwatched = (m) => m.players.every((c) => c.match !== m || (!c.ws.open && !c.account));

setInterval(() => {
  const now = performance.now();
  for (const m of matches) {
    const dt = Math.min(0.1, (now - m.last) / 1000);
    m.last = now;
    // House rivals, saved bots and squad puppets call their cards the way autoplay does.
    // A puppet pauses while its owner is calling its cards by hand.
    const wanted = (c) => (m.match.phase === 'fight' || m.match.phase === 'sudden') && matches.has(m)
      && m.match.world.fighters[c.side].st !== 'dead' && !(c.puppet && performance.now() < c.manualUntil) && !unwatched(m);
    for (const c of m.players) {
      if (!(c.bot || c.puppet) || !wanted(c) || !c.autopilot.due(dt)) continue;
      plans.add(c.autopilot, { src: m.match.world, vessels: m.match.vessels, side: c.side, ring: m.match.world.ring },
        () => wanted(c), (d) => m.match.setCommand(c.side, d.card, d.x, d.y));
    }
    const fresh = m.events.length;
    m.match.update(dt, m.events);
    // Stop the tape a moment after the last blow, as the result appears.
    if (m.tape && (!m.doneAt || now - m.doneAt < 2000)) m.tape.add(dt, m.events.slice(fresh), () => m.match.snapshot());
    m.sendAcc += dt;
    if (m.sendAcc >= 1 / 30 || m.events.length) {
      m.sendAcc = 0;
      const msg = JSON.stringify({ t: 'snap', s: m.match.snapshot(), e: m.events });
      m.events = [];
      for (const c of m.players) if (c.match === m && c.ws.open) c.ws.send(msg);
    }
    if (m.match.phase === 'end') {
      m.doneAt ||= now;
      if (settle(m, now) && now - m.doneAt > 3200) {
        endMatch(m);
        continue;
      }
    }
    // A dropped player who did not come back in time: now tell the others.
    for (const c of m.players) {
      if (c.match !== m || c.ws.open || !c.leftAt || c.leftNotified || holdingSeat(c, now)) continue;
      c.leftNotified = true;
      for (const o of m.players) if (o !== c && o.match === m) send(o, { t: 'opponentLeft', name: c.vessel?.name, ally: o.team === c.team });
    }
    // Nobody is watching any more: finish the fight at once so it still counts.
    // If other fights are being watched, take it in slices so they keep moving.
    if (unwatched(m)) {
      m.match.experience = null;
      const until = [...matches].some((o) => !unwatched(o)) ? performance.now() + FINISH_MS : Infinity;
      let guard = 0;
      while (!m.match.result && guard++ < 60 * 200 && performance.now() < until) {
        const events = m.match.update(1 / 60, []);
        m.tape?.add(1 / 60, events, () => m.match.snapshot());
      }
      if ((m.match.result || guard > 60 * 200) && settle(m, now)) endMatch(m);
    }
  }
  plans.run();
}, STEP_MS);

// ---------------------------------------------------------------- rematches

// Those still on the result screen of a fight.
const stillHere = (m) => m.players.filter((o) => !o.bot && o.ws.open && !o.match && o.lastMatch === m);

// A free-for-all starts again once everyone still on its result screen has asked.
function ffaRematch(m, asker) {
  const here = stillHere(m);
  if (here.length < FFA_MIN) { if (asker) send(asker, { t: 'error', text: 'A free-for-all rematch needs at least three players.' }); return; }
  if (here.every((o) => m.rematch[o.side])) {
    for (const o of here) o.lastMatch = null;
    startMatch(here.map((o) => [o]), 'ffa');
    return;
  }
  if (!asker) return;
  const waiting = here.filter((o) => !m.rematch[o.side]);
  for (const o of waiting) send(o, { t: 'rematchAsked', name: asker.vessel.name, ffa: true });
  send(asker, { t: 'rematchWaiting', ffa: true, waiting: waiting.length });
}

// Clear the whole group before checking whether the remaining players can rematch.
function leaveLastMatches(...group) {
  const previous = group.map((c) => c.lastMatch);
  for (const c of group) c.lastMatch = null;
  for (const [i, c] of group.entries()) {
    const m = previous[i];
    if (!m) continue;
    const here = stillHere(m);
    if (m.mode === 'ffa') {
      for (const o of here) send(o, here.length < FFA_MIN ? { t: 'opponentGone' } : { t: 'note', text: `${c.vessel?.name || 'A vessel'} left the circle.` });
      ffaRematch(m, null);
    } else {
      for (const o of here) send(o, { t: 'opponentGone' });
    }
  }
}

// ---------------------------------------------------------------- messages

// Party dungeons (Delve) live in their own module.
const replays = createReplays(store);
const counts = createCounts({
  store, ladder, isOwner,
  // One player can hold a connection each for Quest, Fight and Delve.
  live: () => ({ players: new Set([...clients.values()].map((c) => c.account ?? c.profile?.id ?? c.questKey).filter(Boolean)).size, fights: matches.size }),
});
const journal = createJournal({ ladder, hall, store, replays, send, saveLadder, writeLadder, clients, rivals, cleanVessel, profileName, hallKey, hallVessel, sendStanding });
const tourney = createTourney({ ladder, rivals, replays, journal, send, saveLadder, writeLadder, clients, cleanVessel, hallVessel, freshBot, profileName });
const delve = createDelve({
  send, makeCode, cleanVessel, blocked,
  onClear(c) {
    if (!c.profile) return;
    journal.played(c.profile);
    journal.count(c.profile, 'rooms');
    saveLadder(c.profile.id);
    journal.sendToday(c);
  },
  daily: {
    view: (c) => (c.profile ? journal.delveView(c.profile) : null),
    start: (c) => (c.profile ? journal.startDelve(c.profile) : null),
    finish: (c, day, result) => journal.finishDelve(c.profile, day, result),
  },
});
// Quest journals use the existing profile storage and write queue under their own ids.
const quest = createQuest({
  send, cleanVessel, accountName: accountUsername, blocked,
  journal: {
    get: (key) => ladder[questJournalId(key)],
    set(key, progress) {
      const id = questJournalId(key);
      ladder[id] = { ...ladder[id], ...progress, id };
      saveLadder(id);
    },
  },
});

// What a player is doing right now, as their friends see it. Null when away.
// Solo delves run in the player's own page, so those only show as online.
function doing(account) {
  const open = [...clients.values()].filter((c) => c.account === account && c.ws.open);
  if (!open.length) return null;
  if ([...matches].some((m) => !m.match.result && m.players.some((p) => p.match === m && p.account === account))) return 'fight';
  return open.some(delve.hasRun) ? 'delve' : open.some(quest.hasRun) ? 'quest' : 'online';
}
const friends = createFriends({
  ladder, createProfile, saveLadder, profileName, nameKey, rankOf, doing,
  titleFor: journal.titleFor, questOf: (account) => ladder[questJournalId(account)],
});

function blocked(c, mode, announce = true) {
  let active;
  if (mode !== 'quest' && quest.hasRun(c)) active = 'Quest';
  else if (mode !== 'fight' && [...matches].some((m) => !m.match.result && m.players.some((p) => p.match === m && (p === c || (c.account && p.account === c.account))))) active = 'Fight';
  else if (mode !== 'delve' && delve.hasRun(c)) active = 'Delve';
  if (active && announce) send(c, { t: mode === 'quest' ? 'qError' : 'error', text: `Leave ${active} before starting ${mode[0].toUpperCase()}${mode.slice(1)}.` });
  return !!active;
}

const fightRequests = new Set(['queue', 'challenge', 'host', 'join', 'ffaStart', 'rematch', 'daily']);

function onMessage(c, raw) {
  if (shuttingDown) return;
  let msg;
  try { msg = JSON.parse(raw); } catch { return; }
  if (!msg || typeof msg.t !== 'string') return;
  if (msg.t[0] === 'q' && msg.t !== 'queue') { quest.onMessage(c, msg); return; }
  if (typeof msg?.t === 'string' && msg.t[0] === 'd' && delve.onMessage(c, msg)) return;
  if (journal.onMessage(c, msg) || tourney.onMessage(c, msg)) return;
  if (fightRequests.has(msg.t) && blocked(c, 'fight')) return;
  switch (msg.t) {
    case 'hello': {
      const v = cleanVessel(msg.vessel);
      if (!v) { send(c, { t: 'error', text: 'That vessel could not be read. Train it once and try again.' }); return; }
      if (c.account) {
        c.profile = ladder[c.account] ?? createProfile(c.account);
        v.owner = accountUsername(c.account);
      } else {
        if (!c.profile || (msg.id && c.profile.id !== msg.id)) c.profile = profileFor(msg.id, msg.key);
        c.profile.name = v.name;
      }
      const previous = c.vessel;
      c.vessel = v;
      c.profile.look = v.look;
      saveLadder(c.profile.id);
      send(c, { t: 'welcome', id: c.profile.id, key: c.profile.key, profile: publicProfile(c.profile) });
      if (c.party) partyState(c.party);
      delve.refresh(c, previous);
      if (msg.delve) delve.dismiss(c, msg.dismiss);
      else dismissFight(c, msg.dismiss);
      // A connection checks for a returning player once. Later hellos update the roster.
      if (!c.greeted && msg.resume !== false) {
        const found = msg.delve ? delve.resume(c, msg.activity) : resumeMatch(c, msg.activity);
        if (!found && msg.activity) send(c, { t: msg.delve ? 'dresumeMissing' : 'resumeMissing', activity: msg.activity });
      }
      const first = !c.greeted;
      c.greeted = true;
      // Delve and Fight each open a connection. Only the Fight one keeps the journal.
      if (first && !msg.delve) { journal.hello(c); tourney.show(c); }
      broadcastOnline();
      break;
    }
    case 'queue': enqueue(c, msg.mode, msg.squad); break;
    case 'ladder':
      sendStanding(c);
      break;
    case 'hall':
      if (c.profile) send(c, hallList(c.profile));
      break;
    case 'challenge': {
      if (!c.vessel || c.match || !c.profile) return;
      // The hall picks a random bot you have not dueled today; you cannot choose.
      const open = Object.entries(hall).filter(([k, e]) => e.pid !== c.profile.id && !dueled(c.profile, k) && hallEntryView(k, e, c.profile));
      if (!msg.revenge && !open.length) { send(c, { t: 'error', text: 'You have dueled every bot in the hall today. Come back tomorrow, or wait for new ones.' }); return; }
      const key = msg.revenge ? journal.takeRevenge(c.profile, msg.revenge) : open[Math.floor(Math.random() * open.length)][0];
      const ghost = key && ghostSeat(key);
      if (!ghost) { send(c, { t: 'error', text: 'That bot could not be fielded.' }); return; }
      leaveLastMatches(c);
      leaveQueue(c);
      if (!msg.revenge) c.profile.challenged = { ...(c.profile.challenged || {}), [key]: dayKey() };
      saveLadder(c.profile.id);
      startMatch([[c], [ghost]], 'challenge');
      send(c, hallList(c.profile));
      break;
    }
    case 'daily': {
      if (!c.vessel || c.match || !c.profile) return;
      const daily = journal.startDaily(c.profile);
      if (!daily) { send(c, { t: 'error', text: 'You have used all of today\'s tries. A new challenge starts at midnight UTC.' }); return; }
      leaveLastMatches(c);
      leaveQueue(c);
      startMatch([[c], daily.foes.map((name) => ({ ...makeBot(), vessel: rivals.find((r) => r.name === name) }))], 'daily', [], daily);
      break;
    }
    case 'partyCreate': {
      if (!c.vessel || c.match) return;
      leaveParty(c);
      leaveQueue(c);
      const code = makeCode(parties);
      const p = { code, members: [c] };
      parties.set(code, p);
      c.party = p;
      partyState(p);
      break;
    }
    case 'partyJoin': {
      if (!c.vessel || c.match) return;
      const code = String(msg.code || '').toUpperCase().trim();
      const p = parties.get(code);
      if (!p || p.members.includes(c)) { send(c, { t: 'error', text: `No party is using code ${code || '(blank)'}. Check the code and try again.` }); return; }
      if (p.members.length >= 2) { send(c, { t: 'error', text: 'That party already has two vessels.' }); return; }
      if (clash(p.members, [c])) { send(c, { t: 'error', text: 'You are already in that party from another tab.' }); return; }
      leaveParty(c);
      leaveQueue(c);
      for (const m of p.members) leaveQueue(m);
      p.members.push(c);
      c.party = p;
      partyState(p);
      for (const m of p.members) if (m !== c) send(m, { t: 'note', text: `${c.vessel.name} joined your party.` });
      break;
    }
    case 'partyLeave': leaveParty(c); break;
    case 'host': {
      if (!c.vessel || c.match) return;
      leaveLastMatches(c);
      leaveQueue(c);
      const mode = msg.mode === 'ffa' ? 'ffa' : 'duel';
      const r = { code: makeCode(rooms), mode, members: [c] };
      rooms.set(r.code, r);
      c.room = r.code;
      if (mode === 'ffa') roomState(r);
      else send(c, { t: 'room', code: r.code });
      break;
    }
    case 'join': {
      if (!c.vessel || c.match) return;
      const code = String(msg.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      const host = r?.members[0];
      if (!host || !host.ws.open || r.members.includes(c)) { send(c, { t: 'error', text: `No one is waiting with code ${code || '(blank)'}. Check the code and try again.` }); return; }
      if (clash(r.members, [c])) { send(c, { t: 'error', text: 'You are already in that fight from another tab. Send the code to a friend instead.' }); return; }
      if (msg.mode && msg.mode !== r.mode) { send(c, { t: 'error', text: `That code is for ${r.mode === 'ffa' ? 'Free-for-All' : 'Friendly Fight'}.` }); return; }
      if (r.mode === 'ffa' && r.members.length >= FFA_MAX) { send(c, { t: 'error', text: `That circle is full: ${FFA_MAX} vessels at most.` }); return; }
      leaveLastMatches(c);
      leaveQueue(c);
      if (r.mode === 'duel') { startMatch([[host], [c]], 'friendly'); break; }
      r.members.push(c);
      c.room = r.code;
      for (const m of r.members) if (m !== c) send(m, { t: 'note', text: `${c.vessel.name} joined the circle.` });
      roomState(r);
      break;
    }
    case 'ffaStart': {
      const r = c.room && rooms.get(c.room);
      if (!r || r.mode !== 'ffa' || r.members[0] !== c) return;
      const ready = r.members.filter((m) => m.ws.open && m.vessel && !m.match);
      if (ready.length < FFA_MIN) { send(c, { t: 'error', text: 'A free-for-all needs at least three players. Share the code first.' }); return; }
      rooms.delete(r.code);
      for (const m of r.members) m.room = null;
      startMatch(ready.map((m) => [m]), 'ffa');
      break;
    }
    case 'cancel':
      leaveQueue(c);
      send(c, { t: 'cancelled' });
      broadcastOnline();
      break;
    case 'cmd': {
      const m = c.match;
      if (!m) break;
      // Squad players may command any of their own seats.
      let side = c.side;
      if (msg.side !== undefined) {
        const seat = m.players[msg.side];
        if (!Number.isInteger(msg.side) || !seat || (seat !== c && seat.owner !== c)) break;
        side = msg.side;
        if (seat.puppet) seat.manualUntil = performance.now() + 8000;
      }
      m.match.setCommand(side, Number(msg.card), Number(msg.x), Number(msg.y));
      break;
    }
    case 'rematch': {
      const m = c.lastMatch;
      if (!m) return;
      if (m.mode === 'ffa') { m.rematch[c.side] = true; ffaRematch(m, c); return; }
      if (m.players.length !== 2 || m.mode === 'challenge' || m.mode === 'daily' || m.players[1 - c.side].ghost) return;
      const other = m.players[1 - c.side];
      if (other.bot) { c.lastMatch = null; startMatch([[c], [makeBot([c.vessel.name])]], m.mode); return; }
      m.rematch[c.side] = true;
      if (!other.ws.open || other.match || other.lastMatch !== m) { send(c, { t: 'error', text: 'Your opponent has left.' }); return; }
      if (m.rematch[1 - c.side]) {
        c.lastMatch = other.lastMatch = null;
        startMatch([[m.players[0]], [m.players[1]]], m.mode);
      } else {
        send(other, { t: 'rematchAsked' });
        send(c, { t: 'rematchWaiting' });
      }
      break;
    }
    case 'leave':
      if (msg.activity && fightResults.get(c.account)?.end.activity === msg.activity) fightResults.delete(c.account);
      if (msg.activity && c.match?.activity !== msg.activity && c.lastMatch?.activity !== msg.activity) break;
      leaveFight(c);
      break;
  }
}

server.on('upgrade', (req, socket) => {
  if (shuttingDown || !req.url.startsWith('/ws')) { socket.destroy(); return; }
  handleUpgrade(req, socket, (ws) => {
    const c = { id: nextId++, ws, vessel: null, account: onlineAccount(req), profile: null, match: null, side: 0, team: 0, room: null, party: null, lastMatch: null };
    clients.set(c.id, c);
    ws.on('message', (raw) => onMessage(c, raw));
    ws.on('close', () => {
      clients.delete(c.id);
      if (c.greeted) journal.left(c);
      leaveQueue(c);
      leaveParty(c);
      delve.onClose(c);
      quest.onClose(c);
      // A signed-in player's seat is held for a moment in case this was a reload; the others hear about it later.
      if (c.match && c.account) c.leftAt = performance.now();
      else if (c.match) {
        for (const o of c.match.players) if (o !== c && o.match === c.match) send(o, { t: 'opponentLeft', name: c.vessel?.name, ally: o.team === c.team });
      }
      leaveLastMatches(c);
      broadcastOnline();
    });
  });
});

// Write anything still pending before a redeploy or Ctrl-C stops the server.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, async () => {
    shuttingDown = true;
    server.close();
    quest.saveRuns();
    await flushLadder();
    await counts.flush();
    await store.close();
    process.exit(0);
  });
}

// Seasons turn over at midnight UTC on the first, or when the server next wakes.
await journal.rollSeasons();
setInterval(() => { if (!shuttingDown) void journal.rollSeasons(); }, 5_000).unref();
// A tournament round is due once an hour on Saturdays, or as soon as the server wakes.
void tourney.tick();
setInterval(() => { if (!shuttingDown) void tourney.tick(); }, 10_000).unref();
void replays.prune();
setInterval(() => void replays.prune(), 6 * 3600_000).unref();

server.listen(PORT, HOST, () => {
  console.log(`Skirry is running on port ${PORT} with ${database ? 'Supabase' : 'local'} data storage.`);
});
