// One continuous coast. Clients and the server use the same tile geometry.
import { makeRng } from './rng.js';
import { buildQuestScenery } from './quest-scenery.js';
import { indexQuestRoads, onQuestRoad, questRoadNetwork } from './quest-roads.js';
import { QUEST_BOUNDS, QUEST_CORE_EDGE, QUEST_FRONTIER, QUEST_FRONTIER_CAMPS, QUEST_SUBAREAS, QUEST_TILE, frontierRegion, questSubarea } from './quest-frontier.js';
import { FRONTIER_STONE_PROPS, HOLD_GUARDS, HOLD_HALF_H, HOLD_HALF_W, QUEST_FRONTIER_LAIRS, QUEST_SCALE, QUEST_STRONGHOLDS, QUEST_TIDESTONES, STONE_PROPS, insideStronghold, strongholdHeart, strongholdProps, strongholdWalls } from './quest-sites.js';
import { questLocalEnemies } from './quest-encounters.js';
import { QUEST_FRONTIER_VISITORS, QUEST_WILDLIFE } from './quest-wildlife.js';
import { questAdventureTerrain } from './quest-adventures.js';

export const QUEST_SEED = 0x73a11de;
export { QUEST_BOUNDS, QUEST_CORE_EDGE, QUEST_TILE } from './quest-frontier.js';
export const QUEST_HALF = Math.max(-QUEST_BOUNDS.left, QUEST_BOUNDS.right, -QUEST_BOUNDS.top, QUEST_BOUNDS.bottom);
const TILE_CACHE_LIMIT = 1536;
export const QUEST_SQUAD_LIMIT = 5;
export const QUEST_SPEED = 212;
export const QUEST_RADIUS = 87;
export const QUEST_VIEW_RANGE = 1700;
export const QUEST_CAMP_RADIUS = 400;

const S = QUEST_SCALE;
const grow = (site) => ({ ...site, x: site.x * S, y: site.y * S });

export const QUEST_REGIONS = {
  shore: { name: 'Lantern Coast', theme: 'bog', color: '#a28861', pools: ['saltcrab', 'saltcrab', 'leech', 'wrackwisp'], chart: [-3200, 8210] },
  marsh: { name: 'Reedwater Marsh', theme: 'bog', color: '#537c66', pools: ['toad', 'lurker', 'mireeye', 'leech', 'witchling'], chart: [7330, 2920] },
  woods: { name: 'Alderwood', theme: 'grove', color: '#617454', pools: ['sporeling', 'thornhog', 'gloommoth', 'creeper', 'beetle'], chart: [-4750, 1300] },
  chalk: { name: 'Chalk Heights', theme: 'crypt', color: '#b1a18a', pools: ['skitter', 'warden', 'archer', 'shade', 'rattlesack'], chart: [-6810, -7240] },
  ruins: { name: 'Beacon Ruins', theme: 'grove', color: '#81876d', pools: ['acolyte', 'beetle', 'creeper', 'gloommoth', 'sporeling'], chart: [6940, -7310] },
};
for (const region of Object.values(QUEST_REGIONS)) region.chart = region.chart.map((v) => v * S);
Object.assign(QUEST_REGIONS, QUEST_FRONTIER);

export const QUEST_LANDMARKS = [
  { name: 'The Black Buoy', type: 'ballastguard', region: 'shore', x: 1490, y: 8620 },
  { name: 'Storm Bell', type: 'heronwitch', region: 'marsh', x: 8770, y: 5540 },
  { name: 'Root Chapel', type: 'sporemother', region: 'woods', x: -3160, y: 430 },
  { name: 'The Old Quarry', type: 'gravekeeper', region: 'chalk', x: -8350, y: -9380 },
  { name: 'The Far Beacon', type: 'bramblehorn', region: 'ruins', x: 8520, y: -9320 },
].map(grow).concat(QUEST_FRONTIER_LAIRS);

