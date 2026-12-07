import { TILT, alpha } from './art.js';
import { blob, flat, lines, poly, style, TAU } from './inkkit.js';
import { drawQuestEmblem } from './quest-creatures.js';
import { makeRng, hashString } from '../sim/rng.js';
import { QUEST_CAMP_RADIUS, QUEST_CAMPS, QUEST_LANDMARKS, QUEST_TILE, questPier, questPoolScale, questRegion, questShore } from '../sim/quest-data.js';
import { QUEST_FRONTIER, frontierYards, questSubarea } from '../sim/quest-frontier.js';
import { QUEST_WAYSTATIONS } from '../sim/quest-scenery.js';
import { HOLD_HALF_H, HOLD_HALF_W, QUEST_RAID_RADIUS, QUEST_RAID_SITES, QUEST_STONE_RADIUS, QUEST_STRONGHOLDS, QUEST_TIDESTONES, strongholdHeart } from '../sim/quest-sites.js';

export const QUEST_WATER_COLOR = '#254649';
const SWATCH = 240;
const DETAIL = 2;
const CELL = 32;
const textures = new Map();

// Base, ink, weathered face, rim light. The contrast stays below attack tells.
const MATERIALS = {
  grass: ['#596641', '#354638', '#7d8654', '#9a975d'],
  meadow: ['#687749', '#404d36', '#90975b', '#a6a875'],
  moss: ['#4f6653', '#354f46', '#749171', '#97a57b'],
  peat: ['#55534a', '#3a4540', '#6c6d54', '#898568'],
  dirt: ['#8b7457', '#625342', '#aa8d67', '#bca479'],
  clay: ['#826b58', '#554a42', '#9c7e66', '#b39978'],
  leaves: ['#625245', '#413c36', '#897259', '#a28b64'],
  silt: ['#77755a', '#505d4c', '#969472', '#a6a582'],
  sand: ['#a58c68', '#77684f', '#bda57c', '#d4bc8d'],
  shingle: ['#8c8272', '#575a54', '#a69a85', '#beb098'],
  scree: ['#817c71', '#555951', '#9b9383', '#b4a995'],
  slabs: ['#555a55', '#454747', '#818376', '#a5a18c'],
  cobble: ['#535b51', '#474e46', '#787e6d', '#91967a'],
  brick: ['#5c5149', '#493d3c', '#927665', '#b39578'],
  planks: ['#433d34', '#524939', '#856749', '#aa8962'],
  tidemud: ['#776955', '#4e5044', '#948268', '#af9a71'],
  dunes: ['#a8936d', '#77684f', '#c0a87a', '#d2bc8e'],
  saltgrass: ['#737c56', '#53614b', '#90936a', '#b1b58b'],
  shellbank: ['#a49a81', '#6b7162', '#c0b49b', '#d2c8a3'],
  oyster: ['#686d60', '#565c50', '#a5a18a', '#c7bba2'],
  copperleaf: ['#85634a', '#57483c', '#b28353', '#cda775'],
  fern: ['#576747', '#3c5143', '#88915c', '#a6a673'],
  loam: ['#80654c', '#594b3e', '#9d7e61', '#bf9a71'],
  rootmat: ['#514b42', '#373e35', '#706453', '#95866c'],
  slate: ['#5d6668', '#4a5155', '#777e7b', '#a3a49a'],
  lichen: ['#747e6b', '#4e6460', '#929d75', '#b9b58a'],
  shale: ['#69706e', '#53595b', '#858c87', '#a0a39a'],
  rubble: ['#6d6861', '#4c504c', '#8d8877', '#ada28a'],
  setts: ['#525957', '#444d4f', '#7d8280', '#aaaea2'],
  roughgrass: ['#798051', '#4b5941', '#969b64', '#b3ad73'],
  clover: ['#5c7559', '#3d5f4f', '#84a17a', '#aabe89'],
  heath: ['#706657', '#555345', '#948274', '#bba391'],
  cartway: ['#8b775a', '#655745', '#a18a67', '#cbb18c'],
  barley: ['#827153', '#5b4c40', '#ae985b', '#c7b27c'],
  needles: ['#4f6055', '#394940', '#687a5d', '#8c9a77'],
  frostsoil: ['#777f7a', '#556b68', '#9ca6a0', '#c1c6b4'],
  frostsetts: ['#4c605f', '#394a4c', '#718a84', '#a4aca2'],
  rivergravel: ['#6f7b73', '#4b6260', '#91a092', '#afbaab'],
  wash: ['#64766a', '#405d59', '#7e9886', '#a4ac91'],
  wetmoss: ['#4d6f62', '#395c55', '#698e79', '#96ae91'],
  driftplank: ['#4f4841', '#444b45', '#858477', '#b4aa92'],
  ochre: ['#8e7851', '#6c5845', '#b59a63', '#c7ac78'],
  ochrebrick: ['#695647', '#4f4640', '#ab8561', '#c4a37e'],
  orchard: ['#6d7756', '#4b5e48', '#88966a', '#bdab71'],
  glassbrick: ['#506365', '#414c51', '#748c89', '#a4b7aa'],
};

