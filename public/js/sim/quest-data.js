// Chart positions are percentages. Encounter positions are world coordinates.
import { CLOAKS, DEFAULT_LOADOUT, DEFAULT_LOOK, LOOK, SPELLS, WEAPONS } from './constants.js';

const encounter = (x, y, name, enemies, boss) => ({ x, y, name, enemies, boss });
export const QUEST_START = 'landing';
export const QUEST_PARTY_LIMIT = 4;
export const QUEST_MISSIONS = [
  {
    id: 'landing', name: 'Lantern Landing', biome: 'bog', terrain: 'shore', at: [24, 77], needs: [],
    line: 'Follow the pier lights to the first inland trail.',
    stages: [
      encounter(0, 515, 'Clear the landing', ['saltcrab', 'leech']),
      encounter(-65, 235, 'Follow the tide marks', ['saltcrab', 'saltcrab', 'leech']),
      encounter(-170, -170, 'Open the lantern road', ['toad', 'saltcrab', 'leech']),
    ],
    branch: { after: 0, label: 'Follow the wreckage', find: 'wreck',
      stage: encounter(425, 320, 'Search the wreckage', ['wrackwisp', 'saltcrab', 'leech']) },
    loot: ['weapon:dagger', 'kind:frog', 'cloakDye:#1f6b6b', 'spell:mend'],
  },
  {
    id: 'grove', name: 'Alder Road', biome: 'grove', terrain: 'woods', at: [45, 59], needs: ['landing'],
    line: 'Climb from the salt marsh into the lantern-marked woods.',
    stages: [
      encounter(-135, 450, 'Cross the alder stand', ['sporeling', 'sporeling', 'thornhog']),
      encounter(175, 55, 'Clear the fork', ['gloommoth', 'thornhog', 'sporeling']),
      encounter(45, -440, 'Reclaim the trail shrine', ['beetle', 'creeper', 'gloommoth']),
    ],
    loot: ['weapon:flail', 'kind:fox', 'wool:#7a8a5c', 'spell:totem'],
  },
  {
    id: 'marsh', name: 'Reedwater', biome: 'bog', terrain: 'marsh', at: [73, 72], needs: ['landing'],
    line: 'Follow the old causeway through the reed beds.',
    stages: [
      encounter(190, 445, 'Cross the reed beds', ['leech', 'saltcrab', 'toad']),
      encounter(-265, 95, 'Light the channel beacon', ['lurker', 'wrackwisp', 'witchling']),
      encounter(225, -395, 'Break the tide shrine', ['tentacle', 'mireeye', 'toad']),
    ],
    loot: ['spell:mend', 'kind:owl', 'cloak:tide', 'cloakDye:#3d5c8c'],
  },
  {
    id: 'wreck', name: 'The Black Buoy', biome: 'bog', terrain: 'shore', at: [51, 88], needs: ['landing'], secret: true,
    line: 'A channel marked on a scrap of wreckage leads to a sunken guardian.',
    stages: [
      encounter(200, 450, 'Reach the black buoy', ['saltcrab', 'wrackwisp', 'saltcrab']),
      encounter(-290, 10, 'Silence the keepers', ['wrackwisp', 'tentacle', 'toad']),
      encounter(90, -500, 'Defeat the wreck guardian', ['ballastguard', 'wrackwisp']),
    ],
    reward: 'weapon:harpoon',
    loot: ['weapon:dagger', 'wool:#5b6f8c', 'cloakDye:#2f2934'],
  },
  {
    id: 'quarry', name: 'Chalk Quarry', biome: 'crypt', terrain: 'quarry', at: [35, 32], needs: ['grove'],
    line: 'Take the old cutting up through white stone and abandoned kilns.',
    stages: [
      encounter(-140, 475, 'Clear the chalk cutting', ['skitter', 'skitter', 'warden']),
      encounter(225, 0, 'Reach the quarry rim', ['archer', 'shade', 'warden']),
      encounter(-100, -460, 'Defeat the quarry keeper', ['gravekeeper'], 'gravekeeper'),
    ],
    loot: ['weapon:hammer', 'kind:hare', 'cloak:bone', 'wool:#9a8c86'],
  },
  {
    id: 'headland', name: 'Storm Bell', biome: 'bog', terrain: 'marsh', at: [79, 36], needs: ['marsh'],
    line: 'Climb the headland and find what has been ringing the bell.',
    stages: [
      encounter(125, 430, 'Cross the flooded steps', ['saltcrab', 'wrackwisp', 'lurker']),
      encounter(-240, -5, 'Clear the bell path', ['witchling', 'mireeye', 'ballastguard']),
      encounter(110, -435, 'Defeat the bell witch', ['heronwitch'], 'heronwitch'),
    ],
    loot: ['spell:frost', 'kind:bat', 'cloakDye:#6a3d7c', 'weapon:bow'],
  },
  {
    id: 'hold', name: 'The Far Beacon', biome: 'grove', terrain: 'woods', at: [55, 14], needs: ['quarry', 'headland'],
    line: 'Both inland roads meet at the beacon above the coast.',
    stages: [
      encounter(-205, 440, 'Enter the beacon wood', ['acolyte', 'beetle', 'thornhog']),
      encounter(245, 5, 'Break the thorn ward', ['acolyte', 'creeper', 'beetle', 'gloommoth']),
      encounter(-40, -510, 'Defeat the lord of the beacon', ['bramblehorn'], 'bramblehorn'),
    ],
    loot: ['weapon:chakram', 'spell:totem', 'cloakDye:#c08a2b', 'wool:#2a2430'],
  },
];

