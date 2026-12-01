// A vessel's mind: a small neural network plus a direct "reflex" grid that
// wires each sense straight to each action. Everything starts random, so a
// fresh mind cannot even walk toward the foe; it has to learn all of it.

import { BODY_R, ARENA_R, SPIRIT_MAX, MAX_CARDS } from './constants.js';
import { closestOnSegment, foeOf, spellCost } from './sim.js';
import { applyRules } from './rules.js';
import { makeRng } from './rng.js';

export const SENSES = [
  { key: 'bias', label: 'Always on', group: 'self' },
  { key: 'foeAhead', label: 'Foe is ahead', group: 'foe' },
  { key: 'foeRight', label: 'Foe is to the right', group: 'foe' },
  { key: 'foeNear', label: 'Foe is near', group: 'foe' },
  { key: 'foeReach', label: 'Foe is in reach', group: 'foe' },
  { key: 'foeDriftF', label: 'Foe drifts ahead', group: 'foe' },
  { key: 'foeDriftR', label: 'Foe drifts right', group: 'foe' },
  { key: 'driftF', label: 'I drift ahead', group: 'self' },
  { key: 'driftR', label: 'I drift right', group: 'self' },
  { key: 'foeSwing', label: 'Foe is swinging at me', group: 'foe' },
  { key: 'foeRoll', label: 'Foe is dashing', group: 'foe' },
  { key: 'foeCast', label: 'Foe is casting', group: 'foe' },
  { key: 'dangerF', label: 'Danger is ahead', group: 'world' },
  { key: 'dangerR', label: 'Danger is to the right', group: 'world' },
  { key: 'dangerNear', label: 'Danger is close', group: 'world' },
  { key: 'swingReady', label: 'I can swing', group: 'self' },
  { key: 'rollReady', label: 'I am staggered', group: 'self' },
  { key: 'spellReady', label: 'I can cast', group: 'self' },
  { key: 'spirit', label: 'My spirit', group: 'self' },
  { key: 'health', label: 'My health', group: 'self' },
  { key: 'foeHealth', label: 'Foe health', group: 'foe' },
  { key: 'centerF', label: 'Center is ahead', group: 'world' },
  { key: 'centerR', label: 'Center is to the right', group: 'world' },
  { key: 'ringRoom', label: 'Room before the ring', group: 'world' },
  { key: 'wallF', label: 'Wall is ahead', group: 'world' },
  { key: 'wallR', label: 'Wall is to the right', group: 'world' },
  { key: 'wallNear', label: 'Wall is close', group: 'world' },
  { key: 'combo', label: 'Combo step', group: 'self' },
  { key: 'lastTurn', label: 'Last turn', group: 'self' },
  { key: 'lastSwing', label: 'Last swing', group: 'self' },
  { key: 'markF', label: 'Marker is ahead', group: 'mark' },
  { key: 'markR', label: 'Marker is to the right', group: 'mark' },
  { key: 'markNear', label: 'I am near the marker', group: 'mark' },
  { key: 'foeMarkNear', label: 'Foe is near the marker', group: 'mark' },
  { key: 'card1', label: 'Card 1 is active', group: 'card' },
  { key: 'card2', label: 'Card 2 is active', group: 'card' },
  { key: 'card3', label: 'Card 3 is active', group: 'card' },
  { key: 'card4', label: 'Card 4 is active', group: 'card' },
  { key: 'foeAimsAtMe', label: 'Foe aims at me', group: 'foe' },
  { key: 'foeOutreach', label: 'Foe outreaches me', group: 'foe' },
  { key: 'foeSpirit', label: 'Foe spirit', group: 'foe' },
  { key: 'foeSpellReady', label: 'Foe can cast', group: 'foe' },
  { key: 'foeStaggered', label: 'Foe is staggered', group: 'foe' },
  { key: 'foeFar', label: 'Foe distance', group: 'foe' },
  { key: 'recovering', label: 'I am recovering', group: 'self' },
  { key: 'lastStep', label: 'Last step', group: 'self' },
  { key: 'lastStrafe', label: 'Last strafe', group: 'self' },
  { key: 'ringClosed', label: 'How far the ring has closed', group: 'world' },
  { key: 'allyF', label: 'Ally is ahead', group: 'ally' },
  { key: 'allyR', label: 'Ally is to the right', group: 'ally' },
  { key: 'allyNear', label: 'Ally is near', group: 'ally' },
  { key: 'otherFoeNear', label: 'Another foe is near', group: 'ally' },
];

