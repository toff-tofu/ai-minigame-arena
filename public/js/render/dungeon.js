// Draws a dungeon room in the same hand as the ring: a 3/4 view of a walled
// chamber of the dungeon's biome, its traps and breakables, monsters and
// everything they throw. Builds on Arena for the camera, particles, decals,
// vessels and spell effects, and adds what only dungeons have.
//
// Danger is always blood red: a red mark on the floor is where something is
// about to land, and the brighter it fills the sooner it lands.

import { Arena, THEMES } from './arena.js';
import { AIR_KINDS, drawArcanaItem, drawArcanaOver, cageThorns } from './arcana-art.js';
import { drawCreature } from './creatures.js';
import { BOSS_HEIGHT } from './bosses.js';
import { INK, BONE, BLOOD, CANDLE, WISP, TILT, alpha, mix, shade3 } from './art.js';
import { DUNGEON_BY_ID, ALL } from '../sim/bestiary.js';
import { DOORS } from '../sim/delve-doors.js';
import { DOOR_X } from '../sim/dungeon.js';
import { trapState } from '../sim/monsters.js';
import { makeRng } from '../sim/rng.js';
import { paintTerrain, paintDetails } from './terrain.js';
import { play } from '../audio.js';

const TAU = Math.PI * 2;
const FLOOR_HALF = 700;
const FLOOR_SCALE = 1.25;
const BOLT_HEIGHT = 22;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const RED = '#e0303f';
const DANGER = '#c4263d';

// What each projectile, pool and strike looks like.
const LOOKS = {
  orb: { core: '#ffd0d4', glow: '#e0303f' },
  spore: { core: '#eaffc8', glow: '#9fd06a' },
  ember: { core: '#fff0c0', glow: '#ff8a3a' },
  fire: { core: '#fff0c0', glow: '#ff6a2a' },
  magma: { core: '#ffcf6a', glow: '#ff4a1a' },
  shard: { core: '#ffffff', glow: '#7fe8ff' },
  snow: { core: '#ffffff', glow: '#bfe6ff' },
  skull: { core: '#ead7b2', glow: '#f4c56a' },
  bubble: { core: '#e8ffd0', glow: '#c6f07a' },
  feather: { core: '#e6d0ff', glow: '#9a6ad8' },
  arrow: { core: '#ead7b2', glow: '#e0303f' },
  bottle: { core: '#d8ffb0', glow: '#6a9a5a' },
  web: { core: '#ffffff', glow: '#bfe6ff' },
};
const lookOf = (k) => LOOKS[k] || LOOKS.orb;
const STRIKE_COLOR = { thorn: '#5d7a3a', spike: '#c8c0b0', ice: '#bfe6ff', icicle: '#bfe6ff', tentacle: '#5a3a6a', hand: '#d9cfb8', reed: '#5c7a48', spore: '#9fd06a', fire: '#ff8a3a', pillar: '#ff8a3a', rune: '#c9a4ff', star: '#ffe9a8', dust: '#8f8a7c', water: '#6a9a7a', sound: '#f4c56a' };

// ---------------------------------------------------------------- room scenes

const scenes = new Map();

function buildRoomScene(dungeonId, layout, seed) {
  const tint = DUNGEON_BY_ID[dungeonId]?.tint;
  dungeonId = DUNGEON_BY_ID[dungeonId]?.of || dungeonId; // a strange side is built from the same place
  const key = `${dungeonId}:${tint}:${layout.i}:${seed}`;
  if (scenes.has(key)) return scenes.get(key);
  if (scenes.size > 6) scenes.delete(scenes.keys().next().value);
  const D = DUNGEON_BY_ID[dungeonId] || DUNGEON_BY_ID.grove;
  const T = THEMES[D.arena] || THEMES.grove;
  const rng = makeRng(seed * 7 + layout.i * 131 + 5);
  const { hw, hh } = layout;
  const size = Math.round(FLOOR_HALF * 2 * FLOOR_SCALE);
  const floor = document.createElement('canvas');
  floor.width = floor.height = size;
  const g = floor.getContext('2d');
  const W = (v) => (v + FLOOR_HALF) * FLOOR_SCALE;
  const S = (v) => v * FLOOR_SCALE;
  const boss = layout.kind === 'boss';

  g.fillStyle = '#0f0b13';
  g.fillRect(0, 0, size, size);
  // Outer ground beyond the room's edge, sunk in darkness.
  g.fillStyle = mix(T.floor[2], '#0f0b13', 0.55);
  g.beginPath(); g.roundRect(W(-hw - 90), W(-hh - 150), S(hw * 2 + 180), S(hh * 2 + 210), S(60)); g.fill();
  // The room floor: painted ground of the dungeon's own material.
  const inside = (x, y) => {
    const ex = Math.max(0, Math.abs(x) - hw), ey = Math.max(0, Math.abs(y) - hh);
    return clamp(1 - Math.hypot(ex, ey) / 26, 0, 1);
  };
  g.save();
  g.beginPath(); g.roundRect(W(-hw), W(-hh), S(hw * 2), S(hh * 2), S(26)); g.clip();
  paintTerrain(g, size, FLOOR_HALF, FLOOR_SCALE, { id: D.arena, seed: seed * 13 + layout.i * 7 + 3, inside, res: 0.45, dark: '#0f0b13' });
  paintDetails(g, W, S, D.arena, makeRng(seed + layout.i * 3), (x, y) => (Math.abs(x) < hw - 20 && Math.abs(y) < hh - 20 ? 1 : 0), Math.hypot(hw, hh));
  // Fallen leaves, bone chips or ash flakes.
  const flakes = { grove: ['#6a5a2a', '#8a4a2a', '#4a6a3a'], crypt: ['#a8a090', '#6a6270'], frost: ['#dfeaf2', '#9fb6c8'], ember: ['#2a1a18', '#ff8a3a'], bog: ['#4a5a2a', '#6a5a3a'] }[D.id] || ['#6a5a2a'];
  for (let i = 0; i < 160; i++) {
    g.fillStyle = alpha(rng.pick(flakes), rng.range(0.4, 0.8));
    g.beginPath(); g.ellipse(W(rng.range(-hw, hw)), W(rng.range(-hh, hh)), S(rng.range(2, 4.5)), S(rng.range(1, 2.2)), rng.range(0, 3), 0, TAU); g.fill();
  }
  // A carved sigil at the center; a great ritual circle in the boss room.
  g.strokeStyle = 'rgba(214,200,180,0.14)';
  g.lineWidth = S(5);
  const R = boss ? 260 : 120;
  g.beginPath(); g.arc(W(0), W(0), S(R), 0, TAU); g.stroke();
  g.beginPath(); g.arc(W(0), W(0), S(R - 18), 0, TAU); g.stroke();
  g.beginPath();
  const pts = boss ? 6 : 5;
  for (let i = 0; i <= pts; i++) {
    const a = -Math.PI / 2 + (i * TAU * (boss ? 1 : 2)) / pts;
    const x = W(Math.cos(a) * (R - 18)), y = W(Math.sin(a) * (R - 18));
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  if (boss) { for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * TAU) / 3; g.moveTo(W(Math.cos(a) * (R - 18)), W(Math.sin(a) * (R - 18))); g.lineTo(W(Math.cos(a + Math.PI) * (R - 18)), W(Math.sin(a + Math.PI) * (R - 18))); } }
  g.stroke();
  if (boss) {
    g.fillStyle = 'rgba(196,38,61,0.08)';
    g.beginPath(); g.arc(W(0), W(0), S(R), 0, TAU); g.fill();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      g.save(); g.translate(W(Math.cos(a) * (R + 22)), W(Math.sin(a) * (R + 22))); g.rotate(a + Math.PI / 2);
      g.strokeStyle = 'rgba(214,200,180,0.18)'; g.lineWidth = S(2);
      g.beginPath(); g.moveTo(0, -S(6)); g.lineTo(0, S(6)); g.moveTo(-S(4), 0); g.lineTo(S(4), (i % 2 ? -1 : 1) * S(4)); g.stroke();
      g.restore();
    }
  }
  // A worn path from the south door to the north door.
  g.fillStyle = 'rgba(20,14,24,0.14)';
  g.beginPath(); g.ellipse(W(0), W(hh - 60), S(70), S(80), 0, 0, TAU); g.fill();
  for (const x of northDoors(layout)) { g.beginPath(); g.ellipse(W(x), W(-hh + 50), S(70), S(70), 0, 0, TAU); g.fill(); }
  g.restore();

  // A ledge of stones all around the room's edge.
  const ledge = (x, y) => {
    const rx = S(rng.range(12, 24)), ry = rx * rng.range(0.55, 0.8);
    g.fillStyle = 'rgba(14,8,18,0.5)';
    g.beginPath(); g.ellipse(W(x) + S(2), W(y) + S(4), rx, ry, 0, 0, TAU); g.fill();
    g.fillStyle = mix(T.stone[1], '#1a1420', 0.2);
    g.beginPath(); g.ellipse(W(x), W(y), rx, ry, 0, 0, TAU); g.fill();
    g.fillStyle = alpha(T.stone[2], 0.4);
    g.beginPath(); g.ellipse(W(x) - rx * 0.2, W(y) - ry * 0.3, rx * 0.55, ry * 0.4, 0, 0, TAU); g.fill();
  };
  for (let x = -hw; x <= hw; x += 22) { if (northDoors(layout).every((d) => Math.abs(x - d) > 64)) ledge(x + rng.range(-6, 6), -hh - rng.range(0, 10)); if (Math.abs(x) > 64) ledge(x + rng.range(-6, 6), hh + rng.range(0, 10)); }
  for (let y = -hh; y <= hh; y += 22) { ledge(-hw - rng.range(0, 10), y + rng.range(-6, 6)); ledge(hw + rng.range(0, 10), y + rng.range(-6, 6)); }
  // On the strange side the whole floor takes on another color.
  if (tint) {
    g.save();
    g.globalCompositeOperation = 'color';
    g.fillStyle = alpha(tint, 0.42);
    g.fillRect(0, 0, size, size);
    g.restore();
  }
  // Darkness creeping in at the corners.
  const vg = g.createRadialGradient(W(0), W(0), S(Math.min(hw, hh) * 0.7), W(0), W(0), S(Math.hypot(hw, hh) * 1.05));
  vg.addColorStop(0, 'rgba(15,11,19,0)');
  vg.addColorStop(1, 'rgba(15,11,19,0.55)');
  g.fillStyle = vg;
  g.fillRect(0, 0, size, size);

  // Props standing at the edges: tall things behind, low things in front.
  const props = [];
  const P = T.props;
  const backKinds = D.id === 'crypt' ? ['grave', 'stone', 'grave', 'tree'] : D.id === 'frost' ? ['tree', 'crystal', 'crystal', 'stone'] : D.id === 'ember' ? ['stone', 'brazier', 'tree', 'stone'] : D.id === 'bog' ? ['tree', 'reed', 'tree', 'mushroom'] : ['tree', 'tree', 'bush', 'stone'];
  for (let x = -hw - 120; x <= hw + 120; x += rng.range(34, 60)) {
    if (northDoors(layout).some((d) => Math.abs(x - d) < 90)) continue;
    const kind = rng.pick(backKinds);
    props.push(edgeProp(kind, x, -hh - rng.range(26, 110), rng));
  }
  for (let y = -hh; y <= hh + 40; y += rng.range(40, 70)) for (const s of [-1, 1]) {
    const kind = rng.pick(D.id === 'crypt' ? ['grave', 'stone', 'skull', 'bones'] : D.id === 'frost' ? ['crystal', 'stone', 'tree'] : D.id === 'ember' ? ['stone', 'skull', 'brazier'] : D.id === 'bog' ? ['reed', 'mushroom', 'bush', 'tree'] : ['bush', 'stone', 'mushroom', 'tree']);
    props.push(edgeProp(kind, s * (hw + rng.range(30, 90)), y, rng));
  }
  for (let x = -hw; x <= hw; x += rng.range(30, 50)) {
    if (Math.abs(x) < 90) continue;
    props.push(edgeProp(rng.pick(['tuft', 'stone', D.id === 'crypt' ? 'skull' : D.id === 'bog' ? 'reed' : 'mushroom']), x, hh + rng.range(18, 40), rng, true));
  }
  for (let i = 0; i < (P.tuft || 0) / 3; i++) {
    const x = rng.range(-hw, hw), y = rng.range(-hh, hh);
    props.push({ kind: 'tuft', x, y, s: rng.range(0.6, 1.1), lean: rng.range(-0.3, 0.3) });
  }
  const scene = { floor, props, theme: T, id: D.arena, D, layout };
  scenes.set(key, scene);
  return scene;
}

