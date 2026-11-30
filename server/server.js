// Relay server: serves the game, pairs players, and referees online fights.
// Zero dependencies. Run with `npm start`, then open http://localhost:4173.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleUpgrade } from './ws.js';
import { Match } from '../public/js/sim/match.js';
import { decodeParams } from '../public/js/sim/brain.js';
import { WEAPONS, SPELLS, CLOAKS, LOOK, DEFAULT_LOOK, CARD_SIGILS, MAX_CARDS } from '../public/js/sim/constants.js';

const ROOT = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '0.0.0.0';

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
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, online: clients.size, matches: matches.size }));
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

// ---------------------------------------------------------------- players

const clients = new Map(); // id -> client
const queue = []; // clients waiting for a random opponent
const rooms = new Map(); // code -> host client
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
  for (const k of ['horns', 'ears', 'eyes', 'mark', 'wool', 'cloak']) if (LOOK[k].includes(v.look?.[k])) look[k] = v.look[k];
  const l = v.loadout || {};
  const loadout = {
    weapon: WEAPONS[l.weapon] ? l.weapon : 'sword',
    spell: SPELLS[l.spell] ? l.spell : 'blast',
    cloak: CLOAKS[l.cloak] && !CLOAKS[l.cloak].hidden ? l.cloak : 'moth',
  };
  const cards = Array.isArray(v.cards) ? v.cards.slice(0, MAX_CARDS).map((c, i) => ({
    name: cleanText(c?.name, 14, `Card ${i + 1}`),
    sigil: CARD_SIGILS.includes(c?.sigil) ? c.sigil : CARD_SIGILS[i % CARD_SIGILS.length],
    place: c?.place === true,
  })) : [];
  return {
    name: cleanText(v.name, 18, 'Vessel'),
    look, loadout, cards, params,
    rounds: Math.max(0, Math.min(1e9, Math.floor(Number(v.rounds) || 0))),
    paramsB64: v.params,
  };
}

function publicVessel(v) {
  return { name: v.name, look: v.look, loadout: v.loadout, cards: v.cards, rounds: v.rounds, params: v.paramsB64 };
}

function leaveQueue(c) {
  const i = queue.indexOf(c);
  if (i >= 0) queue.splice(i, 1);
  if (c.room) { rooms.delete(c.room); c.room = null; }
}

function broadcastOnline() {
  const msg = { t: 'online', count: clients.size, waiting: queue.length };
  for (const c of clients.values()) send(c, msg);
}

function makeCode() {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) code += letters[Math.floor(Math.random() * letters.length)];
    if (!rooms.has(code)) return code;
  }
}

// ---------------------------------------------------------------- matches

function startMatch(a, b) {
  leaveQueue(a);
  leaveQueue(b);
  const seed = Math.floor(Math.random() * 2 ** 31);
  const match = new Match({ vessels: [a.vessel, b.vessel], seed });
  const m = { match, players: [a, b], last: performance.now(), sendAcc: 0, events: [], doneAt: 0, rematch: [false, false], id: nextId++ };
  a.match = m; a.side = 0;
  b.match = m; b.side = 1;
  matches.add(m);
  [a, b].forEach((c, side) => send(c, {
    t: 'start', side, seed,
    vessels: [publicVessel(a.vessel), publicVessel(b.vessel)],
    snap: match.snapshot(),
  }));
  console.log(`[match ${m.id}] ${a.vessel.name} (${a.vessel.loadout.weapon}) vs ${b.vessel.name} (${b.vessel.loadout.weapon})`);
  broadcastOnline();
}

function endMatch(m) {
  matches.delete(m);
  for (const c of m.players) {
    if (c.match === m) {
      send(c, { t: 'over', result: m.match.result, side: c.side });
      c.match = null;
      c.lastMatch = m;
    }
  }
  const r = m.match.result;
  console.log(`[match ${m.id}] over: ${r ? (r.winner < 0 ? 'draw' : m.players[r.winner].vessel.name + ' wins') : 'abandoned'} (${r?.reason ?? 'left'})`);
}