export const QUEST_CAMPS = [
  { id: 'saltwind-rest', name: 'Saltwind Rest', x: -8640, y: 7570 },
  { id: 'driftwood-pier', name: 'Driftwood Pier', x: -4650, y: 9070 },
  { id: 'lantern-landing', name: 'Lantern Landing', x: 560, y: 7750 },
  { id: 'gullwatch', name: 'Gullwatch', x: 6820, y: 7880 },
  { id: 'reedcross', name: 'Reedcross', x: 5170, y: 4390 },
  { id: 'herons-rest', name: 'Heron’s Rest', x: 10070, y: 3410 },
  { id: 'alder-gate', name: 'Alder Gate', x: -7850, y: 4660 },
  { id: 'rootmere', name: 'Rootmere', x: -1830, y: 2610 },
  { id: 'mossbank', name: 'Mossbank', x: -10180, y: 670 },
  { id: 'old-timber-post', name: 'Old Timber Post', x: -5510, y: -1880 },
  { id: 'wayfarers-rest', name: 'Wayfarer’s Rest', x: 880, y: -760 },
  { id: 'fenwatch', name: 'Fenwatch', x: 7320, y: -1560 },
  { id: 'quarry-approach', name: 'Quarry Approach', x: -8520, y: -5220 },
  { id: 'chalkwatch', name: 'Chalkwatch', x: -3730, y: -6860 },
  { id: 'beacon-road', name: 'Beacon Road', x: 2750, y: -4670 },
  { id: 'lantern-bastion', name: 'Lantern Bastion', x: 10180, y: -5650 },
  { id: 'tidewatch', name: 'Tidewatch', x: 9340, y: 8240 },
  { id: 'fernway', name: 'Fernway', x: 190, y: 6050 },
  { id: 'hollow-oak', name: 'Hollow Oak', x: -9480, y: 2710 },
  { id: 'marsh-lantern', name: 'Marsh Lantern', x: 7260, y: 6330 },
  { id: 'stagfall', name: 'Stagfall', x: -4580, y: -3600 },
  { id: 'kings-cairn', name: 'King’s Cairn', x: 560, y: -9180 },
  { id: 'cinder-steps', name: 'Cinder Steps', x: 4120, y: -6270 },
  { id: 'plank-end', name: 'Plank End', x: 8520, y: 250 },
  { id: 'thornwick', name: 'Thornwick', x: 2780, y: -1380 },
].map(grow).concat(QUEST_FRONTIER_CAMPS);

const CAMP_BY_ID = new Map(QUEST_CAMPS.map((camp) => [camp.id, camp]));
export const QUEST_START_CAMP = CAMP_BY_ID.get('lantern-landing');
export const questCampById = (id) => CAMP_BY_ID.get(id);

export function questCampUnlocks(ids) {
  return new Set([QUEST_START_CAMP.id, ...(Array.isArray(ids) ? ids.filter((id) => CAMP_BY_ID.has(id)) : [])]);
}

export function questSiteSubarea(site) {
  return site.subarea ?? questSubarea(site.region, site.x, site.y)?.id;
}

