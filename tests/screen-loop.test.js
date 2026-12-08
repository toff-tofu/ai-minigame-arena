import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startScreenLoop } from '../public/js/screen-loop.js';
import { PARAM_COUNT } from '../public/js/sim/brain.js';
import { FIGHT } from '../public/js/sim/constants.js';
import { Dungeon } from '../public/js/sim/dungeon.js';
import { Match } from '../public/js/sim/match.js';

// Import the screens without constructing their browser renderers.
globalThis.DOMMatrix ??= class DOMMatrix {};
const { FightScreen } = await import('../public/js/ui/fight.js');
const { DelveScreen } = await import('../public/js/ui/delve.js');

function fakeTab(screen, battles = [screen]) {
  const document = Object.assign(new EventTarget(), { hidden: false });
  let time = 0;
  let frame, timer;
  startScreenLoop(() => screen, {
    document,
    performance: { now: () => time },
    requestAnimationFrame: (callback) => { frame = callback; },
    cancelAnimationFrame: () => { frame = undefined; },
    setTimeout: (callback) => { timer = callback; },
    clearTimeout: () => { timer = undefined; },
  }, () => battles);
  return {
    get hasTimer() { return !!timer; },
    setHidden(hidden, now) {
      time = now;
      document.hidden = hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      if (hidden) assert.equal(frame, undefined);
      else assert.equal(timer, undefined);
    },
    draw(now) {
      time = now;
      assert.ok(frame, 'a visible frame was scheduled');
      const callback = frame;
      frame = undefined;
      callback(now);
    },
    fireTimer(now) {
      time = now;
      assert.ok(timer, 'a background battle update was scheduled');
      const callback = timer;
      timer = undefined;
      callback();
    },
  };
}

const vessel = { name: 'Ash', loadout: { weapon: 'sword', spell: 'blast' }, params: new Float32Array(PARAM_COUNT) };
const hiddenArena = { onEvents: () => assert.fail('background updates should skip arena effects') };

test('a practice fight advances on delayed background timers and catches up on return', () => {
  const match = new Match({ vessels: [vessel, vessel], seed: 2, learn: [0] });
  const frames = [];
  const results = [];
  const screen = Object.assign(Object.create(FightScreen.prototype), {
    mode: 'local', matchMode: 'duel', match, arena: hiddenArena,
    app: { state: { settings: { autoPlay: false } }, learnCombat: () => true },
    frame: (dt) => frames.push(dt),
    showResult(result) { this.resultShown = true; results.push(result); },
  });
  const tab = fakeTab(screen);

  tab.setHidden(true, 0);
  tab.fireTimer(4010);
  assert.equal(match.phase, 'fight');
  assert.equal(frames.length, 0);
  tab.setHidden(false, 6200);
  tab.draw(6210);
  assert.ok(match.world.time > 6 && match.world.time < 6.3);
  assert.deepEqual(frames, [0]);

  match.world.time = FIGHT.intro + FIGHT.limit - 0.5;
  match.world.fighters[1].hp = 20;
  tab.setHidden(true, 6210);
  tab.fireTimer(7500);
  assert.equal(match.phase, 'end');
  assert.equal(results.length, 1);
  assert.equal(results[0].winner, 0);
  assert.equal(tab.hasTimer, false);
});

test('a solo delve can change rooms and award its result while the tab is hidden', () => {
  const run = new Dungeon({ vessels: [vessel], seed: 20, rooms: 1, learn: [0] });
  const rooms = [];
  const rewards = [];
  const results = [];
  const screen = Object.assign(Object.create(DelveScreen.prototype), {
    mode: 'local', run, side: 0, vessels: [vessel], arena: hiddenArena, pilotT: 1,
    app: {
      state: { settings: { autoPlay: false } }, learnCombat: () => true, gainXp: (xp) => rewards.push(xp),
      settleBattle: (_id, award) => award(), checkpoint() {}, refreshCombat() {},
    },
    frame: () => assert.fail('a hidden delve should skip drawing'),
    callout() {},
    enterRoomView(world, layout) { this.layoutNow = layout; rooms.push(world); },
    showResult: (result) => results.push(result),
  });
  const tab = fakeTab(screen);
  tab.setHidden(true, 0);
  tab.fireTimer(6010);
  assert.equal(run.phase, 'fight');

  run.roomClear([]);
  tab.fireTimer(10010);
  assert.equal(run.roomIndex, 1);
  assert.deepEqual(rooms, [run.world]);

  run.phase = 'fight';
  Object.assign(run.world.fighters[0], { st: 'dead', hp: 0 });
  tab.fireTimer(11010);
  assert.equal(run.result.won, false);
  assert.deepEqual(rewards, [run.result.xp]);
  assert.deepEqual(results, [screen.result]);
  assert.equal(tab.hasTimer, false);
});

test('a restored practice fight catches up and finishes while another screen is open', () => {
  const match = new Match({ vessels: [vessel, vessel], seed: 2 });
  match.phase = 'fight';
  match.world.time = FIGHT.intro + FIGHT.limit - 1;
  match.world.fighters[1].hp = 20;
  const results = [];
  const battle = Object.assign(Object.create(FightScreen.prototype), {
    mode: 'local', matchMode: 'duel', match, battleTime: -1500, arena: hiddenArena,
    app: { state: { settings: { autoPlay: false } } },
    showResult(result) { this.resultShown = true; results.push(result); },
  });
  const tab = fakeTab({}, [battle]);
  tab.draw(20);
  assert.equal(results.length, 1);
  assert.equal(results[0].winner, 0);
  tab.draw(100);
  assert.equal(results.length, 1);
});
