// Runs a bout between two saved bots off the main thread, so catching up on
// what happened while a player was away never stalls a live fight.

import { parentPort } from 'node:worker_threads';
import { Match } from '../public/js/sim/match.js';
import { Tape } from './replays.js';

const STEP = 1 / 60;

parentPort.on('message', async ({ id, vessels, seed, arena, about }) => {
  try {
    const match = new Match({ vessels, seed, arena });
    const tape = new Tape();
    let after = 1.5; // keep the last blow and a moment after it
    for (let i = 0; i < 60 * 200 && after > 0; i++) {
      const events = match.update(STEP, []);
      tape.add(STEP, events, () => match.snapshot());
      if (match.result) after -= STEP;
    }
    const result = match.result;
    parentPort.postMessage({ id, result, replay: await tape.pack({ ...about, arena, result }) });
  } catch (err) {
    parentPort.postMessage({ id, error: err.message });
  }
});
