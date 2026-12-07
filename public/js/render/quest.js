import { DungeonArena } from './dungeon.js';
import { THEMES } from './arena.js';
import { BONE, INK, TILT, alpha } from './art.js';
import { cel, flat, lines, poly, style, TAU } from './inkkit.js';
import { paintQuestGround, questFloorColor } from './quest-ground.js';
import { createQuestPropCache, drawQuestPropLife } from './quest-props.js';
import { makeRng } from '../sim/rng.js';
import { QUEST_HALF, QUEST_LANDMARKS, QUEST_RADIUS, QUEST_REGIONS, QUEST_TILE, questRegion, questShore, questWater } from '../sim/quest-data.js';
import { questPropDepth, questPropWidth } from '../sim/quest-scenery.js';
import { HOLD_HALF_H, HOLD_HALF_W, QUEST_RAID_RADIUS, QUEST_RAID_SITES, QUEST_SCALE, QUEST_STONE_RADIUS, QUEST_STRONGHOLDS, QUEST_TIDESTONES } from '../sim/quest-sites.js';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const CACHE_BYTES = 118 * 1024 * 1024;
const propDepth = (p) => p.hit ? p.y + p.hit.h * 0.36 : p.y;

export class QuestArena extends DungeonArena {
  constructor(canvas, opts = {}) {
    super(canvas, opts);
    this.tiles = new Map();
    this.guide = null;
    this.guides = [];
    this.water = [];
    this.propSprite = createQuestPropCache(this.dpr);
    this.scene = { props: [], theme: THEMES.bog, outdoors: true };
    this.quest = { id: 0, stones: new Set(), attune: null, raid: null, hostile: false };
    this.bubbles = new Map();
  }

  say(id, text) { this.bubbles.set(id, { text, until: this.time + 6.5 }); }

  setTerrain(map) {
    if (this.map?.seed === map.seed) return;
    this.map = map;
    this.tiles.clear();
  }

  updateCamera(dt, snap = false) {
    if (!this.guide) return;
    const c = this.cam, guide = this.guide;
    const zoom = clamp(Math.min(this.W / 1060, this.H / 573), 0.56, 1.07);
    const k = snap ? 1 : 1 - Math.exp(-dt * 10);
    c.x += (guide.x - c.x) * k;
    c.y += (guide.y - c.y) * k;
    c.zoom += (zoom - c.zoom) * k;
  }

  drawFloor(ctx) {
    if (!this.map) return;
    const c = this.cam;
    const width = this.W / (2 * c.zoom), height = this.H / (2 * c.zoom * TILT);
    const density = Math.max(1.15, this.dpr * 1.06);
    const wanted = [];
    this.map.forTiles(c.x, c.y, Math.max(width, height) + QUEST_TILE * 0.78, (tile) => {
      const dx = Math.abs(c.x - tile.x - QUEST_TILE / 2), dy = Math.abs(c.y - tile.y - QUEST_TILE / 2);
      if (dx > width + QUEST_TILE || dy > height + QUEST_TILE) return;
      wanted.push({ tile, distance: dx * dx + dy * dy, seen: dx < width + QUEST_TILE / 2 + 10 && dy < height + QUEST_TILE / 2 + 10 });
    });
    wanted.sort((a, b) => Number(b.seen) - Number(a.seen) || a.distance - b.distance);
    const props = [], water = [];
    const nearest = new Set();
    let budget = this.tiles.size ? 1 : 4;
    for (const { tile, seen } of wanted) {
      nearest.add(tile.key);
      let art = this.tiles.get(tile.key);
      if (!art && budget > 0) {
        budget--;
        art = paintQuestGround(tile, this.map.seed, density);
        this.tiles.set(tile.key, art);
      }
      if (seen) {
        if (art) ctx.drawImage(art, tile.x, tile.y, QUEST_TILE + 0.12, QUEST_TILE + 0.12);
        else { ctx.fillStyle = questFloorColor(tile.region); ctx.fillRect(tile.x, tile.y, QUEST_TILE, QUEST_TILE); }
      }
      for (const prop of tile.props) {
        if (Math.abs(prop.x - c.x) > width + 143 || Math.abs(prop.y - c.y) > height + 256) continue;
        props.push({ y: propDepth(prop), art: prop });
      }
      for (const b of tile.solids) {
        if (b.kind === 'prop' || Math.abs(b.x - c.x) > width + b.w / 2 + 36 ||
          Math.abs(b.y - c.y) > height + b.h / 2 + 177) continue;
        if (b.kind === 'pool') water.push(b);
        else props.push({ solid: b, y: b.y + b.h / 2 });
      }
    }
    const cacheLimit = Math.max(9, Math.floor(CACHE_BYTES / (QUEST_TILE ** 2 * density ** 2 * TILT * 4)));
    if (this.tiles.size > cacheLimit) {
      for (const key of this.tiles.keys()) {
        if (!nearest.has(key)) this.tiles.delete(key);
        if (this.tiles.size <= cacheLimit) break;
      }
    }
    this.water = water;
    this.scene.props = props;
    this.scene.theme = THEMES[QUEST_REGIONS[questRegion(c.x, c.y)].theme];
  }

