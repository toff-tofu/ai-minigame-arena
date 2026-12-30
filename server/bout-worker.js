// Runs a bout between two saved bots off the main thread, so catching up on
// what happened while a player was away never stalls a live fight.

import { parentPort } from 'node:worker_threads';
import { Match } from '../public/js/sim/match.js';
import { Autopilot } from '../public/js/sim/planner.js';
import { DECIDE_EVERY } from '../public/js/sim/constants.js';
import { Tape } from './replays.js';

const STEP = 1 / 60;
const WORK_MS = 8;

parentPort.on('message', async ({ id, vessels, seed, arena, about, cards = false, gentle = false }) => {
  try {
    const match = new Match({ vessels, seed, arena });
    const tape = new Tape();
    // With `cards`, each bot calls its cards the way it does in a live fight.
    const pilots = vessels.map((v) => (cards && v.cards?.length ? new Autopilot() : null));
    let since = performance.now();
    let after = 1.5; // keep the last blow and a moment after it
    for (let i = 0; i < 60 * 200 && after > 0; i++) {
      const events = match.update(STEP, []);
      tape.add(STEP, events, () => match.snapshot());
      if (match.result) after -= STEP;
      else if (match.phase === 'fight' || match.phase === 'sudden') pilots.forEach((pilot, side) => {
        if (match.world.fighters[side].st === 'dead') return;
        const d = pilot?.tick(STEP, { src: match.world, vessels, side, ring: match.world.ring, seeds: 1, every: DECIDE_EVERY * 2 });
        if (d) match.setCommand(side, d.card, d.x, d.y);
      });
      // A tournament is never in a hurry, so `gentle` bouts leave most of a small server's time to live fights.
      const spent = performance.now() - since;
      if (gentle && spent > WORK_MS) {
        await new Promise((resolve) => setTimeout(resolve, spent * 3));
        since = performance.now();
      }
    }
    const result = match.result;
    parentPort.postMessage({ id, result, replay: await tape.pack({ ...about, arena, result }) });
  } catch (err) {
    parentPort.postMessage({ id, error: err.message });
  }
});