const TINT = {
  shore: 'silt', marsh: 'moss', woods: 'grass', chalk: 'scree', ruins: 'grass',
};

const baseMaterial = (region) => QUEST_FRONTIER[region]?.ground[0] ?? TINT[region];
export const questFloorColor = (region) => MATERIALS[baseMaterial(region)][0];

const PAVING = { slabs: [60, 60], brick: [40, 20], cobble: [30, 24], setts: [48, 30], slate: [60, 40],
  frostsetts: [48, 30], glassbrick: [48, 24], ochrebrick: [40, 20], oyster: [30, 24] };
const GRASS = new Set(['grass', 'meadow', 'moss', 'saltgrass', 'fern', 'lichen', 'roughgrass', 'clover', 'heath', 'wetmoss', 'orchard']);
const GRAVEL = new Set(['shingle', 'scree', 'shellbank', 'shale', 'rubble', 'rivergravel', 'frostsoil']);
const SEDIMENT = new Set(['sand', 'silt', 'peat', 'tidemud', 'dunes', 'wash']);

function line(ctx, color, width, x, y, x2, y2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function chip(ctx, x, y, n, k, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - n, y);
  ctx.lineTo(x - n * 0.15, y - k);
  ctx.lineTo(x + n * 0.56, y - k * 0.65);
  ctx.lineTo(x + n, y + k * 0.44);
  ctx.lineTo(x - n * 0.22, y + k * 0.88);
  ctx.fill();
}

function paving(g, type, color, rng) {
  const [base, ink, face, rim] = color;
  const [blockW, blockH] = PAVING[type];
  for (let row = 0; row < SWATCH / blockH; row++) {
    const y = row * blockH, offset = row % 2 * blockW / 2;
    for (let i = 0; i < SWATCH / blockW; i++) {
      const x = i * blockW - offset;
      const w = blockW - rng.range(2, 5), h = blockH - rng.range(2, 5), nick = rng.range(2, type === 'brick' ? 4 : 7);
      const art = poly([[x + nick, y + 1], [x + w - 2, y + 1], [x + w, y + h * 0.36],
        [x + w - nick * 0.65, y + h], [x + nick * 0.55, y + h - 1], [x + 1, y + h * 0.67]]);
      const tint = alpha(rng.pick([rim, base, ink]), rng.range(0.15, 0.57));
      const cracked = rng.chance(0.46), mossy = type !== 'brick' && rng.chance(0.36);
      const moss = mossy ? Array.from({ length: 4 }, () => [rng.range(-6, 0), rng.range(2.5, 5), rng.range(1, 3)]) : [];
      for (const wrap of x < 0 ? [0, SWATCH] : [0]) {
        g.save();
        g.translate(wrap, 0);
        g.fillStyle = face;
        g.fill(art);
        g.fillStyle = tint;
        g.fill(art);
        line(g, alpha(rim, 0.72), 1.4, x + nick + 1, y + 3, x + w - 3, y + 3);
        line(g, alpha(ink, 0.72), 1.8, x + nick * 0.7, y + h - 1, x + w - nick, y + h - 0.5);
        if (cracked) {
          const sx = x + w * 0.6;
          lines(g, [[sx, y + h - 1, sx - 3, y + h * 0.6, sx + 1, y + h * 0.4, sx - 6, y + 3]], alpha(ink, 0.7), 1.3, style(1, false));
        }
        moss.forEach(([offset, width, height], j) => chip(g, x + 6 + j * 4, y + h + offset, width, height, '#5a6c47'));
        g.restore();
      }
    }
  }
}

