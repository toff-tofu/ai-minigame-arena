// Friends: two players who have both asked for it can see each other's progress
// and watch each other's fights.
//
// Each player keeps the ids they have asked in profile.journal.friends.added.
// Two players are friends when each has added the other, so there is no second
// copy of a friendship to fall out of step. Like the rest of the journal, it is
// only ever changed in place (see journal.js).

import { accountId, onlineAccount } from './accounts.js';
import { REPLAY_DAYS } from './replays.js';
import { levelFor } from '../public/js/sim/constants.js';
import { readDelveProgress } from '../public/js/sim/delve-unlocks.js';
import { dayKey, flameOn } from '../public/js/sim/today.js';
import { questCampUnlocks, QUEST_CAMPS } from '../public/js/sim/quest-data.js';
import { questStoneAttunements, QUEST_TIDESTONES } from '../public/js/sim/quest-sites.js';

const MAX_ADDED = 100;
const MAX_REFUSED = 300;
const FEED = 12;
const ACCOUNT = /^google-[\w-]{43}$/;
const MAX_BODY = 1024;

const whole = (n) => Math.max(0, Math.floor(Number(n) || 0));

// What friends may see of a save. Slot names are private, so only counts leave it.
export function progressOf(save) {
  const slots = Array.isArray(save?.slots) ? save.slots : save?.vessel ? [save] : [];
  const total = (key) => slots.reduce((sum, slot) => sum + whole(slot?.mind?.[key]), 0);
  const { open, beaten } = readDelveProgress(save?.progress?.delve, save?.settings?.delve?.dungeon);
  return { level: levelFor(whole(save?.progress?.xp)), vessels: slots.length, rounds: total('rounds'), lessons: total('combat'), delve: { open, beaten } };
}

