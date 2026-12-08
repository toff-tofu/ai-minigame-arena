// The Tidelands keep their coordinates. The mainland extends west, east and
// north, with the existing southern shoreline still serving as the coast.
import { QUEST_FRONTIER_EXPANSION } from './quest-expansion.js';

export const QUEST_TILE = 1024;
export const QUEST_CORE_EDGE = 24 * QUEST_TILE;
export const QUEST_BOUNDS = { left: -78 * QUEST_TILE, right: 78 * QUEST_TILE, top: -124 * QUEST_TILE, bottom: QUEST_CORE_EDGE };

export const QUEST_FRONTIER = {
  cask: {
    name: 'Caskshore', theme: 'bog', color: '#bb9b73', chart: [-54500, 10400],
    bounds: [-79872, -23300, -20400, 24576], ground: ['tidemud', 'dunes', 'saltgrass', 'shellbank'], road: 'oyster',
    pools: ['saltcrab', 'wrackwisp', 'leech', 'lurker', 'mireeye'], terrain: 'dunes',
    canopy: ['rock', 'wreck', 'kiln'], undergrowth: ['reed', 'saltbush', 'saltbush'],
    camp: [['kiln', -215, -182], ['rack', 160, -136], ['barrel', 216, 96], ['saltbush', -145, 96]],
    campShape: [448, 315, 0.15], campOutskirts: ['kiln', 'rack', 'wreck'],
    worked: ['oyster', 'planks', 'tidemud'], props: ['kiln', 'rack', 'barrel', 'wreck', 'saltbush', 'lantern'],
  },
  copper: {
    name: 'Copperwood', theme: 'grove', color: '#9a795d', chart: [-51600, -28200],
    bounds: [-79872, -52500, -19500, -10300], ground: ['copperleaf', 'fern', 'loam', 'rootmat'], road: 'loam',
    pools: ['thornhog', 'gloommoth', 'beetle', 'creeper', 'sporeling'], terrain: 'woods',
    canopy: ['copperTree', 'copperTree', 'log', 'tree'], undergrowth: ['fungi', 'shrub', 'hive'],
    camp: [['copperTree', -231, -156], ['hive', 162, -132], ['log', 210, 148], ['fungi', -127, 127]],
    campShape: [384, 436, -0.31], campOutskirts: ['hive', 'log', 'copperTree'],
    worked: ['loam', 'copperleaf', 'planks'], props: ['hive', 'copperTree', 'log', 'cart', 'fungi', 'rack'],
  },
  slate: {
    name: 'Slate March', theme: 'crypt', color: '#9da09e', chart: [-54000, -73800],
    bounds: [-79872, -126976, -17400, -40800], ground: ['slate', 'lichen', 'shale', 'rubble'], road: 'setts',
    pools: ['golem', 'skitter', 'warden', 'archer', 'crystalsnail'], terrain: 'ridge',
    canopy: ['cairn', 'rock', 'column', 'pine'], undergrowth: ['shrub', 'fungi', 'heather'],
    camp: [['cairn', -218, -165], ['winch', 190, -132], ['rock', -194, 100], ['cart', 186, 140]],
    campShape: [440, 323, 0.44], campOutskirts: ['cairn', 'winch', 'cart'],
    worked: ['setts', 'slate', 'shale'], props: ['winch', 'cairn', 'rock', 'cart', 'column', 'banner'],
  },
  pasture: {
    name: 'Highpasture', theme: 'grove', color: '#9fa36a', chart: [-4200, -49700],
    bounds: [-30000, -81700, 31100, -19500], ground: ['roughgrass', 'loam', 'clover', 'heath'], road: 'cartway',
    pools: ['thornhog', 'beetle', 'warden', 'gloommoth', 'acolyte'], terrain: 'meadow',
    canopy: ['tree', 'log', 'cairn'], undergrowth: ['heather', 'shrub', 'fungi'],
    camp: [['hay', -203, -146], ['trough', 182, -144], ['cart', -137, 133], ['heather', 194, 137]],
    campShape: [394, 456, 0.20], campOutskirts: ['hay', 'trough', 'cart'],
    worked: ['cartway', 'barley', 'clover'], props: ['hay', 'trough', 'cart', 'shelter', 'barrel', 'heather'],
  },
  pinewatch: {
    name: 'Pinewatch', theme: 'grove', color: '#65887f', chart: [0, -108500],
    bounds: [-31900, -126976, 33500, -69700], ground: ['needles', 'heath', 'lichen', 'frostsoil'], road: 'frostsetts',
    pools: ['rimewolf', 'iciclebat', 'frostling', 'golem', 'snowhag'], terrain: 'ridge',
    canopy: ['pine', 'pine', 'pine', 'cairn', 'log'], undergrowth: ['heather', 'fungi', 'shrub'],
    camp: [['pine', -211, -166], ['cairn', 188, -151], ['log', 188, 135], ['heather', -156, 136]],
    campShape: [372, 384, -0.18], campOutskirts: ['pine', 'log', 'cairn'],
    worked: ['frostsetts', 'needles', 'planks'], props: ['pine', 'cairn', 'log', 'shelter', 'heather', 'lantern'],
  },
  whitewater: {
    name: 'Whitewater Reach', theme: 'bog', color: '#81a8a4', chart: [56500, -76900],
    bounds: [18200, -126976, 79872, -40500], ground: ['rivergravel', 'wash', 'wetmoss', 'frostsoil'], road: 'driftplank',
    pools: ['toad', 'mireeye', 'leech', 'iciclebat', 'crystalsnail'], terrain: 'pools',
    canopy: ['pine', 'wreck', 'cairn'], undergrowth: ['reed', 'heather', 'saltbush'],
    camp: [['cairn', -216, -166], ['rack', 183, -143], ['trough', 183, 121], ['reed', -155, 121]],
    campShape: [433, 300, -0.38], campOutskirts: ['rack', 'wreck', 'winch'],
    worked: ['driftplank', 'rivergravel', 'wetmoss'], props: ['winch', 'rack', 'pine', 'wreck', 'reed', 'lantern'],
  },
  saffron: {
    name: 'Saffron Vale', theme: 'grove', color: '#b39d61', chart: [51500, -28000],
    bounds: [20200, -53900, 79872, -10200], ground: ['clover', 'loam', 'roughgrass', 'ochre'], road: 'ochrebrick',
    pools: ['thornhog', 'beetle', 'gloommoth', 'warden', 'acolyte'], terrain: 'meadow',
    canopy: ['copperTree', 'tree', 'rock'], undergrowth: ['shrub', 'heather', 'fungi'],
    camp: [['hive', -219, -163], ['hay', 188, -148], ['cart', 193, 114], ['trough', -169, 132]],
    campShape: [441, 334, 0.26], campOutskirts: ['hive', 'hay', 'copperTree'],
    worked: ['ochrebrick', 'barley', 'orchard'], props: ['hive', 'hay', 'copperTree', 'trough', 'cart', 'shelter'],
  },
  glass: {
    name: 'Glasswater', theme: 'bog', color: '#7d9b92', chart: [53700, 10400],
    bounds: [19500, -22900, 79872, 24576], ground: ['wash', 'saltgrass', 'wetmoss', 'shellbank'], road: 'glassbrick',
    pools: ['lurker', 'toad', 'wrackwisp', 'saltcrab', 'witchling'], terrain: 'pools',
    canopy: ['wreck', 'column', 'kiln', 'cairn'], undergrowth: ['reed', 'saltbush', 'fungi'],
    camp: [['kiln', -209, -174], ['column', 175, -157], ['rack', 207, 104], ['saltbush', -141, 113]],
    campShape: [343, 450, -0.24], campOutskirts: ['kiln', 'column', 'wreck'],
    worked: ['glassbrick', 'driftplank', 'wash'], props: ['kiln', 'column', 'winch', 'wreck', 'reed', 'lantern'],
  },
};

