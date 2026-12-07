import { QUEST_FRONTIER_ROADS, QUEST_FRONTIER_CAMPS, QUEST_FRONTIER, QUEST_TILE, questSubarea } from './quest-frontier.js';
import { QUEST_FRONTIER_LAIRS, QUEST_SCALE, QUEST_STRONGHOLDS } from './quest-sites.js';

// Highway waypoints in the original half-size coordinates.
const ROUTES = [
  ['sand', 105, [[-11200, 7710], [-8640, 7570], [-6800, 8210], [-4650, 9070], [-2380, 8700], [560, 7750], [1490, 8620], [3650, 8030], [6820, 7880], [9340, 8240], [11150, 7560]]],
  ['dirt', 98, [[-8640, 7570], [-7750, 6170], [-7850, 4660], [-9480, 2710], [-10180, 670], [-7900, 200], [-6490, -910], [-5510, -1880], [-4580, -3600], [-3730, -6860]]],
  ['dirt', 116, [[560, 7750], [190, 6050], [-610, 3530], [-1830, 2610], [-3170, 1780], [-3160, 430], [-3800, -680], [-5510, -1880]]],
  ['leaves', 93, [[-6490, -910], [-3470, -1880], [-1820, -770], [880, -760], [2780, -1380], [4180, -2310], [7320, -1560]]],
  ['silt', 119, [[6820, 7880], [7260, 6330], [8770, 5540], [10070, 3410], [8080, 1250], [6130, 590], [5170, 4390], [4060, 5710], [560, 7750]]],
  ['planks', 90, [[8080, 1250], [8520, 250], [8260, -390], [7320, -1560]]],
  ['scree', 122, [[-5510, -1880], [-6860, -3420], [-8520, -5220], [-6960, -7170], [-8350, -9380], [-9770, -11120]]],
  ['slabs', 110, [[-3730, -6860], [-2350, -8600], [560, -9180], [2410, -8270], [5180, -7780], [8520, -9320]]],
  ['cobble', 124, [[880, -760], [820, -2680], [2750, -4670], [4120, -6270], [5180, -7780], [7010, -7380], [9400, -7640], [10180, -5650], [7320, -1560]]],
  ['brick', 155, [[5180, -7780], [6430, -8830], [8520, -9320], [10310, -11030]]],
];

function road(material, width, points) {
  // Trace the same curved centerline for art and scenery placement.
  const line = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
    const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 95);
    for (let j = 1; j <= steps; j++) {
      const t = j / steps, t2 = t * t, t3 = t2 * t;
      line.push(b.map((v, k) => 0.5 * ((2 * v) + (-a[k] + c[k]) * t +
        (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t2 + (-a[k] + 3 * v - 3 * c[k] + d[k]) * t3)));
    }
  }
  return { material, width, line };
}

export function questRoadNetwork(piers, shore) {
  const grow = ([x, y]) => [x * QUEST_SCALE, y * QUEST_SCALE];
  const pierCamps = [[-4650, 9070], [560, 7750], [6820, 7880]].map(grow).concat([[-58000, 17700], [61000, 14100]]);
  const landings = piers.map((x, i) => ['dirt', 111, [pierCamps[i], [x + 54, shore(x) - 570], [x, shore(x) - 175]]]);
  const highways = ROUTES.map(([material, width, points]) => [material, width, points.map(grow)]);
  const spurs = QUEST_STRONGHOLDS.map(({ spur, material }) => [material ?? 'cobble', 104, spur]);
  const bossRoads = QUEST_FRONTIER_LAIRS.map((site) => {
    const camps = QUEST_FRONTIER_CAMPS.filter((camp) =>
      camp.region === site.region && questSubarea(camp.region, camp.x, camp.y)?.id === site.subarea);
    const nearest = camps.reduce((a, b) => Math.hypot(site.x - a.x, site.y - a.y) < Math.hypot(site.x - b.x, site.y - b.y) ? a : b);
    return [QUEST_FRONTIER[site.region].road, 124, [[nearest.x, nearest.y], [site.x, site.y]]];
  });
  return [...highways, ...landings, ...spurs, ...QUEST_FRONTIER_ROADS, ...bossRoads]
    .map(([material, width, points]) => road(material, width, points));
}

// Index just the sections a chunk can see. Their order and global points stay
// the same across chunk edges, including where two roads meet.
export function indexQuestRoads(network) {
  const index = new Map();
  const margin = 260;
  for (const { material, width, line } of network) {
    const runs = new Map();
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      const left = Math.floor((Math.min(a[0], b[0]) - margin) / QUEST_TILE);
      const right = Math.floor((Math.max(a[0], b[0]) + margin) / QUEST_TILE);
      const top = Math.floor((Math.min(a[1], b[1]) - margin) / QUEST_TILE);
      const bottom = Math.floor((Math.max(a[1], b[1]) + margin) / QUEST_TILE);
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
        const key = `${x},${y}`;
        let run = runs.get(key);
        if (!run || run.last !== i - 1) {
          run = { material, width, line: [a], last: i };
          if (!index.has(key)) index.set(key, []);
          index.get(key).push(run);
          runs.set(key, run);
        }
        run.line.push(b);
        run.last = i;
      }
    }
  }
  return index;
}

export function onQuestRoad(roads, x, y, extra = 0) {
  for (const { line, width } of roads) {
    const radius = width * 0.5 + extra;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i];
      if (x < Math.min(ax, bx) - radius || x > Math.max(ax, bx) + radius ||
          y < Math.min(ay, by) - radius || y > Math.max(ay, by) + radius) continue;
      const dx = bx - ax, dy = by - ay;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if ((x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2 < radius ** 2) return true;
    }
  }
  return false;
}