  drawWaterLife(ctx) {
    ctx.lineWidth = 1.75;
    for (const pool of this.water) {
      for (let i = 0; i < 3; i++) {
        const phase = (this.time * 0.23 + i / 3 + (pool.x % 27 + 27) / 70) % 1;
        const x = pool.x + (i - 1) * pool.w * 0.24, y = pool.y + Math.sin(i * 9) * pool.h * 0.21;
        ctx.strokeStyle = alpha('#c3dfbc', Math.sin(phase * Math.PI) * 0.38);
        ctx.beginPath();
        ctx.ellipse(x, y, 3 + phase * 22, 2 + phase * 9, 0, 0, TAU);
        ctx.stroke();
      }
    }
    if (Math.abs(this.cam.y - questShore(this.cam.x)) > 1390) return;
    const first = Math.floor((this.cam.x - this.W / this.cam.zoom) / 57) * 57;
    for (let i = 0; i < this.W / this.cam.zoom / 27; i++) {
      const x = first + i * 57;
      const t = this.time * 0.72 + x * 0.011;
      const y = questShore(x) + 24 + (Math.sin(t) + 1) * 23;
      if (!questWater(x - 22, y) || !questWater(x + 26, y)) continue;
      lines(ctx, [[x - 21, y + 3, x + 4, y - 3, x + 24, y + 1]], alpha('#b4dcc9', 0.11 + (1 + Math.sin(t)) * 0.13), 1.9, style(1, false));
    }
  }

