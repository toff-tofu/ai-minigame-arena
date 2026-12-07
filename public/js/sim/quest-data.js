// One continuous coast. Clients and the server use the same tile geometry.
import { makeRng } from './rng.js';
import { buildQuestScenery } from './quest-scenery.js';
import { onQuestRoad, questRoadNetwork, questTileRoads } from './quest-roads.js';
import { HOLD_GUARDS, HOLD_HALF_W, HOLD_PROPS, QUEST_SCALE, QUEST_STRONGHOLDS, QUEST_TIDESTONES, STONE_PROPS, questHoldAt, strongholdHeart, strongholdWalls } from './quest-sites.js';

export const QUEST_SEED = 0x73a11de;
export const QUEST_TILE = 1024;
export const QUEST_HALF = 12 * QUEST_SCALE * QUEST_TILE;
export const QUEST_SQUAD_LIMIT = 5;
export const QUEST_SPEED = 212;
export const QUEST_RADIUS = 87;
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

export const QUEST_LANDMARKS = [
  { name: 'The Black Buoy', type: 'ballastguard', region: 'shore', x: 1490, y: 8620 },
  { name: 'Storm Bell', type: 'heronwitch', region: 'marsh', x: 8770, y: 5540 },
  { name: 'Root Chapel', type: 'sporemother', region: 'woods', x: -3160, y: 430 },
  { name: 'The Old Quarry', type: 'gravekeeper', region: 'chalk', x: -8350, y: -9380 },
  { name: 'The Far Beacon', type: 'bramblehorn', region: 'ruins', x: 8520, y: -9320 },
].map(grow);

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
].map(grow);

const CAMP_BY_ID = new Map(QUEST_CAMPS.map((camp) => [camp.id, camp]));
export const QUEST_START_CAMP = CAMP_BY_ID.get('lantern-landing');
export const questCampById = (id) => CAMP_BY_ID.get(id);

export function questCampUnlocks(ids) {
  return new Set([QUEST_START_CAMP.id, ...(Array.isArray(ids) ? ids.filter((id) => CAMP_BY_ID.has(id)) : [])]);
}

const TILE_COUNT = QUEST_HALF / QUEST_TILE;
const HIT_CELL = 128;
const HIT_SIDE = QUEST_TILE / HIT_CELL;
const HIT_PADDING = 58;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const questTileKey = (tx, ty) => `${tx},${ty}`;
export const questTileAt = (v) => Math.floor(v / QUEST_TILE);
const insideTile = (p, tx, ty) => questTileAt(p.x) === tx && questTileAt(p.y) === ty;
const within = (x, y, p, r) => (x - p.x) ** 2 + (y - p.y) ** 2 < r ** 2;

export const questCampAt = (x, y) => QUEST_CAMPS.find((p) => within(x, y, p, QUEST_CAMP_RADIUS));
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

export function questShore(x) {
  x /= S;
  return S * (10150 + 670 * Math.sin(x / 1980) + 350 * Math.cos(x / 740));
}

export function questRegion(x, y) {
  x /= S;
  y /= S;
  if (y > 6490 + 540 * Math.sin(x / 1700)) return 'shore';
  if (y < -4350 + 830 * Math.sin(x / 1630)) return x < 1100 + 690 * Math.sin(y / 1360) ? 'chalk' : 'ruins';
  if (x > 3200 + 680 * Math.cos(y / 1400)) return 'marsh';
  return 'woods';
}

export function questTileBounds(x, y, radius) {
  return {
    left: Math.max(-TILE_COUNT, questTileAt(x - radius)), right: Math.min(TILE_COUNT - 1, questTileAt(x + radius)),
    top: Math.max(-TILE_COUNT, questTileAt(y - radius)), bottom: Math.min(TILE_COUNT - 1, questTileAt(y + radius)),
  };
}

// Piers sit on tile centres so one chunk can paint the whole jetty.
const PIER_X = [-8704, 1536, 13824];
export const QUEST_PIERS = PIER_X;

export function questWater(x, y, pad = 0) {
  const coast = questShore(x);
  if (y + pad <= coast) return false;
  return y + pad > coast + 405 || !PIER_X.some((pier) => Math.abs(pier - x) + pad < 99);
}

