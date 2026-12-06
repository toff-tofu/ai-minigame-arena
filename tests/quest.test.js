import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuest } from '../server/quest.js';
import { captureBattle, restoreBattle } from '../public/js/sim/battle-checkpoint.js';
import { createMind, decodeParams } from '../public/js/sim/brain.js';
import { LOOK } from '../public/js/sim/constants.js';
import { dungeonView } from '../public/js/sim/dungeon.js';
import { QuestRun, applyQuestAward } from '../public/js/sim/quest.js';
import { QUEST_BY_ID, QUEST_MISSIONS, QUEST_ITEMS, partyMissions, questEquip, questLoadout, questProgress } from '../public/js/sim/quest-data.js';
import { makeRng } from '../public/js/sim/rng.js';
import { loadState, vesselForFight } from '../public/js/store.js';

function profile() {
  const state = loadState(null);
  const { slot } = state.quest;
  slot.mind.params = createMind(makeRng(10));
  return state;
}

const vessel = (state) => ({ ...vesselForFight(state.quest.slot), params: state.quest.slot.mind.params });

function reach(run, predicate) {
  for (let i = 0; i < 18_000 && !predicate(); i++) run.tick([]);
  assert.ok(predicate());
}

test('Quest keeps separate progression, learns from combat, and rewards the wreckage route once', () => {
  const state = profile();
  const { quest } = state;
  const accountXp = state.progress.xp;
  const accountMind = state.slots[0].mind.params.slice();
  const questMind = quest.slot.mind.params.slice();
  assert.deepEqual(partyMissions([quest.progress]), ['landing']);
  const run = new QuestRun({ mission: 'landing', seed: 412, vessels: [vessel(state)], profiles: [quest.progress] });
  reach(run, () => run.phase === 'fork');
  assert.ok(run.lessons[0].length);
  assert.ok(run.chooseRoute(true));
  reach(run, () => !!run.result);
  assert.equal(run.result.won, true);
  const award = run.award(0);
  assert.equal(award.found, 'wreck');
  assert.deepEqual(applyQuestAward(quest, 'test-run', award), { before: 0, level: 1 });
  assert.equal(applyQuestAward(quest, 'test-run', award), null);
  assert.deepEqual(partyMissions([quest.progress]), ['landing', 'grove', 'marsh', 'wreck']);
  assert.notDeepEqual(quest.slot.mind.params, questMind);
  assert.equal(state.progress.xp, accountXp);
  assert.deepEqual(state.slots[0].mind.params, accountMind);

  const hidden = new QuestRun({ mission: 'wreck', seed: 42, vessels: [vessel(state)], profiles: [quest.progress] });
  reach(hidden, () => !!hidden.result);
  assert.equal(hidden.result.won, true);
  const reward = QUEST_BY_ID.wreck.reward;
  assert.ok(hidden.award(0).items.includes(reward));
  assert.equal(questEquip(quest.slot.vessel, quest.progress, reward), false);
  applyQuestAward(quest, 'hidden-run', hidden.award(0));
  assert.equal(questEquip(quest.slot.vessel, quest.progress, reward), true);
  assert.equal(quest.slot.vessel.loadout.weapon, 'harpoon');
  assert.equal(state.slots[0].vessel.loadout.weapon, 'sword');
  assert.ok(QUEST_MISSIONS.every((m) => m.loot.every((id) => QUEST_ITEMS[id])));
});

test('Quest horn choices work for older saves and persist through expedition results', () => {
  const state = profile();
  const { quest } = state;
  const oldProgress = { ...quest.progress, items: quest.progress.items.filter((id) => !id.startsWith('horns:')) };
  assert.ok(LOOK.horns.every((style) => questProgress(oldProgress).items.includes(`horns:${style}`)));
  assert.ok(questEquip(quest.slot.vessel, quest.progress, 'horns:antler'));
  assert.equal(questLoadout(vessel(state), quest.progress).look.horns, 'antler');

  const run = new QuestRun({ mission: 'landing', seed: 41, vessels: [vessel(state)], profiles: [quest.progress] });
  run.profiles[0] = oldProgress;
  assert.ok(run.equip(0, 'horns:moth'));
  assert.equal(run.snapshot().q.loadouts[0][0].horns, 'moth');
  run.finishQuest(false, []);
  applyQuestAward(quest, 'horn-check', run.award(0));
  assert.equal(quest.slot.vessel.look.horns, 'moth');
  assert.equal(state.slots[0].vessel.look.horns, 'curl');
});

