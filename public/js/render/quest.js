import { DungeonArena } from './dungeon.js';
import { THEMES } from './arena.js';
import { BONE, CANDLE, INK, TILT, alpha } from './art.js';
import { blob, cel, ell, flat, glow, lines, poly, style } from './inkkit.js';
import { paintTerrain, paintDetails } from './terrain.js';
import { makeRng } from '../sim/rng.js';
import { QUEST_BY_ID } from '../sim/quest-data.js';

const HALF = 1100;
const SCENE_SIZE = HALF * 2;
const palette = {
  shore: { soil: '#5d584b', shore: '#8e7b5c', trail: '#aa9a6d', water: '#254644' },
  marsh: { soil: '#434e3d', shore: '#53624c', trail: '#81805a', water: '#263b42' },
  woods: { soil: '#344835', shore: '#576149', trail: '#8a7950', water: '#263d31' },
  quarry: { soil: '#5c5156', shore: '#776865', trail: '#aa9380', water: '#343139' },
};

function shoreline(x) {
  return 635 + 54 * Math.sin(x / 250) + 18 * Math.cos(x / 90);
}

function plankFloor(ctx, rng, x, y, w, h) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#172729';
  ctx.fillRect(-w / 2 - 7, 4, w + 14, h + 7);
  for (let k = 0; k < h; k += 22) {
    ctx.fillStyle = rng.pick(['#57443d', '#674f43', '#735a48', '#7e634c']);
    ctx.fillRect(-w / 2 + rng.range(-2, 2), k, w, Math.min(20, h - k));
    ctx.strokeStyle = '#a07d5c55'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-w / 2 + 4, k + 2); ctx.lineTo(w / 2 - 4, k + 2); ctx.stroke();
    for (const x2 of [-w / 2 + 10, w / 2 - 10]) {
      ctx.fillStyle = '#272431'; ctx.fillRect(x2, k + 8, 3, 3);
    }
  }
  ctx.restore();
}