export const questPier = (x) => PIER_X.includes(x);

export class Tidelands {
  constructor(seed = QUEST_SEED) {
    this.seed = seed;
    this.tiles = new Map();
    this.network = questRoadNetwork(PIER_X, questShore);
  }

  tile(tx, ty) {
    const key = questTileKey(tx, ty);
    if (this.tiles.has(key)) return this.tiles.get(key);
    const size = QUEST_TILE, x = tx * size, y = ty * size, centerX = x + size / 2, centerY = y + size / 2;
    const seed = (this.seed ^ Math.imul(tx + 51, 73856093) ^ Math.imul(ty + 57, 19349663)) >>> 0;
    const rng = makeRng(seed);
    const region = questRegion(centerX, centerY);
    const camps = QUEST_CAMPS.filter((p) => insideTile(p, tx, ty));
    const landmarks = QUEST_LANDMARKS.filter((p) => insideTile(p, tx, ty));
    const crowded = landmarks.length > 0 || (rng.chance(0.32) && camps.length === 0);
    const holds = QUEST_STRONGHOLDS.filter((h) => Math.abs(h.x - centerX) < HOLD_HALF_W + size && Math.abs(h.y - centerY) < HOLD_HALF_W + size);
    const solids = [];
    const props = [];
    const roads = questTileRoads(this.network, x, y, size);
    const points = [];
    const dry = (a, b) => !questWater(a, b, 44);
    const add = (kind, x1, y1, w, h) => {
      if (!dry(x1, y1) || QUEST_CAMPS.some((p) => within(x1, y1, p, QUEST_CAMP_RADIUS + 190))
        || QUEST_LANDMARKS.some((p) => within(x1, y1, p, 195)) || questHoldAt(x1, y1, 330)) return;
      solids.push({ kind, x: x1, y: y1, w, h, round: kind === 'boulder' });
    };

    // Stronghold walls span several chunks. Each chunk keeps only its own slice,
    // which is what lets collision look no further than the neighbouring chunk.
    for (const hold of holds) for (const b of strongholdWalls(hold)) {
      const left = Math.max(x, b.x - b.w / 2), right = Math.min(x + size, b.x + b.w / 2);
      const top = Math.max(y, b.y - b.h / 2), bottom = Math.min(y + size, b.y + b.h / 2);
      if (right - left < 1 || bottom - top < 1) continue;
      solids.push({ kind: hold.region === 'chalk' ? 'cliff' : 'wall', x: (left + right) / 2, y: (top + bottom) / 2,
        w: right - left, h: bottom - top, high: b.high, hold: hold.id });
    }

    // Tile margins keep neighboring paths connected. Long faces have open
    // ends and central cuts, so players can see and walk around the barrier.
    if (region === 'chalk' && rng.chance(0.78)) {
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
      add('boulder', x + rng.range(190, 805), y + rng.range(190, 805), 99, 89);
    }

    buildQuestScenery({
      x, y, size, rng: makeRng(seed ^ 0x654f4c3b), habitat: questRegion,
      camps: QUEST_CAMPS, landmarks: QUEST_LANDMARKS, piers: PIER_X, shore: questShore,
      sets: [...holds.map((h) => ({ x: h.x, y: h.y, props: HOLD_PROPS, reach: HOLD_HALF_W + 200 })),
        ...QUEST_TIDESTONES.map((p) => ({ x: p.x, y: p.y, props: STONE_PROPS, reach: 140 }))],
      onRoad: (px, py, pad) => onQuestRoad(roads, px, py, pad),
      place(prop, hit) {
        const { x: px, y: py, setPiece } = prop;
        const clearance = hit ? Math.max(hit.w, hit.h) * 0.5 : 8;
        if (questWater(px, py, clearance) || blocksQuestTile(solids, px, py, clearance)) return;
        if (!setPiece && (QUEST_CAMPS.some((p) => within(px, py, p, QUEST_CAMP_RADIUS + 45))
          || QUEST_LANDMARKS.some((p) => within(px, py, p, 165)) || questHoldAt(px, py, 70)
          || QUEST_TIDESTONES.some((p) => within(px, py, p, 150)))) return;
        if (hit && (px - hit.w / 2 < x || px + hit.w / 2 > x + size ||
          py - hit.h / 2 < y || py + hit.h / 2 > y + size)) return;
        if (hit && (QUEST_CAMPS.some((p) => within(px, py, p, 77 + clearance))
          || QUEST_LANDMARKS.some((p) => within(px, py, p, 98 + clearance)))) return;
        props.push({ ...prop, hit });
        if (hit) solids.push(hit);
      },
    });
    for (const [i, p] of landmarks.entries()) points.push({ ...p, key: `${key}:boss${i}`, boss: true });
    for (const hold of holds) {
      const heart = strongholdHeart(hold), pool = QUEST_REGIONS[hold.region].pools;
      if (insideTile(heart, tx, ty)) points.push({ ...heart, key: `hold:${hold.id}`, type: hold.type, name: hold.name, region: hold.region, boss: true, hold: hold.id });
      for (const [i, [dx, dy]] of HOLD_GUARDS.entries()) {
        const guard = { x: hold.x + dx, y: hold.y + dy };
        if (insideTile(guard, tx, ty)) points.push({ ...guard, key: `hold:${hold.id}:${i}`, type: pool[i % pool.length], region: hold.region });
      }
    }
    const target = crowded ? 8 : 3;
    const cluster = landmarks[0] || { x: x + rng.range(250, 774), y: y + rng.range(250, 774) };
    for (let i = 0, tries = 0; i < target && tries < 40; tries++) {
      const near = crowded && i >= 2;
      const px = near ? clamp(cluster.x + rng.range(-365, 365), x + 45, x + 979) : x + rng.range(45, 979);
      const py = near ? clamp(cluster.y + rng.range(-365, 365), y + 45, y + 979) : y + rng.range(45, 979);
      if (!dry(px, py) || blocksQuestTile(solids, px, py, 36) || questHoldAt(px, py, 120)
        || QUEST_CAMPS.some((p) => within(px, py, p, QUEST_CAMP_RADIUS + 330))) continue;
      if (points.some((p) => within(px, py, p, 105))) continue;
      const habitat = questRegion(px, py);
      points.push({ key: `${key}:${i++}`, type: rng.pick(QUEST_REGIONS[habitat].pools), x: px, y: py, region: habitat });
    }
    const tile = { key, tx, ty, x, y, region, seed, solids, props, points, roads, bins: hitBins(solids, x, y) };
    this.tiles.set(key, tile);
    return tile;
  }

