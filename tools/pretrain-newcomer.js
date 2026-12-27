// Raises the half-trained vessel a new player meets in the opening, and writes
// it to public/newcomer.json. It gets 25 ordinary training rounds, then loses
// everything it knows about swinging, which is what the player teaches it.
// Usage: node tools/pretrain-newcomer.js

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeRng } from '../public/js/sim/rng.js';
import { ACTIONS, N_IN, archOf, createMind, encodeHalf, reflexIndex, SENSE_INDEX } from '../public/js/sim/brain.js';
import { DEFAULT_SETTINGS, makeOptimizer, trainRound } from '../public/js/sim/es.js';
import { CARD_TEMPLATES, DEFAULT_PRAISE, LOOK } from '../public/js/sim/constants.js';
import { headRules } from '../public/js/sim/rules.js';

const ROUNDS = 25;
const RELUCTANCE = 1; // how firmly it holds back its weapon

const vessel = {
  name: 'Wick',
  look: { kind: 'fox', horns: 'nub', ears: 'perky', eyes: 'round', mark: 'moon', wool: LOOK.wool[0], cloak: LOOK.cloak[1] },
  loadout: { weapon: 'dagger', spell: 'dash', cloak: 'moth' },
};

function forgetSwinging(params) {
  const arch = archOf(params), swing = ACTIONS.findIndex((a) => a.key === 'swing');
  for (const head of arch.heads) {
    params.fill(0, head.w + swing * arch.F, head.w + (swing + 1) * arch.F);
    params[head.b + swing] = 0;
  }
  for (let i = 0; i < N_IN; i++) params[reflexIndex(arch, i, swing)] = 0;
  params[reflexIndex(arch, SENSE_INDEX.bias, swing)] = -RELUCTANCE;
}

const rng = makeRng(9);
const theta = createMind(rng);
const cards = CARD_TEMPLATES.slice(0, 3);
const state = {
  theta,
  opt: makeOptimizer(theta.length),
  settings: { ...DEFAULT_SETTINGS },
  partners: ['straw', 'wander'],
  probeSeeds: [7],
  shared: {
    spec: vessel,
    profiles: [DEFAULT_PRAISE, ...cards.map((c) => c.praise), DEFAULT_PRAISE],
    rotation: cards.map((_, i) => i),
    places: cards.map((c) => (c.target === 'none' ? null : c.target)),
    rules: headRules(null, cards),
    duration: 14,
    ring: true,
    arena: 'grove',
  },
};
for (let round = 1; round <= ROUNDS; round++) {
  trainRound(state, rng);
  if (round % 5 === 0) console.log(`Round ${round} of ${ROUNDS}`);
}
forgetSwinging(theta);
writeFileSync(fileURLToPath(new URL('../public/newcomer.json', import.meta.url)), JSON.stringify({ ...vessel, rounds: ROUNDS, params: encodeHalf(theta) }));
console.log('Wrote public/newcomer.json');
