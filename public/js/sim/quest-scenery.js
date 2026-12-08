import { hashString } from './rng.js';
import { QUEST_FRONTIER, frontierYards, questSubarea } from './quest-frontier.js';
import { QUEST_SCALE } from './quest-sites.js';

// Footprints are ground-plane units. Tall props such as trees only block at their base.
export const QUEST_PROP_VARIANTS = 10;

export const QUEST_PROPS = {
  rock: { w: 65, h: 46, round: true },
  tree: { w: 32, h: 31, round: true },
  log: { w: 86, h: 25, round: true },
  column: { w: 39, h: 37, round: true },
  crate: { w: 46, h: 31 },
  barrel: { w: 36, h: 34, round: true },
  shelter: { w: 116, h: 72 },
  cart: { w: 96, h: 49 },
  rack: { w: 71, h: 33 },
  wreck: { w: 110, h: 41, round: true },
  lantern: { w: 15, h: 16, round: true },
  banner: { w: 13, h: 14, round: true },
  fire: { w: 56, h: 42, round: true },
  shrub: {},
  reed: {},
  fungi: {},
  saltbush: {},
  heather: {},
  copperTree: { w: 38, h: 36, round: true },
  pine: { w: 35, h: 33, round: true },
  cairn: { w: 60, h: 54, round: true },
  hay: { w: 67, h: 44, round: true },
  trough: { w: 86, h: 43 },
  hive: { w: 44, h: 38, round: true },
  kiln: { w: 75, h: 64, round: true },
  winch: { w: 72, h: 51 },
};

const NATURE = {
  shore: { canopy: ['rock', 'rock', 'wreck', 'log'], undergrowth: ['shrub', 'reed', 'reed'] },
  marsh: { canopy: ['rock', 'tree', 'tree', 'log'], undergrowth: ['reed', 'reed', 'reed', 'fungi'] },
  woods: { canopy: ['tree', 'tree', 'tree', 'log', 'rock'], undergrowth: ['shrub', 'fungi', 'shrub', 'reed'] },
  chalk: { canopy: ['rock', 'rock', 'rock', 'log', 'column'], undergrowth: ['shrub', 'reed', 'shrub'] },
  ruins: { canopy: ['column', 'rock', 'tree', 'tree', 'log'], undergrowth: ['shrub', 'fungi', 'reed'] },
};

const CAMP = {
  shore: [['shelter', -188, -132], ['rack', 148, -115], ['wreck', 206, 83], ['barrel', 90, -98], ['crate', -149, -53]],
  marsh: [['shelter', -162, -131], ['rack', 143, -122], ['barrel', 148, -46], ['crate', -107, -99], ['reed', 181, 44]],
  woods: [['shelter', -163, -129], ['log', 153, -57], ['crate', -153, -53], ['tree', 182, -172], ['fungi', 130, 62]],
  chalk: [['shelter', -176, -127], ['cart', 161, -113], ['crate', 127, -37], ['rock', -163, 63], ['rock', 191, 48]],
  ruins: [['column', -157, -93], ['column', 152, -95], ['shelter', -149, -163], ['barrel', 143, -42], ['crate', -143, 62]],
};

const BOSS = {
  shore: [['wreck', -233, -100], ['wreck', 279, -15], ['rack', -227, 57], ['barrel', 220, -129], ['rock', 39, -226]],
  marsh: [['column', -196, -138], ['column', 232, -112], ['column', 208, 76], ['reed', -100, 157], ['reed', 150, 164]],
  woods: [['column', -208, -88], ['column', 192, -130], ['tree', -257, 2], ['tree', 246, 33], ['fungi', -143, 77]],
  chalk: [['cart', -211, -91], ['rack', 200, -126], ['rock', -227, 100], ['column', 251, 48], ['crate', 172, -71]],
  ruins: [['column', -187, -128], ['column', 183, -128], ['column', -239, 21], ['column', 241, 24], ['banner', 106, -136]],
};

const CAMP_LIGHTS = {
  shore: [['fire', 53, -118], ['banner', -97, -129], ['lantern', 138, -34], ['lantern', -126, 94], ['lantern', 100, 112]],
  marsh: [['fire', 0, -123], ['banner', -109, -113], ['lantern', 125, -77], ['lantern', -137, 78], ['lantern', 114, 119]],
  woods: [['fire', -44, -118], ['banner', 85, -116], ['lantern', -126, -47], ['lantern', -104, 128], ['lantern', 113, 54]],
  chalk: [['fire', -99, -75], ['banner', 100, -111], ['lantern', 135, 38], ['lantern', -139, 75], ['lantern', 6, 149]],
  ruins: [['fire', 34, -120], ['banner', -122, -41], ['lantern', 102, -79], ['lantern', -139, 66], ['lantern', 129, 115]],
};
// Camps are wide shelters now. The outer ring sits on the diagonals so the
// four straight approaches stay open.
const CAMP_RING = [['shelter', -268, -252], ['shelter', 272, -244], ['cart', -292, 218], ['rack', 284, 226, 4],
  ['banner', -206, -318], ['banner', 216, -312], ['lantern', -338, -92], ['lantern', 338, -98],
  ['lantern', -318, 118], ['lantern', 312, 126], ['crate', 236, 296], ['barrel', -226, 304],
  ['rack', -212, 232, 8], ['barrel', 196, 208], ['lantern', -96, 352], ['lantern', 96, 352]];