// Where the doors out of a room stand along its far wall.
const northDoors = (layout) => (layout.forks ? DOOR_X : [0]);

function edgeProp(kind, x, y, rng, low = false) {
  // Braziers are bright; a few go a long way.
  if (kind === 'brazier' && rng.chance(0.75)) kind = 'stone';
  const base = { kind, x, y, seed: rng.seed() };
  switch (kind) {
    case 'tree': return { ...base, h: rng.range(150, 230), w: rng.range(14, 22) };
    case 'bush': return { ...base, s: rng.range(36, 60) };
    case 'stone': return { ...base, h: low ? rng.range(14, 22) : rng.range(30, 56), w: rng.range(16, 26), rune: rng.chance(0.4) };
    case 'grave': return { ...base, h: rng.range(30, 46), w: rng.range(20, 28), lean: rng.range(-0.15, 0.15) };
    case 'crystal': return { ...base, h: rng.range(22, 50), lean: rng.range(-0.3, 0.3) };
    case 'mushroom': return { ...base, s: rng.range(0.7, 1.4) };
    case 'skull': return { ...base, s: rng.range(0.9, 1.2) };
    case 'bones': return { ...base, rot: rng.range(0, TAU) };
    case 'brazier': return { ...base, phase: rng.range(0, 10) };
    case 'reed': return { ...base, s: rng.range(0.8, 1.4), lean: rng.range(-0.3, 0.3) };
    default: return { ...base, s: rng.range(0.7, 1.3), lean: rng.range(-0.3, 0.3) };
  }
}

// ---------------------------------------------------------------- the view

export class DungeonArena extends Arena {
  constructor(canvas, opts = {}) {
    super(canvas, { labels: false, aimLines: false, mine: 0, maxZoom: 1.8, ...opts });
    this.dungeonId = 'grove';
    this.fade = 0; // 0 clear .. 1 black, for walking between rooms
    this.fadeTo = 0;
    this.boltTrails = new Map();
    this.doorOpen = 0;
  }

  // A room was entered: rebuild the floor and props for it.
  setRoom(dungeonId, layout, seed = 1) {
    this.dungeonId = DUNGEON_BY_ID[dungeonId]?.of || dungeonId;
    this.tint = DUNGEON_BY_ID[dungeonId]?.tint;
    this.layout = layout;
    this.scene = buildRoomScene(dungeonId, layout, seed);
    this.reset(false);
    this.boltTrails.clear();
    this.doorOpen = 0;
    this.opts.doorIds = this.opts.doorPick = null;
    if (this.world) this.updateCamera(1, true);
  }

  // A door on offer glows for what is behind it: red for the risky one.
  doorGlow(k) {
    const id = this.opts.doorIds?.[k];
    return id ? (DOORS[id].risky ? '#ff4a5e' : '#ffd27a') : this.tint || this.D.flame;
  }

  get D() { return DUNGEON_BY_ID[this.dungeonId] || DUNGEON_BY_ID.grove; }

  // ---------------------------------------------------------------- events

