// Records fights as the snapshots that players already receive, so a replay
// shows exactly what happened in any browser and after any rules change.

import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const pack = promisify(gzip);
const FRAME_S = 1 / 15;
const MAX_CHARS = 6_000_000; // about ten times a long 5v5
const IN_MEMORY = 30;
export const REPLAY_DAYS = 7;
export const REPLAYS_KEPT = 500; // a full tournament makes about 80
export const REPLAY_ID = /^[a-z0-9]{9}[a-f0-9]{12}$/;

// Ids sort by age, so old replays can be found without reading them.
const stamp = (at) => at.toString(36).padStart(9, '0');
export const replayId = (at = Date.now()) => stamp(at) + randomBytes(6).toString('hex');

export class Tape {
  frames = [];
  events = [];
  size = 0;
  t = 0;
  next = 0;

  // Call after every match update with the real seconds that passed.
  add(dt, events, snapshot, last = false) {
    this.t += dt;
    if (events.length) this.events.push(...events);
    if (!last && this.t < this.next) return;
    this.next = this.t + FRAME_S;
    if (this.size > MAX_CHARS) return;
    const frame = `[${Math.round(this.t * 1000)},${JSON.stringify(snapshot())},${JSON.stringify(this.events)}]`;
    this.events = [];
    this.frames.push(frame);
    this.size += frame.length;
  }

  pack(about) {
    const text = `${JSON.stringify(about).slice(0, -1)},"frames":[${this.frames.join(',')}]}`;
    this.frames = [];
    return pack(text);
  }
}

// What a replay says about its fighters. Minds and rules stay private.
export const shownVessel = ({ name, owner, title, look, loadout, cards, team, maxHp }) => ({
  name, owner, title, look, loadout, team, maxHp, cards: (cards || []).map((c) => ({ name: c.name, sigil: c.sigil, target: c.target })),
});

export function createReplays(store) {
  const recent = new Map();

  async function save(id, body) {
    recent.set(id, body);
    if (recent.size > IN_MEMORY) recent.delete(recent.keys().next().value);
    try { await store.saveExtra('replay', id, body.toString('base64')); }
    catch (err) { console.warn('Could not save a replay:', err.code ?? err.name); }
  }

  async function prune(now = Date.now()) {
    try { await store.pruneExtra('replay', stamp(now - REPLAY_DAYS * 24 * 3600 * 1000), REPLAYS_KEPT); }
    catch (err) { console.warn('Could not clear old replays:', err.code ?? err.name); }
  }

  async function serve(req, res, id) {
    if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end();
    let body = REPLAY_ID.test(id) ? recent.get(id) : null;
    if (!body && REPLAY_ID.test(id)) {
      const saved = await store.readExtra('replay', id);
      if (saved) body = Buffer.from(saved, 'base64');
    }
    if (!body) return res.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
    // Every current browser accepts gzip.
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Cache-Control': 'private, max-age=86400' }).end(body);
  }

  return { save, prune, serve };
}
