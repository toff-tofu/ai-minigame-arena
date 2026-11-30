// Delve parties on the server: up to six players gather on a summoning circle
// (a party with a four-letter code), the leader picks a dungeon and how many
// house rivals fill the empty seats, and the server runs the dungeon and
// streams it to everyone in the party. Players only send card calls.

import { Dungeon, dungeonCardPick, MAX_PARTY } from '../public/js/sim/dungeon.js';
import { DUNGEON_BY_ID } from '../public/js/sim/bestiary.js';

export function createDelve({ send, rivals, makeCode }) {
  const parties = new Map(); // code -> party
  const runs = new Set();

  const humanVessel = (c) => ({ name: c.vessel.name, look: c.vessel.look, loadout: c.vessel.loadout, cards: c.vessel.cards, rules: c.vessel.rules, params: c.vessel.params });

  function partyState(p) {
    const taken = new Set(p.members.map((m) => m.vessel?.name));
    const bots = rivals.filter((r) => !taken.has(r.name)).slice(0, Math.max(0, Math.min(p.rivals, MAX_PARTY - p.members.length)));
    for (const c of p.members) {
      send(c, {
        t: 'dparty', code: p.code, leader: p.members[0] === c, dungeon: p.dungeon, rivals: p.rivals,
        members: p.members.map((m) => ({ name: m.vessel?.name || 'Vessel', look: m.vessel?.look, loadout: m.vessel?.loadout, you: m === c })),
        bots: bots.map((b) => b.name),
      });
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
    const humans = p.members.filter((c) => c.vessel);
    const taken = new Set(humans.map((c) => c.vessel.name));
    const bots = rivals.filter((r) => !taken.has(r.name)).slice(0, Math.max(0, Math.min(p.rivals, MAX_PARTY - humans.length)));
    const vessels = [...humans.map(humanVessel), ...bots.map((b) => ({ name: b.name, look: b.look, loadout: b.loadout, cards: b.cards, rules: b.rules, params: b.params, bot: true }))];
    const seed = Math.floor(Math.random() * 2 ** 31);
    const dungeon = new Dungeon({ vessels, dungeon: D.id, seed });
    const run = { dungeon, watchers: humans.slice(), sides: new Map(), last: performance.now(), sendAcc: 0, events: [], lastRoom: -1, botT: vessels.map(() => Math.random() * 1.5), doneAt: 0, vessels };
    humans.forEach((c, i) => { run.sides.set(c, i); c.drun = run; });
    runs.add(run);
    const pub = vessels.map((v) => ({ name: v.name, look: v.look, loadout: v.loadout, cards: (v.cards || []).map((x) => ({ name: x.name, sigil: x.sigil, target: x.target })), bot: !!v.bot }));
    const snap = dungeon.snapshot(true);
    run.lastRoom = dungeon.roomIndex;
    for (const c of humans) send(c, { t: 'dstart', side: run.sides.get(c), dungeon: D.id, seed, vessels: pub, snap });
    console.log(`[delve] ${D.name}: ${vessels.map((v) => v.name).join(', ')}`);
  }

  function endRun(run) {
    runs.delete(run);
    for (const c of run.watchers) {
      if (c.drun === run) {
        send(c, { t: 'dover', result: run.dungeon.result, side: run.sides.get(c) });
        c.drun = null;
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
      // Everyone left: nothing to show, so stop.
      if (!run.watchers.some((c) => c.drun === run && c.ws.open)) { runs.delete(run); }
    }
  }, 1000 / 60);

  function onMessage(c, msg) {
    switch (msg.t) {
      case 'dpCreate': {
        if (!c.vessel) return true;
        leave(c);
        const code = makeCode(parties);
        const p = { code, members: [c], dungeon: DUNGEON_BY_ID[msg.dungeon] ? msg.dungeon : 'grove', rivals: Math.max(0, Math.min(MAX_PARTY - 1, Number(msg.rivals) || 0)) };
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
        if (p.members.length >= MAX_PARTY) { send(c, { t: 'error', text: 'That circle already has six vessels.' }); return true; }
        if (p.members.some((m) => m.profile && c.profile && m.profile.id === c.profile.id)) { send(c, { t: 'error', text: 'You are already in that party from another tab.' }); return true; }
        leave(c);
        p.members.push(c);
        c.dparty = p;
        p.rivals = Math.min(p.rivals, MAX_PARTY - p.members.length);
        for (const m of p.members) if (m !== c) send(m, { t: 'note', text: `${c.vessel.name} joined the circle.` });
        partyState(p);
        return true;
      }
      case 'dpLeave': leave(c); return true;
      case 'dpSet': {
        const p = c.dparty;
        if (!p || p.members[0] !== c) return true;
        if (DUNGEON_BY_ID[msg.dungeon]) p.dungeon = msg.dungeon;
        if (msg.rivals !== undefined) p.rivals = Math.max(0, Math.min(MAX_PARTY - p.members.length, Number(msg.rivals) || 0));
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
    leave(c);
    c.drun = null;
  }

  // Re-send the circle after a player's vessel changes (a new hello).
  function refresh(c) { if (c.dparty) partyState(c.dparty); }

  return { onMessage, onClose, refresh };
}