  onEvents(events, opts = {}) {
    const w = this.world;
    if (!w) return;
    this.ensureAnims();
    const fx = this.fx, shk = this.opts.shake;
    const snd = (name, o = {}) => { if (opts.sound !== false) play(name, o); };
    const pass = [];
    for (const e of events) {
      const pan = e.x !== undefined ? clamp((e.x - this.cam.x) / 700, -0.8, 0.8) : 0;
      const f = e.who !== undefined ? w.fighters[e.who] : null;
      switch (e.type) {
        case 'hit': {
          const t = w.fighters[e.to];
          if (!t?.mon) { pass.push(e); break; }
          if (e.kind === 'burn') { fx.embers(e.x, e.y, 2, BLOOD); break; }
          const blood = t.mon.def.blood || BLOOD;
          const z = Math.min(60, (t.r || 20) * 1.3);
          fx.impact(e.x - e.dx * 10, e.y - e.dy * 10, z, e.heavy ? 1.4 : 1);
          fx.sparks(e.x, e.y, z, e.dx, e.dy, e.heavy ? 12 : 7);
          fx.drops(e.x, e.y, z, e.dx, e.dy, e.heavy ? 10 : 5, blood);
          fx.shake((e.heavy ? 0.22 : 0.12) * shk, e.dx * 4 * shk, e.dy * TILT * 4 * shk);
          const a = this.anim[e.to];
          if (a) { a.vsx -= 2.6; a.vsy += 2.6; a.hurtT = 0.25; }
          snd('hit', { heavy: e.heavy, pan });
          break;
        }
        case 'ko': {
          if (!f?.mon) { pass.push(e); break; }
          const blood = f.mon.def.blood || BLOOD;
          const big = f.mon.boss;
          fx.drops(e.x, e.y, 26, 0, 1, big ? 40 : 14, blood);
          fx.dust(e.x, e.y, big ? 24 : 8, big ? 60 : 20, '#6d6158', big ? 16 : 9);
          fx.wisp(e.x, e.y, mix(blood, '#ffffff', 0.4));
          fx.ring(e.x, e.y, 8, big ? 260 : 70, big ? 0.9 : 0.4, alpha(blood, 1) && blood, big ? 8 : 3);
          fx.pendingDecals.push({ kind: 'crack', x: e.x, y: e.y, r: big ? 120 : 26 });
          fx.shake((big ? 1 : 0.3) * shk);
          if (big) { this.screenFlash = 0.8; this.cam.focusX = e.x; this.cam.focusY = e.y; this.cam.focusT = 2.4; snd('ko'); }
          else snd('pop', { pan });
          break;
        }
        case 'summon':
          if (e.delay > 0.05 && !e.lurk) fx.effect({ kind: 'summonCircle', x: e.x, y: e.y, r: (e.r || 16) * 1.9 + 10, dur: e.delay + 0.25, boss: e.boss });
          break;
        case 'arrive':
          if (!e.lurk) { fx.dust(e.x, e.y, e.boss ? 20 : 8, e.boss ? 60 : 20, '#8a8070', e.boss ? 14 : 8); fx.ring(e.x, e.y, 6, e.boss ? 160 : 46, 0.4, BLOOD, e.boss ? 6 : 3); }
          if (e.boss) { fx.shake(0.9 * shk); this.screenFlash = 0.35; snd('ko'); }
          else snd('mark', { pan });
          break;
        case 'windup':
          if (e.boss) snd('cast', { pan });
          break;
        case 'bite':
          fx.effect({ kind: 'slash', x: f.x, y: f.y, aim: e.aim, arc: Math.min(e.arc, 3), reach: e.reach + (f.r || 16), dir: 1, dur: 0.16, color: RED, heavy: e.boss, weapon: 'sword' });
          snd('swing', { weapon: e.boss ? 'hammer' : 'dagger', pan });
          break;
        case 'charge':
          fx.dust(e.x, e.y, 8, 16, '#9c9483', 9);
          snd('dash', { pan });
          break;
        case 'crash':
          fx.shake((e.boss ? 0.8 : 0.4) * shk);
          fx.chunks(e.x, e.y, 10);
          fx.label(e.x, e.y, 'Dazed', BONE);
          snd('wall', { pan });
          break;
        case 'leap':
          fx.dust(e.x, e.y, 8, 20, '#9c9483', 9);
          snd('roll', { pan });
          break;
        case 'land':
          fx.dust(e.x, e.y, e.boss ? 20 : 10, e.boss ? 60 : 24, '#8f8a7c', e.boss ? 16 : 10);
          fx.shake((e.boss ? 0.6 : 0.25) * shk);
          break;
        case 'shoot': case 'nova':
          snd(e.look === 'fire' || e.look === 'ember' ? 'seeker' : 'pop', { pan, gap: 0.08 });
          break;
        case 'boltPop':
          fx.sparks(e.x, e.y, 18, 0, -1, 5, lookOf(e.look).glow, 160);
          break;
        case 'boltRangePop': {
          const { glow, core } = lookOf(e.look);
          fx.effect({ kind: 'boltRangePop', x: e.x, y: e.y, r: e.r, color: glow, dur: 0.24 });
          fx.sparks(e.x, e.y, BOLT_HEIGHT, 0, -1, 7, core, 120);
          break;
        }
        case 'boltBlocked':
          fx.sparks(e.x, e.y, 22, 0, -1, 10, CANDLE, 300);
          snd('clang', { pan, gap: 0.1 });
          break;
        case 'strike': this.strikeFx(e, snd, pan); break;
        case 'waveStart':
          fx.dust(e.x, e.y, 10, 30, '#8f8a7c', 10);
          snd('bloom', { pan, gap: 0.1 });
          break;
        case 'slamSwing': break;
        case 'chant':
          fx.ring(e.x, e.y, 10, 50, 0.4, e.summon ? BLOOD : '#c9a4ff', 2);
          snd('mark', { pan });
          break;
        case 'beam': snd('blast', { pan }); break;
        case 'burrow': case 'submerge':
          fx.dust(e.x, e.y, 12, 26, e.look === 'water' ? '#4a6a5a' : '#6d6158', 10);
          fx.chunks(e.x, e.y, 6, '#4a3a42');
          snd('roll', { pan });
          break;
        case 'tunnel':
          fx.dust(e.x, e.y, 1, 8, e.look === 'water' ? '#4a6a5a' : '#6d6158', 7);
          if (e.look === 'fire') fx.embers(e.x, e.y, 1);
          break;
        case 'appear':
          fx.dust(e.x, e.y, 10, 24, e.splash ? '#6a8a7a' : '#8a8070', 9);
          fx.ring(e.x, e.y, 6, 40, 0.3, e.splash ? '#c6f07a' : '#c9a4ff', 2);
          snd('roll', { pan });
          break;
        case 'blink':
          fx.ring(e.x, e.y, 30, 4, 0.3, '#9fe0d8', 3);
          fx.wisp(e.x, e.y, '#9fe0d8');
          snd('dodge', { pan });
          break;
        case 'tongue':
          fx.effect({ kind: 'tendril', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, caught: e.caught, dur: e.caught ? 0.4 : 0.26, color: '#e0798a', seed: Math.random() * 10 });
          snd('grasp', { pan });
          break;
        case 'lance':
          fx.effect({ kind: 'beam', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, dur: 0.18, color: '#c9a54a' });
          snd('dash', { pan });
          break;
        case 'breath': snd('blast', { pan, gap: 0.3 }); break;
        case 'breathPuff': {
          const a = e.aim + (Math.random() - 0.5) * e.arc * 0.8, sp = e.reach * (1.6 + Math.random());
          fx.add({ kind: 'puff', x: e.x, y: e.y, z: 26, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 6, g: 0, drag: 1.6, life: 0.55, size: 10, grow: 2.6, color: e.look === 'frost' ? '#d8f0ff' : '#ff8a3a' });
          break;
        }
        case 'spin': snd('swing', { weapon: 'scythe', pan }); break;
        case 'hop': break;
        case 'drain': fx.ring(e.x, e.y, 6, 30, 0.3, BLOOD, 2); break;
        case 'guard':
          fx.sparks(e.x, e.y, 26, 0, -1, 8, CANDLE, 300);
          snd('clang', { pan, gap: 0.08 });
          break;
        case 'bossPhase':
          fx.shake(1 * shk);
          fx.ring(e.x, e.y, 20, 420, 1, BLOOD, 8);
          this.screenFlash = 0.5;
          snd('ko');
          break;
        case 'trapSpikes': snd('clang', { pan, gap: 0.15 }); break;
        case 'trapVent': snd('blast', { pan, gap: 0.2 }); break;
        case 'trapBlade': fx.sparks(e.x, e.y, 24, 0, -1, 6, '#ffffff', 260); break;
        case 'propBreak':
          fx.chunks(e.x, e.y, 9, e.kind === 'urn' ? '#8a5a3a' : '#d9cfb8');
          fx.dust(e.x, e.y, 5, 10, '#8f8a7c', 6);
          snd('wallFall', { pan, gap: 0.05 });
          break;
        case 'pickup':
          fx.ring(e.x, e.y, 6, 40, 0.4, '#e0566a', 3);
          if (e.amount > 0.5) fx.label(e.x, e.y, `+${Math.round(e.amount)}`, '#ff9aa8');
          snd('mend', { pan });
          break;
        case 'room': this.fadeTo = 0; break;
        case 'travel': this.fadeTo = 1; break;
        case 'clear':
          snd('win');
          break;
        case 'dark': snd('ring'); break;
        case 'wave': snd('ring'); break;
        default: pass.push(e);
      }
    }
    if (pass.length) super.onEvents(pass, opts);
  }