export function createFriends({ ladder, createProfile, saveLadder, profileName, nameKey, rankOf, titleFor, questOf, doing }) {
  const profileOf = (id) => (typeof id === 'string' && ACCOUNT.test(id) && Object.hasOwn(ladder, id) ? ladder[id] : null);
  const added = (p) => p.journal?.friends?.added || {};
  const refused = (p) => p.journal?.friends?.refused || [];
  const hasAdded = (p, id) => Object.hasOwn(added(p), id);

  function bookOf(p) {
    const book = (p.journal ||= {}).friends ||= {};
    book.added ||= {};
    book.refused ||= [];
    return book;
  }

  const areFriends = (a, b) => hasAdded(a, b.id) && hasAdded(b, a.id);

  // Called with every save an account loads or stores.
  function noteProgress(id, save) {
    if (!save) return;
    const p = profileOf(id) ?? createProfile(id);
    const now = progressOf(save);
    if (JSON.stringify(p.journal?.progress) === JSON.stringify(now)) return;
    (p.journal ||= {}).progress = now;
    saveLadder(id);
  }

  // ---------------------------------------------------------------- what is shown

  const face = (p) => ({ id: p.id, name: profileName(p), look: p.look });

  function card(p) {
    return {
      ...face(p), doing: doing(p.id), seen: p.journal?.left || null,
      rating: p.rating, fights: p.fights, level: p.journal?.progress?.level ?? null,
    };
  }

  // A player's fights that can still be watched, newest first.
  function watchable(p) {
    const since = Date.now() - REPLAY_DAYS * 24 * 3600_000;
    return (p.history || []).filter((h) => h.replay && h.at > since)
      .map(({ at, mode, score, vs, delta, bot, replay }) => ({ at, mode, score, vs, delta, bot, replay }));
  }

  function view(p) {
    const friends = [], asked = [], feed = new Map();
    for (const id of Object.keys(added(p))) {
      const other = profileOf(id);
      if (!other) continue;
      if (!hasAdded(other, p.id)) { asked.push(face(other)); continue; }
      friends.push(card(other));
      // Two friends who fought each other share one replay, so it is listed once.
      for (const h of watchable(other)) if (!feed.has(h.replay)) feed.set(h.replay, { ...h, by: profileName(other) });
    }
    const requests = Object.values(ladder).filter((o) => hasAdded(o, p.id) && !hasAdded(p, o.id) && !refused(p).includes(o.id)).map(card);
    friends.sort((a, b) => !!b.doing - !!a.doing || (b.seen || 0) - (a.seen || 0));
    return { friends, asked, requests, feed: [...feed.values()].sort((a, b) => b.at - a.at).slice(0, FEED) };
  }

  function detail(p, friend) {
    const { journal: j = {} } = friend, day = dayKey(), quest = questOf(friend.id);
    const met = p.journal?.rivals?.[friend.id];
    const daily = j.daily?.day === day && j.daily.best !== null ? j.daily : null;
    return {
      ...card(friend), rank: rankOf(friend), best: friend.best, wins: friend.wins, losses: friend.losses, draws: friend.draws, kos: friend.kos, streak: friend.streak,
      progress: j.progress ?? null,
      flame: flameOn(j.flame, day), flameBest: j.flame?.best || 0,
      quest: { camps: questCampUnlocks(quest?.questCamps).size, allCamps: QUEST_CAMPS.length, stones: questStoneAttunements(quest?.questStones).size, allStones: QUEST_TIDESTONES.length },
      daily: daily && { best: daily.best, won: !!daily.won, replay: daily.replay },
      met: met ? { wins: met.w, losses: met.l, draws: met.d } : null,
      bots: Object.values(friend.bots || {}).filter((b) => b.fights).sort((a, b) => b.rating - a.rating).slice(0, 6)
        .map((b) => ({ name: b.name, look: b.look, loadout: b.loadout, rating: b.rating, wins: b.wins, losses: b.losses, title: titleFor(friend, b) })),
      recent: watchable(friend),
    };
  }

  // ---------------------------------------------------------------- changes

  const refuse = (status, text) => ({ status, text });

  function add(p, other) {
    const book = bookOf(p);
    if (!hasAdded(p, other.id) && Object.keys(book.added).length >= MAX_ADDED) return refuse(409, `You can have up to ${MAX_ADDED} friends and requests at once.`);
    book.added[other.id] ??= Date.now();
    book.refused = book.refused.filter((id) => id !== other.id);
    saveLadder(p.id);
    return { text: areFriends(p, other) ? `You and ${profileName(other)} are friends.` : `You asked ${profileName(other)} to be friends.` };
  }

  function addByName(p, name) {
    const key = typeof name === 'string' && name.length <= 60 ? nameKey(name) : '';
    if (!key) return refuse(400, 'Type your friend\'s username.');
    const found = Object.values(ladder).filter((o) => profileOf(o.id) && nameKey(profileName(o)) === key);
    // Stand-in names are not guaranteed to be unique. A chosen one is.
    const other = found.find((o) => o.username) ?? (found.length === 1 ? found[0] : null);
    if (found.length > 1 && !other) return refuse(409, 'Two players share that stand-in name. Ask your friend to pick a username in Draft, under Account.');
    if (!other) return refuse(404, 'No player has that username. Check the spelling, and that they have signed in to Skirry.');
    if (other === p) return refuse(400, 'That is your own username.');
    if (areFriends(p, other)) return refuse(409, `You and ${profileName(other)} are already friends.`);
    if (hasAdded(p, other.id)) return refuse(409, `You already asked ${profileName(other)}.`);
    return add(p, other);
  }

  function change(p, { act, id, name }) {
    if (act === 'add') return addByName(p, name);
    const other = profileOf(id);
    if (!other) return refuse(404, 'That player is gone.');
    const book = bookOf(p);
    switch (act) {
      case 'accept':
        if (!hasAdded(other, p.id)) return refuse(409, `${profileName(other)} took back their request.`);
        return add(p, other);
      // The player who asked is not told. Their request just never comes up again.
      case 'decline':
        if (!hasAdded(p, id) && !book.refused.includes(id)) book.refused = [...book.refused, id].slice(-MAX_REFUSED);
        saveLadder(p.id);
        return {};
      case 'cancel':
        // They may have accepted a moment ago. Ending a friendship takes 'remove'.
        if (!areFriends(p, other)) { delete book.added[id]; saveLadder(p.id); }
        return {};
      case 'remove':
        if (!areFriends(p, other)) return {};
        delete book.added[id];
        delete bookOf(other).added[p.id];
        saveLadder(p.id);
        saveLadder(id);
        return { text: `${profileName(other)} is no longer your friend.` };
    }
    return refuse(400, 'Skirry did not understand that.');
  }

  // ---------------------------------------------------------------- requests

  async function readBody(req) {
    let size = 0;
    const chunks = [];
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > MAX_BODY) { req.resume(); return null; }
      chunks.push(chunk);
    }
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString());
      return body && typeof body === 'object' ? body : null;
    } catch { return null; }
  }

  // GET /api/friends, GET /api/friends/<id> and POST /api/friends { act, id or name }.
  async function serve(req, res, path) {
    res.setHeader('Cache-Control', 'no-store');
    const reply = (status, body) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    const id = accountId(req);
    if (!id) return reply(401, {});
    // The page may still be showing an account that has since signed out.
    if (req.headers['x-skirry-account'] !== id) return reply(412, {});
    const me = () => ladder[id] ?? createProfile(id);
    if (req.method === 'GET') {
      if (!path) return reply(200, view(me()));
      const friend = profileOf(path);
      return friend && areFriends(me(), friend) ? reply(200, detail(me(), friend)) : reply(404, { text: 'You are no longer friends with this player.' });
    }
    if (req.method !== 'POST' || path) return res.writeHead(405, { Allow: path ? 'GET' : 'GET, POST' }).end();
    if (!onlineAccount(req)) return reply(403, {});
    if (req.headers['content-type'] !== 'application/json') return reply(415, {});
    const body = await readBody(req);
    if (!body) return reply(400, {});
    const { status = 200, text = '' } = change(me(), body);
    return reply(status, { text, ...view(me()) });
  }

  return { serve, noteProgress };
}