function buildExpeditionScene(layout, seed) {
  const mission = QUEST_BY_ID[layout.mission];
  const P = palette[mission.terrain];
  const themeId = mission.biome === 'bog' ? 'bog' : mission.biome;
  const theme = THEMES[themeId];
  const rng = makeRng(seed ^ 0x6f3a23);
  const floor = document.createElement('canvas');
  floor.width = floor.height = SCENE_SIZE;
  const ctx = floor.getContext('2d');
  const W = (n) => n + HALF, S = (n) => n;
  const shore = mission.terrain === 'shore';
  const inside = (x, y) => {
    if (shore && y > shoreline(x)) return 0;
    const m = 1 - Math.hypot(Math.max(0, Math.abs(x) - layout.hw), Math.max(0, Math.abs(y) - layout.hh)) / 105;
    return Math.max(0, Math.min(1, m));
  };
  paintTerrain(ctx, SCENE_SIZE, HALF, 1, { id: themeId, seed, inside, res: 0.52, dark: P.water });
  paintDetails(ctx, W, S, themeId, rng, inside, HALF);
  ctx.save();
  ctx.translate(HALF, HALF);
  if (shore) {
    const tide = ctx.createLinearGradient(0, 605, 0, 1030);
    tide.addColorStop(0, '#69a18b58'); tide.addColorStop(1, '#12262c70');
    ctx.fillStyle = tide;
    ctx.beginPath(); ctx.moveTo(-HALF, HALF);
    for (let x = -HALF; x <= HALF; x += 10) ctx.lineTo(x, shoreline(x));
    ctx.lineTo(HALF, HALF); ctx.fill();
    for (let j = 0; j < 7; j++) {
      ctx.lineWidth = j === 1 ? 3 : 1;
      ctx.strokeStyle = j < 3 ? '#b3c9a24d' : '#78a69d35';
      ctx.beginPath();
      for (let x = -HALF; x <= HALF; x += 10) ctx.lineTo(x, shoreline(x) + j * 15 + Math.sin((x + j * 77) / 43) * (2 + j));
      ctx.stroke();
    }
    for (let i = 0; i < 390; i++) {
      const x = rng.range(-HALF, HALF), y = rng.range(shoreline(x) + 5, HALF);
      ctx.strokeStyle = rng.pick(['#9bbfb626', '#86a9a936', '#13292560']);
      const len = rng.range(7, 68);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + len / 2, y - 3, x + len, y); ctx.stroke();
    }
    plankFloor(ctx, rng, 0, 554, 215, 305);
    ctx.save(); ctx.translate(-183, 865); ctx.rotate(-0.12);
    const boat = blob([[-132, -18], [43, -61], [135, -16], [97, 40], [-53, 52], [-124, 22]]);
    ctx.lineWidth = 8; ctx.strokeStyle = '#19232b'; ctx.stroke(boat);
    ctx.fillStyle = '#67463f'; ctx.fill(boat);
    ctx.clip(boat);
    plankFloor(ctx, rng, 0, -55, 271, 123);
    ctx.restore();
  } else {
    ctx.fillStyle = alpha(P.soil, 0.27);
    ctx.fillRect(-HALF, -HALF, SCENE_SIZE, SCENE_SIZE);
  }

  const route = [{ x: 0, y: shore ? 550 : 850 }, ...mission.stages];
  const drawTrail = (points, width, color) => {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color;
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      ctx.quadraticCurveTo(a.x * 0.65 + b.x * 0.35 + 35, (a.y + b.y) / 2, b.x, b.y);
    }
    ctx.stroke();
  };
  drawTrail(route, 125, alpha(P.shore, 0.52));
  drawTrail(route, 83, alpha(P.trail, 0.35));
  drawTrail(route, 24, alpha(P.trail, 0.17));
  if (mission.branch) drawTrail([route[1], mission.branch.stage], 45, alpha(P.trail, 0.25));

  for (let i = 0; i < 800; i++) {
    const x = rng.range(-layout.hw, layout.hw), y = rng.range(-layout.hh, layout.hh);
    if (inside(x, y) < 0.8) continue;
    const r = rng.range(1.6, 5.1);
    ctx.fillStyle = rng.pick([alpha(P.trail, 0.27), '#27283168', '#abad823c']);
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.54, rng.range(0, 3), 0, Math.PI * 2); ctx.fill();
  }

  const props = [];
  const slot = (kind, x, y, size = 1) => props.push({ kind, x, y, size });
  if (shore) {
    for (const x of [-103, 103]) for (const y of [586, 658, 736, 825]) slot('pier', x, y, (y === 586 || y === 736) ? 1 : 0.75);
    for (const x of [-503, 417, 510]) for (let i = 0; i < 3; i++) slot('reed', x + i * 21, shoreline(x) - i * 20, rng.range(0.65, 1.4));
    slot('wreck', 493, 308, 1.25);
    slot('wreck', -443, 585, 0.9);
    slot('mast', -171, 852, 1);
  }
  for (let i = 0; i < 64; i++) {
    const x = rng.range(-670, 670), y = rng.range(-900, 700);
    if (inside(x, y) < 0.9 || Math.abs(x) < 140 || route.some((p) => Math.hypot(x - p.x, y - p.y) < 175)) continue;
    const kind = mission.terrain === 'woods' ? 'alder' : mission.terrain === 'quarry' ? 'chalk' : 'reed';
    slot(rng.chance(0.18) ? 'chalk' : kind, x, y, rng.range(0.65, 1.45));
  }
  for (const p of route.slice(1)) slot('beacon', p.x + 79, p.y + 100, 1);
  return { floor, half: HALF, props, theme, outdoors: true };
}

export class QuestArena extends DungeonArena {
  setRoom(dungeonId, layout, seed) {
    this.dungeonId = dungeonId;
    this.layout = layout;
    this.scene = buildExpeditionScene(layout, seed);
    this.reset(false);
    this.boltTrails.clear();
    if (this.world) this.updateCamera(1, true);
  }

  updateCamera(dt, snap = false) {
    const mine = this.world?.fighters[this.opts.mine];
    if (!mine) return;
    const c = this.cam;
    const k = snap ? 1 : 1 - Math.exp(-dt * 4);
    const zoom = Math.min(1.37, Math.max(0.68, this.W / 835), this.H / 470);
    c.x += (mine.x - c.x) * k;
    c.y += (mine.y - c.y - 70) * k;
    c.zoom += (zoom - c.zoom) * k;
  }