export const ACTIONS = [
  { key: 'turn', label: 'Turn' },
  { key: 'fwd', label: 'Step forward' },
  { key: 'side', label: 'Step right' },
  { key: 'swing', label: 'Swing' },
  { key: 'roll', label: 'Unused' },
  { key: 'cast', label: 'Cast' },
];

export const N_IN = SENSES.length;
export const N_OUT = ACTIONS.length;
// A funnel: the first tier is widest and takes in every sense, each later
// tier is narrower and boils that down further before the action heads.
export const HIDDEN = [48, 32, 24];
export const LAYERS = [N_IN, ...HIDDEN, N_OUT];
// Tiers after the first also pass their input straight through (a residual
// skip into the first nOut units), so a deeper tier starts out refining what
// the tier below already thinks instead of scrambling it.
const SKIP_FROM = 2;

// Parameter layout: shared hidden layers (W, b per tier), then one output head
// per command slot (no card, card 1..4), then the reflex grid R[sense][action].
// Each strategy card gets its own head so learning a card cannot overwrite the
// vessel's usual behavior; all heads share what the hidden layers perceive.
export const HEADS = MAX_CARDS + 1;
function computeLayout(layers_) {
  const layers = [];
  let off = 0;
  for (let l = 0; l < layers_.length - 2; l++) {
    const nIn = layers_[l], nOut = layers_[l + 1];
    layers.push({ w: off, b: off + nIn * nOut, nIn, nOut, skip: l >= SKIP_FROM && nOut <= nIn });
    off += nIn * nOut + nOut;
  }
  const nIn = layers_[layers_.length - 2];
  const heads = [];
  for (let h = 0; h < HEADS; h++) {
    heads.push({ w: off, b: off + nIn * N_OUT, nIn, nOut: N_OUT, start: off, end: off + nIn * N_OUT + N_OUT });
    off += nIn * N_OUT + N_OUT;
  }
  const reflex = off;
  off += N_IN * N_OUT;
  return { layers, heads, reflex, total: off };
}
export const LAYOUT = computeLayout(LAYERS);
export const PARAM_COUNT = LAYOUT.total;

// The first mind format: two tiers of 32 and 24. Saved minds in that shape are
// grown into the new one on load without changing what they do.
const V1 = computeLayout([N_IN, 32, 24, N_OUT]);

export const reflexIndex = (sense, action) => LAYOUT.reflex + sense * N_OUT + action;

// Make a card start out behaving like the vessel normally does.
export function copyHead(params, from, to) {
  const a = LAYOUT.heads[from], b = LAYOUT.heads[to];
  params.copyWithin(b.start, a.start, a.end);
}

// 1 for every parameter that is NOT used when only these heads are active.
export function unusedMask(usedHeads) {
  const m = new Uint8Array(PARAM_COUNT);
  for (let h = 0; h < HEADS; h++) {
    if (usedHeads.has(h)) continue;
    m.fill(1, LAYOUT.heads[h].start, LAYOUT.heads[h].end);
  }
  return m;
}

// Wider tiers get proportionally smaller starting weights so every tier starts
// with a similar spread of activity; skip tiers start gentler still.
function initLayer(p, L, rng, gain) {
  const s = gain / Math.sqrt(L.nIn);
  for (let i = 0; i < L.nIn * L.nOut; i++) p[L.w + i] = rng.gauss() * s;
  for (let i = 0; i < L.nOut; i++) p[L.b + i] = rng.gauss() * 0.1;
}

