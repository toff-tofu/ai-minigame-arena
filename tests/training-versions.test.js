import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Trainer } from '../public/js/train/trainer.js';
import { emptyStats } from '../public/js/sim/episode.js';
import { decodeParams } from '../public/js/sim/brain.js';
import { makeRng } from '../public/js/sim/rng.js';
import { compare, planTest, testFight, testFoes, winRate } from '../public/js/sim/proving.js';
import { freshVessel, learnFromCombat, combatContext, loadState, removeCard, saveState, setAccountSave, swapVersion, versionOf } from '../public/js/store.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url)));

// Workers that score a version by its first weight: that is its chance to win.
class FakeWorker {
  postMessage({ id, shared, tasks, versions }) {
    const results = versions
      ? versions.map((p) => tasks.map((f) => { const win = +(makeRng(f.seed ^ Math.round(p[0] * 1000)).next() < p[0]); return { win, margin: win - 0.5 }; }))
      : tasks.map((t) => ({ pair: t.pair, sign: t.sign, hold: t.hold, ghost: t.ghost, fitness: 0, bouts: t.seeds.map(() => 0), stats: emptyStats() }));
    setTimeout(() => { if (!this.dead) this.onmessage({ data: { id, results, noise: versions ? null : new Float32Array(shared.theta.length) } }); });
  }
  terminate() { this.dead = true; }
}