  drawGroundMarks(ctx, world) {
    super.drawGroundMarks(ctx, world);
    const q = world.quest;
    if (!q) return;
    if (world.phase === 'walk') {
      ctx.strokeStyle = alpha(CANDLE, 0.31 + 0.12 * Math.sin(this.time * 4));
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(q.x, q.y, 45, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = alpha(CANDLE, 0.16);
      ctx.beginPath(); ctx.arc(q.x, q.y, 58, 0, Math.PI * 2); ctx.stroke();
    }
    for (const drop of q.drops) {
      if (drop.side !== this.opts.mine) continue;
      const g = ctx.createRadialGradient(drop.x, drop.y, 0, drop.x, drop.y, 53);
      g.addColorStop(0, '#f7c76373'); g.addColorStop(1, '#f7c76300');
      ctx.fillStyle = g; ctx.fillRect(drop.x - 53, drop.y - 53, 106, 106);
      const y = drop.y - 13 + Math.sin(this.time * 5 + drop.id) * 5;
      flat(ctx, poly([[drop.x - 9, y], [drop.x, y - 16], [drop.x + 9, y], [drop.x, y + 16]]), CANDLE, style(2, false));
      ctx.fillStyle = BONE; ctx.fillRect(drop.x - 1, y - 6, 2, 10);
    }
  }

  drawProp(ctx, prop) {
    const { kind, size, x, y } = prop;
    const [sx, sy] = this.project(x, y, 0);
    const z = size * this.cam.zoom;
    if (sx < -170 || sx > this.W + 170 || sy < -70 || sy > this.H + 195) return;
    const S = style(1.4, false);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(z, z);
    ctx.fillStyle = '#141b214e';
    ctx.beginPath(); ctx.ellipse(5, 2, kind === 'alder' ? 42 : 25, 6 * TILT, 0, 0, Math.PI * 2); ctx.fill();
    if (kind === 'pier' || kind === 'beacon' || kind === 'mast') {
      const h = kind === 'mast' ? 105 : kind === 'beacon' ? 64 : 47;
      cel(ctx, poly([[-7, 0], [-6, -h], [4, -h - 3], [8, 0]]), '#715747', S);
      lines(ctx, [[-2,-4,0,-h+10], [4,-8,2,-h+7]], '#bd9267', 0.8, S);
      if (kind === 'mast') {
        cel(ctx, poly([[2,-99],[76,-71],[54,-47],[0,-55]]), '#837660', S);
        lines(ctx, [[7,-96,34,-75,54,-54]], '#38343d', 1.2, S);
      } else if (size >= 1) {
        const flicker = 0.84 + 0.16 * Math.sin(this.time * 8 + x);
        glow(ctx, 0, -h - 9, 76, '#f5b956', flicker * 0.78);
        flat(ctx, poly([[-9,-h],[-7,-h-19],[6,-h-19],[9,-h]]), '#e9a951', S, 1.8);
        cel(ctx, poly([[-11,-h-18],[0,-h-26],[10,-h-18]]), '#67473f', S);
        lines(ctx, [[0,-h-16,0,-h-2]], INK, 1.4, S);
      }
    } else if (kind === 'alder') {
      cel(ctx, poly([[-12,0],[-5,-41],[-8,-73],[5,-88],[9,-44],[16,-62],[23,-66],[13,-36],[11,0]]), '#5f5043', S);
      const canopy = blob([[-56,-68],[-54,-99],[-28,-140],[12,-139],[46,-115],[54,-84],[27,-65],[-7,-66]]);
      cel(ctx, canopy, '#415b46', S, 7, 3);
      lines(ctx, [[1,-5,2,-66],[-44,-90,-20,-117,-2,-118],[20,-125,34,-110,42,-88]], '#82916b', 1.2, S);
    } else if (kind === 'chalk') {
      cel(ctx, poly([[-32,-1],[-22,-22],[-8,-41],[19,-35],[34,-14],[24,1]]), '#8a8177', S, 5, 2);
      lines(ctx, [[-19,-20,-2,-24,12,-34],[-6,-6,11,-17,28,-14]], '#514c53', 1.1, S);
    } else if (kind === 'wreck') {
      cel(ctx, poly([[-47,0],[-24,-21],[9,-49],[43,-40],[31,-15],[4,-3]]), '#665042', S);
      lines(ctx, [[-33,-4,-14,-15,24,-41],[-20,-5,12,-21,34,-37],[-3,-6,17,-15,31,-25]], '#a48161', 1.6, S);
    } else {
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 6, h = 20 + (i * 13 % 29), sway = Math.sin(this.time * 1.5 + i + prop.x) * 4;
        lines(ctx, [[x * 0.55,0,x,-h/2,x+sway+4,-h]], i % 2 ? '#8a9260' : '#62754d', 1.75, S);
        if (i % 3 === 0) flat(ctx, ell(x+sway+4,-h,2.7,6.8,0.25), '#635241', S, 0.7);
      }
    }
    ctx.restore();
  }
}

