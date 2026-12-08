import { QUEST_FRONTIER, QUEST_FRONTIER_CAMPS, QUEST_SUBAREAS, questSubarea } from './quest-frontier.js';
import { QUEST_ENCOUNTERS, questCreatureType } from './quest-encounters.js';
import { QUEST_FRONTIER_EXPANSION } from './quest-expansion.js';

// Fixed places in Tidelands beyond camps and landmarks: walled strongholds,
// tidestones and raid grounds. Pure data and geometry, shared by server and page.

// The original coast was drawn at half this size. Older coordinates are
// multiplied by this, so the same shapes cover four times the ground.
export const QUEST_SCALE = 2;

export const HOLD_HALF_W = 1200;
export const HOLD_HALF_H = 950;
const WALL = 56;
const KEEP_W = 560, KEEP_H = 400, KEEP_Y = -120;

function nearestCamp(camps, site) {
  const distance = (camp) => (site.x - camp.x) ** 2 + (site.y - camp.y) ** 2;
  return camps.reduce((a, b) => distance(b) < distance(a) ? b : a);
}

function strongholdSpur({ x, y }, camp, allowSideGate) {
  if (allowSideGate && Math.abs(camp.x - x) / HOLD_HALF_W > Math.abs(camp.y - y) / HOLD_HALF_H) {
    const side = Math.sign(camp.x - x);
    return [[camp.x, camp.y], [x + side * (HOLD_HALF_W + 360), y], [x + side * (HOLD_HALF_W - 200), y]];
  }
  const side = camp.y >= y ? 1 : -1;
  return [[camp.x, camp.y], [x, y + side * (HOLD_HALF_H + 360)], [x, y + side * (HOLD_HALF_H - 200)]];
}

const frontierSites = Object.entries(QUEST_SUBAREAS).flatMap(([region, { areas }]) =>
  areas.map((area) => {
    const { lair, hold, stones, colors, motif } = QUEST_ENCOUNTERS[area.id];
    const expansion = QUEST_FRONTIER_EXPANSION[area.id];
    const localCamps = QUEST_FRONTIER_CAMPS.filter((camp) =>
      camp.region === region && questSubarea(region, camp.x, camp.y) === area);
    const originalCamps = localCamps.filter((camp) => !camp.subarea);
    const common = { region, subarea: area.id, accent: colors[2], motif };
    const material = QUEST_FRONTIER[region].road;
    const lairSite = ({ name, x, y }, role, camps) => {
      const camp = nearestCamp(camps, { x, y });
      return { ...common, name, x, y, type: questCreatureType(area.id, role), material, spur: [[camp.x, camp.y], [x, y]] };
    };
    const holdSite = ({ name, x, y }, role, camps, sideGate) => ({
      ...common, id: area.id + '-' + role, name, x, y, color: colors[1], material, type: questCreatureType(area.id, role),
      spur: strongholdSpur({ x, y }, nearestCamp(camps, { x, y }), sideGate),
    });
    return {
      lair: lairSite(lair, 'lair', originalCamps),
      hold: holdSite(hold, 'hold', originalCamps, false),
      extraLair: lairSite(expansion.lair, 'wild-lair', localCamps),
      extraHold: holdSite(expansion.hold, 'watch-hold', localCamps, true),
      stones: [...stones.map(([x, y], i) => [area.name + ' Tidestone ' + (i + 1), x, y]), ...expansion.stones]
        .map(([name, x, y], i) => ({ ...common, id: area.id + ':' + (i + 1), name, x, y })),
    };
  }));

export const QUEST_FRONTIER_LAIRS = [...frontierSites.map(({ lair }) => lair), ...frontierSites.map(({ extraLair }) => extraLair)];

