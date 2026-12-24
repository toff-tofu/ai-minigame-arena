// Delve circles form by invite code or by searching for the same dungeon.
// Each player can bring two trained bots, within the circle's six seats.

import { randomUUID } from 'node:crypto';
import { Dungeon, dungeonCardPick, MAX_PARTY } from '../public/js/sim/dungeon.js';
import { DUNGEON_BY_ID } from '../public/js/sim/bestiary.js';

export const MAX_DELVE_BOTS = 2;
const SEARCH_MS = 60_000;
const JOIN_MS = 10_000;

export function createDelve({ send, makeCode, cleanVessel, blocked = () => false, onClear = () => {} }) {
  const parties = new Map(); // code -> party
  const searches = new Set();
  const runs = new Set();
  const results = new Map();
  const hasRun = (c) => [...runs].some((run) => !run.dungeon.result && run.watchers.some((p) => p.drun === run && (p === c || (c.account && p.account === c.account))));

  const botsOf = (c) => c.dbots || [];
  const seatCount = (p) => p.members.reduce((n, m) => n + 1 + botsOf(m).length, 0);
  const rosterOf = (client) => ({ client, vessel: client.vessel, bots: botsOf(client) });
  const samePlayer = (a, b) => a === b || (a.profile && a.profile.id === b.profile?.id);
  const cleanBots = (list) => (Array.isArray(list) ? list.slice(0, MAX_DELVE_BOTS) : [])
    .map((v) => cleanVessel(v)).filter(Boolean).map((v) => ({ ...v, study: null }));
  const validDungeon = (id) => typeof id === 'string' && Object.hasOwn(DUNGEON_BY_ID, id);
  const vesselState = ({ study, params, ...vessel }) => JSON.stringify(vessel);

  function resetReadiness(p) {
    p.ready.clear();
    p.revision++;
  }

  // Too many bots for the circle: the newest arrivals' bots stay behind first.
  function fit(p) {
    for (let i = p.members.length - 1; i >= 0 && seatCount(p) > MAX_PARTY; i--) {
      const m = p.members[i];
      while (botsOf(m).length && seatCount(p) > MAX_PARTY) m.dbots = botsOf(m).slice(0, -1);
    }
  }

  function circleMembers(roster, viewer, ready) {
    return roster.flatMap(({ client, vessel, bots }) => {
      const you = client === viewer;
      return [
        { name: vessel.name, owner: vessel.owner, look: vessel.look, loadout: vessel.loadout, you, ready: ready?.has(client) },
        ...bots.map((b) => ({ name: b.name, owner: vessel.owner || vessel.name, look: b.look, loadout: b.loadout, bot: true, mine: you })),
      ];
    });
  }

  function partyState(p) {
    const roster = p.members.map(rosterOf);
    for (const c of p.members) send(c, {
      t: 'dparty', code: p.code, leader: p.members[0] === c, dungeon: p.dungeon,
      members: circleMembers(roster, c, p.ready), ready: p.ready.has(c), revision: p.revision,
    });
  }

  function leave(c) {
    const p = c.dparty;
    if (!p) return;
    p.members = p.members.filter((m) => m !== c);
    resetReadiness(p);
    c.dparty = null;
    send(c, { t: 'dparty', code: null });
    if (!p.members.length) parties.delete(p.code);
    else { for (const m of p.members) send(m, { t: 'note', text: `${c.vessel?.name || 'A party member'} left the circle.` }); partyState(p); }
  }

  function start(dungeonId, roster) {
    const D = DUNGEON_BY_ID[dungeonId];
    const humans = roster.map(({ client }) => client);
    if (humans.some((c) => blocked(c, 'delve', false))) {
      for (const c of humans) {
        send(c, { t: 'dqState', phase: 'idle' });
        send(c, { t: 'error', text: 'Everyone must leave their active run before starting a delve.' });
      }
      return;
    }
    const vessels = roster.map(({ vessel }) => vessel);
    // Bots sit after every player, so the players keep the first seats.
    for (const { vessel, bots } of roster) for (const b of bots) vessels.push({ ...b, bot: true, study: null, owner: vessel.owner || vessel.name });
    const seed = Math.floor(Math.random() * 2 ** 31);
    const learn = vessels.flatMap((v, i) => v.study !== null && !v.bot ? [i] : []);
    const dungeon = new Dungeon({ vessels, dungeon: D.id, seed, learn });
    const publicVessels = vessels.map((v) => ({ name: v.name, owner: v.owner, look: v.look, loadout: v.loadout, cards: (v.cards || []).map((x) => ({ name: x.name, sigil: x.sigil, target: x.target })), bot: !!v.bot }));
    const run = { activity: randomUUID(), dungeonId: D.id, seed, dungeon, watchers: humans.slice(), sides: new Map(), last: performance.now(), sendAcc: 0, events: [], lastRoom: -1, botT: vessels.map(() => Math.random() * 1.5), doneAt: 0, vessels, publicVessels };
    humans.forEach((c, i) => { run.sides.set(c, i); c.drun = run; });
    runs.add(run);
    const snap = dungeon.snapshot(true);
    run.lastRoom = dungeon.roomIndex;
    for (const c of humans) {
      if (c.account) results.delete(c.account);
      send(c, runStart(run, c, snap));
    }
    console.log(`[delve] ${D.name}: ${vessels.map((v) => v.name).join(', ')}`);
  }

  function searchState(group, now) {
    for (const { client } of group.roster) send(client, {
      t: 'dqState', phase: group.roster.length > 1 ? 'matched' : 'searching',
      remainingMs: Math.max(0, group.deadline - now), members: circleMembers(group.roster, client),
    });
  }

  function finishSearches(now) {
    for (const group of searches) {
      if (now < group.deadline) continue;
      searches.delete(group);
      for (const { client } of group.roster) client.dsearch = null;
      if (group.roster.length > 1) start(group.dungeon, group.roster);
      else send(group.roster[0].client, { t: 'dqSolo', dungeon: group.dungeon });
    }
  }

  function fitsSearch(group, entry, dungeon) {
    return group.dungeon === dungeon && group.roster.every(({ client }) => !samePlayer(entry.client, client)) &&
      group.roster.reduce((seats, m) => seats + 1 + m.bots.length, 1 + entry.bots.length) <= MAX_PARTY;
  }

  function addToSearch(group, entry, now) {
    group.roster.push(entry);
    if (group.roster.length === 2) group.deadline = now + JOIN_MS;
    entry.client.dsearch = group;
  }

  function joinSearch(c, msg) {
    if (!c.vessel || c.dparty || c.drun || !validDungeon(msg.dungeon)) {
      send(c, { t: 'dqState', phase: 'idle' });
      send(c, { t: 'error', text: 'Could not start searching for an online delve.' });
      return;
    }
    if (c.dsearch) return;
    const now = performance.now();
    finishSearches(now);
    const bots = cleanBots(msg.bots);
    const entry = { client: c, vessel: c.vessel, bots, since: now };
    const group = [...searches].find((g) => fitsSearch(g, entry, msg.dungeon));
    if (group) addToSearch(group, entry, now);
    else {
      c.dsearch = { dungeon: msg.dungeon, roster: [entry], deadline: now + SEARCH_MS };
      searches.add(c.dsearch);
    }
    searchState(c.dsearch, now);
  }

  function leaveSearch(c) {
    const group = c.dsearch;
    if (!group) return;
    c.dsearch = null;
    group.roster = group.roster.filter(({ client }) => client !== c);
    if (!group.roster.length) searches.delete(group);
    else {
      const now = performance.now();
      if (group.roster.length === 1) group.deadline = group.roster[0].since + SEARCH_MS;
      // A departure can free seats for players already waiting for this dungeon.
      if (group.deadline > now) for (const waiting of searches) {
        if (waiting === group || waiting.roster.length !== 1 || waiting.deadline <= now) continue;
        const [entry] = waiting.roster;
        if (!fitsSearch(group, entry, waiting.dungeon)) continue;
        searches.delete(waiting);
        addToSearch(group, entry, now);
      }
      searchState(group, now);
    }
  }

  function runStart(run, c, snap, resumed = false) {
    const side = run.sides.get(c);
    return { t: 'dstart', activity: run.activity, resumed, side, study: run.vessels[side].study, dungeon: run.dungeonId, seed: run.seed, vessels: run.publicVessels, snap };
  }

  function endRun(run) {
    runs.delete(run);
    const snap = run.dungeon.snapshot(true);
    for (const c of run.watchers) {
      if (c.drun === run) {
        const side = run.sides.get(c);
        const end = { t: 'dover', activity: run.activity, result: run.dungeon.result, side, lessons: run.dungeon.experience?.lessonsFor(side) };
        if (c.account) results.set(c.account, { start: { ...runStart(run, c, snap, true), completed: true }, end });
        send(c, end);
        c.drun = null;
        if (!c.ws.open) leave(c);
      }
    }
  }

  setInterval(() => {
    const now = performance.now();
    finishSearches(now);
    for (const run of runs) {
      const dt = Math.min(0.1, (now - run.last) / 1000);
      run.last = now;
      const d = run.dungeon;
      // House rivals call their own cards.
      if (d.phase === 'fight') {
        run.vessels.forEach((v, i) => {
          if (!v.bot) return;
          run.botT[i] -= dt;
          if (run.botT[i] > 0) return;
          run.botT[i] = 1.5;
          const pick = dungeonCardPick(d.world, i, v);
          if (pick) d.setCommand(i, pick.card);
        });
      }
      const seen = run.events.length;
      d.update(dt, run.events);
      if (run.events.slice(seen).some((e) => e.type === 'clear')) for (const c of run.watchers) if (c.drun === run) onClear(c);
      run.sendAcc += dt;
      if (run.sendAcc >= 1 / 30 || run.events.length) {
        run.sendAcc = 0;
        const withLayout = d.roomIndex !== run.lastRoom;
        run.lastRoom = d.roomIndex;
        const msg = JSON.stringify({ t: 'dsnap', s: d.snapshot(withLayout), e: run.events });
        run.events = [];
        for (const c of run.watchers) if (c.drun === run && c.ws.open) c.ws.send(msg);
      }
      if (d.result) {
        if (!run.doneAt) run.doneAt = now;
        else if (now - run.doneAt > 400) endRun(run);
      }
      // Signed-in players can return until the end, even if the whole party disconnected.
      if (!run.watchers.some((c) => c.drun === run && (c.ws.open || c.account))) runs.delete(run);
    }
  }, 1000 / 60);

  function onMessage(c, msg) {
    switch (msg.t) {
      case 'dpCreate': {
        if (!c.vessel || c.drun || c.dsearch) return true;
        leave(c);
        const code = makeCode(parties);
        const p = { code, members: [c], dungeon: validDungeon(msg.dungeon) ? msg.dungeon : 'grove', ready: new Set(), revision: 0 };
        parties.set(code, p);
        c.dparty = p;
        partyState(p);
        return true;
      }
      case 'dpJoin': {
        if (!c.vessel || c.drun || c.dsearch) return true;
        const code = String(msg.code || '').toUpperCase().trim();
        const p = parties.get(code);
        if (!p || p.members.includes(c)) { send(c, { t: 'error', text: `No party is using code ${code || '(blank)'}. Check the code and try again.` }); return true; }
        if (seatCount(p) >= MAX_PARTY) { send(c, { t: 'error', text: 'That circle already has six vessels.' }); return true; }
        if (p.members.some((m) => samePlayer(m, c))) { send(c, { t: 'error', text: 'You are already in that party from another tab.' }); return true; }
        leave(c);
        p.members.push(c);
        c.dparty = p;
        fit(p);
        resetReadiness(p);
        for (const m of p.members) if (m !== c) send(m, { t: 'note', text: `${c.vessel.name} joined the circle.` });
        partyState(p);
        return true;
      }
      case 'dpLeave': leave(c); return true;
      case 'dpBots': {
        const previous = botsOf(c);
        c.dbots = cleanBots(msg.bots);
        if (c.dparty) {
          fit(c.dparty);
          if (previous.length !== c.dbots.length || previous.some((b, i) => vesselState(b) !== vesselState(c.dbots[i]))) resetReadiness(c.dparty);
          partyState(c.dparty);
        }
        return true;
      }
      case 'dpSet': {
        const p = c.dparty;
        if (!p || p.members[0] !== c || !validDungeon(msg.dungeon) || p.dungeon === msg.dungeon) return true;
        p.dungeon = msg.dungeon;
        resetReadiness(p);
        partyState(p);
        return true;
      }
      case 'dpReady': {
        if (msg.ready && blocked(c, 'delve')) return true;
        const p = c.dparty;
        if (!p || typeof msg.ready !== 'boolean' || msg.revision !== p.revision) return true;
        if (msg.ready && p.members.some((m) => m.drun || !m.ws.open)) {
          send(c, { t: 'error', text: 'Everyone must be connected and back at the circle to ready up.' });
          return true;
        }
        if (msg.ready) p.ready.add(c);
        else p.ready.delete(c);
        if (p.ready.size === p.members.length) {
          resetReadiness(p);
          start(p.dungeon, p.members.map(rosterOf));
        }
        partyState(p);
        return true;
      }
      case 'dqJoin':
        if (blocked(c, 'delve')) send(c, { t: 'dqState', phase: 'idle' });
        else joinSearch(c, msg);
        return true;
      case 'dqCancel':
        leaveSearch(c);
        send(c, { t: 'dqState', phase: 'idle' });
        return true;
      case 'dcmd': {
        const run = c.drun;
        if (run) run.dungeon.setCommand(run.sides.get(c), Number(msg.card), Number(msg.x), Number(msg.y));
        return true;
      }
      case 'dleave': {
        dismiss(c, msg.activity);
        if (!msg.activity || c.drun?.activity === msg.activity) c.drun = null;
        return true;
      }
    }
    return false;
  }

  function onClose(c) {
    leaveSearch(c);
    if (c.account && c.drun && runs.has(c.drun)) return;
    leave(c);
    c.drun = null;
  }

  // A signed-in player's fresh connection takes back the seat a dropped one left.
  function resume(c, activity) {
    if (!c.account || c.drun) return false;
    for (const run of runs) {
      const old = run.watchers.find((w) => w.drun === run && w.account === c.account && (!w.ws.open || run.activity === activity));
      if (!old) continue;
      const side = run.sides.get(old);
      run.watchers[run.watchers.indexOf(old)] = c;
      run.sides.delete(old);
      run.sides.set(c, side);
      old.drun = null;
      c.drun = run;
      const p = old.dparty;
      if (p) {
        if (c.dparty && c.dparty !== p) leave(c);
        p.members[p.members.indexOf(old)] = c;
        c.dparty = p;
        c.dbots = old.dbots;
        old.dparty = null;
      }
      send(c, runStart(run, c, run.dungeon.snapshot(true), true));
      if (p) partyState(p);
      console.log(`[delve] ${run.vessels[side].name} rejoined`);
      return true;
    }
    const completed = results.get(c.account);
    if (completed) {
      send(c, completed.start);
      send(c, completed.end);
      return true;
    }
    return false;
  }

  // A new study token describes the same vessel. Changes to the roster need a fresh vote.
  function refresh(c, previous) {
    if (!c.dparty) return;
    if (previous && vesselState(previous) !== vesselState(c.vessel)) resetReadiness(c.dparty);
    partyState(c.dparty);
  }

  function dismiss(c, id) {
    if (!id || !c.account) return;
    if (results.get(c.account)?.end.activity === id) results.delete(c.account);
    for (const run of runs) {
      if (run.activity !== id) continue;
      const watcher = run.watchers.find((p) => p.account === c.account && p.drun === run);
      if (watcher) watcher.drun = null;
      return;
    }
  }

  return { onMessage, onClose, refresh, resume, dismiss, hasRun };
}
