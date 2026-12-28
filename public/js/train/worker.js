// Training worker: runs experiment bouts and test fights headless and reports
// how they went.
import { evaluateTasks, sampleNoise } from '../sim/es.js';
import { fastMath } from '../sim/kernel.js';
import { testFight } from '../sim/proving.js';
import { makeRng } from '../sim/rng.js';

self.onmessage = (e) => {
  const { id, shared, tasks, versions } = e.data;
  try {
    // A pair's random changes are made here to keep the page itself smooth.
    const noise = shared.noiseSeed === undefined ? null : sampleNoise(makeRng(shared.noiseSeed), shared.theta.length, 1);
    if (noise) shared.eps = noise;
    // With `versions`, the tasks are test fights that every version plays.
    const results = versions
      ? versions.map((params) => fastMath(() => tasks.map((fight) => testFight(shared, params, fight))))
      : evaluateTasks(shared, tasks);
    self.postMessage({ id, results, noise }, noise ? [noise.buffer] : []);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.stack || err) });
  }
};