export function drawQuestChart(canvas, missions, unlocked, completed) {
  const g = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const X = (p) => p * w / 100, Y = (p) => p * h / 100;
  const rng = makeRng(1421);
  const coast = (p) => 86 - p * 0.49 + 7 * Math.sin(p / 6.4) + 9 * Math.sin(p / 15);
  const water = g.createLinearGradient(0, 0, w, h);
  water.addColorStop(0, '#273936'); water.addColorStop(1, '#1b3035');
  g.fillStyle = water; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 430; i++) {
    const x = rng.range(0, 100), y = rng.range(0, 100);
    const gap = coast(x);
    if (y < gap) continue;
    g.strokeStyle = rng.chance(0.25) ? '#91aca026' : '#adc0a114';
    g.lineWidth = rng.range(0.8, 2);
    g.beginPath(); g.moveTo(X(x), Y(y)); g.lineTo(X(x + rng.range(0.8, 6)), Y(y)); g.stroke();
  }
  const land = g.createLinearGradient(0, 0, 0, h);
  land.addColorStop(0, '#656457'); land.addColorStop(0.48, '#536344'); land.addColorStop(1, '#857252');
  const marsh = blob([[X(60),Y(78)],[X(62),Y(68)],[X(71),Y(61)],[X(85),Y(64)],[X(88),Y(73)],[X(82),Y(81)],[X(68),Y(84)]]);
  g.fillStyle = '#526b5b'; g.fill(marsh);
  g.strokeStyle = '#aaa57b75'; g.lineWidth = 2; g.stroke(marsh);
  g.save(); g.clip(marsh);
  for (let i = 0; i < 78; i++) {
    const x = X(rng.range(60, 89)), y = Y(rng.range(60, 85));
    g.strokeStyle = rng.pick(['#293e41a1', '#96a77583', '#c1b58c50']);
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 5, y - 2, x + rng.range(7, 19), y); g.stroke();
  }
  g.restore();
  g.fillStyle = land;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0);
  for (let x = 100; x >= 0; x -= 0.5) g.lineTo(X(x), Y(coast(x)));
  g.closePath(); g.fill();
  for (let i = -5; i <= 10; i += 2.5) {
    g.strokeStyle = i === 0 ? '#c5ae7977' : '#a6ad7d37';
    g.lineWidth = i === 0 ? 3 : 1.15;
    g.beginPath();
    for (let x = 0; x <= 100; x += 0.5) g.lineTo(X(x), Y(coast(x) + i + Math.sin(x * 2.1 + i) * 0.25));
    g.stroke();
  }
  for (let i = 0; i < 1300; i++) {
    const x = rng.range(1, 99), y = rng.range(1, 99);
    if (y >= coast(x) - 1) continue;
    const r = rng.range(0.7, 2.6);
    g.fillStyle = rng.pick(['#25232c45', '#e6c68d32', '#a7b37b48', '#192e2a34']);
    g.beginPath(); g.ellipse(X(x), Y(y), r * 1.6, r, rng.range(0, 3), 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 27; i++) {
    const x = rng.range(3, 95), y = rng.range(5, coast(x) - 5);
    const broad = y < 30, size = rng.range(9, broad ? 30 : 19), sx = X(x), sy = Y(y);
    g.fillStyle = broad ? '#b7a18c4b' : '#253e367d';
    g.strokeStyle = '#293634a9'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(sx - size, sy); g.lineTo(sx + size * 0.14, sy - size * 1.5);
    g.lineTo(sx + size * 0.65, sy - size * 0.72); g.lineTo(sx + size, sy); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#d0bd8f44';
    g.beginPath(); g.moveTo(sx + size * 0.14, sy - size * 1.5); g.lineTo(sx + size * 0.03, sy - size * 0.32); g.stroke();
  }
  for (const m of missions) {
    for (const id of m.needs) {
      const a = QUEST_BY_ID[id].at, b = m.at;
      g.save();
      g.strokeStyle = unlocked.includes(m.id) ? '#edc577b3' : '#d1b98b64';
      g.lineWidth = completed.includes(m.id) ? 3.5 : 2.4;
      if (!completed.includes(m.id)) g.setLineDash([4, 7]);
      g.beginPath(); g.moveTo(X(a[0]), Y(a[1]));
      g.bezierCurveTo(X(a[0] + 9), Y(a[1] - 12), X(b[0] - 12), Y(b[1] + 12), X(b[0]), Y(b[1]));
      g.stroke(); g.restore();
    }
  }
  const cx = X(13), cy = Y(23), r = w * 0.055;
  g.strokeStyle = '#dfc7918a'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#e4cb91ad';
  g.beginPath(); g.moveTo(cx, cy - r * 1.42); g.lineTo(cx + r * 0.23, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r * 0.23, cy); g.fill();
  g.beginPath(); g.moveTo(cx - r * 0.77, cy); g.lineTo(cx, cy - r * 0.21); g.lineTo(cx + r * 0.77, cy); g.lineTo(cx, cy + r * 0.21); g.fill();
  g.fillStyle = '#182425';
  g.beginPath(); g.arc(cx, cy, 3.5, 0, Math.PI * 2); g.fill();
}
