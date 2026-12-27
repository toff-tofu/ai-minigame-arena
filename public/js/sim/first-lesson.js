// The one lesson a new player gives in the opening. It is ordinary training
// (see es.js) narrowed to a single habit: only the reflexes that decide when to
// swing may change, so a few seconds of practice are enough on any machine.

import { DEFAULT_PRAISE } from './constants.js';
import { ACTIONS, N_IN, archOf, reflexIndex } from './brain.js';
import { esUpdate, makeOptimizer, planRound, shapeScores } from './es.js';
import { Match } from './match.js';

const PAIRS = 8;
const CURIOSITY = 0.3;
const PACE = 0.04;
const SECONDS = 14;
const FOE = 'rival:first';
const PRAISE = { ...DEFAULT_PRAISE, hit: 3 };

export const BOUTS_A_ROUND = PAIRS * 2;

// The fight itself, the same for the loss, the test fights and the rematch.
export const firstMatch = (me, foe) => new Match({ vessels: [me, foe], seed: 1, arena: 'grove' });

export class FirstLesson {
  // Changes me.params in place as it learns.
  constructor(me, foe, rng) {
    const theta = me.params, arch = archOf(theta), swing = ACTIONS.findIndex((a) => a.key === 'swing');
    this.me = me;
    this.foe = foe;
    this.rng = rng;
    this.arch = arch;
    this.weights = Array.from({ length: N_IN }, (_, i) => reflexIndex(arch, i, swing));
    this.frozen = new Uint8Array(theta.length).fill(1);
    for (const i of this.weights) this.frozen[i] = 0;
    this.opt = makeOptimizer(theta.length);
    this.rounds = 0;
  }

  // One round. evaluate(shared, tasks) plays bouts and resolves to their results.
  // `split` is how many batches the round is divided into.
  async round(evaluate, split = 1) {
    const { me, foe, rng } = this, theta = me.params, n = theta.length;
    const { tasks } = planRound(rng, { experiments: PAIRS * 2, bouts: 1, duration: SECONDS }, [FOE], [1], [], [], false, this.arch);
    const eps = new Float32Array(n * PAIRS);
    for (let k = 0; k < PAIRS; k++) for (const i of this.weights) eps[k * n + i] = rng.gauss();
    const shared = {
      theta: theta.slice(), curiosity: CURIOSITY, spec: { name: me.name, look: me.look, loadout: me.loadout },
      profiles: [PRAISE], rotation: [], places: [], rules: null, duration: SECONDS, ring: true, team: 1, arena: 'grove',
      rivals: { [FOE]: { name: foe.name, look: foe.look, loadout: foe.loadout, params: foe.params } },
    };
    const per = Math.ceil(PAIRS / split), jobs = [];
    for (let a = 0; a < PAIRS; a += per) {
      const b = Math.min(PAIRS, a + per);
      jobs.push(evaluate({ ...shared, eps: eps.slice(a * n, b * n), pairBase: a }, tasks.filter((t) => t.pair >= a && t.pair < b)));
    }
    const plus = [], minus = [];
    for (const r of (await Promise.all(jobs)).flat()) (r.sign > 0 ? plus : minus)[r.pair] = r.bouts;
    esUpdate(theta, this.opt, eps, PAIRS, shapeScores(plus, minus), { curiosity: CURIOSITY, pace: PACE, decay: 0, frozen: this.frozen });
    this.rounds += 1;
  }

  // Fights the foe out of sight with the mind as it is now. `breathe` is
  // awaited every couple of simulated seconds so the page stays smooth.
  async test(breathe) {
    const match = firstMatch({ ...this.me, params: this.me.params.slice() }, this.foe);
    for (let k = 1; !match.result; k++) {
      match.tick([]);
      if (k % 60 === 0) await breathe?.();
    }
    return { won: match.result.winner === 0, hits: match.result.stats[0].hits };
  }
}