function planks(g, color, rng) {
  const [base, ink, face, rim] = color;
  for (let y = 0; y < SWATCH; y += 20) {
    const join = rng.pick([48, 102, 155, 207]);
    g.fillStyle = face;
    g.fillRect(0, y + 1, SWATCH, 17.5);
    g.fillStyle = alpha(rng.pick([rim, base]), rng.range(0.18, 0.40));
    g.fillRect(join, y + 1, SWATCH - join, 17.5);
    line(g, alpha(rim, 0.75), 1.5, 0, y + 3, SWATCH, y + 3);
    line(g, ink, 2, join, y + 1, join, y + 18);
    for (const x of [5, join - 5, join + 5, SWATCH - 5]) {
      g.fillStyle = '#322f30';
      g.fillRect(x - 1, y + 7, 2, 3);
    }
    for (let j = 0; j < 8; j++) {
      const x = rng.range(9, SWATCH - 25), h = y + rng.range(5, 16);
      lines(g, [[x, h, x + 8, h - 2, x + rng.range(14, 25), h]], alpha(rng.pick([rim, ink]), 0.49), 1, style(1, false));
    }
  }
}

function natural(g, type, color, rng) {
  const [base, ink, face, rim] = color;
  const grassy = GRASS.has(type);
  const gravel = GRAVEL.has(type);
  for (let i = 0; i < 72; i++) {
    const x = rng.range(-4, SWATCH - 4), y = rng.range(-4, SWATCH - 4);
    const w = rng.range(8, 34), h = rng.range(3, 14);
    const col = alpha(rng.pick([face, ink, rim]), rng.range(0.09, 0.26));
    for (const dx of [x, x < 30 ? x + SWATCH : x - SWATCH]) {
      if (dx < -35 || dx > SWATCH + 35) continue;
      for (const dy of [y, y < 14 ? y + SWATCH : y - SWATCH]) {
        if (dy < -15 || dy > SWATCH + 15) continue;
        chip(g, dx, dy, w, h, col);
      }
    }
  }
  for (let i = 0; i < (grassy ? 178 : 135); i++) {
    const x = rng.range(6, SWATCH - 6), y = rng.range(6, SWATCH - 6);
    const n = rng.range(1, gravel ? 6.5 : 4.5);
    if (grassy && i % 3 !== 0) {
      const h = rng.range(3, type === 'moss' ? 8 : 13);
      lines(g, [[x, y, x - n, y - h * 0.5], [x, y, x + 1, y - h], [x + 1, y, x + n, y - h * 0.64]],
        alpha(rng.pick([face, rim, ink]), 0.77), rng.range(0.85, 1.6), style(1, false));
    } else if ((type === 'leaves' || type === 'copperleaf' || type === 'needles') && i % 3 !== 0) {
      const h = rng.range(1.5, 3);
      chip(g, x, y, n + 1, h, alpha(rng.pick(type === 'needles' ? [rim, face, ink] : ['#a18352', '#9c6d50', '#c19662', ink]), 0.83));
      line(g, alpha(rim, 0.48), 0.85, x - n * 0.75, y + 1, x + n * 0.5, y - 1.1);
    } else if (SEDIMENT.has(type) && i % 3 === 0) {
      lines(g, [[x - n * 3, y, x, y - 3, x + n * 3, y]], alpha(rng.pick([rim, face, ink]), 0.36), 0.95, style(1, false));
    } else {
      const h = n * rng.range(0.3, 0.74);
      chip(g, x + 0.7, y + 1.3, n, h, alpha(ink, 0.64));
      chip(g, x, y, n, h, alpha(rng.pick([rim, face, base]), 0.67));
    }
  }
  for (let i = 0; i < 260; i++) {
    const x = rng.range(1, SWATCH - 1), y = rng.range(1, SWATCH - 1);
    g.fillStyle = alpha(rng.pick([rim, ink]), rng.range(0.14, 0.39));
    g.fillRect(x, y, rng.range(0.7, 2.3), rng.range(0.55, 1.4));
  }
}