  forTiles(x, y, radius, each) {
    const { left, right, top, bottom } = questTileBounds(x, y, radius);
    for (let ty = top; ty <= bottom; ty++) for (let tx = left; tx <= right; tx++) each(this.tile(tx, ty));
  }

  blocked(x, y, radius = 16) {
    if (Math.abs(x) + radius >= QUEST_HALF || Math.abs(y) + radius >= QUEST_HALF || questWater(x, y, radius)) return true;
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
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 15));
    dx /= n;
    dy /= n;
    let x = point.x, y = point.y;
    for (let i = 0; i < n; i++) {
      if (!this.blocked(x + dx, y, radius)) x += dx;
      if (!this.blocked(x, y + dy, radius)) y += dy;
    }
    return { x, y };
  }

  place(point, radius = 24) {
    if (!this.blocked(point.x, point.y, radius)) return { x: point.x, y: point.y };
    const edge = QUEST_HALF - radius - 1;
    const x = clamp(point.x, -edge, edge);
    const y = clamp(point.y, -edge, Math.min(edge, questShore(x) - radius - 1));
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

// The circle is only a rally point, so nothing on the ground stops it. It stays
// inside the world and no farther out to sea than the end of a pier.
export function questMarch(map, center, input, dt) {
  const edge = QUEST_HALF - QUEST_RADIUS;
  const x = clamp(center.x + input.x * QUEST_SPEED * dt, -edge, edge);
  const y = clamp(center.y + input.y * QUEST_SPEED * dt, -edge, questShore(x) + 380);
  return { x, y };
}
