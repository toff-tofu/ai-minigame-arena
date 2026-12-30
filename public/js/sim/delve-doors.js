// After each room the party picks between two doors: a safer one, and one that
// is harder but pays more. Each door makes a different kind of room. Shared by
// the room simulation and the Delve HUD.
import { DUNGEON_BY_ID, DUNGEONS, MONSTERS } from './bestiary.js';
import { SPELL_CARDS } from './delve-sides.js';
import { hashString, makeRng } from './rng.js';

export const RISK_XP = 2;

// name, text, glyph   what the HUD shows. Names stay within 16 characters and
//                     texts within 60, to fit on a phone.
// risky, xp           a riskier door, and what it multiplies the room's XP by
// count, hp, dmg      multiply the room's monsters, their health and damage
// heal                health every vessel gets back on the way in
// party, enemy        effects as in delve-modifiers.js, on top of the cards
// plan                reshapes the planned room (see PLANS)
// size, brood, blast, stars, asleep, guest
//                     rules of the room itself, run by dungeon.js
// needs               what the next room must have for the door to come up
// idle                cards that would do nothing in there
// The strange side of a dungeon uses the same terms (delve-sides.js).
export const DOORS = {
  quiet: { name: 'Quiet Hall', text: 'A quarter fewer monsters.', glyph: 'quiet-moss', count: 0.75 },
  sleepy: { name: 'Sleepy Den', text: 'Monsters hit 20% softer.', glyph: 'patient-flame', dmg: 0.8 },
  hearth: { name: 'Warm Hearth', text: 'Everyone heals 60 health on the way in.', glyph: 'warm-welcome', heal: 60, needs: 'hurt' },
  brittle: { name: 'Brittle Bones', text: 'Monsters have 25% less health.', glyph: 'crack-the-shell', hp: 0.75 },
  armory: { name: 'Old Armory', text: 'The party hits 30% harder.', glyph: 'gilded-edge', party: { damage: 1.3 } },
  tailwind: { name: 'Tailwind', text: 'The party moves and swings 30% faster.', glyph: 'windstep', party: { speed: 1.3, attackWindup: 0.77, attackRecovery: 0.77 } },
  honey: { name: 'Honey Floor', text: 'Monsters move and attack 25% slower.', glyph: 'free-reed', enemy: { pace: 0.75 } },
  moonwell: { name: 'Moonwell', text: 'The party gets spirit back three times as fast.', glyph: 'spirit-spring', party: { spiritRegen: 3 }, idle: ['open-well'] },
  moss: { name: 'Healing Moss', text: 'The party heals 2 health a second while fighting.', glyph: 'green-sap', party: { regen: 2 } },
  pantry: { name: 'Urn Cellar', text: 'Packed with urns, and some of them hide hearts.', glyph: 'heart-bloom', plan: 'urns' },
  swept: { name: 'Swept Floor', text: 'There are no traps at all.', glyph: 'soft-tread', plan: 'noTraps', needs: 'traps' },
  rigged: { name: 'Rigged Room', text: 'Traps spare the party and hurt monsters three times as much.', glyph: 'traitor-tiles', party: { trapGuard: 0, enemyTrapDamage: 3 }, needs: 'traps', idle: ['soft-tread', 'barbed-floor', 'grave-tread'] },
  nursery: { name: 'Nursery', text: 'Fewer monsters, and only the smallest kinds.', glyph: 'last-petal', plan: 'small', count: 0.85, needs: 'grown' },
  nap: { name: 'Nap Time', text: 'Monsters sleep until something hits them.', glyph: 'duskmantle', asleep: true },
  rubber: { name: 'Rubber Room', text: 'Hits send monsters flying, and the party takes 20% less.', glyph: 'ram-horn', party: { push: 2.5, guard: 0.8 } },

  crowded: { name: 'Full Nest', text: 'Half again as many monsters.', glyph: 'one-more-mouth', risky: true, count: 1.5 },
  savage: { name: 'Red Door', text: 'Monsters hit 50% harder.', glyph: 'jagged-fang', risky: true, dmg: 1.5 },
  stubborn: { name: 'Old Bones', text: 'Monsters have 50% more health.', glyph: 'marrow-crown', risky: true, hp: 1.5 },
  vault: { name: 'Trap Vault', text: 'Twice as many traps, and they move faster.', glyph: 'restless-gears', risky: true, plan: 'moreTraps', enemy: { trapPace: 1.35 }, needs: 'traps' },
  closet: { name: 'Broom Closet', text: 'A bigger crowd, squeezed into a much smaller room.', glyph: 'pinched-circle', risky: true, plan: 'cramped', count: 1.4 },
  giants: { name: 'Hall of Giants', text: 'Half the monsters, but huge, tough and strong.', glyph: 'giants-palm', risky: true, count: 0.5, hp: 3, dmg: 2, size: 1.6 },
  tiny: { name: 'Tiny Terrors', text: 'Twice as many monsters, all of them tiny.', glyph: 'pack-knot', risky: true, count: 2, hp: 0.6, size: 0.65 },
  mud: { name: 'Thick Mud', text: 'The party moves at half speed, and monsters hit 20% harder.', glyph: 'anchor-bones', risky: true, party: { speed: 0.5 }, dmg: 1.2 },
  blackout: { name: 'Blackout', text: 'The dark closes in at once, and monsters barely feel it.', glyph: 'lights-out', risky: true, enemy: { darkNow: true, darkGuard: 0.3 }, idle: ['lights-out', 'dying-wick', 'borrowed-light', 'nightborn'] },
  family: { name: 'One Big Family', text: 'A crowd, and every monster is the same kind.', glyph: 'swollen-stars', risky: true, plan: 'oneKind' },
  bombs: { name: 'Powder Room', text: 'Fallen monsters explode and hurt everyone near.', glyph: 'blood-fury', risky: true, blast: true },
  hydra: { name: 'Hydra Den', text: 'Each fallen monster splits into two small ones.', glyph: 'refuse-the-grave', risky: true, brood: true },
  stars: { name: 'Falling Stars', text: 'Stars crash down on everyone while you fight.', glyph: 'star-script', risky: true, stars: true },
  stampede: { name: 'Stampede', text: 'A bigger crowd comes all at once, running.', glyph: 'hunting-wind', risky: true, plan: 'oneWave', count: 1.3, enemy: { speed: 1.4, spawnTime: 0.6 } },
  champion: { name: 'Champion', text: 'One huge, furious monster instead of a crowd.', glyph: 'tower-guard', risky: true, plan: 'champion', hp: 1.6, dmg: 2.3, size: 1.9, enemy: { pace: 1.25 } },
  leeches: { name: 'Blood Moon', text: 'Monsters heal five times the damage they deal.', glyph: 'hollow-feast', risky: true, enemy: { lifeSteal: 5 } },
  chapel: { name: 'Silent Chapel', text: 'Nobody in the party can cast spells.', glyph: 'far-veil', risky: true, party: { silent: true }, idle: SPELL_CARDS },
  glass: { name: 'Glass House', text: 'The party hits 50% harder, but monsters hit twice as hard.', glyph: 'break-the-bright', risky: true, party: { damage: 1.5 }, enemy: { damage: 2 } },
  vigil: { name: 'Long Night', text: 'One extra wave of monsters comes.', glyph: 'gathering-wrath', risky: true, plan: 'moreWaves' },
  lost: { name: 'Wrong Turn', text: 'A bigger crowd, lost from another dungeon.', glyph: 'rising-bough', risky: true, plan: 'strangers', count: 1.5 },
  // Turns out to be one of the others, safe or risky, once the party is inside.
  strange: { name: 'Strange Door', text: 'It could hide almost any other room.', glyph: 'harvest-moon', risky: true },

  guest: { name: 'Uninvited Guest', text: 'A boss is in here, with 40% of its health.', glyph: 'reapers-due', risky: true, xp: 3, plan: 'guest', guest: true, needs: 'deep' },
  bargain: { name: 'Devil’s Bargain', text: 'Monsters hit 50% harder and have 50% more health.', glyph: 'red-resolve', risky: true, xp: 3, hp: 1.5, dmg: 1.5, needs: 'deep' },
};
const IDS = Object.keys(DOORS);
const SAFE = IDS.filter((id) => !DOORS[id].risky), RISKY = IDS.filter((id) => DOORS[id].risky);
export const doorXp = (id) => DOORS[id]?.xp ?? (DOORS[id]?.risky ? RISK_XP : 1);