function worked(g, type, color, rng) {
  if (type !== 'barley') {
    natural(g, type, color, rng);
    for (let y = 14; y < SWATCH; y += 35) {
      const sway = y % 3 * 3;
      lines(g, [[0, y, 80, y - 3, 155, y + sway, SWATCH, y]], alpha(color[1], 0.52), type === 'cartway' ? 2.8 : 1.4, style(1, false));
    }
    return;
  }
  for (let y = 8; y < SWATCH; y += 24) {
    line(g, color[1], 3, 0, y + 5, SWATCH, y + 5);
    for (let x = 5; x < SWATCH; x += 8) {
      const h = rng.range(3, 12), offset = rng.range(-3, 3);
      lines(g, [[x, y + 3, x + offset, y - h], [x + offset, y - h + 2, x + offset + 3, y - h - 3]],
        rng.pick([color[2], color[3], '#8a8955']), rng.range(1.2, 2.5), style(1, false));
    }
  }
}

function material(ctx, type) {
  if (!textures.has(type)) {
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = SWATCH * DETAIL;
    const g = sheet.getContext('2d');
    g.scale(DETAIL, DETAIL);
    const color = MATERIALS[type];
    const rng = makeRng(hashString(type));
    g.fillStyle = color[0];
    g.fillRect(0, 0, SWATCH, SWATCH);
    if (PAVING[type]) paving(g, type, color, rng);
    else if (type === 'planks' || type === 'driftplank') planks(g, color, rng);
    else if (type === 'barley' || type === 'cartway' || type === 'rootmat') worked(g, type, color, rng);
    else natural(g, type, color, rng);
    textures.set(type, sheet);
  }
  const pattern = ctx.createPattern(textures.get(type), 'repeat');
  pattern.setTransform(new DOMMatrix().scale(1 / DETAIL));
  return pattern;
}

