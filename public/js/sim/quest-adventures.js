import { QUEST_STRONGHOLDS } from './quest-sites.js';

const point = (x, y) => ({ x, y });
const route = (...coordinates) => coordinates.map(([x, y]) => point(x, y));

export const BARGE = {
  name: 'Lantern Barge',
  dock: point(18100, -2850),
  landing: point(20700, -3020),
  radius: 265,
  routes: [
    { name: 'Flooded cut', speed: 150, waves: [4, 5, 5], choice: point(18320, -3080), path: route(
      [18100, -2850], [18530, -3300], [18800, -3820], [19070, -3410], [19930, -3350], [20700, -3020],
    ) },
    { name: 'Raised towpath', speed: 135, waves: [3, 3, 3], choice: point(18285, -2625), path: route(
      [18100, -2850], [18460, -2310], [18900, -1930], [19700, -1820], [20490, -2240], [20700, -3020],
    ) },
  ],
};

export const SLUICE = {
  name: 'Abbey Sluice',
  lanterns: route([21180, -2850], [21650, -3200], [21830, -3730], [22240, -4030]),
  wheel: point(22240, -4030),
  entrances: route([20500, -3300], [20500, -5920]),
};

const webbed = QUEST_STRONGHOLDS.find(({ id }) => id === 'webbed-hall');

export const WEBBED_HALL = {
  ...webbed,
  scouts: point(webbed.x + 1470, webbed.y + 390),
  postern: route([webbed.x + 1300, webbed.y + 390], [webbed.x + 935, webbed.y + 300]),
  winch: point(webbed.x - 1020, webbed.y + 555),
  nests: route([webbed.x - 960, webbed.y - 655], [webbed.x + 965, webbed.y - 625]),
};

export const QUEST_CLEARINGS = [
  { id: 'alderbreak', name: 'Alderbreak', x: -13900, y: 8400, radius: 505, pack: 13,
    bosses: [['bramblehorn', 'Bramblehart'], ['matriarch', 'Silkback']] },
  { id: 'red-cap-glade', name: 'Redcap Glade', x: -8100, y: 3100, radius: 545, pack: 15,
    bosses: [['sporemother', 'The Redcap'], ['bramblehorn', 'Briarhoof']] },
  { id: 'split-oak', name: 'Split Oak Clearing', x: -17600, y: 2800, radius: 540, pack: 16,
    bosses: [['matriarch', 'The Oak Widow'], ['sporemother', 'The Rotcap']] },
  { id: 'hollow-thicket', name: 'Hollow Thicket', x: -2900, y: 8500, radius: 575, pack: 17,
    bosses: [['bramblehorn', 'Thicket Stag'], ['matriarch', 'Webmaw']] },
];

export const OPEN_PASSAGES = ['barge', 'sluice'];
export const questPassages = (ids) => new Set(Array.isArray(ids) ? ids.filter((id) => OPEN_PASSAGES.includes(id)) : []);

export const questDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const segmentDistance = (x, y, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (a.x + dx * f), y - (a.y + dy * f));
};

const marshMarks = [...SLUICE.lanterns, ...SLUICE.entrances];
const holdMarks = [WEBBED_HALL.scouts, ...WEBBED_HALL.postern, WEBBED_HALL.winch];

export function questAdventureTerrain(x, y, size) {
  const near = (p, range) => p.x + range >= x && p.x - range <= x + size
    && p.y + range >= y && p.y - range <= y + size;
  const clearings = QUEST_CLEARINGS.filter((site) => near(site, site.radius + 320));
  const paths = BARGE.routes.map(({ path }) => path.slice(1).map((p, i) => [path[i], p])).flat()
    .filter(([a, b]) => Math.max(a.x, b.x) + 255 >= x && Math.min(a.x, b.x) - 255 <= x + size
      && Math.max(a.y, b.y) + 255 >= y && Math.min(a.y, b.y) - 255 <= y + size);
  const marks = [...marshMarks, ...holdMarks].filter((p) => near(p, 260));
  const interior = (px, py, pad = 0) => clearings.some((p) => Math.hypot(px - p.x, py - p.y) < p.radius + pad);
  const reserved = (px, py, pad = 0) => interior(px, py, pad)
    || paths.some(([a, b]) => segmentDistance(px, py, a, b) < 145 + pad)
    || marks.some((p) => Math.hypot(px - p.x, py - p.y) < 115 + pad);
  const trees = clearings.map((site, index) => ({
    ...site, reach: site.radius + 220,
    props: Array.from({ length: 31 }, (_, i) => {
      const a = i * 2.399963, r = site.radius + 25 + (i * 47 % 185);
      return [i % 6 === 0 ? 'log' : i % 5 === 0 ? 'pine' : 'tree',
        Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), (i * 3 + index) % 10];
    }).filter(([, dx, dy]) => Math.abs(dy) > 92 || Math.abs(dx) < site.radius * 0.8),
  }));
  return { clearings, interior, reserved, trees };
}
