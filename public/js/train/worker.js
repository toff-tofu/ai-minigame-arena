// Training worker: runs experiment bouts and test fights headless and reports
// how they went.
import { evaluateTasks } from '../sim/es.js';
import { testFight } from '../sim/proving.js';

self.onmessage = (e) => {
  const { id, shared, tasks, versions } = e.data;
  try {
    // With `versions`, the tasks are test fights that every version plays.
    const results = versions
      ? versions.map((params) => tasks.map((fight) => testFight(shared, params, fight)))
      : evaluateTasks(shared, tasks);
    self.postMessage({ id, results });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.stack || err) });
  }
};
