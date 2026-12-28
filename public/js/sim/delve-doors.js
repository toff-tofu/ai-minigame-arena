// After each room the party picks between two doors: a safer one, and one that
// is harder but pays double. Shared by the room simulation and the Delve HUD.
import { hashString, makeRng } from './rng.js';

export const RISK_XP = 2;

// `count`, `hp` and `dmg` multiply the next room's monsters, their health and
// their damage. `heal` mends every vessel on the way in.
export const DOORS = {
  quiet: { name: 'Quiet Hall', text: 'A quarter fewer monsters.', glyph: 'soft-tread', count: 0.75 },
  sleepy: { name: 'Sleepy Den', text: 'Monsters hit 20% softer.', glyph: 'patient-flame', dmg: 0.8 },
  hearth: { name: 'Warm Hearth', text: 'Everyone heals 60 health on the way in.', glyph: 'warm-welcome', heal: 60 },
  crowded: { name: 'Full Nest', text: 'Half again as many monsters.', glyph: 'one-more-mouth', risky: true, count: 1.5 },
  savage: { name: 'Red Door', text: 'Monsters hit 30% harder.', glyph: 'jagged-fang', risky: true, dmg: 1.3 },
  stubborn: { name: 'Old Bones', text: 'Monsters have 50% more health.', glyph: 'marrow-crown', risky: true, hp: 1.5 },
  // Turns out to be one of the others, safe or risky, once the party is inside.
  strange: { name: 'Strange Door', text: 'It could hide any of the others.', glyph: 'harvest-moon', risky: true },
};
const IDS = Object.keys(DOORS);
const SAFE = IDS.filter((id) => !DOORS[id].risky), RISKY = IDS.filter((id) => DOORS[id].risky);
export const doorXp = (id) => (DOORS[id]?.risky ? RISK_XP : 1);

const roller = (seed, room, salt) => makeRng(hashString(`delve-doors:${salt}:${seed}:${room}`));

// The two doors into room `room`, left then right. The hearth needs a wound to mend.
export function rollDoors(seed, room, hurt = true) {
  const rng = roller(seed, room, 'pair');
  const pair = [rng.pick(SAFE.filter((id) => hurt || id !== 'hearth')), rng.pick(RISKY)];
  return rng.chance(0.5) ? pair : pair.reverse();
}

// What waits behind a door. The strange one settles here.
export function openDoor(seed, room, id) {
  return id === 'strange' ? roller(seed, room, 'strange').pick(IDS.filter((x) => x !== 'strange')) : id;
}

// The door with the most votes. With no votes, or a tie, the party plays safe.
export function countVotes(doors, votes) {
  const tally = [0, 0];
  for (const v of votes) if (v === 0 || v === 1) tally[v] += 1;
  if (tally[0] !== tally[1]) return tally[0] > tally[1] ? 0 : 1;
  return doors.findIndex((id) => !DOORS[id].risky);
}

// A planned room as it is behind a door: more or fewer monsters in each wave.
export function throughDoor(room, id, seed) {
  const count = DOORS[id]?.count;
  if (!count) return room;
  const rng = roller(seed, room.i, 'waves');
  const before = room.waves.flat().length;
  const waves = room.waves.map((wave) => {
    const list = wave.slice();
    const goal = count > 1 ? Math.ceil(wave.length * count) : Math.max(1, Math.floor(wave.length * count));
    while (list.length < goal) list.push(rng.pick(wave));
    while (list.length > goal) list.splice(rng.int(list.length), 1);
    return list;
  });
  return { ...room, waves, limit: Math.round(room.limit + (waves.flat().length - before) * 6.5) };
}
