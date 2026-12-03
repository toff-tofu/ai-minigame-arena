// Delve parties on the server: up to six players gather on a summoning circle
// (a party with a four-letter code), the leader picks a dungeon, and the server
// runs the dungeon and streams it to everyone in the party. Players only send
// card calls. House rivals never take a seat, but each player may bring up to
// two of their own trained bots, which call their own cards.

import { randomUUID } from 'node:crypto';
import { Dungeon, dungeonCardPick, MAX_PARTY } from '../public/js/sim/dungeon.js';
import { DUNGEON_BY_ID } from '../public/js/sim/bestiary.js';

export const MAX_DELVE_BOTS = 2;
export function createDelve({ send, makeCode, cleanVessel }) {
  const parties = new Map(); // code -> party
  const runs = new Set();
  const results = new Map();

  const botsOf = (c) => c.dbots || [];
  const seatCount = (p) => p.members.reduce((n, m) => n + 1 + botsOf(m).length, 0);

  // Too many bots for the circle: the newest arrivals' bots stay behind first.
  function fit(p) {
    for (let i = p.members.length - 1; i >= 0 && seatCount(p) > MAX_PARTY; i--) {
      const m = p.members[i];
      while (botsOf(m).length && seatCount(p) > MAX_PARTY) m.dbots = botsOf(m).slice(0, -1);
    }
  }

  function partyState(p) {
    fit(p);
    for (const c of p.members) {
      const members = [];
      for (const m of p.members) {
        const owner = m.vessel?.owner || m.vessel?.name || 'Vessel';
        members.push({ name: m.vessel?.name || 'Vessel', owner: m.vessel?.owner, look: m.vessel?.look, loadout: m.vessel?.loadout, you: m === c });
        for (const b of botsOf(m)) members.push({ name: b.name, owner, look: b.look, loadout: b.loadout, bot: true, mine: m === c });
      }
      send(c, { t: 'dparty', code: p.code, leader: p.members[0] === c, dungeon: p.dungeon, members });
    }
  }

  function leave(c) {
    const p = c.dparty;
    if (!p) return;
    p.members = p.members.filter((m) => m !== c);
    c.dparty = null;
    send(c, { t: 'dparty', code: null });
    if (!p.members.length) parties.delete(p.code);
    else { for (const m of p.members) send(m, { t: 'note', text: `${c.vessel?.name || 'A party member'} left the circle.` }); partyState(p); }
  }

  function start(p) {
    const D = DUNGEON_BY_ID[p.dungeon] || DUNGEON_BY_ID.grove;
    fit(p);
    const humans = p.members.filter((c) => c.vessel);
    const vessels = humans.map((c) => c.vessel);
    // Bots sit after every player, so the players keep the first seats.
    for (const c of humans) for (const b of botsOf(c)) vessels.push({ ...b, bot: true, study: null, owner: c.vessel.owner || c.vessel.name });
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
      d.update(dt, run.events);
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
        if (!c.vessel) return true;
        leave(c);
        const code = makeCode(parties);
        const p = { code, members: [c], dungeon: DUNGEON_BY_ID[msg.dungeon] ? msg.dungeon : 'grove' };
        parties.set(code, p);
        c.dparty = p;
        partyState(p);
        return true;
      }
      case 'dpJoin': {
        if (!c.vessel) return true;
        const code = String(msg.code || '').toUpperCase().trim();
        const p = parties.get(code);
        if (!p || p.members.includes(c)) { send(c, { t: 'error', text: `No party is using code ${code || '(blank)'}. Check the code and try again.` }); return true; }
        if (seatCount(p) >= MAX_PARTY) { send(c, { t: 'error', text: 'That circle already has six vessels.' }); return true; }
        if (p.members.some((m) => m.profile && c.profile && m.profile.id === c.profile.id)) { send(c, { t: 'error', text: 'You are already in that party from another tab.' }); return true; }
        leave(c);
        p.members.push(c);
        c.dparty = p;
        for (const m of p.members) if (m !== c) send(m, { t: 'note', text: `${c.vessel.name} joined the circle.` });
        partyState(p);
        return true;
      }
      case 'dpLeave': leave(c); return true;
      case 'dpBots': {
        const list = Array.isArray(msg.bots) ? msg.bots.slice(0, MAX_DELVE_BOTS) : [];
        c.dbots = list.map((v) => cleanVessel(v)).filter(Boolean).map((v) => ({ ...v, study: null }));
        if (c.dparty) partyState(c.dparty);
        return true;
      }
      case 'dpSet': {
        const p = c.dparty;
        if (!p || p.members[0] !== c) return true;
        if (DUNGEON_BY_ID[msg.dungeon]) p.dungeon = msg.dungeon;
        partyState(p);
        return true;
      }
      case 'dpStart': {
        const p = c.dparty;
        if (!p || p.members[0] !== c) { send(c, { t: 'error', text: 'Only the party leader can begin the descent.' }); return true; }
        if (p.members.some((m) => m.drun)) { send(c, { t: 'error', text: 'Someone in the party is still in a dungeon.' }); return true; }
        start(p);
        return true;
      }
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

  // Re-send the circle after a player's vessel changes (a new hello).
  function refresh(c) { if (c.dparty) partyState(c.dparty); }

  function dismiss(c, id) {
    if (id && results.get(c.account)?.end.activity === id) results.delete(c.account);
  }

  return { onMessage, onClose, refresh, resume, dismiss };
}