function gridHash(x, y, seed) {
  let h = Math.imul(x + 1451, 374761393) ^ Math.imul(y + 922, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y, seed, span) {
  x /= span;
  y /= span;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = gridHash(ix, iy, seed) * (1 - u) + gridHash(ix + 1, iy, seed) * u;
  const b = gridHash(ix, iy + 1, seed) * (1 - u) + gridHash(ix + 1, iy + 1, seed) * u;
  return a * (1 - v) + b * v;
}

function surface(x, y, seed) {
  const salt = questShore(x) - y;
  const high = noise(x, y, seed, 425) * 0.74 + noise(x, y, seed ^ 0x8b31c, 116) * 0.26;
  const vein = noise(x, y, seed ^ 0x1f9e, 794) * 0.72 + noise(x, y, seed ^ 0x41b, 158) * 0.28;
  const region = questRegion(x + (high - 0.5) * 600, y + (vein - 0.5) * 570);
  const subarea = questSubarea(region, x, y);
  if (subarea) {
    if (salt < 170 + high * 75 && (region === 'cask' || region === 'glass')) return vein < 0.45 ? 'shellbank' : 'tidemud';
    const [a, b, c, d] = subarea.ground;
    return high < 0.36 ? b : vein < 0.39 ? c : high > 0.61 ? d : a;
  }
  if (salt < 47 + high * 75) return high > 0.62 ? 'shingle' : 'silt';
  if (salt < 170 + high * 224) return vein < 0.33 ? 'shingle' : 'sand';
  if (region === 'shore') return high < 0.37 ? 'sand' : high < 0.56 ? 'silt' : vein < 0.42 ? 'meadow' : 'grass';
  if (region === 'marsh') return high < 0.40 ? 'peat' : high < 0.64 ? 'moss' : vein < 0.48 ? 'silt' : 'grass';
  if (region === 'woods') return high < 0.41 ? 'leaves' : vein < 0.38 ? 'meadow' : high > 0.67 ? 'moss' : 'grass';
  if (region === 'chalk') return high < 0.38 ? 'clay' : vein < 0.40 ? 'shingle' : high > 0.69 ? 'meadow' : 'scree';
  return high < 0.34 ? 'brick' : high < 0.48 ? 'slabs' : vein < 0.45 ? 'moss' : high > 0.71 ? 'leaves' : 'grass';
}

function area(path, points) {
  const [x, y] = points[0];
  path.moveTo(x, y);
  for (let i = 1; i < points.length; i++) path.lineTo(points[i][0], points[i][1]);
  path.closePath();
}

const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// The contour samples use world coordinates, including on tile borders.
function land(ctx, { x, y, region }, seed) {
  const side = QUEST_TILE / CELL;
  const corners = Array.from({ length: side + 1 }, (_, iy) =>
    Array.from({ length: side + 1 }, (_, ix) => surface(x + ix * CELL, y + iy * CELL, seed)));
  const paths = new Map();
  const pathFor = (type) => {
    if (!paths.has(type)) paths.set(type, new Path2D());
    return paths.get(type);
  };
  ctx.fillStyle = material(ctx, baseMaterial(region));
  ctx.fillRect(x, y, QUEST_TILE, QUEST_TILE);
  for (let iy = 0; iy < side; iy++) for (let ix = 0; ix < side; ix++) {
    const px = x + ix * CELL, py = y + iy * CELL;
    const types = [corners[iy][ix], corners[iy][ix + 1], corners[iy + 1][ix + 1], corners[iy + 1][ix]];
    const mx = px + CELL / 2, my = py + CELL / 2;
    const center = surface(mx, my, seed);
    if (types.every((type) => type === center)) {
      pathFor(center).rect(px, py, CELL, CELL);
      continue;
    }
    const points = [[px, py], [px + CELL, py], [px + CELL, py + CELL], [px, py + CELL]];
    const c = [mx, my];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const a = points[i], b = points[j], aa = types[i], bb = types[j];
      if (aa === bb && bb === center) {
        area(pathFor(center), [a, b, c]);
      } else {
        const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
        const middle = [(a[0] + b[0] + mx) / 3, (a[1] + b[1] + my) / 3];
        area(pathFor(aa), [a, ab, middle, ca]);
        area(pathFor(bb), [ab, b, bc, middle]);
        area(pathFor(center), [middle, bc, c, ca]);
      }
    }
  }
  for (const [type, path] of paths) {
    ctx.fillStyle = material(ctx, type);
    ctx.fill(path);
  }
}

function roadEdge(line, width, extra) {
  const left = [], right = [];
  for (let i = 0; i < line.length; i++) {
    const [x, y] = line[i], a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    const jitter = Math.sin(x / 61 + y / 177) * 7 + Math.sin(x / 137 - y / 38) * 5;
    const w = width / 2 + extra;
    left.push([x - dy / d * (w + jitter), y + dx / d * (w + jitter)]);
    right.push([x + dy / d * (w - jitter * 0.7), y - dx / d * (w - jitter * 0.7)]);
  }
  return poly([...left, ...right.reverse()]);
}

