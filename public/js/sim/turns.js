// Fighters act one after another within a step, and whoever goes first wins
// every exact tie: two blows that land on the same step, or two fighters who
// drop together. So each step tosses a coin for the order. Without it, two
// equal minds would not have equal chances. (Simply taking turns does not
// work: combos fall into step with it, and some matchups turn upside down.)
// The toss depends only on the fight's seed and the step, so a fight can still
// be replayed exactly. Delves and quests keep their own order: vessels first,
// then monsters.
export function inTurn(world) {
  const fs = world.fighters;
  return world.ext || !coin(world.turnSeed || 0, world.tick) ? fs : fs.slice().reverse();
}

function coin(seed, tick) {
  let t = (seed + Math.imul(tick + 1, 0x6d2b79f5)) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) & 1;
}