export function frontierRegion(x, y) {
  const west = -24450 + 1250 * Math.sin(y / 6900) + 530 * Math.sin(y / 2370);
  const east = 24450 + 1280 * Math.sin(y / 7420) + 540 * Math.cos(y / 2530);
  const north = -24600 + 640 * Math.sin(x / 4900);
  if (x >= west && x <= east && y >= north) return null;
  const shoulder = -43500 + 3100 * Math.sin(x / 11500);
  if (x < west) return y < shoulder ? 'slate' : y < -15800 + 2200 * Math.sin(x / 8500) ? 'copper' : 'cask';
  if (x > east) return y < shoulder ? 'whitewater' : y < -15800 + 2400 * Math.sin(x / 9200) ? 'saffron' : 'glass';
  return y < -76200 + 4250 * Math.sin(x / 8500) ? 'pinewatch' : 'pasture';
}

const settlements = [
  ['cask', [
    ['Cask Ferry', -31600, 15500], ['Saltbarrow', -45200, 12800], ['West Net House', -58000, 17700], ['Cooper’s End', -70400, 13600],
    ['Picklewick', -68800, 1200], ['Bramble Cask', -47700, -10100],
  ]],
  ['copper', [
    ['Copper Gate', -30900, -21400], ['Honeyhook', -44800, -24300], ['Ember Grove', -60600, -28400], ['Redleaf Post', -73000, -37000],
    ['Beech Crossing', -54900, -39600],
  ]],
  ['slate', [
    ['Slate Gate', -35000, -49300], ['Winch Hollow', -52000, -54700], ['Blue Quarry', -66700, -68000], ['Rook’s Cairn', -43200, -87800],
    ['Heather Cut', -71000, -97900], ['Last Milepost', -58800, -114000], ['Stone Toll', -30000, -66800],
  ]],
  ['pasture', [
    ['South Drovers’ Rest', -12700, -30300], ['Barley Cross', -3400, -40700], ['Old Market', 14200, -34800],
    ['Weather Gate', -13000, -58600], ['Wool Bridge', 10800, -60800], ['Upper Fold', -6500, -70800],
  ]],
  ['pinewatch', [
    ['Pinewatch Gate', -14600, -83300], ['Pitch House', -3710, -93300], ['Cairn of Bells', 15100, -90600],
    ['Northern Rest', 2370, -119000], ['Timber Lookout', -16100, -107000], ['Needle Post', 17100, -111000],
  ]],
  ['whitewater', [
    ['Whitewater Gate', 32400, -53600], ['Mill Pool', 46200, -60700], ['North Ferry', 63700, -55000], ['Rushbank', 70000, -77900],
    ['Bluewater Station', 52300, -93100], ['Pool of Echoes', 32200, -96600], ['Clearwash', 63200, -114100],
  ]],
  ['saffron', [
    ['East Market', 30500, -22500], ['Honeywell', 42500, -24000], ['Saffron Cross', 55500, -21400],
    ['Golden Press', 69800, -27300], ['Upper Orchard', 56200, -37400], ['Harrow Pass', 71600, -39200],
  ]],
  ['glass', [
    ['Glass Landing', 31200, 15500], ['Shard Quay', 47100, 15200], ['Netglass', 61000, 14100], ['West of the Lens', 73600, 8400],
    ['Mirrorbed', 56200, -8100], ['Long Jetty', 35600, -6300],
  ]],
];

