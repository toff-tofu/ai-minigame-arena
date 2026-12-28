// Trains the house rivals with the same learner the game uses, then writes
// them to public/rivals. Usage: npm run pretrain [-- rivalId ...] [--rounds N]

import { writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeRng } from '../public/js/sim/rng.js';
import { createMind, encodeParams, PARAM_COUNT } from '../public/js/sim/brain.js';
import { makeOptimizer, trainRound, DEFAULT_SETTINGS } from '../public/js/sim/es.js';
import { readSkills } from '../public/js/sim/episode.js';
import { DEFAULT_PRAISE, CARD_TEMPLATES, cardTarget, cleanRules } from '../public/js/sim/constants.js';
import { headRules } from '../public/js/sim/rules.js';

const OUT = fileURLToPath(new URL('../public/rivals/', import.meta.url));
const card = (name, tweak = {}, rules = {}) => {
  const t = CARD_TEMPLATES.find((c) => c.name === name);
  return { name: t.name, sigil: t.sigil, target: cardTarget(t), rules: cleanRules({ ...t.rules, ...rules }), praise: { ...DEFAULT_PRAISE, ...t.praise, ...tweak } };
};

export const RIVALS = {
  bramble: {
    name: 'Bramble', blurb: 'A hammer-swinging bully who walls you in.',
    look: { kind: 'lamb', horns: 'curl', ears: 'floppy', eyes: 'bright', mark: 'runes', wool: '#9a8c86', cloak: '#c08a2b' },
    loadout: { weapon: 'hammer', spell: 'wall', cloak: 'bell' },
    praise: { ...DEFAULT_PRAISE, close: 1.6, hit: 2.4, hurt: 1 },
    cards: [card('Press'), card('Drive there'), card('Guard')],
    seed: 11,
  },
  pip: {
    name: 'Pip', blurb: 'A darting dagger fighter that dashes through you.',
    look: { kind: 'fox', horns: 'none', ears: 'perky', eyes: 'round', mark: 'spots', wool: '#e08a4a', cloak: '#4a6b39' },
    loadout: { weapon: 'dagger', spell: 'dash', cloak: 'moth' },
    praise: { ...DEFAULT_PRAISE, hit: 2.2, close: 1.3 },
    cards: [card('Press'), card('Guard'), card('Hold here')],
    seed: 23,
  },
  sorrel: {
    name: 'Sorrel', blurb: 'Keeps its distance and burns you with beams.',
    look: { kind: 'cat', horns: 'halo', ears: 'tuft', eyes: 'glow', mark: 'eye', wool: '#433746', cloak: '#6a3d7c' },
    loadout: { weapon: 'sword', spell: 'blast', cloak: 'ember' },
    praise: { ...DEFAULT_PRAISE, spell: 2.4, far: 0.6, face: 1.4 },
    cards: [card('Cast'), card('Guard'), card('Hold here')],
    seed: 37,
  },
  nettle: {
    name: 'Nettle', blurb: 'A patient sword fighter with thorns that bite back.',
    look: { kind: 'hare', horns: 'spike', ears: 'floppy', eyes: 'sleepy', mark: 'moon', wool: '#efe4d0', cloak: '#a8243a' },
    loadout: { weapon: 'sword', spell: 'bloom', cloak: 'thorn' },
    praise: { ...DEFAULT_PRAISE },
    cards: [card('Press'), card('Guard'), card('Hold center'), card('Drive there')],
    seed: 41,
  },
  hollow: {
    name: 'Hollow', blurb: 'An owl that keeps its spear between you and it, and sends wisps after you.',
    look: { kind: 'owl', horns: 'none', ears: 'tuft', eyes: 'bright', mark: 'eye', wool: '#5b6f8c', cloak: '#d0c8b8' },
    loadout: { weapon: 'spear', spell: 'seeker', cloak: 'star' },
    praise: { ...DEFAULT_PRAISE, spell: 2.4, far: 1, hurt: 2 },
    cards: [card('Cast'), card('Flee'), card('Press')],
    seed: 53,
  },
  gloam: {
    name: 'Gloam', blurb: 'A bat with a scythe that drags you in for the reaping spin.',
    look: { kind: 'bat', horns: 'nub', ears: 'perky', eyes: 'glow', mark: 'runes', wool: '#2a2430', cloak: '#5a1830' },
    loadout: { weapon: 'scythe', spell: 'grasp', cloak: 'raven' },
    praise: { ...DEFAULT_PRAISE, hit: 2.6, close: 1.5 },
    cards: [card('Press'), card('Guard'), card('Drive there')],
    seed: 67,
  },
};

// From easiest to hardest, by how often each beats the others. The game lists them
// in this order, so check it again after training them.
const ORDER = ['sorrel', 'nettle', 'gloam', 'bramble', 'hollow', 'pip'];

// A curriculum: learn to move and swing, then face moving and fighting partners.
function partnersFor(round) {
  if (round < 120) return ['straw', 'wander'];
  if (round < 400) return ['straw', 'wander', 'brawler', 'hexer'];
  return ['wander', 'brawler', 'hexer', 'mirror'];
}

export function trainRival(id, rounds = 1200, log = console.log) {
  const r = RIVALS[id];
  const rng = makeRng(r.seed);
  const theta = createMind(rng);
  const state = {
    theta,
    opt: makeOptimizer(PARAM_COUNT),
    settings: { ...DEFAULT_SETTINGS },
    partners: partnersFor(0),
    probeSeeds: [7, 8, 9, 10],
    shared: {
      spec: { name: r.name, look: r.look, loadout: r.loadout },
      profiles: [r.praise, ...r.cards.map((c) => c.praise), r.praise],
      rotation: r.cards.map((_, i) => i),
      places: r.cards.map((c) => (c.target !== 'none' ? c.target : null)),
      rules: headRules(null, r.cards),
      duration: 14,
      ring: true,
    },
  };
  while (state.shared.profiles.length < 5) state.shared.profiles.push(r.praise);
  const t0 = Date.now();
  let last = null;
  for (let g = 1; g <= rounds; g++) {
    state.partners = partnersFor(g);
    last = trainRound(state, rng);
    if (g % 100 === 0) {
      const s = readSkills(last.probe.stats);
      log(`${r.name} round ${g}: score ${last.probe.fitness.toFixed(1)}, KOs ${(s.koRate * 100).toFixed(0)}%, aim ${(s.aim * 100).toFixed(0)}%, dealt ${s.dealtPerMin.toFixed(0)}/min, taken ${s.takenPerMin.toFixed(0)}/min (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    }
  }
  return {
    name: r.name, blurb: r.blurb, look: r.look, loadout: r.loadout,
    cards: r.cards.map((c) => ({ name: c.name, sigil: c.sigil, target: c.target, rules: c.rules })),
    rounds, params: encodeParams(theta),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const ri = args.indexOf('--rounds');
  const rounds = ri >= 0 ? +args[ri + 1] : 1200;
  const ids = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--rounds');
  const which = ids.length ? ids : Object.keys(RIVALS);
  for (const id of which) {
    if (!RIVALS[id]) { console.error(`Unknown rival ${id}`); continue; }
    const out = trainRival(id, rounds);
    writeFileSync(`${OUT}${id}.json`, JSON.stringify(out));
    console.log(`Wrote public/rivals/${id}.json`);
  }
  // Index every rival file that exists, in a stable order.
  const index = ORDER.filter((id) => existsSync(`${OUT}${id}.json`)).map((id) => ({ id, file: `${id}.json` }));
  writeFileSync(`${OUT}index.json`, JSON.stringify(index, null, 2));
}