export const QUEST_BY_ID = Object.fromEntries(QUEST_MISSIONS.map((mission) => [mission.id, mission]));
export const QUEST_GEAR = { weapon: WEAPONS, spell: SPELLS, cloak: CLOAKS };
export const QUEST_LOOK = { kind: 'kind', wool: 'wool', cloakDye: 'cloak' };
export const QUEST_ITEMS = Object.fromEntries([
  ...Object.entries(DEFAULT_LOADOUT).map(([type, value]) => `${type}:${value}`),
  ...Object.entries(QUEST_LOOK).map(([type, key]) => `${type}:${DEFAULT_LOOK[key]}`),
  ...QUEST_MISSIONS.flatMap((mission) => [...mission.loot, ...(mission.reward ? [mission.reward] : [])]),
].map((id) => {
  const [type, value] = id.split(':');
  return [id, { id, type, value }];
}).filter(([, { type, value }]) => QUEST_GEAR[type]?.[value] || LOOK[QUEST_LOOK[type]]?.includes(value)));

export const QUEST_STARTER_ITEMS = [
  ...Object.entries(DEFAULT_LOADOUT).map(([type, value]) => `${type}:${value}`),
  ...Object.entries(QUEST_LOOK).map(([type, key]) => `${type}:${DEFAULT_LOOK[key]}`),
];

const known = (table, id) => typeof id === 'string' && Object.hasOwn(table, id);
const unique = (items) => [...new Set(items)];

export function questProgress(raw) {
  const completed = unique((Array.isArray(raw?.completed) ? raw.completed : []).filter((id) => known(QUEST_BY_ID, id)));
  const found = unique((Array.isArray(raw?.found) ? raw.found : []).filter((id) => known(QUEST_BY_ID, id) && QUEST_BY_ID[id].secret));
  const items = unique([...QUEST_STARTER_ITEMS, ...(Array.isArray(raw?.items) ? raw.items : []).filter((id) => known(QUEST_ITEMS, id))]);
  return {
    completed, found, items,
    xp: Number.isSafeInteger(raw?.xp) ? Math.max(0, raw.xp) : 0,
    dry: Number.isSafeInteger(raw?.dry) ? Math.max(0, Math.min(11, raw.dry)) : 0,
    receipts: (Array.isArray(raw?.receipts) ? raw.receipts : []).filter((id) => typeof id === 'string').slice(-50),
  };
}

export const questLevel = (xp) => Math.floor(xp / 100);
export const questVisible = (mission, profile) => !mission.secret || profile.found.includes(mission.id);
export const questUnlocked = (mission, profile) =>
  questVisible(mission, profile) && mission.needs.every((id) => profile.completed.includes(id));
export const partyMissions = (profiles) => QUEST_MISSIONS.filter((mission) =>
  profiles.every((profile) => questUnlocked(mission, profile))).map((mission) => mission.id);

export function questEquip(vessel, profile, id) {
  const item = Object.hasOwn(QUEST_ITEMS, id) ? QUEST_ITEMS[id] : null;
  if (!item || !profile.items.includes(id)) return false;
  if (QUEST_GEAR[item.type]) vessel.loadout[item.type] = item.value;
  else vessel.look[QUEST_LOOK[item.type]] = item.value;
  return true;
}

export function questLoadout(vessel, profile) {
  const result = { ...vessel, look: { ...DEFAULT_LOOK }, loadout: { ...DEFAULT_LOADOUT } };
  for (const type of Object.keys(QUEST_GEAR)) questEquip(result, profile, `${type}:${vessel.loadout?.[type]}`);
  for (const [type, key] of Object.entries(QUEST_LOOK)) questEquip(result, profile, `${type}:${vessel.look?.[key]}`);
  return result;
}
