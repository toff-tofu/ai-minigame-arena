// Skirry server: serves the game, pairs players, and referees online fights.
// Zero dependencies. Run with `npm start`, then open http://localhost:4173.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accountId, handleAccount, onlineAccount, railwayOrigin } from './accounts.js';
import { handleProgress, level30GrantAccounts } from './progress.js';
import { handleUpgrade } from './ws.js';
import { createDelve } from './delve.js';
import { Match } from '../public/js/sim/match.js';
import { combatPraise } from '../public/js/sim/combat-experience.js';
import { decodeParams, encodeParams } from '../public/js/sim/brain.js';
import { Autopilot } from '../public/js/sim/planner.js';
import { WEAPONS, SPELLS, CLOAKS, LOOK, DEFAULT_LOOK, CARD_SIGILS, MAX_CARDS, FFA_MIN, FFA_MAX, ARENAS, cardTarget, cleanRules } from '../public/js/sim/constants.js';

const ROOT = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '0.0.0.0';
const LEGACY_RAILWAY_HOST = 'ai-minigame-arena-production.up.railway.app';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    const hostname = req.headers.host?.toLowerCase().replace(/:\d+$/, '');
    if (railwayOrigin && hostname === LEGACY_RAILWAY_HOST &&
        (req.method === 'GET' || req.method === 'HEAD') && url.pathname !== '/health') {
      const destination = new URL(railwayOrigin);
      destination.pathname = url.pathname;
      destination.search = url.search;
      return res.writeHead(308, { Location: destination.href }).end();
    }
    if (await handleAccount(req, res, url, accountUsername, level30Accounts)) return;
    if (url.pathname === '/api/account/username') return await updateUsername(req, res);
    if (url.pathname === '/api/account/progress') return await handleProgress(req, res, DATA_DIR);
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, online: clients.size, matches: matches.size, waiting: waitingCounts() }));
      return;
    }
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[extname(file)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  } catch (err) {
    res.writeHead(500).end('Server error');
    console.error(err);
  }
});

// ---------------------------------------------------------------- ladder

function dataDirectory() {
  const configured = process.env.SKIRRY_DATA || process.env.RELAY_DATA;
  const mount = process.env.RAILWAY_VOLUME_MOUNT_PATH;
  if (!mount) {
    if (process.env.RAILWAY_ENVIRONMENT_ID) {
      console.warn('No Railway volume attached. Leaderboard and account saves may be lost on redeploy.');
    }
    return configured ? resolve(configured) : fileURLToPath(new URL('./data', import.meta.url));
  }
  const volume = resolve(mount);
  const directory = configured ? resolve(configured) : volume;
  if (directory !== volume && !directory.startsWith(join(volume, sep))) {
    console.warn('Using the configured data directory outside the Railway volume. Move existing saves to the volume before changing SKIRRY_DATA or RELAY_DATA.');
  }
  return directory;
}

const DATA_DIR = dataDirectory();
const LADDER_FILE = join(DATA_DIR, 'ladder.json');
const START_RATING = 1000;

