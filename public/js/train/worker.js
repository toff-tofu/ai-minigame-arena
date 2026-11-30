// Training worker: runs experiment bouts headless and reports their scores.
import { evaluateTasks } from '../sim/es.js';

self.onmessage = (e) => {
  const { id, shared, tasks } = e.data;
  try {
    const results = evaluateTasks(shared, tasks);
    self.postMessage({ id, results });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.stack || err) });
  }
};