const COMMON_BOSS = [['banner', -83, -165], ['banner', 81, -165], ['lantern', 142, 125], ['lantern', -142, 125]];
const HARBOR = [
  ['shelter', -229, -214], ['shelter', 235, -235], ['cart', -180, -346], ['rack', 171, -130], ['rack', -187, -73],
  ['barrel', 128, -270], ['barrel', -138, -227], ['crate', 165, -339], ['crate', -145, -133], ['banner', 108, -111],
  ['lantern', -83, -193], ['lantern', 86, -177], ['lantern', -82, 38], ['lantern', 82, 167], ['lantern', -83, 264],
  ['lantern', 82, 365], ['wreck', -183, -9], ['fire', 208, -165],
];

// Small work sites between the camps make the roads feel as though they go somewhere.
const SUPPLY_STOP = [['cart', -102, -57], ['rack', 110, -77], ['shelter', 16, -105],
  ['barrel', -81, 20], ['crate', 84, 6], ['lantern', -24, 54]];
const WATCH_STOP = [['shelter', -85, -94], ['lantern', 88, -49], ['fire', 81, 35],
  ['cart', -57, 28], ['banner', 3, -98], ['barrel', 124, 9]];

export const QUEST_WAYSTATIONS = [
  { x: -6800, y: 8210, region: 'shore', props: [['wreck', -29, -84], ['rack', 63, -64], ['barrel', -52, -19], ['crate', 85, 40], ['lantern', 7, 75]] },
  { x: 3650, y: 8030, region: 'shore', props: [['shelter', 15, -89], ['cart', 121, 2], ['barrel', -69, -50], ['rack', -112, 30], ['lantern', 36, 37]] },
  { x: 6130, y: 590, region: 'marsh', props: [['rack', 93, -62], ['shelter', -124, -77], ['barrel', -79, -24], ['crate', 52, -25], ['banner', 93, 32]] },
  { x: 8080, y: 1250, region: 'marsh', props: [['column', 69, 40], ['column', -66, -39], ['reed', 110, 85], ['lantern', -75, 62]] },
  { x: -3170, y: 1780, region: 'woods', props: [['log', -104, -35], ['cart', 96, -55], ['crate', 37, -80], ['rack', -120, 35], ['fire', 21, 82]] },
  { x: -6490, y: -910, region: 'woods', props: [['shelter', 25, -111], ['log', -107, -43], ['rack', 110, -67], ['fungi', -89, 43], ['lantern', 82, 34]] },
  { x: -6960, y: -7170, region: 'chalk', props: [['cart', -103, -21], ['rack', 98, -72], ['rock', -30, -91], ['rock', 85, 41], ['crate', -88, 52]] },
  { x: -2350, y: -8600, region: 'chalk', props: [['column', 128, -10], ['column', -103, -56], ['rock', 73, 53], ['banner', -127, 62]] },
  { x: 5180, y: -7780, region: 'ruins', props: [['column', -101, 25], ['column', 106, 25], ['column', -113, -112], ['column', 113, -111], ['banner', 56, -125]] },
  { x: 9400, y: -7640, region: 'ruins', props: [['shelter', -101, -114], ['column', 111, -94], ['cart', 138, 3], ['crate', -94, -42], ['lantern', 71, 45]] },
  { x: -3070, y: 9100, region: 'shore', props: [['rack', -78, -83, 3], ['shelter', 36, -91, 9], ['barrel', 65, -25], ['lantern', -53, -6]] },
  { x: 4670, y: 7600, region: 'shore', props: [['rack', -84, -39, 7], ['crate', -18, -69], ['wreck', 63, -79], ['banner', 115, 18]] },
  ...[
    [-10350, 7700, 'shore'], [-3190, 8790, 'shore'], [9850, 8290, 'shore'],
    [5290, 2910, 'marsh'], [9200, 4660, 'marsh'], [8440, -490, 'marsh'],
    [-8210, 5580, 'woods'], [-6240, -1440, 'woods'], [-1290, 3040, 'woods'], [-2510, -1630, 'woods'],
    [-9310, -10280, 'chalk'], [-7960, -6190, 'chalk'], [-4300, -4790, 'chalk'],
    [3730, -5700, 'ruins'], [6590, -7300, 'ruins'], [10070, -10550, 'ruins'],
  ].map(([x, y, region], i) => ({ x, y, region, props: i % 3 === 2 ? WATCH_STOP : SUPPLY_STOP })),
  { x: -8100, y: 6930, region: 'shore', props: [['cart', -13, 49, 0], ['shelter', 78, -80, 7], ['rack', -51, 42], ['crate', 95, 57], ['fire', -17, -92, 5]] },
].map((site) => ({ ...site, x: site.x * QUEST_SCALE, y: site.y * QUEST_SCALE }));

