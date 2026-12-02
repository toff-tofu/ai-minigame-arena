// Delve parties on the server: up to six players gather on a summoning circle
// (a party with a four-letter code), the leader picks a dungeon, and the server
// runs the dungeon and streams it to everyone in the party. Players only send
// card calls. House rivals never take a seat, but each player may bring up to
// two of their own trained bots, which call their own cards.

import { Dungeon, dungeonCardPick, MAX_PARTY } from '../public/js/sim/dungeon.js';
import { DUNGEON_BY_ID } from '../public/js/sim/bestiary.js';

export const MAX_DELVE_BOTS = 2;
// A player who drops out of a running descent (a page reload) keeps their seat this long.
const REJOIN_GRACE_MS = Number(process.env.SKIRRY_REJOIN_GRACE ?? 20) * 1000;

export function createDelve({ send, makeCode, cleanVessel }) {
  const parties = new Map(); // code -> party
  const runs = new Set();

  const botsOf = (c) => c.dbots || [];
  const holdingSeat = (c, now) => !c.ws.open && c.dleftAt && now - c.dleftAt < REJOIN_GRACE_MS;
  const watching = (c, run, now) => c.drun === run && (c.ws.open || holdingSeat(c, now));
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
    const run = { dungeonId: D.id, seed, dungeon, watchers: humans.slice(), sides: new Map(), last: performance.now(), sendAcc: 0, events: [], lastRoom: -1, botT: vessels.map(() => Math.random() * 1.5), doneAt: 0, vessels };
    humans.forEach((c, i) => { run.sides.set(c, i); c.drun = run; });
    runs.add(run);
    const pub = vessels.map((v) => ({ name: v.name, owner: v.owner, look: v.look, loadout: v.loadout, cards: (v.cards || []).map((x) => ({ name: x.name, sigil: x.sigil, target: x.target })), bot: !!v.bot }));
    const snap = dungeon.snapshot(true);
    run.lastRoom = dungeon.roomIndex;
    for (const c of humans) {
      const side = run.sides.get(c);
      send(c, { t: 'dstart', side, study: vessels[side].study, dungeon: D.id, seed, vessels: pub, snap });
    }
    console.log(`[delve] ${D.name}: ${vessels.map((v) => v.name).join(', ')}`);
  }

  function endRun(run) {
    runs.delete(run);
    for (const c of run.watchers) {
      if (c.drun === run) {
        const side = run.sides.get(c);
        send(c, { t: 'dover', result: run.dungeon.result, side, lessons: run.dungeon.experience?.lessonsFor(side) });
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
      // Someone dropped and did not come back in time: let their seat go.
      for (const c of run.watchers) if (c.drun === run && !c.ws.open && !holdingSeat(c, now)) { c.drun = null; leave(c); }
      // Everyone left: nothing to show, so stop.
      if (!run.watchers.some((c) => watching(c, run, now))) { runs.delete(run); }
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
        // Its vessel keeps fighting on its usual habits; the player just stops watching.
        c.drun = null;
        return true;
      }
    }
    return false;
  }

  function onClose(c) {
    // Mid-descent, hold the seat (and the circle) in case this is a reload.
    if (c.account && c.drun && runs.has(c.drun)) { c.dleftAt = performance.now(); return; }
    leave(c);
    c.drun = null;
  }

  // A signed-in player's fresh connection takes back the seat a dropped one left.
  function resume(c) {
    if (!c.account || c.drun) return false;
    const now = performance.now();
    for (const run of runs) {
      const old = run.watchers.find((w) => w.drun === run && w.account === c.account && holdingSeat(w, now));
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
      const v = run.vessels;
      const pub = v.map((x) => ({ name: x.name, owner: x.owner, look: x.look, loadout: x.loadout, cards: (x.cards || []).map((k) => ({ name: k.name, sigil: k.sigil, target: k.target })), bot: !!x.bot }));
      send(c, { t: 'dstart', resumed: true, side, study: v[side].study, dungeon: run.dungeonId, seed: run.seed, vessels: pub, snap: run.dungeon.snapshot(true) });
      run.lastRoom = -1;
      if (p) partyState(p);
      console.log(`[delve] ${v[side].name} rejoined`);
      return true;
    }
    return false;
  }

  // Re-send the circle after a player's vessel changes (a new hello).
  function refresh(c) { if (c.dparty) partyState(c.dparty); }

  return { onMessage, onClose, refresh, resume };
}