const STEP_MS = 1000 / 60;
setInterval(() => {
  const now = performance.now();
  for (const m of matches) {
    const dt = Math.min(0.1, (now - m.last) / 1000);
    m.last = now;
    m.match.update(dt, m.events);
    m.sendAcc += dt;
    if (m.sendAcc >= 1 / 30 || m.events.length) {
      m.sendAcc = 0;
      const msg = JSON.stringify({ t: 'snap', s: m.match.snapshot(), e: m.events });
      m.events = [];
      for (const c of m.players) if (c.match === m && c.ws.open) c.ws.send(msg);
    }
    if (m.match.phase === 'end') {
      if (!m.doneAt) m.doneAt = now;
      else if (now - m.doneAt > 3200) endMatch(m);
    }
    if (m.players.every((c) => c.match !== m || !c.ws.open)) matches.delete(m);
  }
}, STEP_MS);

// ---------------------------------------------------------------- messages

function onMessage(c, raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch { return; }
  switch (msg.t) {
    case 'hello': {
      const v = cleanVessel(msg.vessel);
      if (!v) { send(c, { t: 'error', text: 'That vessel could not be read. Train it once and try again.' }); return; }
      c.vessel = v;
      send(c, { t: 'welcome', id: c.id });
      broadcastOnline();
      break;
    }
    case 'queue': {
      if (!c.vessel || c.match) return;
      leaveQueue(c);
      const other = queue.find((o) => o !== c && o.ws.open);
      if (other) startMatch(other, c);
      else { queue.push(c); send(c, { t: 'queued' }); broadcastOnline(); }
      break;
    }
    case 'host': {
      if (!c.vessel || c.match) return;
      leaveQueue(c);
      c.room = makeCode();
      rooms.set(c.room, c);
      send(c, { t: 'room', code: c.room });
      break;
    }
    case 'join': {
      if (!c.vessel || c.match) return;
      const code = String(msg.code || '').toUpperCase().trim();
      const host = rooms.get(code);
      if (!host || !host.ws.open || host === c) { send(c, { t: 'error', text: `No one is waiting with code ${code || '(blank)'}. Check the code and try again.` }); return; }
      startMatch(host, c);
      break;
    }
    case 'cancel':
      leaveQueue(c);
      send(c, { t: 'cancelled' });
      broadcastOnline();
      break;
    case 'cmd':
      if (c.match) c.match.match.setCommand(c.side, Number(msg.card), Number(msg.x), Number(msg.y));
      break;
    case 'rematch': {
      const m = c.lastMatch;
      if (!m) return;
      const other = m.players[1 - c.side];
      m.rematch[c.side] = true;
      if (!other.ws.open || other.match) { send(c, { t: 'error', text: 'Your opponent has left.' }); return; }
      if (m.rematch[1 - c.side]) {
        c.lastMatch = other.lastMatch = null;
        startMatch(m.players[0], m.players[1]);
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
        const other = m.players[1 - c.side];
        if (other.match === m) send(other, { t: 'opponentLeft' });
      }
      break;
  }
}

server.on('upgrade', (req, socket) => {
  if (!req.url.startsWith('/ws')) { socket.destroy(); return; }
  handleUpgrade(req, socket, (ws) => {
    const c = { id: nextId++, ws, vessel: null, match: null, side: 0, room: null, lastMatch: null };
    clients.set(c.id, c);
    ws.on('message', (raw) => onMessage(c, raw));
    ws.on('close', () => {
      clients.delete(c.id);
      leaveQueue(c);
      if (c.match) {
        const other = c.match.players[1 - c.side];
        if (other.match === c.match) send(other, { t: 'opponentLeft' });
      }
      if (c.lastMatch) {
        const other = c.lastMatch.players[1 - c.side];
        if (other && !other.match) send(other, { t: 'opponentGone' });
      }
      broadcastOnline();
    });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Relay is running. Open http://localhost:${PORT}`);
});