const camp = ([name, x, y], region) =>
  ({ id: name.normalize('NFKD').toLowerCase().replace(/’/g, '').replace(/[^a-z]+/g, '-'), name, x, y, region });
const originalCamps = settlements.flatMap(([region, camps]) => camps.map((point) => camp(point, region)));
const newCamps = Object.entries(QUEST_FRONTIER_EXPANSION).flatMap(([subarea, { camps }]) => camps.map((point) =>
  ({ ...camp(point, frontierRegion(point[1], point[2])), subarea })));
export const QUEST_FRONTIER_CAMPS = [...originalCamps, ...newCamps];

const campPoints = new Map(QUEST_FRONTIER_CAMPS.map(({name, x, y}) => [name, [x, y]]));
const trail = (region, ...points) => [QUEST_FRONTIER[region].road, 154, points.map((p) => typeof p === 'string' ? campPoints.get(p) : p)];
const linked = [...originalCamps];
const campSpurs = newCamps.map((stop) => {
  const distance = (other) => (stop.x - other.x) ** 2 + (stop.y - other.y) ** 2;
  const nearest = linked.filter(({ region }) => region === stop.region)
    .reduce((a, b) => distance(b) < distance(a) ? b : a);
  linked.push(stop);
  return trail(stop.region, nearest.name, stop.name);
});