export const questPropWidth = (v) => 0.85 + (v % 5) * 0.075;
export const questPropDepth = (v) => 0.88 + ((v * 3) % 7) * 0.04;

export function questPropFootprint(prop) {
  const { w, h, round } = QUEST_PROPS[prop.kind];
  if (!w) return null;
  // Silhouette variation affects the physics footprint as well as the art.
  return { kind: 'prop', x: prop.x, y: prop.y, w: w * questPropWidth(prop.variant) * prop.size,
    h: h * questPropDepth(prop.variant) * prop.size, round };
}

export function buildQuestScenery({ x, y, size, rng, habitat, camps, landmarks, piers, shore, onRoad, place, sets = [] }) {
  const near = (anchor, margin) => anchor.x >= x - margin && anchor.x < x + size + margin
    && anchor.y >= y - margin && anchor.y < y + size + margin;
  const propAt = (kind, px, py, scale, variant, setPiece = false) => {
    if (px < x || px >= x + size || py < y || py >= y + size) return;
    const prop = { kind, x: px, y: py, variant, size: scale, setPiece };
    place(prop, questPropFootprint(prop));
  };
  const set = (anchor, recipe, key = 0) => recipe.forEach(([kind, dx, dy, chosen], i) => {
    const variant = chosen ?? (hashString(kind) + i * 7 + key) % QUEST_PROP_VARIANTS;
    propAt(kind, anchor.x + dx, anchor.y + dy, 0.93 + (variant % 4) * 0.06, variant, true);
  });

  for (const camp of camps) if (near(camp, 520)) {
    const region = habitat(camp.x, camp.y);
    const biome = QUEST_FRONTIER[region];
    const key = hashString(camp.id);
    if (biome) {
      const [,, angle] = biome.campShape;
      const mirror = key % 2 ? -1 : 1, cs = Math.cos(angle), sn = Math.sin(angle);
      const outer = CAMP_RING.filter(([kind, dx, dy]) => kind !== 'lantern' || Math.abs(dy) > 100);
      const around = outer.map(([kind, x, y], i) => {
        const k = (key + i) % 3;
        const item = (kind === 'rack' || kind === 'barrel' || kind === 'crate') ? biome.campOutskirts[k] : kind;
        return [item, Math.round(x * cs * mirror - y * sn), Math.round(x * sn * mirror + y * cs)];
      });
      set(camp, [...CAMP_LIGHTS.woods, ...biome.camp, ...around], key % 10);
    } else set(camp, [...CAMP_LIGHTS[region], ...CAMP[region], ...CAMP_RING], key % 10);
  }
  for (const [i, site] of sets.entries()) if (near(site, site.reach)) set(site, site.props, 43 + i);
  for (const [i, site] of landmarks.entries()) if (near(site, 310)) {
    const items = BOSS[site.region] ?? QUEST_FRONTIER[site.region].props
      .map((kind, rank) => [kind, (rank % 2 ? 1 : -1) * (180 + rank % 3 * 28), -138 + Math.floor(rank / 2) * 106]);
    set(site, [...COMMON_BOSS, ...items], 31 + i);
  }
  for (const [i, site] of QUEST_WAYSTATIONS.entries()) if (near(site, 165)) set(site, site.props, 17 + i);
  for (const [i, pier] of piers.entries()) {
    const anchor = { x: pier, y: shore(pier) };
    if (near(anchor, 440)) set(anchor, HARBOR, 19 + i * 3);
  }

  const workYards = frontierYards(x / size, y / size);
  for (const yard of workYards) {
    const { props } = QUEST_FRONTIER[yard.region];
    const side = yard.variant % 2 ? -1 : 1;
    const places = [[-175, -132], [146, -99], [-196, 56], [183, 115], [86, 183], [-89, 172]];
    const recipe = props.map((kind, i) => {
      const [dx, dy] = places[i];
      return [kind, dx * side, dy, (yard.variant + i * 3) % QUEST_PROP_VARIANTS];
    });
    set(yard, recipe);
  }

  // Plant loose stands with understory and leave open ground between them.
  for (let group = 0; group < 8; group++) {
    const cx = x + rng.range(100, size - 100), cy = y + rng.range(100, size - 100);
    const region = habitat(cx, cy);
    const { canopy, undergrowth } = QUEST_FRONTIER[region] ?? NATURE[region];
    if (workYards.some((p) => Math.abs(cx - p.x) < 195 && Math.abs(cy - p.y) < 155)) continue;
    const count = rng.int(4) + 3, dominant = rng.pick(canopy);
    const local = questSubarea(region, cx, cy)?.prop;
    const localDominant = local && rng.chance(0.46) ? local : dominant;
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2), d = i === 0 ? 0 : rng.range(42, 142);
      const px = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d;
      const offRoad = !onRoad(px, py, 26);
      const kind = offRoad && (i === 0 || (i === 1 && rng.chance(0.5))) ? localDominant : rng.pick(undergrowth);
      if (offRoad || rng.chance(0.20)) propAt(kind, px, py, rng.range(0.72, 1.22), rng.int(QUEST_PROP_VARIANTS));
    }
  }
}