function drawRoads(ctx, roads) {
  for (const { material: type, width, line: center } of roads) {
    const edge = roadEdge(center, width, 14);
    ctx.fillStyle = material(ctx, type === 'planks' || type === 'cobble' ? 'silt' : 'clay');
    ctx.fill(edge);
    const path = roadEdge(center, width, 0);
    ctx.fillStyle = material(ctx, type);
    ctx.fill(path);
    ctx.strokeStyle = '#3d403660';
    ctx.lineWidth = 2;
    ctx.stroke(path);
    if (type === 'dirt' || type === 'sand' || type === 'scree') {
      // Faint wheel ruts build up in the worn parts of the trail.
      for (const offset of [-20, 19]) {
        ctx.beginPath();
        for (let i = 0; i < center.length; i++) {
          const p = center[i], a = center[Math.max(0, i - 1)], b = center[Math.min(center.length - 1, i + 1)];
          const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
          ctx.lineTo(p[0] - dy / d * offset, p[1] + dx / d * offset);
        }
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#49393148';
        ctx.setLineDash([16, 19, 46, 12]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
}

function yard(ctx, p, rx, ry, type, seed, angle = 0) {
  const rng = makeRng(seed);
  const outline = Array.from({ length: 19 }, (_, i) => {
    const a = i / 19 * TAU;
    const scale = rng.range(0.81, 1.15);
    const x = Math.cos(a) * rx * scale, y = Math.sin(a) * ry * scale;
    return [p.x + x * Math.cos(angle) - y * Math.sin(angle), p.y + x * Math.sin(angle) + y * Math.cos(angle)];
  });
  const patch = blob(outline, 0.55);
  ctx.strokeStyle = '#37352c5a';
  ctx.lineWidth = 11;
  ctx.stroke(patch);
  ctx.fillStyle = material(ctx, type);
  ctx.fill(patch);
}

function drawSites(ctx, x, y, seed) {
  const near = (p, r) => p.x + r >= x && p.x - r <= x + QUEST_TILE && p.y + r >= y && p.y - r <= y + QUEST_TILE;
  for (const camp of QUEST_CAMPS) {
    if (!near(camp, QUEST_CAMP_RADIUS + 130)) continue;
    const region = questRegion(camp.x, camp.y);
    const biome = QUEST_FRONTIER[region];
    const floor = biome?.worked[0] ?? (region === 'ruins' ? 'cobble' : region === 'marsh' ? 'silt' : 'dirt');
    const [w, h, angle] = biome?.campShape ?? [QUEST_CAMP_RADIUS + 44, QUEST_CAMP_RADIUS + 22, 0];
    yard(ctx, camp, w, h, floor, seed ^ camp.x ^ camp.y, angle);
    yard(ctx, camp, biome ? w * 0.51 : 205, biome ? h * 0.41 : 184,
      biome?.worked[2] ?? (region === 'ruins' ? 'slabs' : region === 'shore' ? 'planks' : 'clay'), seed ^ camp.y ^ 77, angle);
    if (region === 'saffron' || region === 'pasture') {
      yard(ctx, { x: camp.x + 360, y: camp.y - 310 }, 160, 98, 'barley', seed ^ camp.x ^ 0x65, angle);
    }
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#d4be8058';
    ctx.setLineDash([5, 8, 14, 5]);
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, QUEST_CAMP_RADIUS, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const hold of QUEST_STRONGHOLDS) {
    if (!near(hold, HOLD_HALF_W + 190)) continue;
    const paving = hold.material ?? (hold.region === 'chalk' ? 'scree' : hold.region === 'shore' ? 'shingle' : 'cobble');
    yard(ctx, hold, HOLD_HALF_W + 120, HOLD_HALF_H + 110, paving, seed ^ hold.x ^ hold.y);
    yard(ctx, strongholdHeart(hold), 590, 430, hold.region === 'woods' ? 'brick' : 'slabs', seed ^ hold.x ^ 913);
    const heart = strongholdHeart(hold);
    ctx.strokeStyle = hold.accent ? alpha(hold.accent, 0.46) : '#c9a9785e';
    for (const [rx, ry, width] of [[236, 190, 5], [148, 118, 2.5]]) {
      ctx.lineWidth = width;
      ctx.beginPath(); ctx.ellipse(heart.x, heart.y, rx, ry, 0, 0, TAU); ctx.stroke();
    }
    if (hold.motif) drawQuestEmblem(ctx, hold.motif, heart.x, heart.y, 8, alpha(hold.accent, 0.52));
  }
  for (const site of QUEST_RAID_SITES) {
    if (!near(site, QUEST_RAID_RADIUS + 60)) continue;
    yard(ctx, site, QUEST_RAID_RADIUS * 0.74, QUEST_RAID_RADIUS * 0.66, site.region === 'ruins' ? 'slabs' : site.region === 'shore' ? 'shingle' : 'peat', seed ^ site.x ^ site.y);
    ctx.strokeStyle = '#8f5a5266';
    ctx.lineWidth = 6;
    ctx.setLineDash([34, 22]);
    ctx.beginPath(); ctx.arc(site.x, site.y, QUEST_RAID_RADIUS, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i * 5 * TAU / 12 - TAU / 4;
      ctx.lineTo(site.x + Math.cos(a) * 250, site.y + Math.sin(a) * 250);
    }
    ctx.closePath(); ctx.stroke();
  }
  for (const stone of QUEST_TIDESTONES) {
    if (!near(stone, 190)) continue;
    yard(ctx, stone, 158, 140, 'slabs', seed ^ stone.x ^ stone.y);
    ctx.strokeStyle = stone.accent ? alpha(stone.accent, 0.53) : '#a9cbbd73';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(stone.x, stone.y, QUEST_STONE_RADIUS - 14, 0, TAU); ctx.stroke();
  }
  for (const site of [...QUEST_WAYSTATIONS, ...QUEST_LANDMARKS]) {
    if (!near(site, 319)) continue;
    const region = site.region;
    const type = QUEST_FRONTIER[region]?.worked[0] ?? (region === 'ruins' ? 'slabs' : region === 'marsh' ? 'brick' : region === 'chalk' ? 'scree' : 'dirt');
    yard(ctx, site, site.type ? 271 : 152, site.type ? 211 : 124, type, seed ^ site.x ^ site.y);
    if (site.motif) {
      ctx.strokeStyle = alpha(site.accent, 0.56);
      ctx.lineWidth = 4;
      ctx.setLineDash([24, 14]);
      ctx.beginPath(); ctx.ellipse(site.x, site.y, 171, 123, 0, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      drawQuestEmblem(ctx, site.motif, site.x, site.y, 5.6, alpha(site.accent, 0.66));
    }
    if (region === 'ruins' || (region === 'marsh' && site.type)) {
      ctx.strokeStyle = '#b1a8885e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(site.x, site.y, site.type ? 142 : 88, site.type ? 114 : 56, 0, 0, TAU);
      ctx.stroke();
    }
  }
}

function drawWorkYards(ctx, tile, seed) {
  for (const site of frontierYards(tile.tx, tile.ty)) {
    const [court, cultivated, edge] = QUEST_FRONTIER[site.region].worked;
    const key = seed ^ site.x ^ site.y;
    const side = site.variant % 2 ? 1 : -1;
    const patch = { x: site.x + side * 294, y: site.y - 112 };
    yard(ctx, site, 240, 209, court, key);
    yard(ctx, patch, 195 + site.variant * 7, 115, cultivated, key ^ 18);
    yard(ctx, { x: site.x + side * 204, y: site.y + 90 }, 149, 93, edge, key ^ 37);
  }
}

function drawCoast(ctx, x, y, rng) {
  const size = QUEST_TILE, bottom = y + size, right = x + size;
  const heights = Array.from({ length: 65 }, (_, i) => questShore(x + 16 * i));
  if (Math.min(...heights) > bottom + 12) return;
  const coast = new Path2D();
  coast.moveTo(x, bottom + 2);
  heights.forEach((h, i) => coast.lineTo(x + i * 16, Math.min(bottom, Math.max(y - 2, h))));
  coast.lineTo(right, bottom + 2);
  coast.closePath();
  ctx.fillStyle = QUEST_WATER_COLOR;
  ctx.fill(coast);
  if (Math.max(...heights) > y - 225) {
    for (const [offset, color, width] of [[-9, '#c2b38a94', 4], [7, '#9dbba19b', 3.5], [27, '#79a7a271', 2], [50, '#608f9155', 2], [79, '#659d9f40', 1.2], [119, '#4c838b60', 1.8]]) {
      ctx.beginPath();
      heights.forEach((h, i) => {
        const px = x + 16 * i;
        ctx.lineTo(px, h + offset + Math.sin(px / 54 + offset * 0.08) * 4);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  for (let i = 0; i < 168; i++) {
    const px = rng.range(x, right), py = rng.range(y, bottom);
    if (py < questShore(px) + 6) continue;
    const d = rng.range(13, 59);
    lines(ctx, [[px, py, px + d * 0.6, py - rng.range(1, 5), px + d, py]],
      rng.pick(['#82bcaf59', '#6bada14d', '#11303974', '#18464b67']), rng.range(1, 2.4), style(1.1, false));
  }
}

function poolOutline(p, padding) {
  return blob(Array.from({ length: 38 }, (_, i) => {
    const a = i / 38 * TAU, x = Math.cos(a), y = Math.sin(a);
    const scale = questPoolScale(p, x, y);
    return [p.x + (p.w / 2 + padding) * x * scale, p.y + (p.h / 2 + padding) * y * scale];
  }), 0.67);
}

function drawPool(ctx, p, rng) {
  const rx = p.w / 2, ry = p.h / 2, body = poolOutline(p, 0);
  ctx.fillStyle = material(ctx, 'silt');
  ctx.fill(poolOutline(p, 15));
  ctx.fillStyle = '#294e52';
  ctx.fill(body);
  ctx.strokeStyle = '#788b6d86';
  ctx.lineWidth = 3;
  ctx.stroke(body);
  ctx.save();
  ctx.clip(body);
  ctx.strokeStyle = '#58827578';
  ctx.lineWidth = 8;
  ctx.stroke(poolOutline(p, -6));
  for (let i = 0; i < 46; i++) {
    const x = p.x + rng.range(-rx, rx * 0.8), y = p.y + rng.range(-ry, ry);
    const d = rng.range(12, 44);
    lines(ctx, [[x, y, x + d * 0.4, y - 3, x + d, y]], rng.pick(['#9bb8a85e', '#53786a', '#183a44']), 1.55, style(1, false));
    if (i % 4 === 0) {
      const w = rng.range(3, 9);
      chip(ctx, x - 5, y - 3, w, 2.8, '#668e64');
      line(ctx, '#a3a77b78', 1, x - w * 0.78, y - 3, x + 1, y - 5);
    }
  }
  ctx.restore();
}

function drawPier(ctx, x, y, artSeed) {
  const pier = x + QUEST_TILE / 2, shore = questShore(pier);
  if (!questPier(pier) || y > shore + 440 || y + QUEST_TILE < shore - 220) return;
  ctx.fillStyle = '#152d33b0';
  ctx.fillRect(pier - 103, shore - 186, 214, 610);
  ctx.fillStyle = material(ctx, 'planks');
  ctx.fillRect(pier - 96, shore - 195, 192, 600);
  for (const rail of [-94, 92]) {
    line(ctx, '#352f2c', 5, pier + rail, shore - 190, pier + rail, shore + 406);
    line(ctx, '#b4966d9c', 1.5, pier + rail + 1, shore - 190, pier + rail + 1, shore + 406);
  }
  const s = style(2.4, false);
  const tx = pier - 169, ty = shore + 257;
  const side = makeRng(artSeed ^ (pier | 0)).chance(0.5) ? -1 : 1;
  const hull = (k) => blob([[-31, -92], [-41, -45], [-32, 65], [2, 96], [30, 52], [40, -43], [17, -88]]
    .map(([dx, dy]) => [tx + dx * k + side * dy * 0.1, ty + dy * k]));
  flat(ctx, hull(1.08), '#403635', s);
  flat(ctx, hull(0.86), '#896b50', s);
  flat(ctx, hull(0.67), '#574d46', s);
  for (let i = -65; i < 78; i += 17) {
    const w = 25 - Math.abs(i) * 0.11, px = tx + side * i * 0.1;
    line(ctx, '#b39368', 2, px - w, ty + i, px + w, ty + i);
  }
  lines(ctx, [[tx + 17, ty - 30, pier - 121, ty - 58, pier - 94, ty - 39]], '#c6aa77', 3, s);
}

export function paintQuestGround(tile, seed, density) {
  const { x, y } = tile;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(QUEST_TILE * density);
  canvas.height = Math.ceil(QUEST_TILE * density * TILT);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.scale(canvas.width / QUEST_TILE, canvas.height / QUEST_TILE);
  ctx.translate(-x, -y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const rng = makeRng(tile.seed ^ 0x2d637194);
  land(ctx, tile, seed);
  drawRoads(ctx, tile.roads);
  drawSites(ctx, x, y, seed);
  drawWorkYards(ctx, tile, seed);
  for (const p of tile.solids) if (p.kind === 'pool') drawPool(ctx, p, rng);
  drawCoast(ctx, x, y, rng);
  drawPier(ctx, x, y, seed);
  return canvas;
}