function setup(t, strength = 0.6, rounds = 100) {
  const old = { Worker: globalThis.Worker, fetch: globalThis.fetch };
  globalThis.Worker = FakeWorker;
  globalThis.fetch = async (file) => Response.json(read(file));
  const slot = freshVessel();
  slot.mind.params[0] = strength;
  slot.mind.rounds = rounds;
  slot.training.settings.experiments = 4;
  slot.training.pace = 'full';
  const app = {
    state: { slots: [slot], sparring: [] }, character: slot, unlocked: () => true, saves: 0, changed: 0,
    xp: 0, gainXp(n) { this.xp += n; }, save() { this.saves += 1; }, mindChanged() { this.changed += 1; },
  };
  const trainer = new Trainer(app);
  t.after(() => { trainer.stop({ test: false }); trainer.cancelTest(); Object.assign(globalThis, old); });
  // Trains for n rounds, during which its strength becomes `to`.
  const train = async (n, to, change) => {
    const target = slot.mind.rounds + n;
    trainer.start();
    await new Promise((resolve) => {
      const off = trainer.on((type) => {
        if (type !== 'round') return;
        slot.mind.params[0] = to;
        change?.();
        change = null;
        if (slot.mind.rounds >= target) { off(); resolve(); }
      });
    });
  };
  const stop = async () => {
    const report = new Promise((resolve) => { const off = trainer.on((type, data) => { if (type === 'report') { off(); resolve(data.report); } }); });
    trainer.stop();
    return report;
  };
  return { app, slot, trainer, train, stop, mind: slot.mind };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} is not near ${b}`);

test('training that makes a mind weaker is set aside, and can be brought back', async (t) => {
  const { mind, train, stop, app } = setup(t, 0.7);
  const weights = mind.params;
  await train(10, 0.3);
  const report = await stop();
  assert.equal(report.verdict, 'back');
  assert.ok(report.now < report.kept);
  near(mind.params[0], 0.7);
  assert.equal(mind.params, weights, 'weights change in place');
  assert.equal(mind.opt.t, 0);
  assert.equal(mind.spare.role, 'newer');
  assert.equal(app.changed, 1);
  assert.ok(swapVersion(mind));
  near(mind.params[0], 0.3);
  near(mind.spare.params[0], 0.7);
  swapVersion(mind);
  near(mind.params[0], 0.7);
});

test('training that makes a mind stronger is kept, and can be undone', async (t) => {
  const { mind, train, stop } = setup(t, 0.3);
  await train(10, 0.8);
  const report = await stop();
  assert.equal(report.verdict, 'better');
  assert.ok(report.now > report.before);
  near(mind.params[0], 0.8);
  assert.equal(mind.spare.role, 'before');
  near(mind.spare.params[0], 0.3);
});

test('a slow slide over several sessions is measured against the best version, not the last one', async (t) => {
  const { mind, train, stop } = setup(t, 0.75);
  let slid = 0;
  for (let to = 0.72; to > 0.2; to -= 0.03, slid++) {
    await train(6, to);
    if ((await stop()).verdict === 'back') break;
  }
  assert.ok(slid > 0 && mind.spare.params[0] > 0.3, 'caught on the way down');
  near(mind.params[0], 0.75);
});

test('a long session goes back to its best version by itself', async (t) => {
  const { mind, train, trainer, slot } = setup(t, 0.9);
  let back = 0;
  trainer.on((type) => { if (type === 'back') back += 1; });
  let weak = true;
  await train(45, 0.1, () => { weak = false; });
  assert.equal(weak, false);
  assert.equal(back, 1);
  assert.equal(slot.history.filter((p) => p.note === 'back').length, 1);
});

test('new goals never lose their training without asking', async (t) => {
  const { mind, slot, train, stop } = setup(t, 0.8);
  await train(10, 0.2, () => { slot.praise.run = 3; });
  const report = await stop();
  assert.equal(report.verdict, 'worse');
  near(mind.params[0], 0.2);
  near(mind.spare.params[0], 0.8);
});

test('a mind changed by hand becomes the version to beat', async (t) => {
  const { mind, train, stop } = setup(t, 0.4);
  await train(10, 0.4);
  await stop();
  mind.params[0] = 0.8;
  mind.edited = true;
  await train(10, 0.2);
  assert.equal((await stop()).verdict, 'back');
  near(mind.params[0], 0.8);
});

test('starting again or leaving a hidden tab interrupts a test without losing the session', async (t) => {
  const { mind, train, trainer } = setup(t, 0.7);
  await train(10, 0.3);
  const { session } = trainer;
  trainer.stop({ test: false });
  assert.equal(trainer.test, null);
  trainer.start();
  assert.equal(trainer.session, session);
  trainer.stop();
  assert.ok(trainer.test);
  trainer.start();
  assert.equal(trainer.test, null);
  near(mind.spare.params[0], 0.7);
});

test('the other version is saved small, survives a reload and follows card changes', (t) => {
  let saved;
  setAccountSave((text) => { saved = text; });
  t.after(() => setAccountSave(null));
  const state = loadState({});
  const [slot] = state.slots;
  saveState(state);
  const plain = JSON.stringify(JSON.parse(saved)).length;
  slot.mind.spare = versionOf(slot.mind, 'best');
  slot.mind.params[0] += 0.5;
  saveState(state);
  assert.ok(saved.length < plain * 1.3, 'less than a third more');
  const again = loadState(JSON.parse(saved)).slots[0].mind;
  assert.equal(again.spare.role, 'best');
  near(again.params[0] - again.spare.params[0], 0.5);
  removeCard(slot, 0);
  assert.equal(slot.mind.spare.params.length, slot.mind.params.length);
  const bad = JSON.parse(saved);
  bad.slots[0].mind.spare.params = 'nonsense';
  assert.equal(loadState(bad).slots[0].mind.spare, null);
});

test('the first lesson from a real fight keeps the mind it changed', () => {
  const slot = freshVessel(), { mind } = slot, before = mind.params.slice();
  const features = Array.from({ length: 64 }, () => 0.5);
  assert.ok(learnFromCombat({ slots: [slot] }, combatContext(slot), [[0, 0, 0.2, features]]));
  assert.deepEqual(mind.spare.params, before);
  assert.notDeepEqual(mind.params, before);
});

test('test fights tell a trained mind from an untrained one, and replay the same way', () => {
  const pip = read('rivals/pip.json'), foe = read('rivals/bramble.json');
  const shared = { spec: pip, places: [], rules: null, arena: 'grove', team: 1, rivals: { 'rival:b': { ...foe, params: decodeParams(foe.params) } } };
  const foes = testFoes(['straw', 'mirror', 'brawler'], ['rival:b']);
  assert.deepEqual(foes, ['rival:b', 'brawler']);
  assert.deepEqual(testFoes(['den', 'boss'], ['rival:b']), ['den', 'boss']);
  const fights = planTest(makeRng(5), foes, [-1], 12);
  const play = (params) => fights.map((f) => testFight(shared, params, f));
  const trained = play(decodeParams(pip.params)), fresh = play(freshVessel().mind.params);
  assert.ok(winRate(trained) > winRate(fresh));
  assert.ok(compare(trained, fresh).z > 2);
  assert.deepEqual(play(decodeParams(pip.params)), trained);
});

test('training pays XP once every three rounds', async (t) => {
  const { app, train, mind } = setup(t, 0.6, 99);
  await train(9, 0.6);
  assert.equal(app.xp, Math.floor(mind.rounds / 3) - 33);
  assert.ok(app.xp >= 3);
});