export const QUEST_FRONTIER_ROADS = [
  trail('cask', [-22400, 15420], 'Cask Ferry', 'Saltbarrow', 'West Net House', 'Cooper’s End', 'Picklewick', 'Bramble Cask', 'Honeyhook'),
  trail('cask', [-20360, 1340], [-28800, -3100], [-41000, -7300], 'Bramble Cask'),
  trail('copper', [-17040, -10440], 'Copper Gate', 'Honeyhook', 'Ember Grove', 'Redleaf Post', 'Winch Hollow'),
  trail('copper', 'Honeyhook', 'Beech Crossing', 'Winch Hollow'),
  trail('slate', [-19540, -22240], 'Slate Gate', 'Winch Hollow', 'Blue Quarry', 'Heather Cut', 'Last Milepost', 'Rook’s Cairn', 'Stone Toll', 'Slate Gate'),
  trail('slate', 'Stone Toll', 'Upper Fold', 'Pinewatch Gate'),
  trail('pasture', [-19540, -22240], 'South Drovers’ Rest', 'Barley Cross', 'Old Market', [20600, -22060]),
  trail('pasture', [1120, -18360], 'Barley Cross', 'Weather Gate', 'Upper Fold', 'Wool Bridge', 'Old Market'),
  trail('pinewatch', 'Upper Fold', 'Pinewatch Gate', 'Timber Lookout', 'Northern Rest', 'Needle Post', 'Cairn of Bells', 'Pitch House', 'Pinewatch Gate'),
  trail('pinewatch', 'Wool Bridge', 'Cairn of Bells', 'Pool of Echoes'),
  trail('whitewater', 'Wool Bridge', 'Whitewater Gate', 'Mill Pool', 'North Ferry', 'Rushbank', 'Bluewater Station', 'Pool of Echoes', 'Whitewater Gate'),
  trail('whitewater', 'Bluewater Station', 'Clearwash', 'Rushbank'),
  trail('saffron', [20400, -11300], 'East Market', 'Honeywell', 'Saffron Cross', 'Golden Press', 'Harrow Pass', 'Upper Orchard', 'Mill Pool'),
  trail('saffron', 'Old Market', 'East Market', 'Upper Orchard'),
  trail('glass', [22288, 15120], 'Glass Landing', 'Shard Quay', 'Netglass', 'West of the Lens', 'Mirrorbed', 'Long Jetty', [20140, 6820]),
  trail('glass', 'Long Jetty', 'East Market'),
  ...campSpurs,
];

// Roadside workshops and abandoned work yards. Each region has a distinct
// set of materials and a prop recipe, including scattered sites off the highway.
const QUEST_FRONTIER_YARDS = QUEST_FRONTIER_ROADS.flatMap(([,, route], routeIndex) =>
  route.slice(1).flatMap((end, i) => {
    const start = route[i], dx = end[0] - start[0], dy = end[1] - start[1], d = Math.hypot(dx, dy) || 1;
    const count = Math.floor(d / 3100);
    return Array.from({ length: count }, (_, j) => {
      const t = (j + 0.59) / (count + 0.21), side = (i + j + routeIndex) % 2 ? 1 : -1;
      const x = Math.round(start[0] + dx * t - dy / d * 660 * side);
      const y = Math.round(start[1] + dy * t + dx / d * 660 * side);
      const region = frontierRegion(x, y);
      return { x, y, region, variant: (i * 3 + j + routeIndex) % 10 };
    }).filter(({ region }) => region);
  }));

const YARDS_BY_TILE = new Map();
for (const yard of QUEST_FRONTIER_YARDS) {
  for (let y = Math.floor((yard.y - 600) / QUEST_TILE); y <= Math.floor((yard.y + 600) / QUEST_TILE); y++) {
    for (let x = Math.floor((yard.x - 600) / QUEST_TILE); x <= Math.floor((yard.x + 600) / QUEST_TILE); x++) {
      const key = `${x},${y}`;
      if (!YARDS_BY_TILE.has(key)) YARDS_BY_TILE.set(key, []);
      YARDS_BY_TILE.get(key).push(yard);
    }
  }
}
export const frontierYards = (tx, ty) => YARDS_BY_TILE.get(`${tx},${ty}`) || [];

export const QUEST_CHART_VIEWS = [
  { id: 'world', name: 'Whole world', bounds: QUEST_BOUNDS },
  { id: 'core', name: 'Tidelands', bounds: { left: -QUEST_CORE_EDGE, right: QUEST_CORE_EDGE, top: -QUEST_CORE_EDGE, bottom: QUEST_CORE_EDGE } },
  ...Object.entries(QUEST_FRONTIER).map(([id, { name, bounds: [left, top, right, bottom] }]) =>
    ({ id, name, bounds: { left, top, right, bottom } })),
];

