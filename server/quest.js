import { randomUUID } from 'node:crypto';
import { QuestWorld } from '../public/js/sim/quest.js';
import { QUEST_SEED, QUEST_SQUAD_LIMIT, QUEST_START_CAMP, questCampUnlocks } from '../public/js/sim/quest-data.js';
import { questStoneAttunements } from '../public/js/sim/quest-sites.js';

const TICK_MS = 1000 / 60;
const SNAP_EVERY = 4;
const REJOIN_MS = 25_000;
const REWARD_MS = 20 * 60_000;
const PACKET_BACKLOG = 128 * 1024;
const CHAT_GAP_MS = 900;
const CHAT_LENGTH = 140;
const ROSTER_EVERY = 12;

// Chat is plain text: no control characters, single spaces, a short line.
export function cleanChat(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_LENGTH);
}

export function createQuest({ send, cleanVessel, accountName = () => '', journal = new Map(), blocked = () => false, clock = () => performance.now(), pump = true, seed = QUEST_SEED }) {
  const world = new QuestWorld(seed, {
    onCampDiscovered: (squad, camp) => publishDiscovery(squad, { t: 'qCamps', camps: [...squad.camps], discovered: camp.id }),
    onStoneAttuned: (squad) => publishDiscovery(squad, { t: 'qStones', stones: [...squad.stones] }),
    onPassageOpened: (squad) => journal.set(squad.key, { ...journal.get(squad.key), questPassages: [...squad.passages] }),
  });
  const sessions = new Map();
  const observers = new Map();
  const receipts = new Map();
  // Offset broadcasts so one tick doesn't have to serialize the whole server.
  const history = Array.from({ length: SNAP_EVERY }, () => []);
  let last = clock(), nextPrune = last, elapsed = 0, frames = 0, nextPhase = 0;

  const error = (client, text) => send(client, { t: 'qError', text });
  const clientKey = (c, token) => c.account || (/^[a-f0-9]{32}$/i.test(String(token || '')) ? `guest:${token}` : null);
  const hasRun = (c) => {
    const key = c.account || c.questKey;
    return !!key && (sessions.has(key) || !!journal.get(key)?.questRun);
  };

  function publishDiscovery(squad, message) {
    const key = squad.key;
    journal.set(key, { ...journal.get(key), questCamps: [...squad.camps], questStones: [...squad.stones] });
    const client = sessions.get(squad.key)?.client;
    if (client?.ws.open) send(client, message);
  }

  function pushRewards(session, now) {
    const { xp, lessons } = world.takeRewards(session.squad);
    if (!xp && !lessons.length) return;
    if (!receipts.has(session.key)) receipts.set(session.key, []);
    const batch = { t: 'qReward', id: randomUUID(), xp, lessons };
    receipts.get(session.key).push({ batch, expires: now + REWARD_MS });
    if (session.client?.ws.open) send(session.client, batch);
  }

  function pending(client) {
    for (const { batch } of receipts.get(client.questKey) || []) send(client, batch);
  }

  function save(session) {
    const { key, squad, id } = session;
    journal.set(key, {
      ...journal.get(key), questCamps: [...squad.camps], questStones: [...squad.stones], questPassages: [...squad.passages],
      questRun: { id, squad: world.saveSquad(squad), rewards: (receipts.get(key) ?? []).map(({ batch }) => batch) },
    });
  }

  function restore(key, client, saved, now) {
    if (!saved?.questRun) return null;
    const { id, squad, rewards } = saved.questRun;
    const opened = world.loadSquad(key, squad, (client.account && accountName(client.account)) || 'Guest',
      saved.questCamps, saved.questStones, saved.questPassages);
    if (!opened) { journal.set(key, { ...saved, questRun: null }); return null; }
    if (!receipts.has(key) && rewards?.length) {
      receipts.set(key, rewards.map((batch) => ({ batch, expires: now + REWARD_MS })));
    }
    return newSession(key, opened, id);
  }

  function newSession(key, squad, id = randomUUID()) {
    const session = { id, key, squad, phase: nextPhase++ % SNAP_EVERY, client: null, deadline: null, known: new Set(), sent: 0, spoke: -Infinity };
    sessions.set(key, session);
    return session;
  }

  function squadVessels(picks, read) {
    if (!Array.isArray(picks) || picks.length < 1 || picks.length > QUEST_SQUAD_LIMIT) return null;
    const vessels = picks.map(read);
    if (vessels.some((v) => !v?.botId) || new Set(vessels.map((v) => v.botId)).size !== vessels.length) return null;
    return vessels;
  }

  function snapshot(session, sourceEvents = [], starting = false, rosterChanged = false) {
    const c = session.client;
    if (!c?.ws.open || (!starting && !rosterChanged && c.ws.socket?.writableLength > PACKET_BACKLOG)) return;
    const next = world.snapshot(session.squad, sourceEvents);
    const known = session.known;
    const all = next.metadata;
    next.metadata = all.filter(([id]) => !known.has(id));
    session.known = new Set(all.map(([id]) => id));
    // Everyone's position is only needed for the chart, so it travels about once a second.
    const everyone = starting || session.sent++ % ROSTER_EVERY === 0 ? world.roster(session.squad) : undefined;
    send(c, {
      t: starting ? 'qStart' : 'qSnap', ...next,
      ...(everyone && { players: everyone }),
      ...(starting && { seed, instance: session.id }),
      ...((starting || rosterChanged) && { roster: session.squad.members.map(({ spec: { botId, study, name, look, loadout, cards } }) => ({
        botId, study, name, look, loadout, cards: cards?.map(({ name, sigil, target }) => ({ name, sigil, target })) ?? [],
      })), rosterChanged }),
    });
  }

  function connect(client, session) {
    if (session.client && session.client !== client) {
      send(session.client, { t: 'qTransferred', instance: session.id });
      session.client.questSession = null;
    }
    session.client = client;
    session.known.clear();
    session.deadline = null;
    client.questSession = session;
    snapshot(session, [], true);
  }

  function remove(session, now, parked = false) {
    pushRewards(session, now);
    if (parked) save(session);
    else if (journal.get(session.key)?.questRun) journal.set(session.key, { ...journal.get(session.key), questRun: null });
    world.removeSquad(session.key);
    sessions.delete(session.key);
    if (session.client) session.client.questSession = null;
  }

  function advance(now = clock()) {
    elapsed += Math.max(0, now - last);
    last = now;
    for (const session of sessions.values()) if (session.deadline !== null && now >= session.deadline) remove(session, now, true);
    if (now >= nextPrune) {
      nextPrune = now + 30_000;
      for (const [key, batches] of receipts) {
        const remain = batches.filter(({ expires }) => expires > now);
        if (remain.length) receipts.set(key, remain);
        else receipts.delete(key);
      }
    }
    if (!sessions.size) {
      const ticks = Math.floor(elapsed / TICK_MS);
      world.idle(ticks);
      elapsed -= ticks * TICK_MS;
      for (const batch of history) batch.length = 0;
      return;
    }
    elapsed = Math.min(TICK_MS * 5, elapsed);
    while (elapsed >= TICK_MS) {
      elapsed -= TICK_MS;
      frames++;
      const phase = frames % SNAP_EVERY;
      history[phase] = [...world.tick()];
      let recent;
      for (const session of sessions.values()) {
        if (phase !== session.phase) continue;
        recent ??= Array.from({ length: SNAP_EVERY }, (_, i) => history[(phase + 1 + i) % SNAP_EVERY]).flat();
        snapshot(session, recent);
        if ((frames - phase) % 240 === 0) pushRewards(session, now);
      }
    }
  }

  if (pump) setInterval(advance, 1000 / 60);

  function onMessage(client, msg) {
    if (msg.t === 'qHello') {
      const key = client.questKey || clientKey(client, msg.key);
      if (!key) { error(client, 'Quest could not identify this connection.'); return; }
      client.questKey = key;
      if (!observers.has(key)) observers.set(key, new Set());
      observers.get(key).add(client);
      const saved = journal.get(key);
      const session = sessions.get(key) ?? (msg.resume && !blocked(client, 'quest', false) ? restore(key, client, saved, clock()) : null);
      send(client, {
        t: 'qWelcome', seed,
        camps: [...(session?.squad.camps ?? questCampUnlocks(saved?.questCamps))],
        stones: [...(session?.squad.stones ?? questStoneAttunements(saved?.questStones))],
        instance: session?.id ?? journal.get(key)?.questRun?.id,
      });
      if (msg.resume && session && session.client !== client &&
          (!session.client?.ws.open || msg.instance === session.id) && !blocked(client, 'quest', false)) connect(client, session);
      else if (msg.instance && !session && !journal.get(key)?.questRun) send(client, { t: 'qExit' });
      if (!session || session.client === client) pending(client);
      return;
    }

    if (!client.questKey) return;
    const session = client.questSession;
    if (msg.t === 'qAck') {
      const batches = receipts.get(client.questKey);
      if (!batches || typeof msg.id !== 'string') return;
      const remaining = batches.filter(({ batch }) => batch.id !== msg.id);
      if (remaining.length) receipts.set(client.questKey, remaining);
      else receipts.delete(client.questKey);
      const saved = journal.get(client.questKey);
      if (saved?.questRun?.rewards?.some(({ id }) => id === msg.id)) {
        journal.set(client.questKey, { ...saved, questRun: { ...saved.questRun, rewards: saved.questRun.rewards.filter(({ id }) => id !== msg.id) } });
      }
      return;
    }
    if (msg.t === 'qEnter') {
      if (blocked(client, 'quest')) return;
      const saved = journal.get(client.questKey);
      const existing = sessions.get(client.questKey) ?? restore(client.questKey, client, saved, clock());
      if (existing) { connect(client, existing); pending(client); return; }
      const vessels = squadVessels(msg.vessels, cleanVessel);
      if (!vessels) { error(client, 'Pick between one and five different Draft vessels.'); return; }
      const unlocked = [...questCampUnlocks(saved?.questCamps)];
      const start = msg.camp ?? QUEST_START_CAMP.id;
      if (!unlocked.includes(start)) { error(client, 'Travel to that camp in Quest to unlock it.'); return; }
      const display = (client.account && accountName(client.account)) || 'Guest';
      const squad = world.addSquad(client.questKey, vessels, display, {
        unlocked, attuned: saved?.questStones, passages: saved?.questPassages, start,
      });
      if (!squad) { error(client, 'This squad could not enter Tidelands.'); return; }
      const joined = newSession(client.questKey, squad);
      connect(client, joined);
      for (const other of observers.get(joined.key)) if (other !== client) send(other, { t: 'qRun', instance: joined.id });
      return;
    }

    if (!session || session.client !== client) return;
    if (msg.t === 'qMove') world.input(session.key, msg.seq, msg.x, msg.y);
    else if (msg.t === 'qInteract') world.expeditions.interact(session.squad, msg.id);
    else if (msg.t === 'qStance') {
      if (!world.setStance(session.key, msg.hostile) && !msg.hostile && session.squad.hostile) send(client, { t: 'qNote', text: 'Your squad is still in a feud. Blades stay raised a little longer.' });
    } else if (msg.t === 'qSquad') {
      const { squad } = session;
      if (!world.canChangeSquad(squad)) { error(client, 'Return to a camp to change your squad.'); return; }
      const current = new Map(squad.members.map(({ spec }) => [spec.botId, spec]));
      const vessels = squadVessels(msg.vessels, (pick) => typeof pick === 'string' ? current.get(pick) : cleanVessel(pick));
      if (!vessels) { error(client, 'Pick between one and five different Draft vessels.'); return; }
      pushRewards(session, clock());
      world.changeSquad(squad, vessels);
      save(session);
      snapshot(session, [], false, true);
    } else if (msg.t === 'qCard') {
      if (!world.setCommand(session.squad, msg.botId, msg.card, msg.x, msg.y)) send(client, { t: 'qNote', text: 'Choose a standing bot and a card it can use. Ground marks must stay near your squad.' });
    } else if (msg.t === 'qChat') {
      const text = cleanChat(msg.text), now = clock();
      if (!text || now - session.spoke < CHAT_GAP_MS) return;
      session.spoke = now;
      const line = { t: 'qChat', id: session.squad.id, name: session.squad.display || 'Vessel', text };
      for (const other of sessions.values()) if (other.client?.ws.open) send(other.client, line);
    }
    else if (msg.t === 'qLeave') {
      remove(session, clock());
      for (const other of observers.get(session.key)) send(other, { t: 'qExit' });
    }
  }

  function onClose(client) {
    const watching = observers.get(client.questKey);
    watching?.delete(client);
    if (!watching?.size) observers.delete(client.questKey);
    const session = client.questSession;
    if (!session || session.client !== client) return;
    session.client = null;
    client.questSession = null;
    session.deadline = clock() + REJOIN_MS;
    session.squad.lastInput = -1000;
    pushRewards(session, clock());
    save(session);
  }

  function renameAccount(account, username) {
    const session = sessions.get(account);
    if (session) session.squad.display = username;
  }

  function saveRuns() {
    for (const session of sessions.values()) { pushRewards(session, clock()); save(session); }
  }

  return { onMessage, onClose, renameAccount, advance, hasRun, saveRuns, world };
}