// `spur` is the road that leads from the nearest highway to a gate.
export const QUEST_STRONGHOLDS = [
  { id: 'saltkiln', name: 'Saltkiln Fort', type: 'salamander', region: 'shore', x: 16400, y: 17600,
    spur: [[16400, 16160], [16400, 16700], [16400, 17050]] },
  { id: 'drowned-abbey', name: 'The Drowned Abbey', type: 'siltmother', region: 'marsh', x: 20500, y: -4600,
    spur: [[17400, -7100], [18500, -5400], [19200, -4600], [19750, -4600]] },
  { id: 'webbed-hall', name: 'The Webbed Hall', type: 'matriarch', region: 'woods', x: -11200, y: 6600,
    spur: [[-6340, 3560], [-8300, 5400], [-9900, 6600], [-10450, 6600]] },
  { id: 'bone-citadel', name: 'The Bone Citadel', type: 'bonechoir', region: 'chalk', x: -10400, y: -20400,
    spur: [[-4700, -17200], [-7200, -19300], [-9100, -20400], [-9650, -20400]] },
  { id: 'cinder-cathedral', name: 'The Cinder Cathedral', type: 'bishop', region: 'ruins', x: 6600, y: -21200,
    spur: [[4820, -16540], [6100, -18600], [6600, -20100], [6600, -20550]] },
  { id: 'hoarfrost-vault', name: 'The Hoarfrost Vault', type: 'colossus', region: 'woods', x: 3000, y: 5000,
    spur: [[1760, -1520], [2700, 1500], [3000, 3900], [3000, 4350]] },
  ...frontierSites.map(({ hold }) => hold),
  ...frontierSites.map(({ extraHold }) => extraHold),
];

const at = (list) => list.map(([x, y], i) => ({ id: i, x: x * QUEST_SCALE, y: y * QUEST_SCALE }));

// Standing stones. A squad that rests its circle on one attunes it.
export const QUEST_STONE_RADIUS = 135;
export const QUEST_TIDESTONES = at([
  [-10400, 8900], [-1500, 9300], [4700, 9200], [10900, 8900],
  [-9200, -1500], [-6000, 1200], [1900, 800], [-2500, 5200],
  [4300, 1900], [10800, 800], [6300, 6000], [9000, -3000],
  [-10500, -7600], [-5600, -8800], [-1200, -5600], [-2800, -10900],
  [2300, -7200], [6300, -10800], [10900, -8600], [7600, -5600],
]).concat(frontierSites.flatMap(({ stones }) => stones));

export function questStoneAttunements(ids) {
  const saved = new Set(Array.isArray(ids) ? ids : []);
  return new Set(QUEST_TIDESTONES.map(({ id }) => id).filter((id) => saved.has(id)));
}

// Open ground where the Tide Host lands.
export const QUEST_RAID_RADIUS = 620;
export const QUEST_RAID_SITES = [
  ['Gull Strand', 'shore', 3000, 9100], ['Reedmere Flats', 'marsh', 7400, 2600],
  ['The Alder Ring', 'woods', -7000, 2200], ['The Chalk Table', 'chalk', -5800, -6000],
  ['Beacon Court', 'ruins', 6200, -5900], ['The Crossways', 'woods', -1500, -3000],
].map(([name, region, x, y], id) => ({ id, name, region, x: x * QUEST_SCALE, y: y * QUEST_SCALE }));

export const insideStronghold = (hold, x, y, pad = 0) =>
  Math.abs(x - hold.x) < HOLD_HALF_W + pad && Math.abs(y - hold.y) < HOLD_HALF_H + pad;