// Three local landscapes per province, ordered west to east or north to south.
const SUBAREAS = {
  cask: ['x', -56700, -42400, [
    ['coopers-banks', 'Cooper’s Banks', '#a79068', -65000, 6700, ['dunes', 'saltgrass', 'shellbank', 'tidemud'], 'wreck'],
    ['brinesmoke-flats', 'Brinesmoke Flats', '#b79969', -50000, 5900, ['tidemud', 'oyster', 'shellbank', 'saltgrass'], 'kiln'],
    ['oyster-strand', 'Oyster Strand', '#c8ad88', -32700, 11100, ['shellbank', 'dunes', 'saltgrass', 'tidemud'], 'saltbush'],
  ]],
  copper: ['x', -58000, -43200, [
    ['ember-canopy', 'Ember Canopy', '#a77350', -67100, -30700, ['copperleaf', 'rootmat', 'fern', 'loam'], 'copperTree'],
    ['honeyhook-groves', 'Honeyhook Groves', '#9c8957', -50800, -29200, ['loam', 'copperleaf', 'orchard', 'fern'], 'hive'],
    ['copper-verge', 'Copper Verge', '#86785c', -31600, -27700, ['fern', 'rootmat', 'loam', 'copperleaf'], 'fungi'],
  ]],
  slate: ['y', -101000, -73800, [
    ['cairnfields', 'Cairnfields', '#9b9a81', -56300, -111500, ['lichen', 'shale', 'slate', 'heath'], 'cairn'],
    ['broken-ridges', 'Broken Ridges', '#818d92', -51500, -86400, ['shale', 'slate', 'rubble', 'lichen'], 'rock'],
    ['quarry-road', 'Quarry Road', '#aa9e8e', -47700, -57000, ['rubble', 'shale', 'slate', 'lichen'], 'column'],
  ]],
  pasture: ['y', -62200, -42600, [
    ['north-folds', 'North Folds', '#849164', -7200, -71300, ['roughgrass', 'clover', 'loam', 'heath'], 'cairn'],
    ['weather-heath', 'Weather Heath', '#a18c77', 5300, -53500, ['heath', 'roughgrass', 'loam', 'clover'], 'heather'],
    ['barley-vale', 'Barley Vale', '#b3aa71', 6000, -34500, ['clover', 'loam', 'roughgrass', 'ochre'], 'shrub'],
  ]],
  pinewatch: ['y', -108000, -92300, [
    ['frostline', 'Frostline', '#9aada0', -1500, -118000, ['frostsoil', 'lichen', 'needles', 'heath'], 'cairn'],
    ['pitchwoods', 'Pitchwoods', '#557d70', 2300, -100600, ['needles', 'wetmoss', 'lichen', 'heath'], 'pine'],
    ['gate-pines', 'Gate Pines', '#7d8c70', -11000, -84000, ['heath', 'needles', 'roughgrass', 'lichen'], 'pine'],
  ]],
  whitewater: ['y', -101300, -68600, [
    ['clearwash-basin', 'Clearwash Basin', '#8fa7a6', 57800, -112600, ['frostsoil', 'rivergravel', 'wetmoss', 'wash'], 'pine'],
    ['coldwater-narrows', 'Coldwater Narrows', '#719395', 55200, -85000, ['rivergravel', 'wash', 'frostsoil', 'lichen'], 'cairn'],
    ['ferry-reaches', 'Ferry Reaches', '#91a994', 50100, -57800, ['wash', 'wetmoss', 'rivergravel', 'saltgrass'], 'reed'],
  ]],
  saffron: ['x', 43300, 62200, [
    ['eastmarket-downs', 'Eastmarket Downs', '#a69668', 32800, -29200, ['loam', 'clover', 'roughgrass', 'ochre'], 'rock'],
    ['golden-orchards', 'Golden Orchards', '#c5aa68', 53300, -31600, ['orchard', 'loam', 'ochre', 'clover'], 'copperTree'],
    ['harrowfields', 'Harrowfields', '#a68d5b', 70300, -29400, ['ochre', 'roughgrass', 'loam', 'clover'], 'heather'],
  ]],
  glass: ['x', 43500, 62000, [
    ['lantern-quays', 'Lantern Quays', '#879b87', 34300, 7100, ['saltgrass', 'wash', 'shellbank', 'tidemud'], 'wreck'],
    ['mirror-fen', 'Mirror Fen', '#6c9992', 53200, -5000, ['wetmoss', 'wash', 'peat', 'rivergravel'], 'reed'],
    ['shardbanks', 'Shardbanks', '#9aaa9d', 70400, 10400, ['shellbank', 'saltgrass', 'wash', 'wetmoss'], 'saltbush'],
  ]],
};

export const QUEST_SUBAREAS = Object.fromEntries(Object.entries(SUBAREAS).map(([province, [axis, low, high, items]]) => [
  province, { axis, low, high, areas: items.map(([id, name, color, x, y, ground, prop]) => ({ id, name, color, x, y, ground, prop })) },
]));

export function questSubarea(province, x, y) {
  const split = QUEST_SUBAREAS[province];
  if (!split) return null;
  const coordinate = split.axis === 'x' ? x + 1100 * Math.sin(y / 6300) : y + 1050 * Math.sin(x / 7200);
  return split.areas[coordinate < split.low ? 0 : coordinate < split.high ? 1 : 2];
}