  strikeFx(e, snd, pan) {
    const fx = this.fx, shk = this.opts.shake;
    const col = STRIKE_COLOR[e.look] || '#8f8a7c';
    const r = e.r || 40;
    const big = e.boss;
    if (e.shape === 'line') {
      const n = Math.max(3, Math.round(Math.hypot(e.x2 - e.x, e.y2 - e.y) / 30));
      for (let i = 0; i <= n; i++) {
        const k = i / n, x = e.x + (e.x2 - e.x) * k, y = e.y + (e.y2 - e.y) * k;
        fx.dust(x, y, 2, 10, '#8f8a7c', 7);
      }
      fx.shake(0.3 * shk);
      snd('blast', { pan, gap: 0.1 });
      return;
    }
    if (e.look === 'fire' || e.look === 'pillar') {
      fx.effect({ kind: 'pillar', x: e.x, y: e.y, r, dur: 0.55, color: '#ff8a3a' });
      fx.embers(e.x, e.y, 10, '#ff8a3a');
      fx.pendingDecals.push({ kind: 'scorch', x: e.x - r * 0.5, y: e.y, x2: e.x + r * 0.5, y2: e.y, w: r, color: '#ff6a2a' });
      snd('blast', { pan, gap: 0.06 });
    } else if (e.look === 'spore' || e.look === 'water' || e.look === 'sound') {
      fx.ring(e.x, e.y, r * 0.3, r * 1.1, 0.4, col, 4);
      fx.dust(e.x, e.y, 10, r * 0.6, col, 12);
      snd('bloom', { pan, gap: 0.06 });
    } else if (e.look === 'rune' || e.look === 'star') {
      fx.ring(e.x, e.y, 4, r * 1.2, 0.45, col, 5);
      fx.sparks(e.x, e.y, 10, 0, -1, 12, col, 300);
      snd('bloom', { pan, gap: 0.06 });
    } else if (e.look === 'dust') {
      fx.ring(e.x, e.y, 10, r * 1.1, 0.34, BONE, big ? 7 : 4);
      fx.dust(e.x, e.y, 12, r * 0.7, '#8f8a7c', 12);
      fx.pendingDecals.push({ kind: 'crack', x: e.x, y: e.y, r: r * 0.8 });
      snd('bloom', { pan, gap: 0.06 });
    } else {
      // Something erupts from the floor: thorns, ice, bone hands, tentacles, reeds.
      const spikes = [];
      const count = Math.max(6, Math.round(r / 5));
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * r * 0.85;
        spikes.push({ dx: Math.cos(a) * rr, dy: Math.sin(a) * rr, h: 20 + Math.random() * r * 0.6, w: 5 + Math.random() * 5, lean: (Math.random() - 0.5) * 0.5 });
      }
      spikes.sort((p, q) => p.dy - q.dy);
      fx.effect({ kind: 'spikes', x: e.x, y: e.y, r, dur: 0.6, spikes, color: col });
      fx.chunks(e.x, e.y, 5, e.look === 'ice' || e.look === 'icicle' ? '#bfe6ff' : '#4a3a42');
      fx.pendingDecals.push({ kind: 'crack', x: e.x, y: e.y, r: r * 0.7 });
      snd(e.look === 'ice' || e.look === 'icicle' ? 'clang' : 'bloom', { pan, gap: 0.05 });
    }
    fx.shake((big ? 0.4 : 0.18) * shk);
  }

  // ---------------------------------------------------------------- camera

  updateCamera(dt, snap = false) {
    const w = this.world, c = this.cam;
    const R = w?.room || this.layout;
    if (!R) return super.updateCamera(dt, snap);
    // The whole room fits on screen; the view leans toward the party.
    // `insets` is the height the screen's controls take at the top and bottom.
    const { top, bottom } = this.opts.insets || { top: 22, bottom: 22 };
    const fitW = (this.W - 40) / (R.hw * 2 + 120);
    const fitH = (this.H - 16 - top - bottom) / ((R.hh * 2 + 140) * TILT + 120);
    let tz = Math.min(fitW, fitH);
    tz = clamp(tz, 0.35, this.opts.maxZoom);
    const vs = w.fighters.filter((f) => !f.mon && f.st !== 'dead');
    let cx = 0, cy = -10;
    if (vs.length) {
      const mx = vs.reduce((a, f) => a + f.x, 0) / vs.length, my = vs.reduce((a, f) => a + f.y, 0) / vs.length;
      cx = mx * 0.12; cy = my * 0.12 - 10;
    }
    if (c.focusT > 0) {
      c.focusT -= dt;
      const k = Math.min(1, c.focusT);
      cx += (c.focusX - cx) * k * 0.6;
      cy += (c.focusY - cy) * k * 0.6;
      tz *= 1 + 0.25 * k;
    }
    cy -= (top - bottom) / 2 / (tz * TILT);
    if (snap) { c.x = cx; c.y = cy; c.zoom = tz; return; }
    const k1 = 1 - Math.exp(-dt * 2.6), k2 = 1 - Math.exp(-dt * 2);
    c.x += (cx - c.x) * k1;
    c.y += (cy - c.y) * k1;
    c.zoom += (tz - c.zoom) * k2;
  }

  // ---------------------------------------------------------------- draw

  frame(dt) {
    if (!this.world) return;
    this.fade += (this.fadeTo - this.fade) * Math.min(1, dt * 5);
    const open = this.opts.doorOpen ? 1 : 0;
    this.doorOpen += (open - this.doorOpen) * Math.min(1, dt * 3);
    // Rooms are small and busy, so stains and scorches fade faster than in the ring.
    this.fastFade = (this.fastFade || 0) + dt;
    if (this.fastFade > 0.5) {
      this.fastFade = 0;
      this.dctx.globalCompositeOperation = 'destination-out';
      this.dctx.fillStyle = 'rgba(0,0,0,0.05)';
      this.dctx.fillRect(0, 0, this.decals.width, this.decals.height);
      this.dctx.globalCompositeOperation = 'source-over';
    }
    super.frame(dt);
  }

  drawFloor(ctx) {
    ctx.drawImage(this.scene.floor, -FLOOR_HALF, -FLOOR_HALF, FLOOR_HALF * 2, FLOOR_HALF * 2);
    ctx.drawImage(this.decals, -FLOOR_HALF, -FLOOR_HALF, FLOOR_HALF * 2, FLOOR_HALF * 2);
  }

  draw() {
    this.ensureAnims();
    const ctx = this.ctx;
    const { W, H, dpr } = this;
    const c = this.cam, z = c.zoom;
    const w = this.world;
    const sh = this.fx.shakeOffset(1);
    const time = w.time ?? this.time;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0f0b13';
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2 + sh.x, H / 2 + sh.y);
    ctx.rotate(sh.rot);
    ctx.translate(-W / 2, -H / 2);
    const base = ctx.getTransform();
    const ground = () => {
      ctx.setTransform(base);
      ctx.transform(z, 0, 0, z * TILT, W / 2 - c.x * z, H / 2 - c.y * z * TILT);
    };

    ground();
    this.drawFloor(ctx);
    const R = w.room;

    // Warm light pools from candles and braziers; cool light from the open door.
    ctx.globalCompositeOperation = 'lighter';
    const flameCol = this.scene.theme.flame;
    for (const p of [...this.scene.props, ...(w.props || [])]) {
      if (p.kind !== 'candles' && p.kind !== 'brazier') continue;
      const fl = 0.8 + Math.sin(this.time * 9 + p.x) * 0.1 + Math.sin(this.time * 23 + p.y) * 0.06;
      const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 110);
      gr.addColorStop(0, alpha(flameCol, 0.2 * fl));
      gr.addColorStop(1, alpha(flameCol, 0));
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(p.x, p.y, 110, 0, TAU); ctx.fill();
    }
    if (this.doorOpen > 0.01) {
      northDoors(this.layout).forEach((x, k) => {
        const glow = this.doorGlow(k);
        const gr = ctx.createRadialGradient(x, -R.hh, 0, x, -R.hh, 260);
        gr.addColorStop(0, alpha(glow, 0.35 * this.doorOpen));
        gr.addColorStop(1, alpha(glow, 0));
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(x, -R.hh, 260, 0, TAU); ctx.fill();
      });
    }
    ctx.globalCompositeOperation = 'source-over';

    this.drawTrapsGround(ctx, w, time);
    this.drawZones(ctx, w);
    this.drawDarkness(ctx, w);
    this.drawWaves(ctx, w);
    this.drawStrikes(ctx, w);
    this.drawTells(ctx, w);
    this.drawGroundMarks(ctx, w);

    // The vessel a player boss is aiming at.
    const aim = w.fighters[this.opts.aimSide];
    if (aim && !aim.mon && aim.st !== 'dead') {
      ctx.strokeStyle = alpha(RED, 0.85); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(aim.x, aim.y, 34 + Math.sin(this.time * 6) * 2, 0, TAU); ctx.stroke();
    }

    // Shadows.
    for (const f of w.fighters) {
      if (f.mon) {
        const m = f.mon;
        if ((f.hidden && !f.air) || (f.st === 'dead' && (this.anim[f.side]?.deadT || 0) > 1.2)) continue;
        if (m.spawnT > 0.35) continue;
        const r = (f.r || 16) * (m.def.flies ? 0.8 : 1.1) * (f.air ? 0.6 + 0.4 * (1 - Math.min(1, (f.z || 0) / 120)) : 1);
        ctx.fillStyle = `rgba(14,8,18,${m.def.flies ? 0.28 : 0.45})`;
        ctx.beginPath(); ctx.ellipse(f.x, f.y + 2, r, r * 0.62, 0, 0, TAU); ctx.fill();
      } else {
        const rx = f.st === 'dead' ? 26 : 19;
        ctx.fillStyle = 'rgba(14,8,18,0.42)';
        ctx.beginPath(); ctx.ellipse(f.x, f.y + 2, rx, rx * 0.7, 0, 0, TAU); ctx.fill();
      }
    }
    for (const b of w.bolts || []) { ctx.fillStyle = 'rgba(14,8,18,0.25)'; ctx.beginPath(); ctx.ellipse(b.x, b.y, b.r, b.r * 0.6, 0, 0, TAU); ctx.fill(); }
    for (const l of w.lobs || []) {
      const k = clamp(l.t / l.dur, 0, 1);
      const x = l.x0 + (l.x1 - l.x0) * k, y = l.y0 + (l.y1 - l.y0) * k;
      ctx.fillStyle = 'rgba(14,8,18,0.3)'; ctx.beginPath(); ctx.ellipse(x, y, 8, 5, 0, 0, TAU); ctx.fill();
    }

    ctx.setTransform(base);
    this.fx.drawParticles(ctx, (x, y, zz) => this.project(x, y, zz), z, true);

    // Depth-sorted things standing in the room.
    const items = [];
    for (const p of this.scene.props) items.push({ y: p.y, p });
    for (const p of w.props || []) items.push({ y: p.y, rp: p });
    w.fighters.forEach((f, i) => items.push({ y: f.y + 0.5, f, i }));
    for (const tr of w.traps || []) if (tr.type === 'spikes' || tr.type === 'blade' || tr.type === 'vent') items.push({ y: tr.y + 0.2, trap: tr });
    for (const b of w.bolts || []) items.push({ y: b.y, bolt: b });
    for (const l of w.lobs || []) { const k = clamp(l.t / l.dur, 0, 1); items.push({ y: l.y0 + (l.y1 - l.y0) * k, lob: l }); }
    for (const p of w.pickups || []) items.push({ y: p.y, pick: p });
    for (const wl of w.walls || []) {
      for (let k = 0; k < 5; k++) {
        const t0 = k / 5, t1 = (k + 1) / 5;
        const x0 = wl.x1 + (wl.x2 - wl.x1) * t0, y0 = wl.y1 + (wl.y2 - wl.y1) * t0;
        const x1 = wl.x1 + (wl.x2 - wl.x1) * t1, y1 = wl.y1 + (wl.y2 - wl.y1) * t1;
        items.push({ y: (y0 + y1) / 2, block: { x0, y0, x1, y1, wl, k } });
      }
    }
    for (const sh2 of w.shots || []) items.push({ y: sh2.y, shot: sh2 });
    for (const a of w.arcana || []) if (AIR_KINDS.has(a.kind)) items.push({ y: a.y, arc: a });
    items.push(...cageThorns(w));
    w.fighters.forEach((f, i) => { if (!f.mon && f.mark && f.st !== 'dead') items.push({ y: f.mark.y - 0.1, stake: { ...f.mark, side: i, card: f.cmd } }); });
    if (this.opts.ghostMark) items.push({ y: this.opts.ghostMark.y, stake: { ...this.opts.ghostMark, ghost: true } });
    if (!this.scene.outdoors) {
      northDoors(this.layout).forEach((x, k) => items.push({ y: -R.hh - 4, door: 'north', x, k }));
      items.push({ y: R.hh + 4, door: 'south', x: 0, k: 0 });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      if (it.f) this.drawFighter(ctx, it.f, it.i);
      else if (it.p) this.drawProp(ctx, it.p, w);
      else if (it.rp) this.drawRoomProp(ctx, it.rp);
      else if (it.trap) this.drawTrapStanding(ctx, it.trap, time);
      else if (it.bolt) this.drawBolt(ctx, it.bolt);
      else if (it.lob) this.drawLob(ctx, it.lob);
      else if (it.pick) this.drawHeart(ctx, it.pick);
      else if (it.block) this.drawWallBlock(ctx, it.block);
      else if (it.shot) this.drawShot(ctx, it.shot);
      else if (it.arc) drawArcanaItem(this, ctx, it.arc);
      else if (it.thorn) this.drawThorn(ctx, it.thorn);
      else if (it.stake) this.drawStake(ctx, it.stake);
      else if (it.door) this.drawDoor(ctx, it, R);
    }
    this.drawBeams(ctx, w, base);
    ctx.setTransform(base);
    drawArcanaOver(this, ctx, w);

    this.drawEffects(ctx, base, ground);
    this.drawDungeonEffects(ctx, base, ground);
    ctx.setTransform(base);
    this.fx.drawParticles(ctx, (x, y, zz) => this.project(x, y, zz), z, false);
    this.drawMonsterBars(ctx, w);
    this.drawOverhead(ctx, w);
    this.drawSquadNames?.(ctx);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawFog(ctx);
    ctx.fillStyle = this.vignette;
    ctx.fillRect(0, 0, W, H);
    if (this.hurtPulse > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, alpha(BLOOD, 0));
      g.addColorStop(1, alpha(BLOOD, 0.4 * this.hurtPulse));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.screenFlash > 0) { ctx.fillStyle = alpha('#fff6e6', this.screenFlash * 0.5); ctx.fillRect(0, 0, W, H); }
    if (this.fade > 0.01) {
      // An iris closing on the party as they walk through the door.
      const r = Math.max(W, H) * (1 - this.fade) * 0.9;
      ctx.fillStyle = '#0a070d';
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(W / 2, H / 2, Math.max(0.1, r), 0, TAU, true); ctx.fill('evenodd');
    }
  }

  // ---------------------------------------------------------------- monsters

  drawFighter(ctx, f, i) {
    if (!f.mon) return super.drawFighter(ctx, f, i);
    const m = f.mon, a = this.anim[i];
    if (!a) return;
    if (m.spawnT > 0.35) return;
    if (f.st === 'dead' && a.deadT > 1.5) return;
    const [sx, sy] = this.project(f.x, f.y, 0);
    const s = this.cam.zoom * 1.18;
    const move = m.move;
    const pace = Math.max(1, m.pace || 1);
    const pose = {
      t: this.time + i * 1.37, facing: a.facing,
      k: move && m.mp === 0 ? clamp(m.mt / Math.max(0.05, (move.windup || 0.4) / pace), 0, 1) : 0,
      act: move && m.mp === 1 ? 1 : 0, ak: move && m.mp === 1 ? clamp(m.mt / Math.max(0.05, move.active || 0.2), 0, 1) : 0,
      rec: move && m.mp === 2 ? 1 : 0, kind: move ? move.kind : null,
      walk: a.walk, moving: Math.hypot(f.vx, f.vy) > 20,
      hop: m.hop > 0 ? Math.sin(clamp((0.32 - m.hop) / 0.32, 0, 1) * Math.PI) : 0,
      flash: f.flash > 0.02, hurt: f.st === 'hurt', dead: f.st === 'dead', deadT: a.deadT,
      spawn: m.spawnT > 0 ? 1 - m.spawnT / 0.35 : 1,
      hidden: f.hidden && !(m.spawnT > 0), burrow: !!(move && move.kind === 'burrow'), lurk: m.lurking ? 1 : 0,
      air: !!f.air, z: f.z || 0, phase: m.phase || 0, roar: m.roar > 0 ? Math.min(1, m.roar) : 0,
    };
    if (move?.kind === 'blink' && f.hidden) return;
    ctx.save();
    ctx.translate(sx, sy);
    if (f.st === 'hurt') ctx.translate((Math.random() - 0.5) * 3, 0);
    ctx.scale(s * a.sx * (m.size || 1), s * a.sy * (m.size || 1));
    if (m.def.fades && !f.hidden) ctx.globalAlpha *= 0.65 + 0.3 * Math.sin(this.time * 2 + i);
    drawCreature(ctx, m.type, pose, Math.max(1.4, 2 / s));
    ctx.restore();
  }

  // A thin health bar over hurt monsters (bosses have theirs at the top of the screen).
  drawMonsterBars(ctx, w) {
    const z = this.cam.zoom;
    for (const f of w.fighters) {
      if (!f.mon || f.mon.boss || f.st === 'dead' || f.hidden || f.hp >= f.maxHp - 0.5 || (f.mon.spawnT || 0) > 0) continue;
      const h = (f.r || 16) * 3 + (f.mon.def.flies ? 34 : 0) + (f.z || 0);
      const [sx, sy] = this.project(f.x, f.y, h);
      const bw = Math.max(18, (f.r || 16) * 1.6) * z, k = clamp(f.hp / f.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(20,12,24,0.85)';
      ctx.fillRect(sx - bw / 2 - 1, sy - 1, bw + 2, 4.5);
      ctx.fillStyle = BLOOD;
      ctx.fillRect(sx - bw / 2, sy, bw * k, 2.5);
    }
  }

  // Snores over sleeping monsters, and stars on their way down.
  drawOverhead(ctx, w) {
    const z = this.cam.zoom;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = BONE; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
    for (const f of w.fighters) {
      if (!f.mon || !(f.mon.asleep > 0) || f.st === 'dead' || f.mon.spawnT > 0) continue;
      for (let i = 0; i < 3; i++) {
        const k = (this.time * 0.45 + i / 3 + f.side * 0.21) % 1;
        const [sx, sy] = this.project(f.x + 10 + k * 14, f.y, f.r * 2 + k * 34);
        ctx.globalAlpha = Math.sin(k * Math.PI);
        ctx.font = `700 ${Math.round((9 + k * 8) * z)}px sans-serif`;
        ctx.lineWidth = 3 * z;
        ctx.strokeText('z', sx, sy); ctx.fillText('z', sx, sy);
      }
    }
    ctx.globalAlpha = 1;
    for (const s of w.strikes || []) {
      if (s.look !== 'star') continue;
      const up = (1 - clamp(s.t / s.delay, 0, 1)) * 460;
      const [sx, sy] = this.project(s.x + up * 0.35, s.y, up), [tx, ty] = this.project(s.x + (up + 90) * 0.35, s.y, up + 90);
      const tail = ctx.createLinearGradient(sx, sy, tx, ty);
      tail.addColorStop(0, alpha(STRIKE_COLOR.star, 0.9)); tail.addColorStop(1, alpha(STRIKE_COLOR.star, 0));
      ctx.strokeStyle = tail; ctx.lineWidth = 7 * z; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = '#fffbe6'; ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = this.time * 6 + i * TAU / 10, d = (i % 2 ? 5 : 12) * z; ctx.lineTo(sx + Math.cos(a) * d, sy + Math.sin(a) * d); }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- ground layers

  drawTrapsGround(ctx, w, time) {
    const D = this.D;
    for (const tr of w.traps || []) {
      const st = trapState(tr, time);
      ctx.save();
      ctx.translate(tr.x, tr.y);
      switch (tr.type) {
        case 'spikes': {
          const s = tr.s;
          ctx.fillStyle = 'rgba(14,8,18,0.45)';
          ctx.beginPath(); ctx.roundRect(-s + 2, -s + 4, s * 2, s * 2, 5); ctx.fill();
          ctx.fillStyle = '#5a5262';
          ctx.strokeStyle = INK; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.roundRect(-s, -s, s * 2, s * 2, 5); ctx.fill(); ctx.stroke();
          ctx.fillStyle = st.warn || st.up ? alpha(RED, 0.25 + 0.5 * (st.up ? 1 : st.k)) : 'rgba(30,20,34,0.8)';
          for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) { ctx.beginPath(); ctx.arc(ix * s * 0.55, iy * s * 0.55, 3.4, 0, TAU); ctx.fill(); }
          if (st.warn) { ctx.strokeStyle = alpha(RED, 0.5 + 0.5 * Math.sin(this.time * 30)); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(-s - 3, -s - 3, s * 2 + 6, s * 2 + 6, 7); ctx.stroke(); }
          break;
        }
        case 'vent': {
          ctx.rotate(tr.ang);
          ctx.fillStyle = '#3a3036'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.roundRect(-14, -14, 28, 28, 5); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = '#6a5a60'; ctx.lineWidth = 2;
          for (let k = -8; k <= 8; k += 5) { ctx.beginPath(); ctx.moveTo(-10, k); ctx.lineTo(10, k); ctx.stroke(); }
          if (st.warn || st.up) {
            const k = st.up ? 1 : st.k;
            ctx.fillStyle = alpha(RED, 0.12 + 0.2 * k);
            ctx.beginPath(); ctx.roundRect(14, -20, tr.len - 14, 40, 18); ctx.fill();
            ctx.strokeStyle = alpha(RED, 0.4 + 0.5 * k); ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
          }
          break;
        }
        case 'blade': {
          ctx.strokeStyle = alpha(BONE, 0.12); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, tr.len, 0, TAU); ctx.stroke();
          ctx.fillStyle = 'rgba(14,8,18,0.2)';
          ctx.beginPath(); ctx.arc(0, 0, tr.len, 0, TAU); ctx.fill();
          break;
        }
        case 'pool': {
          const T = this.scene.theme;
          ctx.fillStyle = '#0e1612';
          ctx.beginPath(); ctx.ellipse(0, 0, tr.rx + 4, tr.ry + 4, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = D.id === 'bog' ? '#1f2e26' : mix(T.floor[2], '#1a2a2a', 0.6);
          ctx.beginPath(); ctx.ellipse(0, 0, tr.rx, tr.ry, 0, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(200,240,190,0.22)'; ctx.lineWidth = 1.5;
          for (let i = 0; i < 2; i++) { const k = ((this.time * 0.3 + i * 0.5) % 1); ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.ellipse(-tr.rx * 0.2, -tr.ry * 0.1, tr.rx * (0.2 + k * 0.5), tr.ry * (0.2 + k * 0.5), 0, 0, TAU); ctx.stroke(); }
          ctx.globalAlpha = 1;
          break;
        }
        case 'brambles': {
          ctx.fillStyle = 'rgba(30,40,24,0.7)';
          ctx.beginPath(); ctx.ellipse(0, 0, tr.rx, tr.ry, 0, 0, TAU); ctx.fill();
          const rng = makeRng(Math.round(tr.x * 13 + tr.y));
          ctx.lineCap = 'round';
          for (let i = 0; i < 14; i++) {
            const a = rng.range(0, TAU), r0 = rng.range(0, 0.8);
            const x = Math.cos(a) * tr.rx * r0, y = Math.sin(a) * tr.ry * r0;
            ctx.strokeStyle = INK; ctx.lineWidth = 4;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 10, y - 8, x + rng.range(-16, 16), y + rng.range(-10, 10)); ctx.stroke();
            ctx.strokeStyle = '#4a3a2a'; ctx.lineWidth = 2; ctx.stroke();
          }
          ctx.fillStyle = BONE;
          for (let i = 0; i < 10; i++) { const a = rng.range(0, TAU), r0 = rng.range(0, 0.85); ctx.beginPath(); ctx.arc(Math.cos(a) * tr.rx * r0, Math.sin(a) * tr.ry * r0, 1.3, 0, TAU); ctx.fill(); }
          break;
        }
        default: {
          // Rune circles, icicle drops and ember cracks share a warning: a
          // ring that tightens and fills red before it bursts.
          const col = tr.type === 'icicles' ? '#bfe6ff' : tr.type === 'embers' ? '#ff8a3a' : '#c9a4ff';
          ctx.strokeStyle = alpha(col, 0.35); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, tr.r, 0, TAU); ctx.stroke();
          ctx.save(); ctx.rotate(this.time * 0.4);
          ctx.strokeStyle = alpha(col, 0.25); ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let i = 0; i <= 5; i++) { const a = (i * TAU * 2) / 5; const x = Math.cos(a) * tr.r * 0.75, y = Math.sin(a) * tr.r * 0.75; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
          ctx.stroke();
          ctx.restore();
          if (tr.type === 'embers') { ctx.fillStyle = alpha('#ff6a2a', 0.12 + 0.08 * Math.sin(this.time * 3)); ctx.beginPath(); ctx.arc(0, 0, tr.r * 0.9, 0, TAU); ctx.fill(); }
          if (st.warn) {
            const k = st.k;
            ctx.fillStyle = alpha(RED, 0.1 + 0.3 * k);
            ctx.beginPath(); ctx.arc(0, 0, tr.r * (0.3 + 0.7 * k), 0, TAU); ctx.fill();
            ctx.strokeStyle = alpha(RED, 0.6 + 0.4 * Math.sin(this.time * 24) * k); ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(0, 0, tr.r, 0, TAU); ctx.stroke();
            if (tr.type === 'icicles') { ctx.fillStyle = `rgba(14,8,18,${0.2 + 0.3 * k})`; ctx.beginPath(); ctx.ellipse(0, 0, tr.r * 0.4 * k, tr.r * 0.25 * k, 0, 0, TAU); ctx.fill(); }
          }
        }
      }
      ctx.restore();
    }
  }

  drawTrapStanding(ctx, tr, time) {
    const z = this.cam.zoom, st = trapState(tr, time);
    const ol = Math.max(1.1, z * 1.5);
    if (tr.type === 'spikes') {
      // Bone spikes thrust up from the plate.
      const prev = trapState(tr, time - 0.08);
      const h = st.up ? (prev.up ? 1 : 0.6) : st.warn ? 0.12 * st.k : 0;
      if (h <= 0) return;
      for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) {
        const [sx, sy] = this.project(tr.x + ix * tr.s * 0.55, tr.y + iy * tr.s * 0.55, 0);
        const hh = (20 + ((ix + iy * 3 + 9) % 4) * 3) * h * z;
        ctx.fillStyle = BONE; ctx.strokeStyle = INK; ctx.lineWidth = ol;
        ctx.beginPath(); ctx.moveTo(sx - 3.4 * z, sy); ctx.lineTo(sx, sy - hh); ctx.lineTo(sx + 3.4 * z, sy); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = alpha('#c4263d', 0.7); ctx.beginPath(); ctx.arc(sx, sy - hh + 2 * z, 1.2 * z, 0, TAU); ctx.fill();
      }
    } else if (tr.type === 'vent') {
      if (!st.up) {
        if (st.warn && Math.random() < 0.3) this.fx.dust(tr.x + Math.cos(tr.ang) * 16, tr.y + Math.sin(tr.ang) * 16, 1, 6, '#6a6068', 6);
        return;
      }
      // A jet of fire along the vent's line.
      const n = 9;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n, d = 14 + (tr.len - 14) * k;
        const [sx, sy] = this.project(tr.x + Math.cos(tr.ang) * d, tr.y + Math.sin(tr.ang) * d, 16 + Math.sin(this.time * 20 + i) * 3);
        const r = (14 + Math.sin(this.time * 17 + i * 2) * 3) * z * (1 - k * 0.3);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 1.6);
        g.addColorStop(0, alpha('#fff0c0', 0.9)); g.addColorStop(0.35, alpha('#ff8a3a', 0.7)); g.addColorStop(1, alpha('#ff3a1a', 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, r * 1.6, 0, TAU); ctx.fill();
      }
      ctx.restore();
      if (Math.random() < 0.4) this.fx.embers(tr.x + Math.cos(tr.ang) * tr.len * Math.random(), tr.y + Math.sin(tr.ang) * tr.len * Math.random(), 1, '#ff8a3a');
    } else if (tr.type === 'blade') {
      // A bone-handled blade turning on a post.
      const a = st.ang;
      const [px, py] = this.project(tr.x, tr.y, 0);
      const [tx, ty] = this.project(tr.x, tr.y, 30);
      ctx.fillStyle = '#4a3530'; ctx.strokeStyle = INK; ctx.lineWidth = ol;
      ctx.beginPath(); ctx.roundRect(px - 4 * z, ty, 8 * z, py - ty, 2 * z); ctx.fill(); ctx.stroke();
      for (const s of [-1, 1]) {
        const ex = tr.x + Math.cos(a) * tr.len * s, ey = tr.y + Math.sin(a) * tr.len * s;
        const [bx, by] = this.project(ex, ey, 24);
        const nx = -(by - ty), ny = bx - tx, nl = Math.hypot(nx, ny) || 1;
        const wv = 7 * z;
        ctx.fillStyle = '#b8b0c0';
        ctx.beginPath();
        ctx.moveTo(tx + nx / nl * 2 * z, ty + ny / nl * 2 * z);
        ctx.quadraticCurveTo((tx + bx) / 2 + nx / nl * wv * s, (ty + by) / 2 + ny / nl * wv * s, bx, by);
        ctx.lineTo(tx - nx / nl * 2 * z, ty - ny / nl * 2 * z);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = BONE; ctx.beginPath(); ctx.arc(tx, ty, 5 * z, 0, TAU); ctx.fill(); ctx.stroke();
    }
  }

  drawZones(ctx, w) {
    for (const zn of w.zones || []) {
      const life = clamp(Math.min(zn.t / 0.25, (zn.life - zn.t) / 0.5), 0, 1);
      ctx.save();
      ctx.translate(zn.x, zn.y);
      ctx.globalAlpha = life;
      const r = zn.r;
      if (zn.look === 'fire') {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, 'rgba(255,207,106,0.7)'); g.addColorStop(0.5, 'rgba(255,106,42,0.55)'); g.addColorStop(1, 'rgba(120,30,20,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        if (Math.random() < 0.08) this.fx.embers(zn.x, zn.y, 1, '#ff8a3a');
      } else if (zn.look === 'poison') {
        ctx.fillStyle = 'rgba(70,110,40,0.55)'; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.92, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(198,240,122,0.6)'; ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) { const a = i * 1.7 + zn.id, k = (this.time * 0.8 + i * 0.25) % 1; ctx.globalAlpha = life * (1 - k); ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, 3 + k * 7, 0, TAU); ctx.stroke(); }
      } else if (zn.look === 'web') {
        ctx.strokeStyle = 'rgba(240,248,255,0.55)'; ctx.lineWidth = 1.4;
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); ctx.stroke(); }
        for (let k = 1; k <= 3; k++) { ctx.beginPath(); for (let i = 0; i <= 8; i++) { const a = (i / 8) * TAU, rr = r * k / 3.3; if (i) ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.stroke(); }
      } else if (zn.look === 'ice') {
        ctx.fillStyle = 'rgba(200,230,250,0.4)'; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.8, 0.3, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.2); ctx.lineTo(r * 0.3, r * 0.1); ctx.stroke();
      } else {
        // A swirling storm of snow.
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, 'rgba(230,245,255,0.5)'); g.addColorStop(1, 'rgba(160,210,240,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, r * (0.4 + i * 0.2), this.time * 3 + i * 2, this.time * 3 + i * 2 + 1.4); ctx.stroke(); }
      }
      ctx.restore();
    }
  }

  drawWaves(ctx, w) {
    for (const wv of w.waves || []) {
      const col = wv.look === 'fire' ? '#ff8a3a' : wv.look === 'sound' ? '#f4c56a' : RED;
      const startR = wv.startR ?? 0;
      const progress = clamp((wv.r - startR) / Math.max(1, (wv.maxR ?? Infinity) - startR), 0, 1);
      const fade = 1 - progress ** 1.5;
      ctx.strokeStyle = alpha(col, 0.35 * fade);
      ctx.lineWidth = wv.width;
      ctx.beginPath(); ctx.arc(wv.x, wv.y, Math.max(1, wv.r), 0, TAU); ctx.stroke();
      ctx.strokeStyle = alpha(col, 0.95 * fade);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(wv.x, wv.y, Math.max(1, wv.r + wv.width / 2), 0, TAU); ctx.stroke();
      if (wv.look === 'sound') { ctx.setLineDash([6, 8]); ctx.beginPath(); ctx.arc(wv.x, wv.y, Math.max(1, wv.r - wv.width / 2), 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    }
  }

  // Marked strikes: a red circle that fills from the middle as it nears.
  drawStrikes(ctx, w) {
    for (const s of w.strikes || []) {
      const k = clamp(s.t / Math.max(0.05, s.delay), 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 26);
      if (s.shape === 'line') {
        const dx = s.x2 - s.x, dy = s.y2 - s.y, L = Math.hypot(dx, dy) || 1;
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(dy, dx));
        ctx.fillStyle = alpha(RED, 0.12 + 0.25 * k);
        ctx.beginPath(); ctx.roundRect(0, -s.w / 2, L * k, s.w, s.w / 2); ctx.fill();
        ctx.strokeStyle = alpha(RED, 0.55 + 0.4 * pulse * k); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.roundRect(0, -s.w / 2, L, s.w, s.w / 2); ctx.stroke();
        ctx.restore();
        continue;
      }
      const r = s.r;
      ctx.fillStyle = alpha(RED, 0.1 + 0.08 * k);
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = alpha(RED, 0.22 + 0.2 * k);
      ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(0.1, r * easeOut(k)), 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha(s.trap ? '#f0b23a' : RED, 0.6 + 0.4 * pulse * k);
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.stroke();
      // Four little ticks so it reads as a target, not a stain.
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + this.time * 0.6;
        ctx.beginPath(); ctx.moveTo(s.x + Math.cos(a) * (r + 3), s.y + Math.sin(a) * (r + 3)); ctx.lineTo(s.x + Math.cos(a) * (r + 9), s.y + Math.sin(a) * (r + 9)); ctx.stroke();
      }
    }
  }

  // Lines that show where a charge, lash or beam is about to go.
  drawTells(ctx, w) {
    for (const t of w.tells || []) {
      const dx = t.x2 - t.x, dy = t.y2 - t.y, L = Math.hypot(dx, dy);
      if (L < 1) continue;
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(Math.atan2(dy, dx));
      const k = t.k ?? 0.7;
      ctx.fillStyle = alpha(RED, 0.08 + 0.18 * k);
      ctx.beginPath(); ctx.roundRect(0, -t.w / 2, L, t.w, Math.min(t.w / 2, 14)); ctx.fill();
      ctx.strokeStyle = alpha(RED, 0.4 + 0.5 * k);
      ctx.lineWidth = 2;
      ctx.setLineDash(t.look === 'aim' ? [4, 6] : [12, 8]);
      ctx.lineDashOffset = -this.time * 60;
      ctx.beginPath(); ctx.moveTo(0, -t.w / 2); ctx.lineTo(L, -t.w / 2); ctx.moveTo(0, t.w / 2); ctx.lineTo(L, t.w / 2); ctx.stroke();
      ctx.setLineDash([]);
      // Chevrons pointing the way.
      ctx.strokeStyle = alpha(RED, 0.7 * k); ctx.lineWidth = 2.5;
      for (let x = 40; x < L - 10; x += 60) { ctx.beginPath(); ctx.moveTo(x, -t.w * 0.25); ctx.lineTo(x + 10, 0); ctx.lineTo(x, t.w * 0.25); ctx.stroke(); }
      ctx.restore();
    }
  }

  drawDarkness(ctx, w) {
    const r = w.borderR;
    if (!(r < 5000)) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-FLOOR_HALF * 2, -FLOOR_HALF * 2, FLOOR_HALF * 4, FLOOR_HALF * 4);
    ctx.arc(0, 0, Math.max(0.1, r), 0, TAU, true);
    ctx.fillStyle = 'rgba(16,8,18,0.7)';
    ctx.fill('evenodd');
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = alpha(BLOOD, 0.75);
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 10]);
    ctx.lineDashOffset = -this.time * 30;
    ctx.beginPath(); ctx.arc(0, 0, Math.max(0.1, r), 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawBeams(ctx, w, base) {
    ctx.setTransform(base);
    const z = this.cam.zoom;
    for (const b of w.beams || []) {
      const col = b.look === 'fire' ? '#ff8a3a' : b.look === 'ray' ? '#c6f07a' : '#f4c56a';
      const k = clamp(Math.min(b.t / 0.12, (b.dur - b.t) / 0.15), 0, 1);
      for (const [x1, y1, x2, y2] of b.segs || []) {
        const [ax, ay] = this.project(x1, y1, 22), [bx, by] = this.project(x2, y2, 22);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.strokeStyle = alpha(col, 0.3 * k); ctx.lineWidth = b.width * 1.8 * z;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = alpha(col, 0.8 * k); ctx.lineWidth = b.width * 0.9 * z;
        ctx.stroke();
        ctx.strokeStyle = alpha('#ffffff', 0.9 * k); ctx.lineWidth = (b.width * 0.35 + Math.random() * 2) * z;
        ctx.stroke();
        ctx.restore();
        if (Math.random() < 0.3) this.fx.sparks(x2, y2, 20, 0, -1, 2, col, 160);
      }
    }
  }

  // ---------------------------------------------------------------- things in the room

  drawBolt(ctx, b) {
    const z = this.cam.zoom, L = lookOf(b.look);
    let tr = this.boltTrails.get(b.id);
    if (!tr) { tr = []; this.boltTrails.set(b.id, tr); if (this.boltTrails.size > 300) this.boltTrails.delete(this.boltTrails.keys().next().value); }
    if (!tr.length || Math.hypot(tr[tr.length - 1][0] - b.x, tr[tr.length - 1][1] - b.y) > 5) tr.push([b.x, b.y]);
    if (tr.length > 7) tr.shift();
    const h = BOLT_HEIGHT;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 1; i < tr.length; i++) {
      const [ax, ay] = this.project(tr[i - 1][0], tr[i - 1][1], h), [bx, by] = this.project(tr[i][0], tr[i][1], h);
      ctx.strokeStyle = alpha(L.glow, 0.45 * i / tr.length);
      ctx.lineWidth = b.r * 1.2 * z * i / tr.length;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    const [x, y] = this.project(b.x, b.y, h);
    const g = ctx.createRadialGradient(x, y, 0, x, y, b.r * 2.4 * z);
    g.addColorStop(0, alpha('#ffffff', 0.95)); g.addColorStop(0.35, alpha(L.glow, 0.85)); g.addColorStop(1, alpha(L.glow, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, b.r * 2.4 * z, 0, TAU); ctx.fill();
    ctx.restore();
    // A solid core with an ink rim so it reads on any floor.
    const r = b.r * z;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, z * 1.6);
    if (b.look === 'arrow' || b.look === 'feather' || b.look === 'shard') {
      ctx.rotate(Math.atan2(Math.sin(b.ang) * TILT, Math.cos(b.ang)));
      ctx.fillStyle = b.look === 'feather' ? '#b89ae0' : b.look === 'shard' ? '#e8f8ff' : BONE;
      ctx.beginPath(); ctx.moveTo(r * 1.8, 0); ctx.lineTo(-r * 1.4, -r * 0.6); ctx.lineTo(-r, 0); ctx.lineTo(-r * 1.4, r * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (b.look === 'skull') {
      ctx.fillStyle = BONE; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.1, r * 0.25, 0, TAU); ctx.arc(r * 0.35, -r * 0.1, r * 0.25, 0, TAU); ctx.fill();
    } else if (b.look === 'bubble') {
      ctx.fillStyle = alpha('#c6f07a', 0.45); ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = L.core; ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0, TAU); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  drawLob(ctx, l) {
    const z = this.cam.zoom, k = clamp(l.t / l.dur, 0, 1);
    const x = l.x0 + (l.x1 - l.x0) * k, y = l.y0 + (l.y1 - l.y0) * k, h = 30 + l.h * 4 * k * (1 - k);
    const [sx, sy] = this.project(x, y, h);
    const L = lookOf(l.look);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 18 * z);
    g.addColorStop(0, alpha(L.glow, 0.7)); g.addColorStop(1, alpha(L.glow, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, 18 * z, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(this.time * 8);
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, 1.6 * z);
    ctx.fillStyle = l.look === 'bottle' ? '#6a9a5a' : l.look === 'magma' ? '#ff8a3a' : l.look === 'web' ? '#f0f8ff' : L.core;
    ctx.beginPath();
    if (l.look === 'bottle') { ctx.ellipse(0, 0, 6 * z, 7 * z, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#8a6a4a'; ctx.fillRect(-2 * z, -10 * z, 4 * z, 4 * z); }
    else { ctx.arc(0, 0, 7 * z, 0, TAU); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }

  drawHeart(ctx, p) {
    const z = this.cam.zoom;
    const [sx, sy] = this.project(p.x, p.y, 16 + Math.sin(this.time * 4 + p.id) * 3);
    const s = 9 * z;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.4);
    g.addColorStop(0, 'rgba(255,120,140,0.6)'); g.addColorStop(1, 'rgba(255,80,100,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s * 2.4, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#e0303f'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.2, 1.8 * z);
    ctx.beginPath();
    ctx.moveTo(0, s * 0.9);
    ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.8, -s * 1.2, 0, -s * 0.4);
    ctx.bezierCurveTo(s * 0.8, -s * 1.2, s * 1.4, -s * 0.1, 0, s * 0.9);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,240,220,0.7)'; ctx.beginPath(); ctx.arc(-s * 0.45, -s * 0.4, s * 0.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  drawRoomProp(ctx, p) {
    const z = this.cam.zoom;
    const [sx, sy] = this.project(p.x, p.y, 0);
    const ol = Math.max(1.1, z * 1.5);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(z, z);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = ol / z * 1.4;
    const shade = (path, base, dk, lt) => { ctx.stroke(path); shade3(ctx, path, base, dk, lt, 2.4, 1.2); };
    if (p.kind === 'candles') {
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 6, h = 10 + ((p.seed + i * 7) % 7);
        const c = new Path2D(); c.roundRect(x - 2.4, -h, 4.8, h, 1.4);
        shade(c, '#efe4cc', '#bfae90', '#fff8ec');
        const fl = Math.sin(this.time * 11 + i + p.seed) * 1.2;
        ctx.fillStyle = this.scene.theme.flame;
        ctx.beginPath(); ctx.moveTo(x, -h - 8 + fl); ctx.quadraticCurveTo(x + 3, -h - 2, x, -h); ctx.quadraticCurveTo(x - 3, -h - 2, x, -h - 8 + fl); ctx.fill();
      }
    } else if (p.broken) {
      // Shards and rubble where it stood.
      ctx.fillStyle = p.kind === 'urn' ? '#6a4a34' : '#b8ae98';
      for (let i = 0; i < 5; i++) { const a = (p.seed + i * 2.1), r = 6 + (i % 3) * 3; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r, Math.sin(a) * r * 0.5, 3, 1.8, a, 0, TAU); ctx.fill(); }
    } else if (p.kind === 'urn') {
      const u = new Path2D();
      u.moveTo(-5, -26); u.lineTo(5, -26); u.quadraticCurveTo(4, -22, 9, -16); u.quadraticCurveTo(13, -6, 7, 0); u.lineTo(-7, 0); u.quadraticCurveTo(-13, -6, -9, -16); u.quadraticCurveTo(-4, -22, -5, -26); u.closePath();
      shade(u, '#8a5a3a', '#5a3424', '#b8845a');
      ctx.strokeStyle = alpha(BONE, 0.7); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-10, -12); ctx.quadraticCurveTo(0, -9, 10, -12); ctx.stroke();
      ctx.fillStyle = alpha(BONE, 0.8); ctx.beginPath(); ctx.arc(0, -15, 1.8, 0, TAU); ctx.fill();
    } else if (p.kind === 'bones') {
      ctx.fillStyle = '#d9cfb8';
      for (let i = 0; i < 4; i++) { const a = p.seed * 0.7 + i * 1.3; ctx.save(); ctx.rotate(a); const b = new Path2D(); b.roundRect(-9, -2, 18, 4, 2); shade(b, '#d9cfb8', '#a8a090', '#fff8ec'); ctx.restore(); }
    } else {
      // A little cairn of skulls.
      for (const [x, y, r] of [[-6, -4, 6], [6, -4, 6], [0, -13, 6.5]]) {
        const sk = new Path2D(); sk.ellipse(x, y, r, r * 0.9, 0, 0, TAU);
        shade(sk, '#d9cfb8', '#a8a090', '#fff8ec');
        ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x - r * 0.35, y, r * 0.22, 0, TAU); ctx.arc(x + r * 0.35, y, r * 0.22, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }

  // The archways: you come in through the south, and leave through the north
  // once the room is clear. The north doors are sealed by the dungeon's growth
  // until then, and all but the picked one close again.
  drawDoor(ctx, { door: which, x: at, k }, R) {
    const z = this.cam.zoom;
    const D = this.D, T = this.scene.theme;
    const y = which === 'north' ? -R.hh - 6 : R.hh + 6;
    const ol = Math.max(1.2, z * 1.6);
    const [lx, ly] = this.project(at - 54, y, 0), [rx] = this.project(at + 54, y, 0);
    const h = (which === 'north' ? 120 : 34) * z;
    const glow = this.doorGlow(k);
    const pick = this.opts.doorPick ?? null;
    const open = pick === null || pick === k ? this.doorOpen : 0;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = ol;
    if (which === 'north') {
      // Dark opening, or light pouring out of it.
      const inner = new Path2D();
      inner.moveTo(lx + 8 * z, ly); inner.lineTo(lx + 8 * z, ly - h * 0.65); inner.quadraticCurveTo((lx + rx) / 2, ly - h * 1.05, rx - 8 * z, ly - h * 0.65); inner.lineTo(rx - 8 * z, ly); inner.closePath();
      ctx.fillStyle = '#07050a'; ctx.fill(inner);
      if (open > 0.01) {
        ctx.save(); ctx.clip(inner);
        const g = ctx.createLinearGradient(0, ly - h, 0, ly);
        g.addColorStop(0, alpha(glow, 0.9 * open)); g.addColorStop(1, alpha('#ffffff', 0.4 * open));
        ctx.fillStyle = g; ctx.fill(inner);
        ctx.restore();
      }
      if (open < 0.99) {
        // The seal: a lattice of thorns, bones or ice, receding as the door opens.
        ctx.save(); ctx.clip(inner);
        ctx.globalAlpha = 1 - open;
        const seal = D.id === 'frost' ? '#bfe6ff' : D.id === 'crypt' ? '#d9cfb8' : D.id === 'ember' ? '#3a2a28' : '#4a3a2a';
        ctx.lineCap = 'round';
        for (let i = -4; i <= 4; i++) {
          ctx.strokeStyle = INK; ctx.lineWidth = 6 * z;
          ctx.beginPath(); ctx.moveTo((lx + rx) / 2 + i * 12 * z - 30 * z, ly); ctx.lineTo((lx + rx) / 2 + i * 12 * z + 30 * z, ly - h); ctx.stroke();
          ctx.strokeStyle = seal; ctx.lineWidth = 3.4 * z; ctx.stroke();
          ctx.strokeStyle = INK; ctx.lineWidth = 6 * z;
          ctx.beginPath(); ctx.moveTo((lx + rx) / 2 + i * 12 * z + 30 * z, ly); ctx.lineTo((lx + rx) / 2 + i * 12 * z - 30 * z, ly - h); ctx.stroke();
          ctx.strokeStyle = seal; ctx.lineWidth = 3.4 * z; ctx.stroke();
        }
        if (D.id === 'ember') { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = alpha('#ff6a2a', 0.25); ctx.fill(inner); }
        ctx.restore();
      }
      // Stone pillars and the arch, carved with the dungeon's sigil.
      for (const x of [lx, rx]) {
        const p = new Path2D(); p.roundRect(x - 11 * z, ly - h * 0.72, 22 * z, h * 0.72, 3 * z);
        ctx.stroke(p); shade3(ctx, p, T.stone[0], T.stone[1], T.stone[2], 3 * z, 1.4 * z);
        ctx.fillStyle = alpha(glow, 0.6); ctx.beginPath(); ctx.arc(x, ly - h * 0.45, 3 * z, 0, TAU); ctx.fill();
      }
      const arch = new Path2D();
      arch.moveTo(lx - 14 * z, ly - h * 0.68); arch.quadraticCurveTo((lx + rx) / 2, ly - h * 1.2, rx + 14 * z, ly - h * 0.68);
      arch.lineTo(rx + 2 * z, ly - h * 0.62); arch.quadraticCurveTo((lx + rx) / 2, ly - h * 1.02, lx - 2 * z, ly - h * 0.62); arch.closePath();
      ctx.stroke(arch); shade3(ctx, arch, T.stone[0], T.stone[1], T.stone[2], 3 * z, 1.4 * z);
      // A skull keystone.
      const kx = (lx + rx) / 2, ky = ly - h * 0.98;
      ctx.fillStyle = BONE; ctx.beginPath(); ctx.ellipse(kx, ky, 8 * z, 7 * z, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = open > 0.5 ? glow : INK;
      ctx.beginPath(); ctx.arc(kx - 3 * z, ky, 1.8 * z, 0, TAU); ctx.arc(kx + 3 * z, ky, 1.8 * z, 0, TAU); ctx.fill();
    } else {
      // The south door is a low gap between two worn stumps of stone.
      for (const x of [lx, rx]) {
        const p = new Path2D(); p.roundRect(x - 10 * z, ly - h, 20 * z, h, 3 * z);
        ctx.stroke(p); shade3(ctx, p, T.stone[0], T.stone[1], T.stone[2], 3 * z, 1.4 * z);
      }
    }
    ctx.restore();
  }

  drawDungeonEffects(ctx, base, ground) {
    for (const e of this.fx.effects) {
      const k = e.t / e.dur;
      if (e.kind === 'boltRangePop') {
        ctx.setTransform(base);
        const [x, y] = this.project(e.x, e.y, BOLT_HEIGHT);
        const z = this.cam.zoom, grow = easeOut(k);
        ctx.strokeStyle = alpha(e.color, 0.9 * (1 - grow));
        ctx.lineWidth = Math.max(1, 3 * z * (1 - k));
        ctx.beginPath(); ctx.arc(x, y, e.r * z * (1 + 1.5 * grow), 0, TAU); ctx.stroke();
      } else if (e.kind === 'summonCircle') {
        ground();
        ctx.save();
        ctx.translate(e.x, e.y);
        const grow = easeOut(Math.min(1, k * 2.2)), fade = k > 0.85 ? (1 - k) / 0.15 : 1;
        ctx.globalAlpha = fade;
        ctx.fillStyle = alpha(BLOOD, 0.18);
        ctx.beginPath(); ctx.arc(0, 0, e.r * grow, 0, TAU); ctx.fill();
        ctx.strokeStyle = alpha(RED, 0.9); ctx.lineWidth = e.boss ? 5 : 2.5;
        ctx.beginPath(); ctx.arc(0, 0, e.r * grow, 0, TAU); ctx.stroke();
        ctx.rotate(this.time * (e.boss ? 0.8 : 2));
        ctx.lineWidth = e.boss ? 3 : 1.6;
        ctx.beginPath();
        for (let i = 0; i <= 5; i++) { const a = (i * TAU * 2) / 5; const x = Math.cos(a) * e.r * 0.8 * grow, y = Math.sin(a) * e.r * 0.8 * grow; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
        ctx.restore();
        ctx.setTransform(base);
        // A column of red light while it forms.
        const [sx, sy] = this.project(e.x, e.y, 0);
        const hgt = (e.boss ? 260 : 80) * this.cam.zoom * Math.sin(Math.min(1, k) * Math.PI);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(0, sy - hgt, 0, sy);
        g.addColorStop(0, alpha(BLOOD, 0)); g.addColorStop(1, alpha(BLOOD, 0.45 * fade));
        ctx.fillStyle = g;
        const wv = e.r * 0.9 * this.cam.zoom;
        ctx.fillRect(sx - wv, sy - hgt, wv * 2, hgt);
        ctx.restore();
      } else if (e.kind === 'pillar') {
        ctx.setTransform(base);
        const [sx, sy] = this.project(e.x, e.y, 0);
        const z = this.cam.zoom, hgt = 160 * z * Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.9 + 0.1), wv = e.r * 0.7 * z * (1 - k * 0.5);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(0, sy - hgt, 0, sy);
        g.addColorStop(0, alpha(e.color, 0)); g.addColorStop(0.4, alpha(e.color, 0.7 * (1 - k))); g.addColorStop(1, alpha('#fff0c0', 0.9 * (1 - k)));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(sx, sy - hgt / 2, wv, hgt / 2, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
  }
}

export { BOSS_HEIGHT };
