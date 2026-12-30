// Player counts for the game's owner: how many people play, how far new players
// get, which modes they pick and which dungeons they beat.
//
// Browsers send names and numbers, never who sent them. Only daily totals are
// kept, so nothing here can say what one player did. GET answers the owner alone.

import { dayKey } from '../public/js/sim/today.js';

const KEY = /^(visit|mode\.(train|quest|fight|delve)|play\.[a-z\d-]{1,24}\.[a-z\d-]{1,24}|new\.[a-z]{1,12}|dungeon\.[a-z\d-]{1,40}\.(start|win|lose|rooms|tried|beat))$/i;
const DAY = /^\d{4}-\d\d-\d\d$/;
const DAY_MS = 24 * 3600_000;
const MAX_BYTES = 4096;
const MAX_EVENTS = 40;
const MAX_N = 50;
const MAX_KEYS = 400; // different names in one day, so junk cannot pile up
const COHORT_DAYS = 90; // how long after arriving a new player's steps still count
const WINDOW_MS = 10 * 60_000;
const PER_WINDOW = 600; // posts from one address, high enough for a school

export const addTotals = (totals, more) => {
  const out = { ...totals };
  for (const [key, n] of Object.entries(more)) {
    if (Object.hasOwn(out, key) || Object.keys(out).length < MAX_KEYS) out[key] = (out[key] || 0) + n;
  }
  return out;
};

// Reads what a browser sent. A new player's steps belong to the day they
// arrived. Everything else belongs to today.
export function readEvents(body, now = Date.now()) {
  if (!Array.isArray(body?.events)) return null;
  const today = dayKey(now), oldest = dayKey(now - COHORT_DAYS * DAY_MS);
  return body.events.slice(0, MAX_EVENTS).flatMap((event) => {
    if (!Array.isArray(event)) return [];
    const [key, n, day] = event;
    if (typeof key !== 'string' || !KEY.test(key) || !Number.isInteger(n) || n < 1 || n > MAX_N) return [];
    if (!key.startsWith('new.')) return [[today, key, n]];
    return typeof day === 'string' && DAY.test(day) && day >= oldest && day <= today ? [[day, key, n]] : [];
  });
}

export function createCounts({ store, ladder, live, isOwner }) {
  let pending = new Map(); // day -> { name: count }, not saved yet
  let saving = Promise.resolve();
  let posts = new Map(), windowEnds = 0;

  function add(day, key, n) {
    const totals = pending.get(day) ?? {};
    if (Object.hasOwn(totals, key) || Object.keys(totals).length < MAX_KEYS) totals[key] = (totals[key] || 0) + n;
    pending.set(day, totals);
  }

  function flush() {
    saving = saving.then(async () => {
      const batch = pending;
      pending = new Map();
      for (const [day, totals] of batch) {
        try { await store.addCounts(day, totals); }
        catch (err) {
          console.warn('Could not save the player counts:', err.code ?? err.message);
          for (const [key, n] of Object.entries(totals)) add(day, key, n);
        }
      }
    });
    return saving;
  }

  function allowed(req) {
    const now = Date.now();
    if (now >= windowEnds) { posts = new Map(); windowEnds = now + WINDOW_MS; }
    const address = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket.remoteAddress;
    const n = (posts.get(address) || 0) + 1;
    posts.set(address, n);
    return n <= PER_WINDOW;
  }

  const sameSite = (req) => {
    try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
  };

  async function receive(req, res) {
    if (!sameSite(req)) return res.writeHead(403).end();
    if (!allowed(req)) return res.writeHead(429).end();
    let size = 0;
    const chunks = [];
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > MAX_BYTES) { req.resume(); return res.writeHead(413).end(); }
      chunks.push(chunk);
    }
    let events = null;
    try { events = readEvents(JSON.parse(Buffer.concat(chunks).toString())); } catch { /* not JSON */ }
    if (!events) return res.writeHead(400).end();
    for (const event of events) add(...event);
    return res.writeHead(204).end();
  }

  // What the server already knows about signed-in players.
  function accounts(now) {
    const all = Object.values(ladder).filter((p) => p.id?.startsWith('google-'));
    const seen = (days) => all.filter((p) => now - (p.journal?.left ?? 0) < days * DAY_MS).length;
    const joined = {};
    for (const p of all) if (Number.isFinite(p.joined)) joined[dayKey(p.joined)] = (joined[dayKey(p.joined)] || 0) + 1;
    return { total: all.length, day: seen(1), week: seen(7), month: seen(30), joined };
  }

  async function serve(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'POST') return receive(req, res);
    if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET, POST' }).end();
    if (!isOwner(req)) return res.writeHead(404).end();
    await flush();
    const now = Date.now();
    return res.writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ today: dayKey(now), live: live(), accounts: accounts(now), days: await store.readCounts() }));
  }

  setInterval(() => { if (pending.size) void flush(); }, 15_000).unref();
  return { serve, flush };
}