test('Quest checkpoints preserve an active encounter and encode a drawable server layout', () => {
  const state = profile();
  const run = new QuestRun({ mission: 'landing', seed: 17, vessels: [vessel(state)], profiles: [state.quest.progress] });
  reach(run, () => run.phase === 'fight' && run.world.tick > 100);
  const restored = restoreBattle('quest', structuredClone(captureBattle(run)));
  const snap = restored.snapshot(true);
  assert.deepEqual(snap, run.snapshot(true));
  assert.equal(dungeonView(snap, restored.vessels, snap.L).fighters.length, snap.f.length);
  for (let i = 0; i < 300; i++) { run.tick([]); restored.tick([]); }
  assert.deepEqual(restored.snapshot(true), run.snapshot(true));
});

function hub() {
  let now = 0;
  const host = createQuest({
    send: (client, msg) => { if (client.ws.open) client.inbox.push(structuredClone(msg)); },
    makeCode: () => 'PIER',
    cleanVessel: (v) => ({ ...v, params: decodeParams(v.params) }),
    clock: () => now,
    pump: false,
  });
  let next = 0;
  const make = (account, progress = {}, previous = null) => {
    const client = { id: ++next, account, ws: { open: true }, inbox: [] };
    const tell = (msg) => host.onMessage(client, msg);
    const last = (t) => client.inbox.findLast((msg) => msg.t === t);
    tell({ t: 'qHello', vessel: vesselForFight(profile().quest.slot), progress, resume: !!previous, activity: previous });
    return { client, tell, last };
  };
  function until(predicate, limit = 12000) {
    for (let i = 0; i < limit && !predicate(); i++) host.advance(now += 17);
    assert.ok(predicate());
  }
  return { host, make, until };
}

test('Quest invite parties intersect unlocks, wait for Ready, and give each member a completion', () => {
  const s = hub();
  const a = s.make('a', { completed: ['landing'] });
  const b = s.make('b', questProgress());
  a.tell({ t: 'qCreate', mission: 'grove' });
  b.tell({ t: 'qJoin', code: a.last('qParty').code });
  assert.deepEqual(a.last('qParty').unlocked, ['landing']);
  assert.equal(a.last('qParty').mission, 'landing');
  a.tell({ t: 'qSelect', mission: 'grove' });
  assert.equal(b.last('qParty').mission, 'landing');
  const revision = a.last('qParty').revision;
  a.tell({ t: 'qReady', ready: true, revision });
  a.tell({ t: 'qHello', vessel: { ...a.client.quest.vessel, params: vesselForFight(profile().quest.slot).params, name: 'Tideglass' },
    progress: a.client.quest.progress });
  assert.equal(b.last('qParty').members[0].name, 'Tideglass');
  assert.equal(b.last('qParty').members[0].ready, true);
  assert.equal(b.last('qParty').revision, revision);
  b.tell({ t: 'qReady', ready: true, revision: revision - 1 });
  assert.equal(a.last('qStart'), undefined);
  b.tell({ t: 'qReady', ready: true, revision });
  const started = a.last('qStart');
  assert.equal(started.group, 'invite');
  assert.equal(started.vessels[0].name, 'Tideglass');
  assert.equal(started.id, b.last('qStart').id);
  s.until(() => a.last('qSnap')?.snap.ph === 'fork');
  b.tell({ t: 'qRoute', id: started.id, branch: false });
  assert.equal(a.client.qSeat.run.game.phase, 'fork');
  a.tell({ t: 'qRoute', id: started.id, branch: false });
  s.until(() => !!b.last('qEnd'));
  assert.equal(a.last('qEnd').award.won, true);
  assert.equal(b.last('qEnd').award.won, true);
  a.tell({ t: 'qAck', id: started.id });
  b.tell({ t: 'qAck', id: started.id });
  assert.deepEqual(a.last('qParty').unlocked, ['landing', 'grove', 'marsh']);
});

test('same-mission departures share enemy health and a disconnected vessel can rejoin', () => {
  const s = hub();
  const a = s.make('a');
  const b = s.make('b');
  const c = s.make('c', { completed: ['landing'] });
  for (const player of [a, b]) player.tell({ t: 'qQueue', mission: 'landing' });
  c.tell({ t: 'qQueue', mission: 'grove' });
  s.until(() => a.last('qSnap')?.events.some((e) => e.type === 'hit' && e.by === 1 && e.to >= 2));
  const aStart = a.last('qStart');
  assert.equal(aStart.group, 'seamless');
  assert.equal(aStart.id, b.last('qStart').id);
  assert.notEqual(aStart.id, c.last('qStart').id);
  assert.deepEqual(a.last('qSnap').snap.f, b.last('qSnap').snap.f);
  b.client.ws.open = false;
  s.host.onClose(b.client);
  const returned = s.make('b', {}, aStart.id);
  assert.equal(returned.last('qStart').side, b.last('qStart').side);
  assert.equal(returned.last('qStart').resumed, true);
  s.until(() => a.last('qSnap')?.snap.ph === 'fork');
  a.tell({ t: 'qRoute', id: aStart.id, branch: false });
  s.until(() => !!returned.last('qEnd'));
  assert.equal(returned.last('qEnd').award.won, true);
});
