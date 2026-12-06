// A Quest expedition has one authoritative simulation. Every participant
// receives the same combat snapshot and an individual reward at the end.
import { randomUUID } from 'node:crypto';
import { QuestRun } from '../public/js/sim/quest.js';
import { QUEST_BY_ID, QUEST_START, QUEST_PARTY_LIMIT, partyMissions, questLoadout, questProgress, questUnlocked } from '../public/js/sim/quest-data.js';

const CAST_OFF_MS = 4500;
const RETAIN_MS = 20 * 60_000;

export function createQuest({ send, makeCode, cleanVessel, clock = () => performance.now(), pump = true }) {
  const parties = new Map();
  const searches = new Map();
  const runs = new Map();
  const seats = new Map();
  const error = (c, text) => send(c, { t: 'qError', text });
  const open = (c) => !!c?.ws.open;
  const canPlay = (c, mission) => c.quest && Object.hasOwn(QUEST_BY_ID, mission) && questUnlocked(QUEST_BY_ID[mission], c.quest.progress);
  const identity = (c, key) => c.account || (/^[0-9a-f]{32}$/i.test(key || '') ? `guest:${key}` : `socket:${c.id}`);
  const publicVessel = ({ name, look, loadout, cards }) => ({ name, look, loadout, cards });
  const choices = (party) => partyMissions(party.members.map((c) => c.quest.progress));

  function partyState(party) {
    const unlocked = choices(party);
    if (!unlocked.includes(party.mission)) party.mission = QUEST_START;
    for (const c of party.members) send(c, {
      t: 'qParty', code: party.code, mission: party.mission, unlocked, revision: party.revision,
      leader: party.members[0] === c, ready: party.ready.has(c),
      members: party.members.map((m) => ({
        ...publicVessel(m.quest.vessel), you: m === c, ready: party.ready.has(m),
      })),
    });
  }

  function resetParty(party) {
    party.ready.clear();
    party.revision += 1;
    partyState(party);
  }

  function leaveParty(c, tell = true) {
    const party = c.qParty;
    if (!party) return;
    c.qParty = null;
    party.members = party.members.filter((m) => m !== c);
    if (tell) send(c, { t: 'qParty', code: null });
    if (party.members.length) resetParty(party);
    else parties.delete(party.code);
  }

  function cancelSearch(c) {
    const search = c.qSearch;
    if (!search) return;
    c.qSearch = null;
    search.members = search.members.filter((m) => m !== c);
    if (!search.members.length) searches.delete(search.mission);
  }

  function startMessage(run, seat, snap, resumed = false) {
    return {
      t: 'qStart', id: run.id, seed: run.seed, mission: run.game.mission.id, side: seat.side,
      group: run.group, leader: run.leader === seat.side, resumed, completed: !!run.game.result,
      vessels: run.game.vessels.map(publicVessel), snap,
    };
  }

  function sendResult(run, seat) {
    send(seat.client, { t: 'qEnd', id: run.id, award: run.game.award(seat.side) });
  }

  function start(mission, clients, group) {
    const seed = Math.floor(Math.random() * 2 ** 31);
    const game = new QuestRun({
      mission, seed, vessels: clients.map((c) => c.quest.vessel), profiles: clients.map((c) => c.quest.progress),
    });
    const run = { id: randomUUID(), seed, game, group, leader: 0, last: clock(), acc: 0, events: [], seats: [], doneAt: null };
    run.seats = clients.map((client, side) => {
      const seat = { client, side, key: client.quest.key, run };
      client.qSeat = seat;
      seats.set(seat.key, seat);
      return seat;
    });
    runs.set(run.id, run);
    const snap = game.snapshot(true);
    for (const seat of run.seats) send(seat.client, startMessage(run, seat, snap));
  }

  function assignLeader(run) {
    const old = run.leader;
    if (open(run.seats[old]?.client)) return;
    const next = run.seats.find(({ client }) => open(client));
    if (!next || next.side === old) return;
    run.leader = next.side;
    for (const seat of run.seats) if (open(seat.client)) send(seat.client, { t: 'qLeader', leader: seat.side === run.leader });
  }

  function resume(c, id) {
    const seat = seats.get(c.quest.key);
    if (!seat || (id && id !== seat.run.id)) return false;
    const previous = seat.client;
    if (previous !== c) {
      previous.qSeat = null;
      if (open(previous)) error(previous, 'This expedition is open in another tab.');
      seat.client = c;
      if (seat.run.group === 'invite' && previous.qParty && !c.qParty) {
        const party = previous.qParty;
        const at = party.members.indexOf(previous);
        if (at >= 0) {
          party.members[at] = c;
          c.qParty = party;
          previous.qParty = null;
          resetParty(party);
        }
      }
    }
    c.qSeat = seat;
    send(c, startMessage(seat.run, seat, seat.run.game.snapshot(true), true));
    if (seat.run.game.result) sendResult(seat.run, seat);
    return true;
  }

  function clearSeat(c) {
    const seat = c.qSeat;
    if (!seat) return;
    c.qSeat = null;
    if (seats.get(seat.key) === seat) seats.delete(seat.key);
  }

  function finishSearch(search) {
    searches.delete(search.mission);
    const joined = search.members.filter(open);
    for (const c of search.members) c.qSearch = null;
    if (joined.length) start(search.mission, joined, 'seamless');
  }

  function advance(now = clock()) {
    for (const search of searches.values()) if (now >= search.until) finishSearch(search);
    for (const run of runs.values()) {
      const { game } = run;
      if (run.doneAt !== null) {
        if (now - run.doneAt < RETAIN_MS) continue;
        runs.delete(run.id);
        for (const seat of run.seats) if (seat.client.qSeat === seat) clearSeat(seat.client);
        continue;
      }
      const elapsed = Math.min(0.1, Math.max(0, (now - run.last) / 1000));
      run.last = now;
      assignLeader(run);
      if (game.phase === 'fork' && !run.seats.some(({ client }) => open(client)) && game.phaseT > 12) game.chooseRoute(false);
      game.update(elapsed, run.events);
      run.acc += elapsed;
      if (run.acc >= 1 / 24 || run.events.length || game.result) {
        run.acc = 0;
        const packet = { t: 'qSnap', id: run.id, snap: game.snapshot(), events: run.events };
        for (const seat of run.seats) if (open(seat.client) && seat.client.qSeat === seat) send(seat.client, packet);
        run.events = [];
      }
      if (!game.result) continue;
      run.doneAt = now;
      for (const seat of run.seats) if (seat.client.qSeat === seat) sendResult(run, seat);
    }
  }

  if (pump) setInterval(advance, 1000 / 60);

  function onMessage(c, msg) {
    if (msg.t === 'qHello') {
      const vessel = cleanVessel(msg.vessel);
      if (!vessel) { error(c, 'Quest could not read your vessel.'); return; }
      const progress = questProgress(msg.progress);
      const previous = c.quest;
      const key = previous?.key ?? identity(c, msg.key);
      const sanitized = questLoadout(vessel, progress);
      sanitized.lessons = Math.max(0, Math.min(10000, Number(msg.lessons) || 0));
      const updated = previous && JSON.stringify([previous.vessel.look, previous.vessel.loadout, previous.progress.completed, previous.progress.found]) !==
        JSON.stringify([sanitized.look, sanitized.loadout, progress.completed, progress.found]);
      c.quest = { vessel: sanitized, progress, key };
      if (msg.resume) {
        if (resume(c, msg.activity)) return;
        if (msg.activity) send(c, { t: 'qMissing', id: msg.activity });
      }
      if (c.qParty && previous) {
        if (updated) resetParty(c.qParty);
        else if (previous.vessel.name !== sanitized.name) partyState(c.qParty);
      }
      send(c, { t: 'qWelcome' });
      return;
    }

    if (!c.quest) return;
    const seat = c.qSeat;
    if (seat) {
      const { run, side } = seat;
      if (msg.id !== run.id) return;
      if (msg.t === 'qAck' && run.game.result) {
        const award = run.game.award(side);
        const progress = c.quest.progress;
        if (award.won && !progress.completed.includes(award.mission)) progress.completed.push(award.mission);
        if (award.found && !progress.found.includes(award.found)) progress.found.push(award.found);
        progress.items = [...new Set([...progress.items, ...award.items])];
        clearSeat(c);
        if (c.qParty) resetParty(c.qParty);
      }
      if (run.game.result) return;
      if (msg.t === 'qCard') run.game.command(side, msg.card, msg.x, msg.y);
      if (msg.t === 'qRoute' && side === run.leader) run.game.chooseRoute(msg.branch);
      if (msg.t === 'qCollect') run.game.collect(side, msg.drop);
      if (msg.t === 'qEquip' && !run.game.equip(side, msg.item)) error(c, 'You can equip items while out of combat.');
      return;
    }

    if (msg.t === 'qCancel') {
      cancelSearch(c);
      send(c, { t: 'qDeparting', active: false });
      return;
    }
    if (c.qSearch) return;
    switch (msg.t) {
      case 'qQueue': {
        if (c.qParty || !canPlay(c, msg.mission)) { error(c, 'Choose an unlocked mission before departing.'); return; }
        if (seats.has(c.quest.key)) { resume(c); return; }
        let search = searches.get(msg.mission);
        if (search?.members.some((m) => m.quest.key === c.quest.key)) { error(c, 'This vessel is already departing.'); return; }
        if (!search) {
          search = { mission: msg.mission, members: [], until: clock() + CAST_OFF_MS };
          searches.set(msg.mission, search);
        }
        search.members.push(c);
        c.qSearch = search;
        send(c, { t: 'qDeparting', active: true });
        if (search.members.length >= QUEST_PARTY_LIMIT) finishSearch(search);
        break;
      }
      case 'qCreate': {
        if (c.qParty || seats.has(c.quest.key)) return;
        const code = makeCode(parties);
        const party = { code, members: [c], ready: new Set(), revision: 0,
          mission: canPlay(c, msg.mission) ? msg.mission : QUEST_START };
        c.qParty = party;
        parties.set(code, party);
        partyState(party);
        break;
      }
      case 'qJoin': {
        const party = parties.get(String(msg.code || '').trim().toUpperCase());
        if (!party || party.members.length >= QUEST_PARTY_LIMIT) { error(c, 'That Quest party is unavailable.'); return; }
        if (c.qParty || seats.has(c.quest.key) || party.members.some((m) => m.quest.key === c.quest.key)) { error(c, 'This vessel is already in a Quest party.'); return; }
        if (party.members.some((m) => m.qSeat)) { error(c, 'That party is already on an expedition.'); return; }
        c.qParty = party;
        party.members.push(c);
        resetParty(party);
        break;
      }
      case 'qLeave': leaveParty(c); break;
      case 'qSelect': {
        const party = c.qParty;
        if (party?.members[0] !== c || !choices(party).includes(msg.mission) || party.mission === msg.mission) return;
        party.mission = msg.mission;
        resetParty(party);
        break;
      }
      case 'qReady': {
        const party = c.qParty;
        if (!party || party.revision !== msg.revision || typeof msg.ready !== 'boolean') return;
        if (!choices(party).includes(party.mission) || party.members.some((m) => !open(m) || m.qSeat || seats.has(m.quest.key))) {
          error(c, 'Everyone must be back at the pier with this mission unlocked.');
          return;
        }
        if (msg.ready) party.ready.add(c);
        else party.ready.delete(c);
        if (party.ready.size === party.members.length) {
          start(party.mission, party.members, 'invite');
          resetParty(party);
        } else partyState(party);
        break;
      }
    }
  }

  function onClose(c) {
    cancelSearch(c);
    if (!c.qSeat) leaveParty(c, false);
    else {
      if (c.qParty) resetParty(c.qParty);
      assignLeader(c.qSeat.run);
    }
  }

  return { onMessage, onClose, advance };
}