const roller = (seed, room, salt) => makeRng(hashString(`delve-doors:${salt}:${seed}:${room}`));
function shuffle(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = rng.int(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const works = (id, next) => (!DOORS[id].needs || next[DOORS[id].needs]) && !next.skip?.includes(id);

// What the planned room behind the doors has that a door could need, and the
// doors a strange side keeps shut.
export function nextRoom(room, hurt, skip = []) {
  return { skip, hurt, traps: room.traps.length > 0, grown: room.waves.flat().some((id) => MONSTERS[id].tier > 1), deep: room.i >= 3 };
}

// The two doors into room `room`, left then right. A run deals them from two
// shuffled packs, so the same door rarely comes up twice.
export function rollDoors(seed, room, next = { hurt: true, traps: true, grown: true, deep: true }) {
  const deal = (ids, salt) => {
    const pack = shuffle(ids, roller(seed, 0, salt));
    for (let k = 0; k < pack.length; k++) {
      const id = pack[(room - 1 + k * 11) % pack.length];
      if (works(id, next)) return id;
    }
  };
  const pair = [deal(SAFE, 'safe'), deal(RISKY, 'risky')];
  return roller(seed, room, 'pair').chance(0.5) ? pair : pair.reverse();
}

// What waits behind a door. The strange one settles here. It pays double, so
// it never hides a room that pays more.
export function openDoor(seed, room, id, next = { hurt: true, traps: true, grown: true }) {
  if (id !== 'strange') return id;
  return roller(seed, room, 'strange').pick(IDS.filter((x) => x !== 'strange' && doorXp(x) <= RISK_XP && works(x, next)));
}

// The door with the most votes. With no votes, or a tie, the party plays safe.
export function countVotes(doors, votes) {
  const tally = [0, 0];
  for (const v of votes) if (v === 0 || v === 1) tally[v] += 1;
  if (tally[0] !== tally[1]) return tally[0] > tally[1] ? 0 : 1;
  return doors.findIndex((id) => !DOORS[id].risky);
}

// A room's cards and its door work together: these add up, the rest multiply.
const ADDS = new Set(['regen', 'lifeSteal']);
export function withDoor(effects, more) {
  if (!more) return effects;
  const out = { ...effects };
  for (const [key, v] of Object.entries(more)) {
    out[key] = out[key] === undefined || typeof v === 'boolean' ? v : ADDS.has(key) ? out[key] + v : out[key] * v;
  }
  return out;
}

// Everything that bends one room: the door it was entered by, on top of the
// rules of the dungeon's strange side, if this is one.
export function roomRules(door, dungeon) {
  const D = DOORS[door] || {}, S = dungeon?.twist;
  if (!S) return D;
  const times = (key) => (S[key] ?? 1) * (D[key] ?? 1);
  return {
    ...S, ...D, hp: times('hp'), dmg: times('dmg'), size: times('size'),
    party: withDoor(S.party || {}, D.party), enemy: withDoor(S.enemy || {}, D.enemy),
    idle: [...(S.idle || []), ...(D.idle || [])],
  };
}

// ---------------------------------------------------------------- the room behind a door

const atEntrance = (room, x, y) => y > room.hh - 150 && Math.abs(x) < 170;
const costOf = (wave) => wave.reduce((sum, id) => sum + MONSTERS[id].cost, 0);
const healthOf = (wave) => wave.reduce((sum, id) => sum + MONSTERS[id].hp, 0);
const homeOf = (room) => DUNGEON_BY_ID[MONSTERS[room.waves[0][0]].biome];

function closest(ids, rng, off) {
  const best = Math.min(...ids.map(off));
  return rng.pick(ids.filter((id) => off(id) === best));
}

const PLANS = {
  noTraps: () => ({ traps: [] }),

  moreTraps(room, rng) {
    const traps = room.traps.slice();
    for (const trap of room.traps) {
      for (let tries = 0; tries < 20; tries++) {
        const x = rng.range(-room.hw + 80, room.hw - 80), y = rng.range(-room.hh + 80, room.hh - 80);
        if (atEntrance(room, x, y) || traps.some((t) => Math.hypot(t.x - x, t.y - y) < 95)) continue;
        traps.push({ ...trap, x, y, ...(trap.period && { offset: rng.next() * trap.period }), ...(trap.type === 'vent' && { ang: rng.range(0, Math.PI * 2) }) });
        break;
      }
    }
    return { traps };
  },

  cramped(room) {
    const hw = Math.round(room.hw * 0.68), hh = Math.round(room.hh * 0.72);
    const fit = (list) => list.map((o) => ({ ...o, x: o.x * hw / room.hw, y: o.y * hh / room.hh }));
    const traps = [];
    for (const t of fit(room.traps)) {
      if (!atEntrance({ hh }, t.x, t.y) && traps.every((o) => Math.hypot(o.x - t.x, o.y - t.y) >= 60)) traps.push(t);
    }
    // Candles keep clear of the two doors, which stand where they always do.
    const props = fit(room.props).filter((p) => p.kind !== 'candles' || p.y > 0 || Math.abs(p.x) > 200);
    return { hw, hh, traps, props };
  },

  urns(room, rng) {
    const props = room.props.slice();
    let id = Math.max(0, ...props.map((p) => p.id));
    for (let n = 0, tries = 0; n < 16 && tries < 120; tries++) {
      const x = Math.round(rng.range(-room.hw + 60, room.hw - 60)), y = Math.round(rng.range(-room.hh + 60, room.hh - 60));
      if (atEntrance(room, x, y) || room.traps.some((t) => Math.hypot(t.x - x, t.y - y) < 90) || props.some((p) => Math.hypot(p.x - x, p.y - y) < 40)) continue;
      props.push({ id: ++id, kind: 'urn', x, y, r: 14, breaks: true, heart: true, seed: rng.int(1000) });
      n++;
    }
    return { props };
  },

  small(room, rng) {
    const little = homeOf(room).enemies.filter((id) => MONSTERS[id].tier === 1);
    return { waves: room.waves.map((wave) => wave.map((id) => (MONSTERS[id].tier === 1 ? id : rng.pick(little)))) };
  },

  oneKind(room, rng) {
    const id = rng.pick([...new Set(room.waves.flat())]);
    return { waves: room.waves.map((wave) => Array(Math.max(2, Math.round(costOf(wave) * 1.35 / MONSTERS[id].cost))).fill(id)) };
  },

  oneWave: (room) => ({ waves: [room.waves.flat()] }),

  moreWaves(room, rng) {
    const last = shuffle(room.waves.at(-1), rng);
    return { waves: [...room.waves, last.slice(0, Math.max(1, Math.ceil(last.length * 0.7)))] };
  },

  // Monsters of another dungeon, as close as can be in strength.
  strangers(room, rng) {
    const other = rng.pick(DUNGEONS.filter((d) => d !== homeOf(room))).enemies;
    const swap = {};
    for (const id of new Set(room.waves.flat())) swap[id] = closest(other, rng, (x) => Math.abs(MONSTERS[x].cost - MONSTERS[id].cost));
    return { waves: room.waves.map((wave) => wave.map((id) => swap[id])) };
  },

  // The room's strongest monster, with the health of everything it replaces.
  champion(room, rng) {
    const all = room.waves.flat();
    const able = all.filter((id) => !MONSTERS[id].attacks.some((a) => a.kind === 'explode'));
    const id = closest(able.length ? able : all, rng, (x) => -MONSTERS[x].cost);
    return { waves: [[id]], alone: Math.max(1.6, healthOf(all) / MONSTERS[id].hp) };
  },

  // The boss that is not waiting at the end.
  guest(room, rng, last) {
    const { bosses } = homeOf(room);
    return { waves: [[bosses.find((id) => id !== last) || bosses[0]]], alone: 1, hw: Math.max(room.hw, 540), hh: Math.max(room.hh, 370) };
  },
};

// A planned room as it is behind a door. `last` is the boss at the end of the
// run. In a room with `alone` a single monster holds the room, with that many
// times its usual health.
export function throughDoor(room, id, seed, last = null) {
  return reshape(room, DOORS[id], roller(seed, room.i, 'waves'), last);
}

// A planned room under the rules of a strange side.
export const strangeRoom = (room, twist, seed) => reshape(room, twist, roller(seed, room.i, 'side'));

function reshape(room, { count, plan } = {}, rng, last = null) {
  if (!count && !plan) return room;
  const out = { ...room, ...(plan && PLANS[plan](room, rng, last)) };
  if (count) {
    out.waves = out.waves.map((wave) => {
      const list = wave.slice();
      const goal = count > 1 ? Math.ceil(wave.length * count) : Math.max(1, Math.floor(wave.length * count));
      while (list.length < goal) list.push(rng.pick(wave));
      while (list.length > goal) list.splice(rng.int(list.length), 1);
      return list;
    });
  }
  if (!out.alone) out.limit = Math.min(140, Math.round(room.limit + (out.waves.flat().length - room.waves.flat().length) * 6.5));
  return out;
}
