import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step } from '../public/js/sim/sim.js';
import { inTurn } from '../public/js/sim/turns.js';

const duel = (seed) => createWorld({
  seed, fighters: [{ x: -30, y: 0, aim: 0, hp: 60 }, { x: 30, y: 0, aim: Math.PI, hp: 60 }],
});

test('each step tosses a fair coin for the order, and the same seed tosses the same', () => {
  const order = (seed) => {
    const w = duel(seed), out = [];
    for (let t = 0; t < 2000; t++) { out.push(inTurn(w)[0].side); w.tick += 1; }
    return out;
  };
  for (const seed of [1, 2, 3]) {
    const seen = order(seed), second = seen.filter((s) => s === 1).length;
    assert.ok(second > 900 && second < 1100, `the second fighter led ${second} of 2000 steps`);
    assert.deepEqual(order(seed), seen);
  }
  const w = duel(1);
  for (let t = 0; t < 20; t++) step(w, [{}, {}]);
  assert.deepEqual(w.fighters.map((f) => f.side), [0, 1], 'the list itself never moves');
});

test('delves keep vessels ahead of monsters', () => {
  const w = { ...duel(3), ext: {} };
  for (; w.tick < 50; w.tick++) assert.equal(inTurn(w), w.fighters);
});

test('two equal fighters trading blows on the same step both get to win', () => {
  const winnerOf = (seed) => {
    const w = duel(seed);
    for (let t = 0; t < 1200 && !w.over; t++) step(w, [{ attack: true, aimAt: 0 }, { attack: true, aimAt: Math.PI }]);
    return w.winner;
  };
  assert.deepEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(winnerOf)), new Set([0, 1]));
});