// Wall rectangles relative to the centre: an outer curtain with a gate on each
// side, baffles in the yard, and a keep that opens to the south.
const LAYOUT = (() => {
  const walls = [];
  const across = (x1, x2, y, high) => walls.push({ x: (x1 + x2) / 2, y, w: x2 - x1, h: WALL, high });
  const down = (x, y1, y2, high) => walls.push({ x, y: (y1 + y2) / 2, w: WALL, h: y2 - y1, high });
  const hw = HOLD_HALF_W, hh = HOLD_HALF_H, edge = WALL / 2;
  across(-hw - edge, -110, -hh, 78); across(110, hw + edge, -hh, 78);
  across(-hw - edge, -160, hh, 78); across(160, hw + edge, hh, 78);
  for (const x of [-hw, hw]) { down(x, -hh, -110, 78); down(x, 110, hh, 78); }
  const top = KEEP_Y - KEEP_H, bottom = KEEP_Y + KEEP_H;
  across(-KEEP_W - edge, KEEP_W + edge, top, 104);
  across(-KEEP_W - edge, -140, bottom, 104); across(140, KEEP_W + edge, bottom, 104);
  for (const x of [-KEEP_W, KEEP_W]) down(x, top, bottom, 104);
  across(-760, -330, 590, 58); across(330, 760, 590, 58);
  for (const x of [-880, 880]) down(x, -560, -200, 58);
  across(-420, -150, -730, 58); across(150, 420, -730, 58);
  return walls;
})();

export const strongholdWalls = (hold) => LAYOUT.map((b) => ({ ...b, x: hold.x + b.x, y: hold.y + b.y }));
export const strongholdHeart = (hold) => ({ x: hold.x, y: hold.y + KEEP_Y });

// Where the garrison stands, relative to the centre. The last three guard the keep.
export const HOLD_GUARDS = [
  [-460, 770], [460, 770], [0, 700], [-930, 420], [930, 420], [-560, 420], [560, 420],
  [-1010, -380], [1010, -380], [-720, -760], [720, -760], [0, -830], [-1000, 60], [1000, 60],
  [-330, KEEP_Y + 190], [330, KEEP_Y + 190], [0, KEEP_Y - 260],
];

export const HOLD_PROPS = [
  ['fire', -250, HOLD_HALF_H + 120], ['fire', 250, HOLD_HALF_H + 120], ['banner', -215, HOLD_HALF_H - 90], ['banner', 215, HOLD_HALF_H - 90],
  ['lantern', -120, 760], ['lantern', 120, 760], ['lantern', -120, 440], ['lantern', 120, 440],
  ['column', -KEEP_W + 110, KEEP_Y - KEEP_H + 110], ['column', KEEP_W - 110, KEEP_Y - KEEP_H + 110],
  ['column', -KEEP_W + 110, KEEP_Y + KEEP_H - 110], ['column', KEEP_W - 110, KEEP_Y + KEEP_H - 110],
  ['banner', -150, KEEP_Y - KEEP_H + 80], ['banner', 150, KEEP_Y - KEEP_H + 80],
  ['fire', -300, KEEP_Y - 60, 3], ['fire', 300, KEEP_Y - 60, 6],
  ['shelter', -960, 250], ['shelter', 960, 250], ['rack', -1040, 720], ['rack', 1040, 720],
  ['cart', -640, 800], ['crate', 700, 810], ['barrel', 790, 760], ['crate', -820, 690],
  ['column', -1090, -840], ['column', 1090, -840], ['column', -1090, 840], ['column', 1090, 840],
  ['barrel', -1050, -640], ['crate', 1040, -650], ['rack', -640, -830], ['cart', 640, -820],
  ['lantern', -1090, -180], ['lantern', 1090, -180], ['lantern', -180, -860], ['lantern', 180, -860],
];

export const STONE_PROPS = [['column', 0, -46], ['lantern', -78, 34], ['lantern', 78, 34]];
export const FRONTIER_STONE_PROPS = [['column', 0, -66], ['lantern', -68, 40], ['lantern', 68, 40]];

export function strongholdProps(hold) {
  if (!hold.subarea) return HOLD_PROPS;
  const { props } = QUEST_FRONTIER[hold.region];
  const local = questSubarea(hold.region, hold.x, hold.y).prop;
  return HOLD_PROPS.map(([kind, x, y, variant], i) => {
    if (kind === 'cart' || kind === 'rack' || kind === 'crate' || kind === 'barrel') {
      // Keep bulky props outside the garrison paths.
      kind = x < 0 ? local : props[i % props.length];
    }
    return [kind, x, y, variant];
  });
}