  drawGroundMarks(ctx, world) {
    this.drawWaterLife(ctx);
    super.drawGroundMarks(ctx, world);
    const show = (x, y, color, radius) => {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = alpha(color, 0.78);
      ctx.fillStyle = alpha(color, 0.07);
      ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = alpha(color, 0.28);
      ctx.beginPath(); ctx.arc(x, y, radius - 7, 0, TAU); ctx.stroke();
    };
    const q = this.quest, c = this.cam;
    const seen = (p, r) => Math.abs(p.x - c.x) < this.W / c.zoom + r && Math.abs(p.y - c.y) < this.H / c.zoom + r;
    for (const stone of QUEST_TIDESTONES) {
      if (!seen(stone, 200)) continue;
      const lit = q.stones.has(stone.id), pulse = 0.5 + 0.5 * Math.sin(this.time * 2.1 + stone.id);
      show(stone.x, stone.y, lit ? '#9fe6d2' : '#e6d6a4', QUEST_STONE_RADIUS);
      ctx.fillStyle = alpha(lit ? '#8fe0cc' : '#f0dc9c', lit ? 0.10 + pulse * 0.07 : 0.03 + pulse * 0.05);
      ctx.beginPath(); ctx.arc(stone.x, stone.y, 62 + pulse * 9, 0, TAU); ctx.fill();
      if (q.attune?.[0] === stone.id) {
        ctx.strokeStyle = '#f6ecc4';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(stone.x, stone.y, QUEST_STONE_RADIUS - 16, -TAU / 4, -TAU / 4 + TAU * q.attune[1]); ctx.stroke();
      }
    }
    const raid = q.raid && QUEST_RAID_SITES[q.raid[0]];
    if (raid && seen(raid, QUEST_RAID_RADIUS)) {
      const beat = 0.5 + 0.5 * Math.sin(this.time * 3.3);
      show(raid.x, raid.y, '#e0606c', QUEST_RAID_RADIUS);
      ctx.strokeStyle = alpha('#f08a8a', 0.20 + beat * 0.30);
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(raid.x, raid.y, QUEST_RAID_RADIUS - 26 - beat * 16, 0, TAU); ctx.stroke();
    }
    for (const [x, y, radius, , , foe] of this.guides) show(x, y, foe ? '#e8707c' : '#a6a8ba', radius);
    if (this.guide) {
      const { x, y } = this.guide;
      show(x, y, q.hostile ? '#f0a070' : '#c2e9bb', QUEST_RADIUS);
      ctx.fillStyle = '#d0ecb9a6';
      ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU); ctx.fill();
    }
  }

  // Speech sits above the squad that said it, in screen space.
  drawBubbles(ctx) {
    const circles = this.guides.map(([x, y, , , id]) => [x, y, id]);
    if (this.guide) circles.push([this.guide.x, this.guide.y, this.quest.id]);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.font = '600 14px "Alegreya Sans", system-ui, sans-serif';
    for (const [x, y, id] of circles) {
      const bubble = this.bubbles.get(id);
      if (!bubble) continue;
      const left = bubble.until - this.time;
      if (left <= 0) { this.bubbles.delete(id); continue; }
      const [sx, bottom] = this.project(x, y, 150);
      if (sx < -200 || sx > this.W + 200 || bottom < 0 || bottom > this.H + 120) continue;
      const rows = [''];
      for (const word of bubble.text.split(' ')) {
        const next = rows.at(-1) ? `${rows.at(-1)} ${word}` : word;
        if (ctx.measureText(next).width > 220 && rows.at(-1)) rows.push(word);
        else rows[rows.length - 1] = next;
      }
      const width = Math.min(250, Math.max(...rows.map((row) => ctx.measureText(row).width))) + 22;
      const height = rows.length * 17 + 13;
      ctx.globalAlpha = clamp(left / 0.6, 0, 1);
      ctx.fillStyle = '#f1e7c9';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(sx - width / 2, bottom - height, width, height, 9);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx - 7, bottom - 1); ctx.lineTo(sx, bottom + 9); ctx.lineTo(sx + 7, bottom - 1);
      ctx.fill(); ctx.stroke();
      ctx.fillRect(sx - 6, bottom - 3, 12, 3);
      ctx.fillStyle = '#231a26';
      rows.forEach((row, i) => ctx.fillText(row, sx, bottom - height + 19 + i * 17, 250));
    }
    ctx.restore();
  }

  drawSquadNames(ctx) {
    this.drawBubbles(ctx);
    if (!this.guides.length) return;
    ctx.save();
    ctx.font = '700 14px "Alegreya Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.fillStyle = BONE;
    const placed = [];
    for (const [x, y, radius, name, , foe] of this.guides) {
      if (!name) continue;
      ctx.fillStyle = foe ? '#f2a0a8' : BONE;
      const [sx, foot] = this.project(x, y + radius, 0);
      let sy = foot + 5;
      if (sx < -90 || sx > this.W + 90 || sy < -18 || sy > this.H) continue;
      const half = ctx.measureText(name).width / 2 + 4;
      const left = sx - half, right = sx + half;
      // Squads can share a camp and stand on the same spot.
      let overlap;
      while ((overlap = placed.find((label) => left < label.right && right > label.left && Math.abs(sy - label.y) < 16))) {
        sy = overlap.y + 16;
      }
      placed.push({ left, right, y: sy });
      ctx.strokeText(name, sx, sy);
      ctx.fillText(name, sx, sy);
    }
    ctx.restore();
  }

  drawBarrier(ctx, b) {
    if (b.kind === 'boulder') {
      this.drawProp(ctx, { art: { kind: 'rock', x: b.x, y: b.y, size: 1.62, variant: Math.abs(b.x | 0) % 10 } });
      return;
    }
    const cliff = b.kind === 'cliff';
    const h = b.high ? b.high * (cliff ? 1.25 : 1) : cliff ? 103 : 53, n = Math.ceil(b.w / (cliff ? 83 : 63));
    const left = b.x - b.w / 2, front = b.y + b.h / 2, back = b.y - b.h / 2;
    const s = style(1.35, false);
    const paintCol = (i) => cliff ? (i % 2 ? '#736b60' : '#82796c') : (i % 2 ? '#686c64' : '#76776b');
    for (let i = 0; i < n; i++) {
      const x1 = left + b.w * i / n, x2 = left + b.w * (i + 1) / n;
      const h1 = h + Math.sin(b.x + i * 13) * (cliff ? 13 : 5);
      const h2 = h + Math.sin(b.x + (i + 1) * 13) * (cliff ? 13 : 5);
      const a = this.project(x1, front, 0), d = this.project(x2, front, 0);
      const u = this.project(x1, front, h1), v = this.project(x2, front, h2);
      const t1 = this.project(x1, back, h1), t2 = this.project(x2, back, h2);
      const color = paintCol(i);
      cel(ctx, poly([u, v, d, a]), color, s, 3.5, 1.4);
      cel(ctx, poly([t1, t2, v, u]), cliff ? '#a79b7f' : '#858779', s, 2.7, 1.2);
      const along = Math.max(1, Math.ceil(b.h / 45));
      const edgeAt = (from, to, k) => [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
      for (let j = 0; j < along; j++) {
        const end = (j + 1) / along, start = j / along;
        const q = edgeAt(t1, u, start), r = edgeAt(t2, v, start), m = edgeAt(t2, v, end), p = edgeAt(t1, u, end);
        if (!cliff || j % 2 === 0) {
          ctx.fillStyle = (i + j) % 3 === 0 ? '#b0aa8c50' : (i - j) % 2 ? '#54595052' : '#6b775c4a';
          ctx.fill(poly([q, r, m, p]));
        }
        const slip = Math.sin(b.x + i * 11 + j * 7) * 0.18;
        const k = 0.40 + slip;
        const seam0 = edgeAt(q, r, k), seam1 = edgeAt(p, m, k + (cliff ? 0.17 : -0.07));
        lines(ctx, [[q[0], q[1], r[0], r[1]], [seam0[0], seam0[1], seam1[0], seam1[1]],
          [q[0] + 3, q[1] + 3, r[0] - 4, r[1] + 3]], cliff ? '#6c65547e' : '#51594e9d', 1.18, s);
        if ((i + j) % 3 === 1) {
          const tip = edgeAt(seam0, seam1, 0.48);
          ctx.fillStyle = '#667c57b0';
          ctx.fill(poly([[q[0] + 1, q[1] + 1], [tip[0], tip[1] - 4], [tip[0] + 3, tip[1] + 5], [p[0] + 2, p[1] - 2]]));
        }
      }
      if (cliff) {
        lines(ctx, [[u[0] + 7, u[1] + 15, v[0] - 6, v[1] + 28],
          [u[0], u[1] + 34, v[0], v[1] + 43], [u[0] + 5, a[1] - 17, d[0] - 5, d[1] - 10],
          [(u[0] + v[0]) / 2, u[1] + 13, (u[0] + v[0]) / 2 + 5, a[1] - 21]], '#403f3b90', 1.45, s);
      } else {
        for (let row = 1; row <= 3; row++) {
          const y1 = a[1] + (u[1] - a[1]) * row / 4, y2 = d[1] + (v[1] - d[1]) * row / 4;
          const f = (i + row) % 2 ? 0.32 : 0.66, x = a[0] + (d[0] - a[0]) * f;
          lines(ctx, [[a[0] + 1, y1, d[0] - 1, y2], [x, y1 + (y2 - y1) * f, x + 0.6, y1 + (y2 - y1) * f - (a[1] - u[1]) / 4]], '#454944', 1.35, s);
        }
        lines(ctx, [[t1[0] + 2, t1[1] + 2, u[0] + 3, u[1] - 1], [t1[0] + 7, t1[1] + 2, t2[0] - 4, t2[1] + 2]], '#b0ad9590', 1.05, s);
      }
      if (i === n - 1) {
        cel(ctx, poly([t2, v, d, this.project(x2, back, 0)]), color, s, 3.6, 1.5);
      }
    }
  }

  drawProp(ctx, entry) {
    if (entry.solid) { this.drawBarrier(ctx, entry.solid); return; }
    const { kind, size, variant, x, y } = entry.art;
    const [sx, sy] = this.project(x, y, 0);
    if (sx < -140 || sx > this.W + 140 || sy < -40 || sy > this.H + 226) return;
    const z = size * this.cam.zoom;
    const scaleX = z * questPropWidth(variant), scaleY = z * questPropDepth(variant);
    const { canvas, half, height, width, fullHeight } = this.propSprite(kind, variant);
    ctx.drawImage(canvas, sx - half * scaleX, sy - height * scaleY, width * scaleX, fullHeight * scaleY);
    if (kind === 'lantern' || kind === 'fire' || (variant % 4 === 0 && (kind === 'fungi' || kind === 'shrub' || kind === 'reed'))) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(scaleX, scaleY);
      drawQuestPropLife(ctx, kind, variant, this.time, Math.abs((x * 0.031 + y * 0.073) % 37));
      ctx.restore();
    }
  }
}