export function createMind(rng) {
  const p = new Float32Array(PARAM_COUNT);
  for (const L of LAYOUT.layers) initLayer(p, L, rng, L.skip ? 0.5 : 1.1);
  initLayer(p, LAYOUT.heads[0], rng, 0.6);
  for (let h = 1; h < HEADS; h++) copyHead(p, 0, h);
  for (let i = 0; i < N_IN * N_OUT; i++) p[LAYOUT.reflex + i] = rng.gauss() * 0.12;
  return p;
}

// Where each first-format parameter lands in the current layout. Old tier 1
// becomes the first 32 units of the new tier 1, old tier 2 the first 24 of the
// new tier 2; heads and reflexes keep their shape.
const V1_INDEX = (() => {
  const map = new Int32Array(V1.total);
  const [n1, n2] = LAYOUT.layers, [o1, o2] = V1.layers;
  for (const [o, n] of [[o1, n1], [o2, n2]]) {
    for (let j = 0; j < o.nOut; j++) {
      for (let i = 0; i < o.nIn; i++) map[o.w + j * o.nIn + i] = n.w + j * n.nIn + i;
      map[o.b + j] = n.b + j;
    }
  }
  for (let k = V1.heads[0].start; k < V1.total; k++) map[k] = k - V1.heads[0].start + LAYOUT.heads[0].start;
  return map;
})();

// Grow a first-format mind into the current one so it acts exactly as before:
// old weights land in their new places, the new skip tier starts silent and
// passes tier 2 through untouched, and new units get small random input
// weights (seeded from the mind itself, so every machine grows it the same
// way) but no outgoing weight, so they are free for further training to use.
export function migrateV1(old) {
  const p = new Float32Array(PARAM_COUNT);
  let h = 2166136261;
  for (let i = 0; i < old.length; i += 7) h = Math.imul(h ^ ((old[i] * 1e6) | 0), 16777619);
  const rng = makeRng(h >>> 0);
  const [n1, n2, n3] = LAYOUT.layers;
  initLayer(p, n1, rng, 0.5);
  initLayer(p, n2, rng, 0.5);
  // New tier 1 units must not reach the old tier 2 units yet.
  for (let j = 0; j < V1.layers[1].nOut; j++) p.fill(0, n2.w + j * n2.nIn + V1.layers[0].nOut, n2.w + (j + 1) * n2.nIn);
  p.fill(0, n3.w, n3.b + n3.nOut);
  for (let k = 0; k < old.length; k++) p[V1_INDEX[k]] = old[k];
  return p;
}

// Grow the trainer's running averages the same way, so training carries on
// smoothly instead of starting over with full-size jolts. New parameters get
// `fill` (for the squared-step average, the typical old value).
export function growMoments(old, fill = 0) {
  const p = new Float32Array(PARAM_COUNT).fill(fill);
  for (let k = 0; k < old.length; k++) p[V1_INDEX[k]] = old[k];
  return p;
}