function readLadder() {
  try {
    const data = JSON.parse(readFileSync(LADDER_FILE, 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Expected a leaderboard object');
    return data;
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw new Error('Could not load the leaderboard at ' + LADDER_FILE, { cause: err });
  }
}

const ladder = readLadder();
const level30Accounts = railwayOrigin ? level30GrantAccounts(DATA_DIR, Object.keys(ladder)) : new Set();
let ladderTimer = 0;
function writeLadder(data) {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(LADDER_FILE + '.tmp', JSON.stringify(data), { mode: 0o600 });
  renameSync(LADDER_FILE + '.tmp', LADDER_FILE);
}

function saveLadder() {
  if (ladderTimer) return;
  ladderTimer = setTimeout(() => {
    ladderTimer = 0;
    try {
      writeLadder(ladder);
    } catch (err) { console.warn('Could not save the ladder', err.message); }
  }, 1000);
}

const token = (n) => randomBytes(n).toString('hex');
function profileFor(id, key) {
  const p = typeof id === 'string' && /^[a-f0-9]{16}$/.test(id) ? ladder[id] : null;
  if (p && p.key === key) return p;
  return createProfile(token(8), token(16));
}

function createProfile(id, key) {
  const fresh = { id, key, name: 'Vessel', look: null, rating: START_RATING, best: START_RATING, wins: 0, losses: 0, draws: 0, kos: 0, dealt: 0, taken: 0, fights: 0, streak: 0, history: [], joined: Date.now() };
  ladder[fresh.id] = fresh;
  saveLadder();
  return fresh;
}

function accountUsername(id) {
  return ladder[id]?.username ?? `Player-${id.slice(7, 15)}`;
}

function profileName(p) {
  return p.id.startsWith('google-') ? accountUsername(p.id) : p.name;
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
  writeLadder({ ...ladder, [id]: { ...p, username } });
  p.username = username;
  for (const c of clients.values()) {
    if (c.account !== id || !c.vessel) continue;
    c.vessel = { ...c.vessel, name: username };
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
  const { key, met, username, ...rest } = p;
  return { ...rest, name: profileName(p), rank: rankOf(p), players: Object.values(ladder).filter((o) => o.fights).length };
}

function ladderTop(n = 25) {
  return Object.values(ladder).filter((p) => p.fights).sort((a, b) => b.rating - a.rating).slice(0, n)
    .map((p, i) => ({ rank: i + 1, id: p.id, name: profileName(p), look: p.look, rating: p.rating, wins: p.wins, losses: p.losses, draws: p.draws, fights: p.fights }));
}

// ---------------------------------------------------------------- players

const clients = new Map(); // id -> client
const queue = []; // entries: { unit: [clients], mode: 'duel' | 'team' | 'ffa' | 'squad', since }
const SQUAD_SIZE = 3;
const rooms = new Map(); // invite code -> { code, mode: 'duel' | 'ffa', members: [clients] }
const parties = new Map(); // party code -> { code, members: [clients] }
const matches = new Set();
let nextId = 1;

const send = (c, msg) => { if (c.ws.open) c.ws.send(JSON.stringify(msg)); };

function cleanText(s, max, fallback) {
  const t = String(s ?? '').replace(/[^\p{L}\p{N} '’\-.!?]/gu, '').trim().slice(0, max);
  return t || fallback;
}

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
  return { name: v.name, look: v.look, loadout: v.loadout, cards: v.cards, rules: v.rules, rounds: v.rounds, params: v.paramsB64, team, rating: owner.profile?.rating ?? START_RATING, pid: owner.profile?.id };
}

// A squad's second and third vessels take seats of their own. Like house
// rivals they call cards on autopilot, but their owner can take over, and they
// carry no profile, so a squad is rated once, through its owner.
function makePuppet(owner, vessel) {
  return { id: nextId++, ws: { open: false, send() {} }, vessel, profile: null, puppet: true, owner, autopilot: new Autopilot(), manualUntil: 0, match: null, side: 0, team: 0, party: null, lastMatch: null };
}

// Reads a drafted squad: vessels from the player's own slots, or house rivals by name.
function cleanSquad(list) {
  if (!Array.isArray(list) || list.length !== SQUAD_SIZE) return null;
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
      members: r.members.map((m) => ({ name: m.vessel?.name || 'Vessel', look: m.vessel?.look, loadout: m.vessel?.loadout, you: m === c })),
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
  const w = { duel: 0, team: 0, ffa: 0, squad: 0 };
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
      members: p.members.map((m) => ({ name: m.vessel?.name || 'Vessel', look: m.vessel?.look, loadout: m.vessel?.loadout, rating: m.profile?.rating ?? START_RATING, you: m === c })),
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
  if (mode === 'squad') {
    if (c.party?.members.length > 1) { send(c, { t: 'error', text: 'Squad fights are one player a side. Leave the party to draft a squad.' }); return; }
    const squad = cleanSquad(draft);
    if (!squad) { send(c, { t: 'error', text: `Draft ${SQUAD_SIZE} vessels before looking for a squad fight.` }); return; }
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
  const now = Date.now();
  const allow = (e) => 150 + (now - e.since) / 1000 * 25;
  // Duels and squad fights are both one player a side.
  for (const mode of ['duel', 'squad']) {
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
  // Anyone left waiting too long gets house rivals instead.
  if (!rivals.length) return;
  for (const e of [...queue]) {
    if (e.mode === 'ffa') continue;
    if (now - e.since < BOT_AFTER || !e.unit.every((c) => c.ws.open)) continue;
    const names = e.unit.map((c) => c.vessel.name);
    const bot = () => { const b = makeBot(names); names.push(b.vessel.name); return b; };
    if (e.mode === 'duel') startMatch([e.unit, [bot()]], 'duel', [e]);
    else if (e.mode === 'squad') {
      for (const v of e.unit[0].squad) names.push(v.name);
      startMatch([e.unit, [bot(), bot(), bot()]], 'squad', [e]);
    } else startMatch([e.unit.length > 1 ? e.unit : [...e.unit, bot()], [bot(), bot()]], 'team', [e]);
  }
}
setInterval(tryMatch, 2000);

function startMatch(sides, mode, entries = []) {
  for (const e of entries) { const i = queue.indexOf(e); if (i >= 0) queue.splice(i, 1); }
  const players = [];
  sides.forEach((unit, team) => unit.forEach((c) => {
    leaveQueue(c); c.lastMatch = null; c.team = team; players.push(c);
    // In a squad fight each player brings three vessels: the lead seat plus two puppets.
    c.fightVessel = mode === 'squad' && c.squad ? c.squad[0] : null;
    if (c.fightVessel) for (const v of c.squad.slice(1)) { const p = makePuppet(c, v); p.team = team; players.push(p); }
  }));
  const seed = Math.floor(Math.random() * 2 ** 31);
  const vessels = players.map((c) => ({ ...seatVessel(c), team: c.team }));
  const learn = vessels.flatMap((v, i) => v.study !== null && !players[i].bot ? [i] : []);
  const match = new Match({ vessels, seed, learn });
  const vsBots = players.some((c) => c.bot);
  const m = { match, players, profiles: players.map((c) => c.profile), mode, vsBots, rated: mode !== 'friendly' && !vsBots, last: performance.now(), sendAcc: 0, events: [], doneAt: 0, rematch: players.map(() => false), id: nextId++ };
  matches.add(m);
  const pub = players.map((c) => publicVessel(c, c.team));
  players.forEach((c, side) => { c.match = m; c.side = side; });
  players.forEach((c, side) => {
    const own = ownSides(m, c);
    send(c, { t: 'start', side, own, studies: own.map((s) => vessels[s].study), study: vessels[side].study, team: c.team, mode, rated: m.rated, vsBots, seed, arena: ARENAS[seed % ARENAS.length].id, vessels: pub, snap: match.snapshot() });
  });
  console.log(`[match ${m.id}] ${mode}: ${sides.map((u) => u.map((c) => c.squad && mode === 'squad' ? c.squad.map((v) => v.name).join(' + ') : c.vessel.name).join(' + ')).join(' vs ')}`);
  broadcastOnline();
}

// The seats a player controls: its own, plus its squad's puppets.
const ownSides = (m, c) => m.players.flatMap((o, i) => (o === c || o.owner === c ? [i] : []));

// Elo on team averages: beating a stronger team moves you further.
// Beating the same player again and again is worth less each time: rating
// changes shrink with every rated fight against them in the last day.
const REPEAT_WINDOW = 24 * 3600 * 1000;
const repeatFactor = (n) => Math.max(0.1, 0.6 ** n);
const LOSS_SHARE = 0.5;
const RANK_SCALE = 3;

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

function settle(m, tickTime) {
  if (m.settled) return true;
  const r = m.match.result;
  if (!r || !m.rated) {
    m.settled = true;
    return true;
  }
  if (tickTime < (m.saveRetryAt ?? 0)) return false;
  const { teamIds, teams, vessels } = m.match;
  const ratings = teamIds.map((team) => {
    // Puppet seats carry no profile: their owner already speaks for them.
    const members = m.profiles.filter((p, side) => teams[side] === team && (p || !m.players[side].puppet));
    return members.reduce((sum, p) => sum + (p?.rating ?? START_RATING), 0) / Math.max(1, members.length);
  });
  // Normalize Elo strengths across all teams. For two teams this gives
  // the usual duel expectation. A draw splits the outcome across the field.
  const highest = Math.max(...ratings);
  const strengths = ratings.map((rating) => 10 ** ((rating - highest) / 400));
  const total = strengths.reduce((a, b) => a + b, 0);
  const expected = strengths.map((strength) => strength / total);
  const now = Date.now();
  // Work on copies so a failed save can be retried without applying Elo twice.
  const results = m.profiles.flatMap((profile, side) => {
    if (!profile) return [];
    const team = teams[side];
    const p = { ...profile, met: { ...profile.met } };
    const opponents = m.profiles.filter((o, i) => o && teams[i] !== team).map((o) => o.id);
    const repeat = recentMeetings(p, opponents, now);
    // A squad's stats are the sum of all three of its vessels.
    const st = ownSides(m, m.players[side]).map((s) => r.stats[s]).reduce((a, b) => ({ kos: (a.kos || 0) + (b.kos || 0), dealt: a.dealt + b.dealt, taken: a.taken + b.taken }));
    const score = r.winner < 0 ? 0.5 : r.winner === team ? 1 : 0;
    const outcome = r.winner < 0 ? 1 / ratings.length : score;
    // Ranked swings are tripled: 120 while a player is new, then 72.
    const k = (p.fights < 10 ? 40 : 24) * RANK_SCALE;
    // Losses cost half as much as the same result would otherwise take.
    const raw = k * (outcome - expected[team]) * repeatFactor(repeat);
    const delta = Math.round(raw < 0 ? raw * LOSS_SHARE : raw);
    p.rating += delta;
    p.best = Math.max(p.best, p.rating);
    p.fights += 1;
    if (score === 1) { p.wins++; p.streak = Math.max(1, p.streak + 1); } else if (score === 0) { p.losses++; p.streak = Math.min(-1, p.streak - 1); } else { p.draws++; p.streak = 0; }
    p.kos += st.kos || 0;
    p.dealt += Math.round(st.dealt);
    p.taken += Math.round(st.taken);
    if (!m.players[side].account) p.name = vessels[side].name;
    p.look = vessels[side].look;
    const vs = m.mode === 'squad'
      ? m.players.filter((o, i) => !o.puppet && teams[i] !== team).map((o) => (o.profile ? profileName(o.profile) : seatVessel(o).name))
      : vessels.filter((v) => v.team !== team).map((v) => v.name);
    p.history = [{ at: now, mode: m.mode, score, vs, delta, repeat, rating: p.rating, reason: r.reason, time: r.time }, ...p.history].slice(0, 12);
    noteMeetings(p, opponents, now);
    return [{ side, profile, updated: p, delta, repeat }];
  });
  const next = { ...ladder };
  for (const { updated } of results) next[updated.id] = updated;
  try {
    writeLadder(next);
  } catch (err) {
    console.error(`Could not save ranked match ${m.id}: ${err.message}`);
    m.saveRetryAt = tickTime + 1000;
    return false;
  }
  for (const { profile, updated } of results) Object.assign(profile, updated);
  m.ratingChanges = Object.fromEntries(results.map(({ side, delta, repeat }) => [side, { delta, repeat }]));
  m.settled = true;
  return true;
}

function endMatch(m) {
  matches.delete(m);
  for (const c of m.players) {
    if (c.match === m) {
      const lessons = m.match.experience?.lessonsFor(c.side);
      const own = ownSides(m, c);
      const squadLessons = own.length > 1 ? own.map((s) => ({ study: m.match.vessels[s].study, lessons: m.match.experience?.lessonsFor(s) || [] })) : undefined;
      const { delta = 0, repeat = 0 } = m.ratingChanges?.[c.side] || {};
      send(c, { t: 'over', result: m.match.result, lessons, squadLessons, side: c.side, team: c.team, rated: m.rated, delta, repeat, profile: c.profile ? publicProfile(c.profile) : null });
      c.match = null;
      c.lastMatch = m;
    }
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
setInterval(() => {
  const now = performance.now();
  for (const m of matches) {
    const dt = Math.min(0.1, (now - m.last) / 1000);
    m.last = now;
    // House rivals and squad puppets call their cards the way autoplay does.
    // A puppet pauses while its owner is calling its cards by hand.
    const live = m.match.phase === 'fight' || m.match.phase === 'sudden';
    for (const c of m.players) {
      if (!(c.bot || c.puppet) || !live || (c.puppet && now < c.manualUntil)) continue;
      const d = c.autopilot.tick(dt, { src: m.match.world, vessels: m.match.vessels, side: c.side, ring: m.match.world.ring });
      if (d) m.match.setCommand(c.side, d.card, d.x, d.y);
    }
    m.match.update(dt, m.events);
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
    // Nobody is watching any more: finish the fight instantly so it still counts.
    if (m.players.every((c) => c.match !== m || !c.ws.open)) {
      m.match.experience = null;
      let guard = 0;
      while (!m.match.result && guard++ < 60 * 200) m.match.update(1 / 60);
      if (settle(m, now)) endMatch(m);
    }
  }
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
const delve = createDelve({ send, makeCode });

function onMessage(c, raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch { return; }
  if (typeof msg?.t === 'string' && msg.t[0] === 'd' && delve.onMessage(c, msg)) return;
  switch (msg.t) {
    case 'hello': {
      const v = cleanVessel(msg.vessel);
      if (!v) { send(c, { t: 'error', text: 'That vessel could not be read. Train it once and try again.' }); return; }
      if (c.account) {
        c.profile = ladder[c.account] ?? createProfile(c.account);
        v.name = accountUsername(c.account);
      } else {
        if (!c.profile || (msg.id && c.profile.id !== msg.id)) c.profile = profileFor(msg.id, msg.key);
        c.profile.name = v.name;
      }
      c.vessel = v;
      c.profile.look = v.look;
      send(c, { t: 'welcome', id: c.profile.id, key: c.profile.key, profile: publicProfile(c.profile) });
      if (c.party) partyState(c.party);
      delve.refresh(c);
      broadcastOnline();
      break;
    }
    case 'queue': enqueue(c, msg.mode, msg.squad); break;
    case 'ladder':
      send(c, { t: 'ladder', top: ladderTop(), me: c.profile ? publicProfile(c.profile) : null });
      break;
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
      if (m.players.length !== 2) return;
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
      if (c.match) {
        const m = c.match;
        c.match = null;
        c.lastMatch = null;
        for (const o of m.players) if (o !== c && o.match === m) send(o, { t: 'opponentLeft', name: c.vessel.name, ally: o.team === c.team });
      } else leaveLastMatches(c);
      break;
  }
}

server.on('upgrade', (req, socket) => {
  if (!req.url.startsWith('/ws')) { socket.destroy(); return; }
  handleUpgrade(req, socket, (ws) => {
    const c = { id: nextId++, ws, vessel: null, account: onlineAccount(req), profile: null, match: null, side: 0, team: 0, room: null, party: null, lastMatch: null };
    clients.set(c.id, c);
    ws.on('message', (raw) => onMessage(c, raw));
    ws.on('close', () => {
      clients.delete(c.id);
      leaveQueue(c);
      leaveParty(c);
      delve.onClose(c);
      if (c.match) {
        for (const o of c.match.players) if (o !== c && o.match === c.match) send(o, { t: 'opponentLeft', name: c.vessel?.name, ally: o.team === c.team });
      }
      leaveLastMatches(c);
      broadcastOnline();
    });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Skirry is running. Open http://localhost:${PORT}`);
  if (railwayOrigin) console.log(`Level 30 grant available to ${level30Accounts.size} existing Google accounts.`);
});
