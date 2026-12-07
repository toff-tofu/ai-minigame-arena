import { QUEST_SCALE, QUEST_STRONGHOLDS } from './quest-sites.js';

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
  const pierCamps = [[-4650, 9070], [560, 7750], [6820, 7880]].map(grow);
  const landings = piers.map((x, i) => ['dirt', 111, [pierCamps[i], [x + 54, shore(x) - 570], [x, shore(x) - 175]]]);
  const highways = ROUTES.map(([material, width, points]) => [material, width, points.map(grow)]);
  const spurs = QUEST_STRONGHOLDS.map(({ spur }) => ['cobble', 104, spur]);
  return [...highways, ...landings, ...spurs].map(([material, width, points]) => road(material, width, points));
}

// Keep only continuous road sections visible in this chunk, with space for tapered edges.
export function questTileRoads(network, x, y, size) {
  const roads = [];
  const margin = 260;
  for (const { material, width, line } of network) {
    let run = [];
    const flush = () => { if (run.length > 1) roads.push({ material, width, line: run }); run = []; };
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      if (Math.max(a[0], b[0]) < x - margin || Math.min(a[0], b[0]) > x + size + margin ||
          Math.max(a[1], b[1]) < y - margin || Math.min(a[1], b[1]) > y + size + margin) {
        flush();
        continue;
      }
      if (!run.length) run.push(a);
      run.push(b);
    }
    flush();
  }
  return roads;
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