export const QUEST_AREA_CHARTS = Object.entries(QUEST_SUBAREAS).flatMap(([region, { areas }]) =>
  areas.map(({ id, name }) => {
    const local = (site) => questSiteSubarea(site) === id;
    const camps = QUEST_FRONTIER_CAMPS.filter(local), lairs = QUEST_FRONTIER_LAIRS.filter(local);
    const strongholds = QUEST_STRONGHOLDS.filter(local), stones = QUEST_TIDESTONES.filter(local);
    const points = [...camps, ...lairs, ...strongholds, ...stones];
    const xs = points.map(({ x }) => x), ys = points.map(({ y }) => y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const aspect = 760 / 646, margin = 2400;
    const width = Math.max(x1 - x0, (y1 - y0) * aspect) + margin * 2;
    const height = width / aspect;
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    const bounds = {
      left: Math.max(QUEST_BOUNDS.left, x - width / 2), right: Math.min(QUEST_BOUNDS.right, x + width / 2),
      top: Math.max(QUEST_BOUNDS.top, y - height / 2), bottom: Math.min(QUEST_BOUNDS.bottom, y + height / 2),
    };
    return { id, name, region, subarea: id, bounds, camps, lairs, strongholds, stones };
  }));

const HIT_CELL = 128;
const HIT_SIDE = QUEST_TILE / HIT_CELL;
const HIT_PADDING = 58;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const questTileKey = (tx, ty) => `${tx},${ty}`;
export const questTileAt = (v) => Math.floor(v / QUEST_TILE);
const insideTile = (p, tx, ty) => questTileAt(p.x) === tx && questTileAt(p.y) === ty;
const within = (x, y, p, r) => (x - p.x) ** 2 + (y - p.y) ** 2 < r ** 2;

const campTiles = new Map();
for (const camp of QUEST_CAMPS) {
  const { left, right, top, bottom } = questTileBounds(camp.x, camp.y, QUEST_CAMP_RADIUS);
  for (let ty = top; ty <= bottom; ty++) for (let tx = left; tx <= right; tx++) {
    const key = questTileKey(tx, ty);
    if (!campTiles.has(key)) campTiles.set(key, []);
    campTiles.get(key).push(camp);
  }
}
export const questCampAt = (x, y) => campTiles.get(questTileKey(questTileAt(x), questTileAt(y)))?.find((p) => within(x, y, p, QUEST_CAMP_RADIUS));
export const questCamp = (x, y) => !!questCampAt(x, y);

export function questPoolScale(pool, dx, dy) {
  const twist = Math.sin(pool.x * 0.011 + pool.y * 0.017);
  const lobe = dx * (4 * dx * dx - 3);
  const bend = dy * (1 - 12 * dx * dx + 16 * dx ** 4);
  return 0.931 + 0.035 * lobe + 0.034 * bend * twist;
}

function ellipseDistance(body, x, y, pad) {
  return ((x - body.x) / (body.w / 2 + pad)) ** 2 + ((y - body.y) / (body.h / 2 + pad)) ** 2;
}

function poolContains(pool, x, y, pad) {
  const squared = ellipseDistance(pool, x, y, pad);
  if (squared >= 1) return false;
  if (squared <= 0.74) return true;
  const d = Math.sqrt(squared);
  return d < questPoolScale(pool, (x - pool.x) / (pool.w / 2 + pad) / d, (y - pool.y) / (pool.h / 2 + pad) / d);
}

// The lowest possible coast elevation across both shoreline curves.
const INLAND_EDGE = Math.min(S * (10150 - 670 - 350), 20250 - 1530 - 840);

export function questShore(x) {
  const coast = S * (10150 + 670 * Math.sin(x / S / 1980) + 350 * Math.cos(x / S / 740));
  const outside = Math.abs(x) - QUEST_CORE_EDGE;
  if (outside <= 0) return coast;
  const blend = Math.min(1, outside / 7400);
  const frontier = 20250 + 1530 * Math.sin(x / 5700) + 840 * Math.sin(x / 2130);
  return coast + (frontier - coast) * blend * blend * (3 - 2 * blend);
}

export function questRegion(x, y) {
  const frontier = frontierRegion(x, y);
  if (frontier) return frontier;
  x /= S;
  y /= S;
  if (y > 6490 + 540 * Math.sin(x / 1700)) return 'shore';
  if (y < -4350 + 830 * Math.sin(x / 1630)) return x < 1100 + 690 * Math.sin(y / 1360) ? 'chalk' : 'ruins';
  if (x > 3200 + 680 * Math.cos(y / 1400)) return 'marsh';
  return 'woods';
}

const wildPools = Object.fromEntries(Object.entries(QUEST_WILDLIFE).map(([area, wildlife]) => {
  const local = questLocalEnemies({ id: area }) ?? QUEST_REGIONS[area].pools;
  const visitor = QUEST_FRONTIER_VISITORS[area];
  return [area, [...local, ...wildlife.map(({ id }) => id), ...(visitor ? [visitor] : [])]];
}));

export function questEnemiesAt(x, y, region = questRegion(x, y)) {
  return wildPools[questSubarea(region, x, y)?.id ?? region] ?? QUEST_REGIONS[region].pools;
}

export function questTileBounds(x, y, radius) {
  return {
    left: Math.max(questTileAt(QUEST_BOUNDS.left), questTileAt(x - radius)),
    right: Math.min(questTileAt(QUEST_BOUNDS.right) - 1, questTileAt(x + radius)),
    top: Math.max(questTileAt(QUEST_BOUNDS.top), questTileAt(y - radius)),
    bottom: Math.min(questTileAt(QUEST_BOUNDS.bottom) - 1, questTileAt(y + radius)),
  };
}

// Piers sit on tile centres so one chunk can paint the whole jetty.
const PIER_X = [-8704, 1536, 13824, -57856, 60928];
export const QUEST_PIERS = PIER_X;

export function questWater(x, y, pad = 0) {
  if (y + pad <= INLAND_EDGE) return false;
  const coast = questShore(x);
  if (y + pad <= coast) return false;
  return y + pad > coast + 405 || !PIER_X.some((pier) => Math.abs(pier - x) + pad < 99);
}

export const questPier = (x) => PIER_X.includes(x);

export const QUEST_ROAD_NETWORK = questRoadNetwork(PIER_X, questShore);
const ROADS_BY_TILE = indexQuestRoads(QUEST_ROAD_NETWORK);

export class Tidelands {
  constructor(seed = QUEST_SEED) {
    this.seed = seed;
    this.tiles = new Map();
  }

  tile(tx, ty) {
    const key = questTileKey(tx, ty);
    const cached = this.tiles.get(key);
    if (cached) return cached;
    const size = QUEST_TILE, x = tx * size, y = ty * size, centerX = x + size / 2, centerY = y + size / 2;
    const seed = (this.seed ^ Math.imul(tx + 51, 73856093) ^ Math.imul(ty + 57, 19349663)) >>> 0;
    const rng = makeRng(seed);
    const region = questRegion(centerX, centerY);
    const camps = QUEST_CAMPS.filter((p) => insideTile(p, tx, ty));
    const landmarks = QUEST_LANDMARKS.filter((p) => insideTile(p, tx, ty));
    const crowded = landmarks.length > 0 || (rng.chance(0.32) && camps.length === 0);
    const holds = QUEST_STRONGHOLDS.filter((h) => Math.abs(h.x - centerX) < HOLD_HALF_W + size && Math.abs(h.y - centerY) < HOLD_HALF_W + size);
    const stones = QUEST_TIDESTONES.filter((p) => Math.abs(p.x - centerX) < size && Math.abs(p.y - centerY) < size);
    const inHold = (px, py, pad) => holds.some((hold) => insideStronghold(hold, px, py, pad));
    const solids = [];
    const props = [];
    const roads = ROADS_BY_TILE.get(key) || [];
    const points = [];
    const adventure = questAdventureTerrain(x, y, size);
    const dry = (a, b) => !questWater(a, b, 44);
    const nearbyCamps = QUEST_CAMPS.filter((p) => Math.abs(p.x - centerX) < 1350 && Math.abs(p.y - centerY) < 1350);
    const nearbyLairs = QUEST_LANDMARKS.filter((p) => Math.abs(p.x - centerX) < 850 && Math.abs(p.y - centerY) < 850);
    const add = (kind, x1, y1, w, h) => {
      if (!dry(x1, y1) || nearbyCamps.some((p) => within(x1, y1, p, QUEST_CAMP_RADIUS + 190))
        || adventure.reserved(x1, y1, Math.max(w, h) / 2)
        || nearbyLairs.some((p) => within(x1, y1, p, p.subarea ? 315 + Math.max(w, h) / 2 : 195))
        || inHold(x1, y1, 330)
        || stones.some((p) => p.subarea && within(x1, y1, p, 170 + Math.max(w, h) / 2))) return;
      solids.push({ kind, x: x1, y: y1, w, h, round: kind === 'boulder' });
    };

    // Stronghold walls span several chunks. Each chunk keeps only its own slice,
    // which is what lets collision look no further than the neighbouring chunk.
    for (const hold of holds) for (const b of strongholdWalls(hold)) {
      const left = Math.max(x, b.x - b.w / 2), right = Math.min(x + size, b.x + b.w / 2);
      const top = Math.max(y, b.y - b.h / 2), bottom = Math.min(y + size, b.y + b.h / 2);
      if (right - left < 1 || bottom - top < 1) continue;
      solids.push({ kind: hold.region === 'chalk' ? 'cliff' : 'wall', x: (left + right) / 2, y: (top + bottom) / 2,
        w: right - left, h: bottom - top, high: b.high, hold: hold.id, color: hold.color });
    }

    // Tile margins keep neighboring paths connected. Long faces have open
    // ends and central cuts, so players can see and walk around the barrier.
    const terrain = QUEST_FRONTIER[region]?.terrain;
    const feature = (kind, px, py, width, height) => {
      // A winding paved road stays clear even when it enters a rockier biome.
      if (!onQuestRoad(roads, px, py, Math.max(width, height) / 2 + 36)) add(kind, px, py, width, height);
    };
    if ((terrain === 'ridge' || terrain === 'dunes') && rng.chance(0.64)) {
      const ridgeY = y + rng.range(315, 700), span = rng.range(190, 340);
      const kind = terrain === 'ridge' ? 'cliff' : 'boulder';
      feature(kind, x + 235, ridgeY, terrain === 'ridge' ? span : 114, terrain === 'ridge' ? 86 : 84);
      feature(kind, x + 738, ridgeY + rng.range(-50, 135), terrain === 'ridge' ? span * 0.88 : 106, 94);
    } else if (terrain === 'pools' && rng.chance(0.77)) {
      feature('pool', x + rng.range(275, 390), y + rng.range(300, 460), rng.range(240, 440), rng.range(230, 420));
      feature('pool', x + rng.range(680, 770), y + rng.range(610, 735), rng.range(200, 375), rng.range(220, 430));
    } else if (terrain === 'meadow' && rng.chance(0.37)) {
      feature('wall', x + 600, y + 655, rng.range(125, 240), 33);
    } else if (region === 'chalk' && rng.chance(0.78)) {
      const ridgeY = y + rng.range(335, 710);
      const gap = x + rng.range(370, 600);
      add('cliff', (x + 65 + gap - 103) / 2, ridgeY, gap - x - 168, 68);
      add('cliff', (gap + 102 + x + 959) / 2, ridgeY + 37, x + 857 - gap, 70);
    } else if (region === 'ruins' && rng.chance(0.76)) {
      add('wall', x + 525, y + 362, 540, 40);
      add('wall', x + 255, y + 511, 42, 336);
      if (rng.chance(0.5)) add('wall', x + 793, y + 468, 42, 245);
    } else if (region === 'marsh' && rng.chance(0.7)) {
      add('pool', x + 325, y + 465, rng.range(190, 336), rng.range(200, 430));
      add('pool', x + 754, y + 675, rng.range(160, 240), rng.range(135, 265));
    } else if (rng.chance(0.58)) {
      feature('boulder', x + rng.range(190, 805), y + rng.range(190, 805), 99, 89);
    }

    buildQuestScenery({
      x, y, size, rng: makeRng(seed ^ 0x654f4c3b), habitat: questRegion,
      camps: nearbyCamps, landmarks: nearbyLairs, piers: PIER_X, shore: questShore,
      sets: [...holds.map((h) => ({ ...h, props: strongholdProps(h), reach: HOLD_HALF_W + 200 })),
        ...stones.map((p) => ({ ...p, props: p.subarea ? FRONTIER_STONE_PROPS : STONE_PROPS, reach: 140 })), ...adventure.trees],
      onRoad: (px, py, pad) => onQuestRoad(roads, px, py, pad),
      place(prop, hit) {
        const { x: px, y: py, setPiece } = prop;
        const clearance = hit ? Math.max(hit.w, hit.h) * 0.5 : 8;
        if (questWater(px, py, clearance) || blocksQuestTile(solids, px, py, clearance)) return;
        if (hit && adventure.reserved(px, py, clearance)) return;
        if (!setPiece && (nearbyCamps.some((p) => within(px, py, p, QUEST_CAMP_RADIUS + 45))
          || nearbyLairs.some((p) => within(px, py, p, p.subarea ? 300 : 165)) || inHold(px, py, 70)
          || stones.some((p) => within(px, py, p, 150)))) return;
        if (hit && holds.some((hold) => {
          if (!hold.subarea) return false;
          const dx = Math.abs(px - hold.x), dy = Math.abs(py - hold.y);
          return (dx < 92 + clearance && Math.abs(dy - HOLD_HALF_H) < 390) ||
            (dy < 92 + clearance && Math.abs(dx - HOLD_HALF_W) < 390);
        })) return;
        if (hit && (px - hit.w / 2 < x || px + hit.w / 2 > x + size ||
          py - hit.h / 2 < y || py + hit.h / 2 > y + size)) return;
        if (hit && (nearbyCamps.some((p) => within(px, py, p, 77 + clearance))
          || nearbyLairs.some((p) => within(px, py, p, 98 + clearance))
          || holds.some((hold) => hold.subarea && insideStronghold(hold, px, py) &&
            HOLD_GUARDS.some(([dx, dy]) => Math.hypot(px - hold.x - dx, py - hold.y - dy) < 24 + clearance)))) return;
        props.push({ ...prop, hit });
        if (hit) solids.push(hit);
      },
    });
    for (const [i, p] of landmarks.entries()) points.push({ ...p, key: `${key}:boss${i}`, boss: true });
    for (const hold of holds) {
      const heart = strongholdHeart(hold);
      const pool = questLocalEnemies(questSubarea(hold.region, heart.x, heart.y)) ?? QUEST_REGIONS[hold.region].pools;
      if (insideTile(heart, tx, ty)) points.push({ ...heart, key: `hold:${hold.id}`, type: hold.type,
        name: hold.name, region: hold.region, subarea: hold.subarea, boss: true, hold: hold.id });
      for (const [i, [dx, dy]] of HOLD_GUARDS.entries()) {
        const guard = { x: hold.x + dx, y: hold.y + dy };
        if (insideTile(guard, tx, ty)) points.push({ ...guard, key: `hold:${hold.id}:${i}`, type: pool[i % pool.length], region: hold.region });
      }
    }
    for (const clearing of adventure.clearings) {
      const { id, radius, pack, bosses } = clearing;
      const pool = questEnemiesAt(clearing.x, clearing.y);
      for (let i = 0; i < pack + bosses.length; i++) {
        const mini = bosses[i - pack];
        const angle = i * 2.399963;
        const distance = radius * (mini ? 0.30 : 0.53 + (i % 4) * 0.095);
        const p = { x: clearing.x + Math.cos(angle) * distance, y: clearing.y + Math.sin(angle) * distance };
        if (!insideTile(p, tx, ty)) continue;
        const patrol = [p, {
          x: clearing.x + Math.cos(angle + 0.65) * distance * 0.79,
          y: clearing.y + Math.sin(angle + 0.65) * distance * 0.79,
        }, {
          x: clearing.x + Math.cos(angle - 0.52) * distance * 0.79,
          y: clearing.y + Math.sin(angle - 0.52) * distance * 0.79,
        }];
        points.push({ ...p, key: `clearing:${id}:${i}`, type: mini?.[0] ?? pool[i % pool.length],
          name: mini?.[1], boss: !!mini, region, clearing: id, patrol });
      }
    }
    const target = crowded ? 8 : 3;
    const cluster = landmarks[0] || { x: x + rng.range(250, 774), y: y + rng.range(250, 774) };
    for (let i = 0, tries = 0; i < target && tries < 40; tries++) {
      const near = crowded && i >= 2;
      const px = near ? clamp(cluster.x + rng.range(-365, 365), x + 45, x + 979) : x + rng.range(45, 979);
      const py = near ? clamp(cluster.y + rng.range(-365, 365), y + 45, y + 979) : y + rng.range(45, 979);
      if (!dry(px, py) || blocksQuestTile(solids, px, py, 36) || inHold(px, py, 120)
        || adventure.reserved(px, py, 20)
        || nearbyCamps.some((p) => within(px, py, p, QUEST_CAMP_RADIUS + 330))) continue;
      if (points.some((p) => within(px, py, p, 105))) continue;
      const habitat = questRegion(px, py);
      points.push({ key: `${key}:${i++}`, type: rng.pick(questEnemiesAt(px, py, habitat)), x: px, y: py, region: habitat });
    }
    const walls = solids.filter((solid) => solid.kind === 'wall' || solid.hold);
    const tile = { key, tx, ty, x, y, region, seed, solids, walls, props, points, roads, bins: hitBins(solids, x, y) };
    this.tiles.set(key, tile);
    if (this.tiles.size > TILE_CACHE_LIMIT) this.tiles.delete(this.tiles.keys().next().value);
    return tile;
  }

  forTiles(x, y, radius, each) {
    const { left, right, top, bottom } = questTileBounds(x, y, radius);
    for (let ty = top; ty <= bottom; ty++) for (let tx = left; tx <= right; tx++) each(this.tile(tx, ty));
  }

  blocked(x, y, radius = 16) {
    if (x - radius <= QUEST_BOUNDS.left || x + radius >= QUEST_BOUNDS.right ||
        y - radius <= QUEST_BOUNDS.top || y + radius >= QUEST_BOUNDS.bottom || questWater(x, y, radius)) return true;
    const tx = questTileAt(x), ty = questTileAt(y);
    const tile = this.tile(tx, ty);
    const ix = Math.floor((x - tile.x) / HIT_CELL), iy = Math.floor((y - tile.y) / HIT_CELL);
    const local = radius <= HIT_PADDING ? tile.bins[iy * HIT_SIDE + ix] : tile.solids;
    if (local && blocksQuestTile(local, x, y, radius)) return true;
    if (x - tile.x >= radius && tile.x + QUEST_TILE - x >= radius &&
        y - tile.y >= radius && tile.y + QUEST_TILE - y >= radius) return false;
    const { left, right, top, bottom } = questTileBounds(x, y, radius);
    for (let sy = top; sy <= bottom; sy++) for (let sx = left; sx <= right; sx++) {
      if ((sx !== tx || sy !== ty) && blocksQuestTile(this.tile(sx, sy).solids, x, y, radius)) return true;
    }
    return false;
  }

  // Axis sliding with a small sweep also covers fast weapon knockback.
  move(point, dx, dy, radius = 16) {
    return slide(point, dx, dy, (x, y) => this.blocked(x, y, radius));
  }

  guideWallAt(x, y, radius) {
    const { left, right, top, bottom } = questTileBounds(x, y, radius);
    for (let ty = top; ty <= bottom; ty++) for (let tx = left; tx <= right; tx++) {
      if (blocksQuestTile(this.tile(tx, ty).walls, x, y, radius)) return true;
    }
    return false;
  }

  moveGuide(point, dx, dy) {
    return slide(point, dx, dy, (x, y) => this.guideWallAt(x, y, QUEST_RADIUS));
  }

  wallBetween(from, to, radius) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 15));
    for (let i = 1; i <= steps; i++) {
      if (this.guideWallAt(from.x + dx * i / steps, from.y + dy * i / steps, radius)) return true;
    }
    return false;
  }

  place(point, radius = 24) {
    if (!this.blocked(point.x, point.y, radius)) return { x: point.x, y: point.y };
    const margin = radius + 1;
    const x = clamp(point.x, QUEST_BOUNDS.left + margin, QUEST_BOUNDS.right - margin);
    const y = clamp(point.y, QUEST_BOUNDS.top + margin, Math.min(QUEST_BOUNDS.bottom, questShore(x)) - margin);
    if (!this.blocked(x, y, radius)) return { x, y };
    for (let r = 24; r <= 264; r += 24) for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const nx = x + Math.cos(a) * r, ny = y + Math.sin(a) * r;
      if (!this.blocked(nx, ny, radius)) return { x: nx, y: ny };
    }
    return { x, y };
  }

  cut(x1, y1, x2, y2, radius = 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 21));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (this.blocked(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, radius)) return (i - 1) / n;
    }
    return 1;
  }
}