export function drawQuestChart(canvas) {
  const g = canvas.getContext('2d'), edge = QUEST_HALF;
  const w = canvas.width, h = canvas.height, rng = makeRng(92851);
  const X = (x) => (x + edge) * w / (edge * 2);
  const Y = (y) => (y + edge) * h / (edge * 2);
  g.fillStyle = '#253f46'; g.fillRect(0, 0, w, h);
  const K = QUEST_SCALE, cell = 208 * K;
  for (let y = -edge; y < edge; y += cell) for (let x = -edge; x < edge; x += cell) {
    if (y > questShore(x)) continue;
    const col = QUEST_REGIONS[questRegion(x, y)].color;
    g.fillStyle = alpha(col, 0.70 + 0.17 * rng.next());
    g.fillRect(X(x), Y(y), (cell + 1) * w / (edge * 2), (cell + 1) * h / (edge * 2));
  }
  for (let band = -3; band <= 4; band++) {
    g.strokeStyle = band === 0 ? '#d0b47e9d' : '#a3bdad45';
    g.lineWidth = band === 0 ? 2.8 : 1;
    g.beginPath();
    for (let x = -edge; x <= edge; x += 129 * K) g.lineTo(X(x), Y(questShore(x) + band * 186 * K + Math.sin(x / 217 / K) * 31 * K));
    g.stroke();
  }
  for (let i = 0; i < 1370; i++) {
    const x = rng.range(-edge, edge), y = rng.range(-edge, edge);
    g.fillStyle = y > questShore(x) ? '#a2c8bd32' : rng.pick(['#292d2c5f', '#e4c68933', '#bdcf8746']);
    g.fillRect(X(x), Y(y), rng.range(1.2, y > questShore(x) ? 12 : 4), rng.range(1, 2.4));
  }
  for (let i = 0; i < 60; i++) {
    const x = rng.range(-edge, edge), y = rng.range(-edge, 7100 * K);
    if (i % 3 === 0 && questRegion(x, y) === 'marsh') continue;
    const sx = X(x), sy = Y(y), n = rng.range(4, questRegion(x, y) === 'chalk' ? 22 : 15);
    flat(g, poly([[sx - n, sy], [sx - n * 0.1, sy - n * 1.3], [sx + n, sy + n * 0.1]]),
      questRegion(x, y) === 'chalk' ? '#a79783' : '#435b4c', style(1.2, false), 1.2);
  }
  for (const { x, y } of QUEST_RAID_SITES) {
    g.strokeStyle = '#d9838ab8'; g.lineWidth = 1.4;
    g.setLineDash([3, 3]);
    g.beginPath(); g.arc(X(x), Y(y), 9, 0, TAU); g.stroke();
    g.setLineDash([]);
  }
  for (const { x, y } of QUEST_TIDESTONES) {
    g.fillStyle = '#bfe9dccc';
    g.beginPath(); g.arc(X(x), Y(y), 2.6, 0, TAU); g.fill();
  }
  for (const { x, y } of QUEST_STRONGHOLDS) {
    const a = X(x), b = Y(y), rw = Math.max(9, HOLD_HALF_W * w / (edge * 2)), rh = Math.max(7, HOLD_HALF_H * h / (edge * 2));
    flat(g, poly([[a - rw, b - rh], [a + rw, b - rh], [a + rw, b + rh], [a - rw, b + rh]]), '#5b4a52', style(1.4, false), 1.2);
    flat(g, poly([[a - rw * 0.45, b - rh * 0.6], [a + rw * 0.45, b - rh * 0.6], [a + rw * 0.45, b + rh * 0.3], [a - rw * 0.45, b + rh * 0.3]]), '#d98f6c', style(1.1, false), 1);
  }
  for (const { x, y } of QUEST_LANDMARKS) {
    const a = X(x), b = Y(y);
    flat(g, poly([[a, b - 7], [a + 6, b], [a, b + 7], [a - 6, b]]), '#dca676', style(1.25, false), 1.2);
  }
  const cx = 54, cy = h - 46;
  g.strokeStyle = '#d2c59089'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(cx, cy, 23, 0, TAU); g.stroke();
  flat(g, poly([[cx, cy - 31], [cx + 6, cy], [cx, cy + 20], [cx - 6, cy]]), '#ead7b2', style(1.5, false), 1);
  g.fillStyle = '#0d222d';
  g.beginPath(); g.arc(cx, cy, 3, 0, TAU); g.fill();
}