// Holds reusable buffers so a forward pass allocates nothing.
export function makeBrain(params) {
  const acts = LAYERS.map((n) => new Float32Array(n));
  const brain = {
    params,
    acts, // acts[0] = senses, acts[last] = outputs; readable for the mind view
    head: 0,
    forward(input, head = 0) {
      const p = brain.params;
      brain.head = head;
      acts[0].set(input);
      const nL = LAYOUT.layers.length;
      for (let l = 0; l <= nL; l++) {
        const L = l < nL ? LAYOUT.layers[l] : LAYOUT.heads[head];
        const x = acts[l], y = acts[l + 1];
        for (let j = 0; j < L.nOut; j++) {
          let s = p[L.b + j];
          const row = L.w + j * L.nIn;
          for (let i = 0; i < L.nIn; i++) s += p[row + i] * x[i];
          if (l === nL) {
            // Reflexes add a direct sense-to-action path.
            for (let i = 0; i < N_IN; i++) s += p[LAYOUT.reflex + i * N_OUT + j] * input[i];
          }
          y[j] = L.skip ? x[j] + Math.tanh(s) : Math.tanh(s);
        }
      }
      return acts[acts.length - 1];
    },
  };
  return brain;
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// Cards arrive as a strong signal so small experiments on card wiring change behavior enough to be judged.
export const CARD_SIGNAL = 2.5;
// Marker senses are boosted for the same reason: they are silent most of the
// time, so experiments on their wiring need to make a visible difference.
export const MARK_SIGNAL = 2.5;
const tmp = { x: 0, y: 0, t: 0 };

// Build the sense vector for fighter `side`, in its own aim frame: "ahead" is
// where it points, "right" is 90 degrees clockwise on screen.
export function sense(world, side, mem, out) {
  const f = world.fighters[side], o = foeOf(world, f);
  const ca = Math.cos(f.aim), sa = Math.sin(f.aim);
  const fwd = (dx, dy) => dx * ca + dy * sa;
  const rgt = (dx, dy) => -dx * sa + dy * ca;

  const dx = o.x - f.x, dy = o.y - f.y;
  const d = Math.hypot(dx, dy) || 1;
  out[0] = 1;
  out[1] = fwd(dx, dy) / d;
  out[2] = rgt(dx, dy) / d;
  out[3] = 1 - clamp(d / 600, 0, 1);
  out[4] = clamp(1 - (d - f.weapon.reach - BODY_R) / 70, 0, 1);
  const rvx = o.vx + o.kx - f.vx - f.kx, rvy = o.vy + o.ky - f.vy - f.ky;
  out[5] = clamp(fwd(rvx, rvy) / 300, -1, 1);
  out[6] = clamp(rgt(rvx, rvy) / 300, -1, 1);
  out[7] = clamp(fwd(f.vx + f.kx, f.vy + f.ky) / 300, -1, 1);
  out[8] = clamp(rgt(f.vx + f.kx, f.vy + f.ky) / 300, -1, 1);
  // Is the foe's swing aimed at me?
  const facing = (-dx * Math.cos(o.aim) - dy * Math.sin(o.aim)) / d;
  out[9] = o.st === 'attack' && o.atk.phase < 2 ? clamp(facing * 1.5, 0, 1) * clamp(1.5 - d / 200, 0, 1) : 0;
  out[10] = o.st === 'dash' ? 1 : 0;
  out[11] = o.st === 'cast' && o.cast.phase === 0 ? 1 : 0;

  // The most urgent danger: an enemy bloom mark or a charging beam's line.
  let best = 0, hx = 0, hy = 0;
  for (const h of world.hazards) {
    if (h.team === f.team) continue;
    const ex = h.x - f.x, ey = h.y - f.y, ed = Math.hypot(ex, ey);
    const p = clamp(1 - (ed - h.r) / 140, 0, 1) * (0.5 + 0.5 * h.t / h.delay);
    if (p > best) { best = p; hx = ex; hy = ey; }
  }
  for (const s of world.shots) {
    if (s.team === f.team) continue;
    const ex = s.x - f.x, ey = s.y - f.y, ed = Math.hypot(ex, ey);
    const p = clamp(1 - (ed - BODY_R) / 160, 0, 1);
    if (p > best) { best = p; hx = ex; hy = ey; }
  }
  // Arrows, ring blades, witchfire, wells, voids, echoes from the higher-level kit.
  for (const a of world.arcana || []) {
    if (a.team === f.team || !a.danger) continue;
    const ex = a.x - f.x, ey = a.y - f.y, ed = Math.hypot(ex, ey);
    const p = clamp(1 - (ed - a.danger) / 140, 0, 1) * 0.9;
    if (p > best) { best = p; hx = ex || 0.01; hy = ey; }
  }
  // Dungeon dangers: monster telegraphs, bolts and traps (circles or lines).
  if (world.dangers) {
    for (const h of world.dangers) {
      if (h.team === f.team) continue;
      let ex, ey, hr = h.r;
      if (h.ring !== undefined) {
        // An expanding ring: only its front matters, and only from outside it.
        const cx = f.x - h.x, cy = f.y - h.y, cd = Math.hypot(cx, cy) || 1;
        if (cd < h.ring) continue;
        const rm = (h.r + h.ring) / 2;
        ex = h.x + cx / cd * rm - f.x; ey = h.y + cy / cd * rm - f.y; hr = (h.r - h.ring) / 2;
      } else if (h.x2 !== undefined) { closestOnSegment(f.x, f.y, h.x, h.y, h.x2, h.y2, tmp); ex = tmp.x - f.x; ey = tmp.y - f.y; }
      else { ex = h.x - f.x; ey = h.y - f.y; }
      const ed = Math.hypot(ex, ey);
      const p = clamp(1 - (ed - hr) / 140, 0, 1) * h.k;
      if (p > best) { best = p; hx = ex || 0.01; hy = ey; }
    }
  }
  if (o.st === 'cast' && o.cast.phase === 0 && (o.loadout.spell === 'blast' || o.loadout.spell === 'grasp')) {
    const ax = Math.cos(o.aim), ay = Math.sin(o.aim);
    const t = clamp((f.x - o.x) * ax + (f.y - o.y) * ay, 0, o.spell.length + 30);
    const px = o.x + ax * t, py = o.y + ay * t;
    const ex = px - f.x, ey = py - f.y, ed = Math.hypot(ex, ey);
    const p = clamp(1 - (ed - BODY_R) / 120, 0, 1);
    if (p > best) { best = p; hx = ex; hy = ey; }
  }
  const hd = Math.hypot(hx, hy) || 1;
  out[12] = best ? fwd(hx, hy) / hd * best : 0;
  out[13] = best ? rgt(hx, hy) / hd * best : 0;
  out[14] = best;

  out[15] = f.st === 'free' || (f.st === 'attack' && f.atk.phase === 2) ? 1 : 0;
  out[16] = f.st === 'hurt' ? 1 : 0;
  out[17] = f.spirit >= spellCost(f) && f.spellCd <= 0 ? 1 : 0;
  out[18] = f.spirit / SPIRIT_MAX;
  out[19] = f.hp / f.maxHp;
  out[20] = o.hp / o.maxHp;

  const cd = Math.hypot(f.x, f.y);
  const off = clamp(cd / ARENA_R, 0, 1);
  out[21] = cd > 1 ? fwd(-f.x, -f.y) / cd * off : 0;
  out[22] = cd > 1 ? rgt(-f.x, -f.y) / cd * off : 0;
  out[23] = clamp((world.borderR - cd) / 150, -1, 1);

  let wb = 0, wx = 0, wy = 0;
  for (const w of world.walls) {
    closestOnSegment(f.x, f.y, w.x1, w.y1, w.x2, w.y2, tmp);
    const ex = tmp.x - f.x, ey = tmp.y - f.y, ed = Math.hypot(ex, ey);
    const p = clamp(1 - (ed - w.thick / 2) / 200, 0, 1);
    if (p > wb) { wb = p; wx = ex; wy = ey; }
  }
  const wd = Math.hypot(wx, wy) || 1;
  out[24] = wb ? fwd(wx, wy) / wd * wb : 0;
  out[25] = wb ? rgt(wx, wy) / wd * wb : 0;
  out[26] = wb;

  out[27] = f.st === 'attack' ? (f.atk.i + 1) / f.weapon.combo.length : 0;
  out[28] = mem ? mem.turn : 0;
  out[29] = mem ? mem.swing : 0;
  // The marker a player planted for the active card, if any.
  const m = f.mark;
  if (m) {
    const mx = m.x - f.x, my = m.y - f.y, md = Math.hypot(mx, my) || 1;
    const near = 1 - clamp(md / 420, 0, 1);
    const k = MARK_SIGNAL * (0.3 + 0.7 * clamp(md / 120, 0, 1));
    out[30] = fwd(mx, my) / md * k;
    out[31] = rgt(mx, my) / md * k;
    out[32] = near * MARK_SIGNAL;
    out[33] = (1 - clamp(Math.hypot(m.x - o.x, m.y - o.y) / 420, 0, 1)) * MARK_SIGNAL;
  } else {
    out[30] = out[31] = out[32] = out[33] = 0;
  }
  for (let c = 0; c < MAX_CARDS; c++) out[34 + c] = f.cmd === c ? CARD_SIGNAL : 0;

  // Richer context: what the foe is about to do and how it measures up.
  out[38] = (-dx * Math.cos(o.aim) - dy * Math.sin(o.aim)) / d;
  out[39] = clamp((o.weapon.reach - f.weapon.reach) / 70, -1, 1);
  out[40] = o.spirit / SPIRIT_MAX;
  out[41] = o.spirit >= spellCost(o) && o.spellCd <= 0 ? 1 : 0;
  out[42] = o.st === 'hurt' || (o.st === 'attack' && o.atk.phase === 2) || (o.st === 'cast' && o.cast.phase === 1) ? 1 : 0;
  out[43] = clamp(d / 1000, 0, 1);
  out[44] = (f.st === 'attack' && f.atk.phase === 2) || (f.st === 'cast' && f.cast.phase === 1) || f.st === 'hurt' ? 1 : 0;
  out[45] = mem ? mem.fwd : 0;
  out[46] = mem ? mem.strafe : 0;
  out[47] = clamp((ARENA_R - world.borderR) / ARENA_R, 0, 1);
  // Team fights: the nearest ally and a second foe, if there are any.
  let ally = null, ad = Infinity, other = null, od = Infinity;
  for (const x of world.fighters) {
    if (x === f || x.st === 'dead') continue;
    const xd = Math.hypot(x.x - f.x, x.y - f.y);
    if (x.team === f.team) { if (xd < ad) { ad = xd; ally = x; } } else if (x !== o && xd < od) { od = xd; other = x; }
  }
  if (ally) {
    const ex = ally.x - f.x, ey = ally.y - f.y, ed = ad || 1;
    out[48] = fwd(ex, ey) / ed; out[49] = rgt(ex, ey) / ed; out[50] = 1 - clamp(ed / 500, 0, 1);
  } else out[48] = out[49] = out[50] = 0;
  out[51] = other ? 1 - clamp(od / 500, 0, 1) : 0;
  return out;
}

// Turn raw outputs into an action the simulation understands.
export function decode(outputs, act) {
  act.turn = outputs[0];
  act.mf = outputs[1];
  act.mr = outputs[2];
  act.attack = outputs[3] > 0;
  act.roll = false; // output 4 is kept so saved minds still load, but nothing rolls
  act.cast = outputs[5] > 0;
  act.mx = undefined;
  act.my = undefined;
  return act;
}

// A controller that thinks every few ticks and repeats its last action between.
// `rules` (optional) holds strict rules per head: [usual, card 1, ...].
export function mindController(params, rules = null) {
  const brain = makeBrain(params);
  const input = new Float32Array(N_IN);
  const mem = { turn: 0, swing: 0, fwd: 0, strafe: 0 };
  const act = { turn: 0, mf: 0, mr: 0, attack: false, roll: false, cast: false };
  return {
    brain,
    rules,
    input,
    act,
    think(world, side) {
      sense(world, side, mem, input);
      const head = world.fighters[side].cmd + 1;
      const out = brain.forward(input, head);
      decode(out, act);
      const r = rules && rules[head];
      if (r) applyRules(world, side, act, r);
      mem.turn = out[0];
      mem.swing = out[3];
      mem.fwd = out[1];
      mem.strafe = out[2];
      return act;
    },
  };
}

// Compact transport for weights (base64 of a Float32Array).
export function encodeParams(p) {
  const bytes = new Uint8Array(p.buffer, p.byteOffset, p.byteLength);
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// A first-format mind is grown into the new shape. Pass grow = false for
// arrays that are not weights (optimizer state): they come back in their old
// shape for growMoments, so check the length.
export function decodeParams(b64, grow = true) {
  let bytes;
  if (typeof Buffer !== 'undefined') bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  else {
    const s = atob(b64);
    bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  }
  const n = bytes.length / 4;
  if (n !== PARAM_COUNT && n !== V1.total) return null;
  let p = new Float32Array(n);
  new Uint8Array(p.buffer).set(bytes);
  for (let i = 0; i < p.length; i++) {
    if (!Number.isFinite(p[i])) return null;
    if (p[i] > 8) p[i] = 8; else if (p[i] < -8) p[i] = -8;
  }
  if (n === V1.total && grow) p = migrateV1(p);
  return p;
}