function slide(point, dx, dy, blocked) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 15));
  dx /= steps;
  dy /= steps;
  let { x, y } = point;
  for (let i = 0; i < steps; i++) {
    if (dx && !blocked(x + dx, y)) x += dx;
    if (dy && !blocked(x, y + dy)) y += dy;
  }
  return { x, y };
}

function hitBins(solids, x, y) {
  const bins = Array(HIT_SIDE * HIT_SIDE);
  for (const b of solids) {
    const left = Math.max(0, Math.floor((b.x - b.w / 2 - HIT_PADDING - x) / HIT_CELL));
    const top = Math.max(0, Math.floor((b.y - b.h / 2 - HIT_PADDING - y) / HIT_CELL));
    const right = Math.min(HIT_SIDE - 1, Math.floor((b.x + b.w / 2 + HIT_PADDING - x) / HIT_CELL));
    const bottom = Math.min(HIT_SIDE - 1, Math.floor((b.y + b.h / 2 + HIT_PADDING - y) / HIT_CELL));
    for (let iy = top; iy <= bottom; iy++) for (let ix = left; ix <= right; ix++) {
      (bins[iy * HIT_SIDE + ix] ??= []).push(b);
    }
  }
  return bins;
}

function blocksQuestTile(solids, x, y, pad) {
  return solids.some((b) => {
    if (Math.abs(x - b.x) >= b.w / 2 + pad || Math.abs(y - b.y) >= b.h / 2 + pad) return false;
    if (b.kind === 'pool') return poolContains(b, x, y, pad);
    return !b.round || ellipseDistance(b, x, y, pad) < 1;
  });
}

export function questMoveInput(x, y) {
  const a = Number.isFinite(x) ? clamp(x, -1, 1) : 0;
  const b = Number.isFinite(y) ? clamp(y, -1, 1) : 0;
  const scale = Math.max(1, Math.hypot(a, b));
  return { x: a / scale, y: b / scale };
}

// Walls stop the circle. Other terrain only blocks the vessels following it.
export function questMarch(map, center, input, dt) {
  const x = clamp(center.x + input.x * QUEST_SPEED * dt, QUEST_BOUNDS.left + QUEST_RADIUS, QUEST_BOUNDS.right - QUEST_RADIUS);
  const y = clamp(center.y + input.y * QUEST_SPEED * dt, QUEST_BOUNDS.top + QUEST_RADIUS, Math.min(QUEST_BOUNDS.bottom - QUEST_RADIUS, questShore(x) + 380));
  const next = map.moveGuide(center, x - center.x, y - center.y);
  next.y = Math.min(next.y, questShore(next.x) + 380);
  return next;
}
