// A vessel's mind: a neural network of a shape the player picks, plus a
// direct "reflex" grid that wires each sense straight to each action.
// Everything starts random, so a fresh mind cannot even walk toward the foe;
// it has to learn all of it.
//
// Every shape ends the same way: a feature vector feeds one output head per
// command slot (usual, card 1..4), and the reflex grid adds a straight path
// from the senses. So cards, reflexes and combat lessons work for any shape.
// A mind's shape is recognized from its length alone: every shape and size
// has a different parameter count, so saves and the network need no header.

import { BODY_R, ARENA_R, SPIRIT_MAX, MAX_CARDS, WEAPONS, SPELLS, spellKind } from './constants.js';
import { seenFoe } from './abyss.js';
import { fieldNorm } from './field.js';
import { closestOnSegment, foeOf, spellCost, swingReaches, angleDiff, rad } from './sim.js';
import { applyRules } from './rules.js';
import { makeRng } from './rng.js';
import { fastSums, weightsFor } from './kernel.js';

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
  { key: 'dangerF', label: 'Danger is ahead', group: 'threat' },
  { key: 'dangerR', label: 'Danger is to the right', group: 'threat' },
  { key: 'dangerNear', label: 'Danger is close', group: 'threat' },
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
  // Projectile prediction: where each incoming shot will pass and when.
  { key: 'shotSoon', label: 'A shot will hit me soon', group: 'threat' },
  { key: 'shotOutF', label: 'Way out of the shot is ahead', group: 'threat' },
  { key: 'shotOutR', label: 'Way out of the shot is to the right', group: 'threat' },
  { key: 'shotFromF', label: 'Shot comes from ahead', group: 'threat' },
  { key: 'shotFromR', label: 'Shot comes from the right', group: 'threat' },
  { key: 'shotCount', label: 'Shots on course to hit me', group: 'threat' },
  { key: 'shot2Soon', label: 'A second shot will hit soon', group: 'threat' },
  { key: 'shot2OutF', label: 'Way out of the second shot is ahead', group: 'threat' },
  { key: 'shot2OutR', label: 'Way out of the second shot is to the right', group: 'threat' },
  // Marked ground: blooms, monster telegraphs, traps about to fire.
  { key: 'inMark', label: 'I stand in a red mark', group: 'threat' },
  { key: 'markLands', label: 'The red mark is about to land', group: 'threat' },
  { key: 'markOutF', label: 'Way out of the mark is ahead', group: 'threat' },
  { key: 'markOutR', label: 'Way out of the mark is to the right', group: 'threat' },
  // Reading the foe ahead of time.
  { key: 'leadR', label: 'Turn to lead the foe', group: 'foe' },
  { key: 'leadF', label: 'Aimed where the foe will be', group: 'foe' },
  { key: 'foeClosing', label: 'Foe is closing in', group: 'foe' },
  { key: 'foeWindup', label: 'Foe windup progress', group: 'foe' },
  { key: 'foeCanHit', label: "Foe's swing would reach me", group: 'foe' },
  { key: 'iCanHit', label: 'My swing would land now', group: 'self' },
  // Packs, rooms and pickups (dungeons).
  { key: 'foesNear', label: 'Foes nearby', group: 'foe' },
  { key: 'crowdF', label: 'The pack is ahead', group: 'foe' },
  { key: 'crowdR', label: 'The pack is to the right', group: 'foe' },
  { key: 'foeBig', label: 'Foe is a boss or brute', group: 'foe' },
  { key: 'roomF', label: 'Room wall is ahead', group: 'world' },
  { key: 'roomR', label: 'Room wall is to the right', group: 'world' },
  { key: 'roomNear', label: 'Room wall is close', group: 'world' },
  { key: 'heartF', label: 'A heart is ahead', group: 'world' },
  { key: 'heartR', label: 'A heart is to the right', group: 'world' },
  { key: 'heartNear', label: 'A heart is near', group: 'world' },
  { key: 'inRoom', label: 'In a dungeon room', group: 'world' },
  { key: 'lastEvade', label: 'Last sidestep', group: 'self' },
  { key: 'lastLock', label: 'Last lock-on', group: 'self' },
];

// The first six are the original actions (saved minds keep them). The rest
// are higher-level moves the mind can blend in: each is a whole steering or
// aiming behavior worked out from the senses, so one strong weight is enough
// to, say, step out of every red mark. None of them is a dodge: there are no
// invulnerable moves, only better places to stand.
export const ACTIONS = [
  { key: 'turn', label: 'Turn' },
  { key: 'fwd', label: 'Step forward' },
  { key: 'side', label: 'Step right' },
  { key: 'swing', label: 'Swing' },
  { key: 'roll', label: 'Unused' },
  { key: 'cast', label: 'Cast' },
  { key: 'lock', label: 'Lock on', hint: 'Turns its aim straight at the foe' },
  { key: 'lead', label: 'Lead aim', hint: 'Aims where the foe will be when the hit or shot arrives' },
  { key: 'evade', label: 'Sidestep shots', hint: 'Steps out of the path of incoming shots' },
  { key: 'unmark', label: 'Leave marks', hint: 'Takes the shortest way out of red marks' },
  { key: 'orbit', label: 'Circle', hint: 'Circles the foe; the sign picks the direction' },
  { key: 'range', label: 'Spacing', hint: 'Plus closes to striking distance, minus backs off to spell range' },
  { key: 'safe', label: 'Safe ground', hint: 'Heads for the middle, away from the dark and the walls' },
  { key: 'toMark', label: 'To marker', hint: "Walks to the active card's marker" },
  { key: 'ally', label: 'Regroup', hint: 'Moves back toward the nearest ally' },
  { key: 'heart', label: 'Grab heart', hint: 'Goes for the nearest heart' },
  { key: 'weak', label: 'Pick weakest', hint: 'Aims and moves against the weakest foe instead of the nearest' },
  { key: 'brake', label: 'Stand firm', hint: 'Slows its steps to hold a spot' },
];

export const N_IN = SENSES.length;
export const N_OUT = ACTIONS.length;
export const HEADS = MAX_CARDS + 1;
export const SENSE_INDEX = Object.fromEntries(SENSES.map((s, i) => [s.key, i]));

// Threat tokens for the Watcher shape: up to K things that matter right now
// (shots, marks, foes), each described by T numbers in the mind's own frame.
export const TOKENS = 8;
export const TOKEN_DIM = 8;

// ---------------------------------------------------------------- shapes

export const SIZES = [
  { id: 'small', name: 'Compact', line: 'Fewer weights: every round moves it further, but it can hold less.' },
  { id: 'large', name: 'Large', line: 'The standard size.' },
  { id: 'huge', name: 'Huge', line: 'The most room for skill, but each weight gets a weaker share of the signal, so it needs more rounds.' },
];

export const SHAPES = [
  {
    id: 'funnel', name: 'Funnel', sigil: 'knot',
    line: 'Three tiers that narrow, each refining the last through a skip path.',
    edge: 'Balanced. The deep tiers can learn combinations no single sense shows, like "foe is recovering and I am in reach".',
    best: 'All-round play; took the fewest hits in trap rooms in testing',
    sizes: { small: [64, 48, 32], large: [128, 96, 64], huge: [192, 160, 112] },
  },
  {
    id: 'sprawl', name: 'Sprawl', sigil: 'star',
    line: 'One very wide tier straight into the actions.',
    edge: 'Learns fastest. With one tier, a small change to a weight changes behavior in a direct way, so each round\'s experiments give a cleaner signal. Lower ceiling for subtle timing.',
    best: 'Fresh minds, duels and mixed partners',
    sizes: { small: [128], large: [320], huge: [512] },
  },
  {
    id: 'echo', name: 'Echo', sigil: 'moon',
    line: 'A recurrent mind with a memory that carries over from one thought to the next.',
    edge: 'Remembers. Gated memory cells hold what it saw a moment ago, at mixed speeds, so it can learn rhythms: how long a windup lasts, when a trap fires, where a shot was headed.',
    best: 'Windups and timing against melee foes',
    sizes: { small: { P: 48, M: 32 }, large: { P: 96, M: 64 }, huge: { P: 144, M: 96 } },
  },
  {
    id: 'coven', name: 'Coven', sigil: 'eye',
    line: 'Several expert minds and a gate that picks which ones lead.',
    edge: 'Specializes. Different situations (a duel, a pack of monsters, a hail of shots) are sent to different experts, so learning one does not wear down another.',
    best: 'Many partners at once, and archers',
    sizes: { small: { E: 3, H1: 32, H2: 24 }, large: { E: 4, H1: 64, H2: 48 }, huge: { E: 6, H1: 80, H2: 56 } },
  },
  {
    id: 'twin', name: 'Twin', sigil: 'pin',
    line: 'Two hemispheres: one reads danger and the ground, the other reads the foe and the cards.',
    edge: 'Keeps safety separate, and is the lightest shape. Footwork against shots and marks is learned in its own stream, so learning to attack does not unlearn staying alive. With the fewest weights, its rounds run fastest.',
    best: 'Fast rounds on slower machines',
    sizes: { small: { H1: 32, H2: 24 }, large: { H1: 80, H2: 48 }, huge: { H1: 112, H2: 72 } },
  },
  {
    id: 'watcher', name: 'Watcher', sigil: 'flame',
    line: 'Attention over every shot, mark and foe at once.',
    edge: 'Tracks many threats. Instead of only the two most urgent shots, it reads up to eight threats with shared weights and learns where to look, so what it learns about one shot applies to all of them.',
    best: 'Archers and many shots at once',
    sizes: { small: { D: 16, H1: 48, H2: 32 }, large: { D: 32, H1: 96, H2: 64 }, huge: { D: 48, H1: 144, H2: 96 } },
  },
];
export const SHAPE_BY_ID = Object.fromEntries(SHAPES.map((s) => [s.id, s]));
export const DEFAULT_SHAPE = 'funnel';
export const DEFAULT_SIZE = 'large';

// Sense groups each Twin hemisphere reads.
const TWIN_A = new Set(['threat', 'world', 'self']);
const TWIN_B = new Set(['foe', 'self', 'mark', 'card', 'ally']);
const pickSenses = (groups) => Int32Array.from(SENSES.flatMap((s, i) => (groups.has(s.group) ? [i] : [])));

// Parameter layout helpers.
function layoutBuilder() {
  const b = { off: 0, blocks: [] };
  b.dense = (name, nIn, nOut, gain = 1.1) => {
    const B = { k: b.blocks.length, name, nIn, nOut, w: b.off, b: b.off + nIn * nOut, gain };
    b.off += nIn * nOut + nOut;
    b.blocks.push(B);
    return B;
  };
  return b;
}

// One link in the mind view: weights of `blk` drawn from column `from`
// (block inputs inStart..inStart+inCount, at node fromOff..) to column `to`.
const link = (blk, from, to, o = {}) => ({ blk, from, to, inStart: 0, inCount: blk.nIn, fromOff: 0, toOff: 0, inMap: null, ...o });

function buildShape(shapeId, sizeId) {
  const S = SHAPE_BY_ID[shapeId], z = S.sizes[sizeId];
  const L = layoutBuilder();
  const A = { shape: shapeId, size: sizeId, id: `${shapeId}:${sizeId}` };
  switch (shapeId) {
    case 'funnel': {
      const [h1, h2, h3] = z;
      A.l = [L.dense('tier 1', N_IN, h1), L.dense('tier 2', h1, h2), L.dense('tier 3', h2, h3, 0.5)];
      A.F = h3;
      A.cols = [{ n: N_IN, label: 'senses' }, { n: h1, label: 'tier 1' }, { n: h2, label: 'tier 2' }, { n: h3, label: 'tier 3' }];
      A.links = [link(A.l[0], 0, 1), link(A.l[1], 1, 2), link(A.l[2], 2, 3)];
      A.featCols = [3];
      break;
    }
    case 'sprawl': {
      const [h] = z;
      A.l = [L.dense('wide tier', N_IN, h, 1.3)];
      A.F = h;
      A.cols = [{ n: N_IN, label: 'senses' }, { n: h, label: 'wide tier' }];
      A.links = [link(A.l[0], 0, 1)];
      A.featCols = [1];
      break;
    }
    case 'echo': {
      const { P, M } = z;
      A.P = P; A.M = M;
      A.pre = L.dense('perception', N_IN, P);
      A.gate = L.dense('keep gate', P + M, M, 0.6);
      A.cand = L.dense('memory', P + M, M, 0.9);
      A.F = P + M;
      A.cols = [{ n: N_IN, label: 'senses' }, { n: P, label: 'perception' }, { n: M, label: 'memory' }];
      A.links = [link(A.pre, 0, 1), link(A.cand, 1, 2, { inCount: P })];
      A.featCols = [1, 2];
      break;
    }
    case 'coven': {
      const { E, H1, H2 } = z;
      A.E = E; A.H1 = H1; A.H2 = H2;
      A.gate = L.dense('gate', N_IN, E, 2.2);
      A.ex = Array.from({ length: E }, (_, e) => [L.dense(`expert ${e + 1}`, N_IN, H1), L.dense(`expert ${e + 1} tier 2`, H1, H2)]);
      A.F = H2 + E;
      A.cols = [{ n: N_IN, label: 'senses' }, { n: E * H1, label: 'experts' }, { n: E * H2, label: 'expert views' }, { n: H2, label: 'blend' }, { n: E, label: 'gate' }];
      A.links = A.ex.flatMap(([a, b], e) => [link(a, 0, 1, { toOff: e * H1 }), link(b, 1, 2, { fromOff: e * H1, toOff: e * H2 })]);
      A.links.push(link(A.gate, 0, 4));
      A.featCols = [3, 4];
      break;
    }
    case 'twin': {
      const { H1, H2 } = z;
      A.ia = pickSenses(TWIN_A); A.ib = pickSenses(TWIN_B);
      A.a1 = L.dense('danger tier 1', A.ia.length, H1); A.a2 = L.dense('danger tier 2', H1, H2);
      A.b1 = L.dense('hunt tier 1', A.ib.length, H1); A.b2 = L.dense('hunt tier 2', H1, H2);
      A.H1 = H1; A.H2 = H2;
      A.F = 2 * H2;
      A.cols = [{ n: N_IN, label: 'senses' }, { n: 2 * H1, label: 'danger | hunt' }, { n: 2 * H2, label: 'danger | hunt' }];
      A.links = [
        link(A.a1, 0, 1, { inMap: A.ia }), link(A.b1, 0, 1, { inMap: A.ib, toOff: H1 }),
        link(A.a2, 1, 2), link(A.b2, 1, 2, { fromOff: H1, toOff: H2 }),
      ];
      A.featCols = [2];
      break;
    }
    case 'watcher': {
      const { D, H1, H2 } = z;
      A.D = D; A.H2 = H2;
      A.enc = L.dense('threat encoder', TOKEN_DIM, D, 1.2);
      A.query = L.dense('where to look', N_IN, D, 1.0);
      A.t1 = L.dense('trunk 1', N_IN, H1); A.t2 = L.dense('trunk 2', H1, H2);
      A.F = H2 + 2 * D;
      A.cols = [{ n: N_IN, label: 'senses' }, { n: TOKENS, label: 'threats' }, { n: H1, label: 'trunk 1' }, { n: H2, label: 'trunk 2' }, { n: 2 * D, label: 'focus' }];
      A.links = [link(A.t1, 0, 2), link(A.t2, 2, 3)];
      A.featCols = [3, 4];
      break;
    }
    default: throw new Error(`unknown shape ${shapeId}`);
  }
  A.blocks = L.blocks;
  A.heads = [];
  for (let h = 0; h < HEADS; h++) {
    const start = L.off;
    const B = L.dense(`head ${h}`, A.F, N_OUT, 0.6);
    A.heads.push({ ...B, start, end: L.off });
  }
  A.headBlocks = L.blocks.splice(L.blocks.length - HEADS, HEADS);
  A.reflex = L.off;
  L.off += N_IN * N_OUT;
  A.total = L.off;
  // Head links: features (possibly split over columns) to the actions.
  const outCol = A.cols.length;
  A.cols.push({ n: N_OUT, label: 'actions' });
  A.headLinks = (h) => {
    let start = 0;
    return A.featCols.map((c) => {
      const n = A.cols[c].n, l = link(A.heads[h], c, outCol, { inStart: start, inCount: n });
      start += n;
      return l;
    });
  };
  A.forward = FORWARD[shapeId];
  A.alloc = () => ALLOC[shapeId](A);
  return A;
}

// ---------------------------------------------------------------- forward passes

const sigmoid = (v) => 1 / (1 + Math.exp(-v));

// Each output's bias plus its weighted inputs, before squashing. Works through
// four outputs at once, which keeps the processor busier than one by one.
// The result is shared: read it before asking for the next one.
const SUMS = new Float64Array(1024);
function sums(s, p, B, x, xOff = 0) {
  if (s.fast) {
    const out = fastSums(s.fast, p, B, x, xOff);
    if (out) return out;
  }
  const nIn = B.nIn, nOut = B.nOut, b = B.b;
  let j = 0, row = B.w;
  for (; j + 4 <= nOut; j += 4, row += 4 * nIn) {
    const r1 = row + nIn, r2 = r1 + nIn, r3 = r2 + nIn;
    let s0 = p[b + j], s1 = p[b + j + 1], s2 = p[b + j + 2], s3 = p[b + j + 3];
    for (let i = 0; i < nIn; i++) {
      const v = x[xOff + i];
      s0 += p[row + i] * v; s1 += p[r1 + i] * v; s2 += p[r2 + i] * v; s3 += p[r3 + i] * v;
    }
    SUMS[j] = s0; SUMS[j + 1] = s1; SUMS[j + 2] = s2; SUMS[j + 3] = s3;
  }
  for (; j < nOut; j++, row += nIn) {
    let v = p[b + j];
    for (let i = 0; i < nIn; i++) v += p[row + i] * x[xOff + i];
    SUMS[j] = v;
  }
  return SUMS;
}

function layer(s, p, B, x, y, skip = false, yOff = 0) {
  const v = sums(s, p, B, x);
  for (let j = 0; j < B.nOut; j++) y[yOff + j] = skip ? x[j] + Math.tanh(v[j]) : Math.tanh(v[j]);
}

const ALLOC = {
  funnel: (A) => ({ cols: A.cols.map((c) => new Float32Array(c.n)) }),
  sprawl: (A) => ({ cols: A.cols.map((c) => new Float32Array(c.n)) }),
  echo: (A) => ({ cols: A.cols.map((c) => new Float32Array(c.n)), cat: new Float32Array(A.P + A.M), z: new Float32Array(A.M) }),
  coven: (A) => ({ cols: A.cols.map((c) => new Float32Array(c.n)), h1: new Float32Array(A.H1), g: new Float32Array(A.E) }),
  twin: (A) => ({ cols: A.cols.map((c) => new Float32Array(c.n)), xa: new Float32Array(A.ia.length), xb: new Float32Array(A.ib.length), t: new Float32Array(A.H1) }),
  watcher: (A) => ({ cols: A.cols.map((c) => new Float32Array(c.n)), e: new Float32Array(TOKENS * A.D), q: new Float32Array(A.D), a: new Float32Array(TOKENS) }),
};

// Each fills the brain's feature vector `feat` from the senses `x`.
const FORWARD = {
  funnel(p, A, s, x, feat) {
    const c = s.cols;
    layer(s, p, A.l[0], x, c[1]);
    layer(s, p, A.l[1], c[1], c[2]);
    layer(s, p, A.l[2], c[2], c[3], true);
    feat.set(c[3]);
  },
  sprawl(p, A, s, x, feat) {
    layer(s, p, A.l[0], x, s.cols[1]);
    feat.set(s.cols[1]);
  },
  echo(p, A, s, x, feat) {
    const c = s.cols, P = A.P, M = A.M, mem = c[2];
    layer(s, p, A.pre, x, c[1]);
    s.cat.set(c[1]);
    s.cat.set(mem, P);
    // Gated memory: z decides how much of each cell to overwrite this thought.
    const keep = sums(s, p, A.gate, s.cat);
    for (let j = 0; j < M; j++) s.z[j] = sigmoid(keep[j]);
    const next = sums(s, p, A.cand, s.cat);
    for (let j = 0; j < M; j++) mem[j] += s.z[j] * (Math.tanh(next[j]) - mem[j]);
    feat.set(c[1]);
    feat.set(mem, P);
  },
  coven(p, A, s, x, feat) {
    const c = s.cols, E = A.E, H1 = A.H1, H2 = A.H2;
    // Softmax gate over experts.
    const gate = sums(s, p, A.gate, x);
    let mx = -Infinity;
    for (let e = 0; e < E; e++) {
      const v = gate[e];
      s.g[e] = v;
      if (v > mx) mx = v;
    }
    let sum = 0;
    for (let e = 0; e < E; e++) { s.g[e] = Math.exp(s.g[e] - mx); sum += s.g[e]; }
    for (let e = 0; e < E; e++) s.g[e] /= sum;
    const blend = c[3];
    blend.fill(0);
    for (let e = 0; e < E; e++) {
      const [a, b] = A.ex[e];
      layer(s, p, a, x, c[1], false, e * H1);
      s.h1.set(c[1].subarray(e * H1, (e + 1) * H1));
      layer(s, p, b, s.h1, c[2], false, e * H2);
      const ge = s.g[e];
      for (let j = 0; j < H2; j++) blend[j] += ge * c[2][e * H2 + j];
    }
    c[4].set(s.g);
    feat.set(blend);
    feat.set(s.g, H2);
  },
  twin(p, A, s, x, feat) {
    const c = s.cols, H1 = A.H1, H2 = A.H2;
    for (let i = 0; i < A.ia.length; i++) s.xa[i] = x[A.ia[i]];
    for (let i = 0; i < A.ib.length; i++) s.xb[i] = x[A.ib[i]];
    layer(s, p, A.a1, s.xa, c[1], false, 0);
    layer(s, p, A.b1, s.xb, c[1], false, H1);
    s.t.set(c[1].subarray(0, H1));
    layer(s, p, A.a2, s.t, c[2], false, 0);
    s.t.set(c[1].subarray(H1));
    layer(s, p, A.b2, s.t, c[2], false, H2);
    feat.set(c[2]);
  },
  watcher(p, A, s, x, feat, tokens) {
    const c = s.cols, D = A.D, H2 = A.H2;
    layer(s, p, A.t1, x, c[2]);
    layer(s, p, A.t2, c[2], c[3]);
    // Where to look, from the senses.
    const look = sums(s, p, A.query, x);
    for (let j = 0; j < D; j++) s.q[j] = look[j];
    const n = tokens ? tokens.count | 0 : 0;
    const focus = c[4];
    focus.fill(0);
    c[1].fill(0);
    if (n > 0) {
      const scale = 1 / Math.sqrt(D);
      let mx = -Infinity;
      for (let k = 0; k < n; k++) {
        const eo = k * D, read = sums(s, p, A.enc, tokens, k * TOKEN_DIM);
        let score = 0;
        for (let j = 0; j < D; j++) {
          const v = Math.tanh(read[j]);
          s.e[eo + j] = v;
          score += v * s.q[j];
        }
        score *= scale;
        s.a[k] = score;
        if (score > mx) mx = score;
      }
      let sum = 0;
      for (let k = 0; k < n; k++) { s.a[k] = Math.exp(s.a[k] - mx); sum += s.a[k]; }
      for (let j = 0; j < D; j++) focus[D + j] = -1;
      for (let k = 0; k < n; k++) {
        const ak = s.a[k] / sum, eo = k * D;
        c[1][k] = ak;
        for (let j = 0; j < D; j++) {
          const v = s.e[eo + j];
          focus[j] += ak * v;
          if (v > focus[D + j]) focus[D + j] = v;
        }
      }
    }
    feat.set(c[3]);
    feat.set(focus, H2);
  },
};

// ---------------------------------------------------------------- registry

// Older saved formats (52 senses, 6 actions): the very first two-tier mind
// and the three-tier funnel. Both grow into the Large funnel.
const OLD_IN = 52, OLD_OUT = 6;
function legacyLayout(hidden) {
  const sizes = [OLD_IN, ...hidden];
  const layers = [];
  let off = 0;
  for (let l = 0; l < hidden.length; l++) {
    const nIn = sizes[l], nOut = sizes[l + 1];
    layers.push({ w: off, b: off + nIn * nOut, nIn, nOut });
    off += nIn * nOut + nOut;
  }
  const nIn = sizes[sizes.length - 1];
  const heads = [];
  for (let h = 0; h < HEADS; h++) { heads.push({ w: off, b: off + nIn * OLD_OUT, nIn, start: off }); off += nIn * OLD_OUT + OLD_OUT; }
  const reflex = off;
  off += OLD_IN * OLD_OUT;
  return { layers, heads, reflex, total: off };
}
const V1 = legacyLayout([32, 24]);
const V2 = legacyLayout([48, 32, 24]);

export const ARCHS = [];
const ARCH_BY_LEN = new Map();
const ARCH_BY_ID = new Map();
for (const S of SHAPES) {
  for (const Z of SIZES) {
    const A = buildShape(S.id, Z.id);
    // Every shape and size needs its own length; pad with unused weights if two collide.
    while (ARCH_BY_LEN.has(A.total) || A.total === V1.total || A.total === V2.total) A.total += 1;
    ARCH_BY_LEN.set(A.total, A);
    ARCH_BY_ID.set(A.id, A);
    ARCHS.push(A);
  }
}

export const archFor = (shape = DEFAULT_SHAPE, size = DEFAULT_SIZE) => ARCH_BY_ID.get(`${shape}:${size}`) || ARCH_BY_ID.get(`${DEFAULT_SHAPE}:${DEFAULT_SIZE}`);
export const DEFAULT_ARCH = archFor();
export const PARAM_COUNT = DEFAULT_ARCH.total;
/** The architecture a parameter array (or its length) belongs to, or null. */
export function archOf(p) {
  const n = typeof p === 'number' ? p : p?.length;
  return ARCH_BY_LEN.get(n) || null;
}
export const isMindLength = (n) => ARCH_BY_LEN.has(n);

export const reflexIndex = (A, sense, action) => A.reflex + sense * N_OUT + action;

// Make a card start out behaving like the vessel normally does. Works on the
// weights and on the optimizer's arrays alike (they share the length).
export function copyHead(params, from, to) {
  const A = archOf(params);
  if (!A) return;
  const a = A.heads[from], b = A.heads[to];
  params.copyWithin(b.start, a.start, a.end);
}

// 1 for every parameter that is NOT used when only these heads are active.
export function unusedMask(A, usedHeads) {
  const m = new Uint8Array(A.total);
  for (let h = 0; h < HEADS; h++) {
    if (usedHeads.has(h)) continue;
    m.fill(1, A.heads[h].start, A.heads[h].end);
  }
  m.fill(1, A.reflex + N_IN * N_OUT, A.total); // padding
  return m;
}

// Wider tiers get proportionally smaller starting weights so every tier starts
// with a similar spread of activity.
function initBlock(p, B, rng, gain = B.gain) {
  const s = gain / Math.sqrt(B.nIn);
  for (let i = 0; i < B.nIn * B.nOut; i++) p[B.w + i] = rng.gauss() * s;
  for (let i = 0; i < B.nOut; i++) p[B.b + i] = rng.gauss() * 0.1;
}

export function createMind(rng, shape = DEFAULT_SHAPE, size = DEFAULT_SIZE) {
  const A = archFor(shape, size);
  const p = new Float32Array(A.total);
  for (const B of A.blocks) initBlock(p, B, rng);
  // Memory cells start with a spread of keep rates: some forget in a blink,
  // some hold on for half a second.
  if (A.shape === 'echo') for (let j = 0; j < A.M; j++) p[A.gate.b + j] = -0.5 - 2.5 * (j / A.M) + rng.gauss() * 0.2;
  initBlock(p, A.heads[0], rng, 0.6);
  for (let h = 1; h < HEADS; h++) copyHead(p, 0, h);
  for (let i = 0; i < N_IN * N_OUT; i++) p[A.reflex + i] = rng.gauss() * 0.12;
  return p;
}

// ---------------------------------------------------------------- growing old minds

// Where each old parameter lands in the Large funnel. Old senses and actions
// keep their numbers; new ones come after them.
function legacyIndex(L, into) {
  const map = new Int32Array(L.total);
  L.layers.forEach((o, l) => {
    const n = into.l[l];
    for (let j = 0; j < o.nOut; j++) {
      for (let i = 0; i < o.nIn; i++) map[o.w + j * o.nIn + i] = n.w + j * n.nIn + i;
      map[o.b + j] = n.b + j;
    }
  });
  L.heads.forEach((o, h) => {
    const n = into.heads[h];
    for (let j = 0; j < OLD_OUT; j++) {
      for (let i = 0; i < o.nIn; i++) map[o.w + j * o.nIn + i] = n.w + j * n.nIn + i;
      map[o.b + j] = n.b + j;
    }
  });
  for (let i = 0; i < OLD_IN; i++) for (let j = 0; j < OLD_OUT; j++) map[L.reflex + i * OLD_OUT + j] = into.reflex + i * N_OUT + j;
  return map;
}
const GROW_INTO = archFor('funnel', 'large');
const V2_INDEX = legacyIndex(V2, GROW_INTO);
// The first format had no third tier: its second tier feeds the heads, and
// the new third tier starts silent so its skip path passes tier 2 through.
const V1_INDEX = (() => {
  const map = new Int32Array(V1.total);
  const n = GROW_INTO;
  V1.layers.forEach((o, l) => {
    const t = n.l[l];
    for (let j = 0; j < o.nOut; j++) {
      for (let i = 0; i < o.nIn; i++) map[o.w + j * o.nIn + i] = t.w + j * t.nIn + i;
      map[o.b + j] = t.b + j;
    }
  });
  V1.heads.forEach((o, h) => {
    const t = n.heads[h];
    for (let j = 0; j < OLD_OUT; j++) {
      for (let i = 0; i < o.nIn; i++) map[o.w + j * o.nIn + i] = t.w + j * t.nIn + i;
      map[o.b + j] = t.b + j;
    }
  });
  for (let i = 0; i < OLD_IN; i++) for (let j = 0; j < OLD_OUT; j++) map[V1.reflex + i * OLD_OUT + j] = n.reflex + i * N_OUT + j;
  return map;
})();

// Grow an old mind into the Large funnel so it acts exactly as before: old
// weights land in their new places, new units get small random inputs (seeded
// from the mind itself, so every machine grows it the same way) but no path
// into anything old, and the new actions start silent.
function growLegacy(old, L, index) {
  const A = GROW_INTO;
  const p = new Float32Array(A.total);
  let h = 2166136261;
  for (let i = 0; i < old.length; i += 7) h = Math.imul(h ^ ((old[i] * 1e6) | 0), 16777619);
  const rng = makeRng(h >>> 0);
  for (const B of A.l) initBlock(p, B, rng, 0.5);
  const oldW = L.layers.map((o) => o.nOut);
  const oldIn = [OLD_IN, ...oldW];
  // Old units must not hear new senses or new units.
  A.l.forEach((B, l) => {
    const keep = l < oldW.length ? oldW[l] : 0;
    for (let j = 0; j < keep; j++) p.fill(0, B.w + j * B.nIn + oldIn[l], B.w + (j + 1) * B.nIn);
  });
  // A grown third tier (first format only) starts silent: a pure pass-through.
  if (L.layers.length === 2) p.fill(0, A.l[2].w, A.l[2].b + A.l[2].nOut);
  // Heads and reflexes start at zero; old values are copied in below.
  p.fill(0, A.heads[0].start, A.total);
  for (let k = 0; k < old.length; k++) p[index[k]] = old[k];
  return p;
}

// Grow the trainer's running averages the same way. New parameters get
// `fill` (for the squared-step average, the typical old value).
export function growMoments(old, fill = 0) {
  const index = old.length === V2.total ? V2_INDEX : old.length === V1.total ? V1_INDEX : null;
  if (!index) return null;
  const p = new Float32Array(GROW_INTO.total).fill(fill);
  for (let k = 0; k < old.length; k++) p[index[k]] = old[k];
  return p;
}
export const isLegacyLength = (n) => n === V1.total || n === V2.total;

// ---------------------------------------------------------------- the brain

// Holds reusable buffers so a forward pass allocates nothing. The shape is
// read from the weights; swapping in weights of another shape rebuilds it.
export function makeBrain(params) {
  const brain = {
    params,
    head: 0,
    arch: null,
    state: null,
    cols: null, // activations per view column: senses, ..., actions
    feat: null, // what the heads read
    out: null, // actions
    get acts() { return brain.cols; },
    setup() {
      const A = archOf(brain.params) || DEFAULT_ARCH;
      brain.arch = A;
      brain.state = A.alloc();
      brain.cols = brain.state.cols; // the last column is the actions
      brain.feat = new Float32Array(A.F);
      brain.out = brain.cols[brain.cols.length - 1];
    },
    // Forget everything held in memory (the Echo shape).
    reset() {
      if (!brain.state) return;
      for (const c of brain.state.cols) c.fill(0);
    },
    forward(input, head = 0, tokens = null) {
      const p = brain.params;
      if (!brain.arch || brain.arch.total !== p.length) brain.setup();
      const A = brain.arch, state = brain.state;
      const fast = state.fast = weightsFor(p);
      brain.head = head;
      brain.cols[0].set(input);
      A.forward(p, A, state, input, brain.feat, tokens);
      const H = A.heads[head] || A.heads[0], out = brain.out;
      let v = fast && fastSums(fast, p, H, brain.feat, 0, A.reflex, input);
      if (!v) {
        state.fast = null;
        v = sums(state, p, H, brain.feat);
        // Reflexes add a direct sense-to-action path.
        for (let i = 0, k = A.reflex; i < N_IN; i++) {
          const x = input[i];
          for (let j = 0; j < N_OUT; j++) v[j] += p[k++] * x;
        }
      }
      for (let j = 0; j < N_OUT; j++) out[j] = Math.tanh(v[j]);
      return out;
    },
  };
  brain.setup();
  return brain;
}

// ---------------------------------------------------------------- senses

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// Cards arrive as a strong signal so small experiments on card wiring change behavior enough to be judged.
export const CARD_SIGNAL = 2.5;
// Marker senses are boosted for the same reason: they are silent most of the
// time, so experiments on their wiring need to make a visible difference.
export const MARK_SIGNAL = 2.5;
const tmp = { x: 0, y: 0, t: 0 };

// How fast each kind of moving thing flies, when it carries only a heading.
const SPEED = {
  arrow: WEAPONS.bow?.arrow?.speed ?? 900,
  chakram: WEAPONS.chakram?.chakram?.speed ?? 720,
  hush: SPELLS.hush?.speed ?? 500,
  spark: SPELLS.ricochet?.speed ?? 520,
  bolt: SPELLS.totem?.speed ?? 430,
  harpoon: WEAPONS.harpoon?.harpoon?.speed ?? 980,
  crescent: WEAPONS.crescent?.wave?.speed ?? 560,
};
const SEEKER_SPEED = SPELLS.seeker.speed, SEEKER_R = SPELLS.seeker.radius;
const HORIZON = 1.4; // seconds ahead a shot is worth worrying about

// Seconds until a hit or shot of mine would arrive at distance d.
export function leadTime(f, d) {
  const w = f.weapon;
  if (w.arrow) return Math.min(0.9, d / w.arrow.speed);
  if (w.chakram) return Math.min(0.9, d / w.chakram.speed);
  if (d > w.reach + 80 && f.spell?.speed && spellKind(f.loadout.spell) !== 'dash') return Math.min(0.9, d / f.spell.speed);
  return (w.combo[0]?.windup ?? 0.15) + 0.05;
}

function newMem() {
  return {
    turn: 0, swing: 0, fwd: 0, strafe: 0, evade: 0, lock: 0,
    pool: [], // reusable threat records
    list: [],
    // World-frame escape directions worked out while sensing, for the steering actions.
    view: { shotX: 0, shotY: 0, shotU: 0, markX: 0, markY: 0, markU: 0, heartX: 0, heartY: 0, heartU: 0, allyX: 0, allyY: 0, allyD: Infinity },
  };
}

function rec(mem, n) {
  let r = mem.pool[n];
  if (!r) { r = { kind: 0, x: 0, y: 0, vx: 0, vy: 0, urg: 0, on: 0, ex: 0, ey: 0 }; mem.pool[n] = r; }
  return r;
}

// A moving shot: if I stood still, when and how close would it pass?
function shotRecord(mem, n, f, x, y, vx, vy, r) {
  const rx = x - f.x, ry = y - f.y;
  const vv = vx * vx + vy * vy;
  if (vv < 1) return n;
  const t = -(rx * vx + ry * vy) / vv;
  if (t <= 0 && rx * rx + ry * ry > (r + BODY_R) ** 2) return n; // already past
  const tc = clamp(t, 0, HORIZON);
  const cx = rx + vx * tc, cy = ry + vy * tc;
  const miss = Math.hypot(cx, cy), hitR = r + BODY_R + 8;
  if (miss > hitR + 70 || t > HORIZON) return n;
  const soon = 1 - tc / HORIZON;
  const on = miss < hitR ? 1 : 0;
  const R = rec(mem, n);
  R.kind = 1; R.x = rx; R.y = ry; R.vx = vx; R.vy = vy; R.on = on;
  R.urg = on ? 0.4 + 0.6 * soon : 0.35 * soon * (1 - (miss - hitR) / 70);
  // Away from where it passes; dead-on shots get a sideways step toward the middle.
  if (miss > 3) { R.ex = -cx / miss; R.ey = -cy / miss; }
  else {
    const v = Math.sqrt(vv);
    R.ex = -vy / v; R.ey = vx / v;
    if (R.ex * -f.x + R.ey * -f.y < 0) { R.ex = -R.ex; R.ey = -R.ey; }
  }
  return n + 1;
}

// Marked ground: am I in it, how soon does it land, which way is out?
function zoneRecord(mem, n, f, h, k) {
  let ex, ey, need, cx, cy;
  if (h.ring !== undefined) {
    const dx = f.x - h.x, dy = f.y - h.y, d = Math.hypot(dx, dy) || 1;
    if (d < h.ring - BODY_R || d > h.r + BODY_R) return n;
    // Inside the band: out is whichever edge is nearer.
    const toIn = d - h.ring, toOut = h.r - d;
    if (toIn < toOut) { ex = -dx / d; ey = -dy / d; need = toIn + BODY_R; } else { ex = dx / d; ey = dy / d; need = toOut + BODY_R; }
    cx = -dx; cy = -dy;
  } else {
    if (h.x2 !== undefined) { closestOnSegment(f.x, f.y, h.x, h.y, h.x2, h.y2, tmp); cx = tmp.x - f.x; cy = tmp.y - f.y; }
    else { cx = h.x - f.x; cy = h.y - f.y; }
    const d = Math.hypot(cx, cy);
    need = h.r + BODY_R - d;
    if (need < -25) return n;
    if (d > 1) { ex = -cx / d; ey = -cy / d; } else { const l = Math.hypot(f.x, f.y) || 1; ex = -f.x / l; ey = -f.y / l; }
  }
  const R = rec(mem, n);
  R.kind = -1; R.x = cx; R.y = cy; R.vx = 0; R.vy = 0;
  R.on = need > 0 ? 1 : 0;
  R.urg = k * (need > 0 ? 1 : 0.4 * (1 + need / 25));
  R.ex = ex; R.ey = ey; R.need = need;
  return n + 1;
}

// Build the sense vector for fighter `side`, in its own aim frame: "ahead" is
// where it points, "right" is 90 degrees clockwise on screen. With `tokens`,
// also lists the most urgent threats for the Watcher shape.
export function sense(world, side, mem, out, tokens = null) {
  mem = mem || newMem();
  const f = world.fighters[side], o = seenFoe(foeOf(world, f)); // a faded wraith is sensed where it was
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
  // Along the way, collect shots and marks for the prediction senses.
  let n = 0;
  let best = 0, hx = 0, hy = 0;
  for (const h of world.hazards) {
    if (h.team === f.team) continue;
    const ex = h.x - f.x, ey = h.y - f.y, ed = Math.hypot(ex, ey);
    const k = 0.5 + 0.5 * h.t / h.delay;
    const p = clamp(1 - (ed - h.r) / 140, 0, 1) * k;
    if (p > best) { best = p; hx = ex; hy = ey; }
    n = zoneRecord(mem, n, f, h, k);
  }
  for (const s of world.shots) {
    if (s.team === f.team) continue;
    const ex = s.x - f.x, ey = s.y - f.y, ed = Math.hypot(ex, ey);
    const p = clamp(1 - (ed - BODY_R) / 160, 0, 1);
    if (p > best) { best = p; hx = ex; hy = ey; }
    n = shotRecord(mem, n, f, s.x, s.y, Math.cos(s.ang) * SEEKER_SPEED, Math.sin(s.ang) * SEEKER_SPEED, SEEKER_R);
  }
  // Arrows, ring blades, witchfire, wells, voids, echoes from the higher-level kit.
  for (const a of world.arcana || []) {
    if (a.team === f.team || !a.danger) continue;
    const ex = a.x - f.x, ey = a.y - f.y, ed = Math.hypot(ex, ey);
    const p = clamp(1 - (ed - a.danger) / 140, 0, 1) * 0.9;
    if (p > best) { best = p; hx = ex || 0.01; hy = ey; }
    const sp = SPEED[a.kind] ?? a.spd;
    if (sp && a.ang !== undefined) n = shotRecord(mem, n, f, a.x, a.y, Math.cos(a.ang) * sp, Math.sin(a.ang) * sp, a.danger);
    else if (a.seg) n = zoneRecord(mem, n, f, { x: a.x, y: a.y, x2: a.x2, y2: a.y2, r: a.danger }, 0.9);
    else n = zoneRecord(mem, n, f, { x: a.x, y: a.y, r: a.danger }, 0.9);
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
      if (!h.bolt) n = zoneRecord(mem, n, f, h, h.k);
    }
    for (const b of world.bolts || []) {
      if (b.team === f.team) continue;
      n = shotRecord(mem, n, f, b.x, b.y, Math.cos(b.ang) * b.speed, Math.sin(b.ang) * b.speed, b.r);
    }
  }
  if (o.st === 'cast' && o.cast.phase === 0 && ['blast', 'grasp'].includes(spellKind(o.loadout.spell))) {
    const ax = Math.cos(o.aim), ay = Math.sin(o.aim);
    const t = clamp((f.x - o.x) * ax + (f.y - o.y) * ay, 0, o.spell.length + 30);
    const px = o.x + ax * t, py = o.y + ay * t;
    const ex = px - f.x, ey = py - f.y, ed = Math.hypot(ex, ey);
    const p = clamp(1 - (ed - BODY_R) / 120, 0, 1);
    if (p > best) { best = p; hx = ex; hy = ey; }
    const k = clamp(0.5 + 0.5 * o.cast.t / Math.max(0.05, o.spell.windup), 0, 1);
    n = zoneRecord(mem, n, f, { x: o.x, y: o.y, x2: o.x + ax * (o.spell.length + 30), y2: o.y + ay * (o.spell.length + 30), r: (o.spell.width || 30) / 2 }, k);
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
  const cn = world.room ? cd : fieldNorm(world, f.x, f.y); // distance in the arena's own shape
  const off = clamp(cn / ARENA_R, 0, 1);
  out[21] = cd > 1 ? fwd(-f.x, -f.y) / cd * off : 0;
  out[22] = cd > 1 ? rgt(-f.x, -f.y) / cd * off : 0;
  out[23] = clamp((world.borderR - cn) / 150, -1, 1);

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
  out[28] = mem.turn;
  out[29] = mem.swing;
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
  out[45] = mem.fwd;
  out[46] = mem.strafe;
  out[47] = clamp((ARENA_R - world.borderR) / ARENA_R, 0, 1);
  // Team fights: the nearest ally and a second foe, if there are any.
  // Dungeons: how many foes are close, and where the pack is.
  let ally = null, ad = Infinity, other = null, od = Infinity;
  let packN = 0, px = 0, py = 0;
  for (const x of world.nearby?.(f.x, f.y, 720) || world.fighters) {
    if (x === f || x.st === 'dead' || x.hidden) continue;
    const xd = Math.hypot(x.x - f.x, x.y - f.y);
    if (x.team === f.team) { if (xd < ad) { ad = xd; ally = x; } continue; }
    if (x !== o && xd < od) { od = xd; other = x; }
    if (xd < 520) { const w = 1 - xd / 520; packN += xd < 320 ? 1 : 0; px += (x.x - f.x) * w; py += (x.y - f.y) * w; }
  }
  const view = mem.view;
  if (ally) {
    const ex = ally.x - f.x, ey = ally.y - f.y, ed = ad || 1;
    out[48] = fwd(ex, ey) / ed; out[49] = rgt(ex, ey) / ed; out[50] = 1 - clamp(ed / 500, 0, 1);
    view.allyX = ex / ed; view.allyY = ey / ed; view.allyD = ed;
  } else { out[48] = out[49] = out[50] = 0; view.allyD = Infinity; }
  out[51] = other ? 1 - clamp(od / 500, 0, 1) : 0;

  // ---- projectile prediction and marked ground
  let s1 = null, s2 = null, shotsOn = 0, z1 = null;
  for (let i = 0; i < n; i++) {
    const r = mem.pool[i];
    if (r.kind === 1) {
      shotsOn += r.on;
      if (!s1 || r.urg > s1.urg) { s2 = s1; s1 = r; } else if (!s2 || r.urg > s2.urg) s2 = r;
    } else if (!z1 || r.urg > z1.urg) z1 = r;
  }
  if (s1) {
    const u = s1.urg, rl = Math.hypot(s1.x, s1.y) || 1;
    out[52] = u;
    out[53] = fwd(s1.ex, s1.ey) * u; out[54] = rgt(s1.ex, s1.ey) * u;
    out[55] = fwd(s1.x, s1.y) / rl; out[56] = rgt(s1.x, s1.y) / rl;
    // Blend both shots' ways out so one step clears both when it can.
    let ex = s1.ex * u, ey = s1.ey * u;
    if (s2) { ex += s2.ex * s2.urg; ey += s2.ey * s2.urg; }
    const el = Math.hypot(ex, ey) || 1;
    view.shotX = ex / el; view.shotY = ey / el; view.shotU = Math.min(1, u + (s2 ? s2.urg * 0.5 : 0));
  } else { out[52] = out[53] = out[54] = out[55] = out[56] = 0; view.shotU = 0; }
  out[57] = clamp(shotsOn / 3, 0, 1);
  if (s2) { out[58] = s2.urg; out[59] = fwd(s2.ex, s2.ey) * s2.urg; out[60] = rgt(s2.ex, s2.ey) * s2.urg; }
  else out[58] = out[59] = out[60] = 0;
  if (z1) {
    const k = z1.urg;
    out[61] = z1.on ? 1 : 0;
    out[62] = k;
    const pull = z1.on ? clamp(z1.need / 70, 0.35, 1) : 0.3;
    out[63] = fwd(z1.ex, z1.ey) * pull; out[64] = rgt(z1.ex, z1.ey) * pull;
    view.markX = z1.ex; view.markY = z1.ey; view.markU = z1.on ? Math.max(0.5, k) : k * 0.5;
  } else { out[61] = out[62] = out[63] = out[64] = 0; view.markU = 0; }

  // ---- reading the foe ahead of time
  const lt = leadTime(f, d);
  const lx = dx + (o.vx + o.kx) * lt, ly = dy + (o.vy + o.ky) * lt, ll = Math.hypot(lx, ly) || 1;
  out[65] = rgt(lx, ly) / ll;
  out[66] = fwd(lx, ly) / ll;
  out[67] = clamp(-(rvx * dx + rvy * dy) / d / 300, -1, 1);
  if (o.st === 'attack' && o.atk.phase === 0) {
    const wu = o.mon ? (o.mon.move?.windup ?? 0.5) : (o.weapon.combo[o.atk.i]?.windup ?? 0.3);
    out[68] = clamp(o.atk.t / Math.max(0.05, wu), 0, 1);
  } else out[68] = 0;
  const toMe = Math.abs(angleDiff(Math.atan2(-dy, -dx), o.aim));
  const oStep = o.weapon.combo[Math.min(o.atk.i, o.weapon.combo.length - 1)] || {};
  out[69] = o.st !== 'dead' && swingReaches(o, f, oStep.spin, d, toMe, 8) ? 1 : 0;
  const fStep = f.weapon.combo[f.st === 'attack' ? Math.min(f.atk.i + 1, f.weapon.combo.length - 1) : 0] || {};
  out[70] = o.st !== 'dead' && swingReaches(f, o, fStep.spin, d, Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)), 0) ? 1 : 0;

  // ---- packs, rooms and pickups
  out[71] = clamp(packN / 4, 0, 1);
  const pl = Math.hypot(px, py);
  out[72] = pl > 1 ? fwd(px, py) / pl * clamp(pl / 300, 0, 1) : 0;
  out[73] = pl > 1 ? rgt(px, py) / pl * clamp(pl / 300, 0, 1) : 0;
  out[74] = o.mon ? (o.mon.boss ? 1 : clamp((rad(o) - 16) / 14, 0, 1)) : 0;
  const R = world.room;
  if (R) {
    const gx = R.hw - Math.abs(f.x), gy = R.hh - Math.abs(f.y);
    const toX = gx < gy;
    const g = toX ? gx : gy;
    const wxs = toX ? Math.sign(f.x) || 1 : 0, wys = toX ? 0 : Math.sign(f.y) || 1;
    const near = clamp(1 - (g - BODY_R) / 220, 0, 1);
    out[75] = fwd(wxs, wys) * near; out[76] = rgt(wxs, wys) * near; out[77] = near;
  } else out[75] = out[76] = out[77] = 0;
  let heart = null, hb = Infinity;
  for (const p of world.pickups || []) {
    const pd = Math.hypot(p.x - f.x, p.y - f.y);
    if (pd < hb) { hb = pd; heart = p; }
  }
  if (heart) {
    const ex = heart.x - f.x, ey = heart.y - f.y, el = hb || 1;
    const near = 1 - clamp(hb / 600, 0, 1);
    out[78] = fwd(ex, ey) / el * near; out[79] = rgt(ex, ey) / el * near; out[80] = near;
    view.heartX = ex / el; view.heartY = ey / el; view.heartU = 1;
  } else { out[78] = out[79] = out[80] = 0; view.heartU = 0; }
  out[81] = R ? 1 : 0;
  out[82] = mem.evade;
  out[83] = mem.lock;

  if (tokens) fillTokens(world, f, o, mem, n, tokens, fwd, rgt);
  return out;
}

// The Watcher's threat list: shots and marks by urgency, then the nearest foes.
function fillTokens(world, f, o, mem, n, tokens, fwd, rgt) {
  const list = mem.list;
  list.length = 0;
  for (let i = 0; i < n; i++) list.push(mem.pool[i]);
  let m = n;
  for (const x of world.nearby?.(f.x, f.y, 720) || world.fighters) {
    if (x.team === f.team || x.st === 'dead' || x.hidden) continue;
    const ex = x.x - f.x, ey = x.y - f.y, ed = Math.hypot(ex, ey);
    if (ed > 700) continue;
    const R = rec(mem, m++);
    R.kind = x.mon?.boss ? 0.8 : 0.4;
    R.x = ex; R.y = ey; R.vx = x.vx + x.kx - f.vx - f.kx; R.vy = x.vy + x.ky - f.vy - f.ky;
    R.urg = (1 - ed / 700) * (x === o ? 1 : 0.7);
    R.on = x.st === 'attack' && x.atk.phase < 2 ? 1 : 0;
    list.push(R);
  }
  list.sort((a, b) => b.urg - a.urg);
  const k = Math.min(TOKENS, list.length);
  tokens.fill(0);
  for (let i = 0; i < k; i++) {
    const r = list[i], t = i * TOKEN_DIM;
    tokens[t] = 1;
    tokens[t + 1] = r.kind;
    tokens[t + 2] = clamp(fwd(r.x, r.y) / 400, -1.5, 1.5);
    tokens[t + 3] = clamp(rgt(r.x, r.y) / 400, -1.5, 1.5);
    tokens[t + 4] = clamp(fwd(r.vx, r.vy) / 600, -1.5, 1.5);
    tokens[t + 5] = clamp(rgt(r.vx, r.vy) / 600, -1.5, 1.5);
    tokens[t + 6] = r.urg;
    tokens[t + 7] = r.on;
  }
  tokens.count = k;
}

// ---------------------------------------------------------------- actions

const pos = (v) => { v = +v; return v > 0 ? (v > 1 ? 1 : v) : 0; };
const sgn1 = (v) => clamp(+v || 0, -1, 1);

// Turn raw outputs into the mind's choices. `resolve` then works out what the
// higher-level moves mean in the world.
export function decode(outputs, act) {
  act.turn = outputs[0];
  act.mf = outputs[1];
  act.mr = outputs[2];
  act.attack = outputs[3] > 0;
  act.roll = false; // output 4 is kept so saved minds still load, but nothing rolls
  act.cast = outputs[5] > 0;
  act.lock = outputs[6];
  act.lead = outputs[7];
  act.evade = outputs[8];
  act.unmark = outputs[9];
  act.orbit = outputs[10];
  act.range = outputs[11];
  act.safe = outputs[12];
  act.toMark = outputs[13];
  act.ally = outputs[14];
  act.heart = outputs[15];
  act.weak = outputs[16];
  act.brake = outputs[17];
  act.mx = undefined;
  act.my = undefined;
  act.aimAt = undefined;
  return act;
}

function weakestFoe(world, f) {
  let best = null, bh = Infinity;
  for (const x of world.nearby?.(f.x, f.y, 720) || world.fighters) {
    if (x.team === f.team || x.st === 'dead' || x.hidden) continue;
    if (Math.hypot(x.x - f.x, x.y - f.y) > 600) continue;
    const h = x.hp / x.maxHp;
    if (h < bh) { bh = h; best = x; }
  }
  return best;
}

// Steering and aiming in world space from the mind's choices. With every
// higher-level move at zero, this is exactly the old step forward/right.
export function resolve(world, side, act, view) {
  const f = world.fighters[side];
  let o = foeOf(world, f);
  if (pos(act.weak) > 0) o = weakestFoe(world, f) || o;
  const c = Math.cos(f.aim), s = Math.sin(f.aim);
  const a = sgn1(act.mf), b = sgn1(act.mr);
  let mx = c * a - s * b, my = s * a + c * b;
  const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  const live = o !== f && o.st !== 'dead';

  const lock = pos(act.lock), lead = pos(act.lead);
  if (live && (lock > 0 || lead > 0)) {
    const t = lead * leadTime(f, d);
    act.aimAt = Math.atan2(dy + (o.vy + o.ky) * t, dx + (o.vx + o.kx) * t);
  }
  const ev = pos(act.evade);
  if (ev && view && view.shotU) { mx += view.shotX * ev * 1.6; my += view.shotY * ev * 1.6; }
  const um = pos(act.unmark);
  if (um && view && view.markU) { mx += view.markX * um * 1.6; my += view.markY * um * 1.6; }
  const orb = sgn1(act.orbit);
  if (live && orb) { mx += -uy * orb; my += ux * orb; }
  const rg = sgn1(act.range);
  if (live && Math.abs(rg) > 0.02) {
    const reach = f.weapon.reach + BODY_R + rad(o) - BODY_R;
    const want = rg > 0 ? reach - 8 : reach + 220;
    const err = clamp((d - want) / 90, -1, 1) * Math.abs(rg);
    mx += ux * err; my += uy * err;
  }
  const sf = pos(act.safe);
  if (sf) {
    const cd = Math.hypot(f.x, f.y) || 1;
    const R = world.room ? Math.min(world.room.hw, world.room.hh) : Math.min(ARENA_R, world.borderR);
    const k = clamp((world.room ? cd : fieldNorm(world, f.x, f.y)) / (R * 0.75), 0, 1.2) * sf;
    mx -= f.x / cd * k; my -= f.y / cd * k;
  }
  const tm = pos(act.toMark);
  if (tm && f.mark) {
    const ex = f.mark.x - f.x, ey = f.mark.y - f.y, el = Math.hypot(ex, ey) || 1;
    const k = clamp(el / 120, 0, 1) * tm;
    mx += ex / el * k; my += ey / el * k;
  }
  const al = pos(act.ally);
  if (al && view && view.allyD < Infinity && view.allyD > 90) { mx += view.allyX * al; my += view.allyY * al; }
  const ht = pos(act.heart);
  if (ht && view && view.heartU) { mx += view.heartX * ht; my += view.heartY * ht; }
  const br = pos(act.brake);
  if (br) { mx *= 1 - br; my *= 1 - br; }
  act.mx = mx;
  act.my = my;
  return act;
}

// A controller that thinks every few ticks and repeats its last action between.
// `rules` (optional) holds strict rules per head: [usual, card 1, ...].
export function mindController(params, rules = null) {
  const brain = makeBrain(params);
  const input = new Float32Array(N_IN);
  const tokens = new Float32Array(TOKENS * TOKEN_DIM);
  const mem = newMem();
  const act = { turn: 0, mf: 0, mr: 0, attack: false, roll: false, cast: false };
  const ctl = {
    brain,
    rules,
    input,
    tokens,
    mem,
    act,
    // Turn a set of choices into a world action (used by combat lessons too).
    finish(world, side, a, head) {
      resolve(world, side, a, mem.view);
      const r = rules && rules[head];
      if (r) applyRules(world, side, a, r);
      return a;
    },
    think(world, side) {
      const watcher = brain.arch?.shape === 'watcher';
      sense(world, side, mem, input, watcher ? tokens : null);
      const head = world.fighters[side].cmd + 1;
      const out = brain.forward(input, head, watcher ? tokens : null);
      decode(out, act);
      ctl.finish(world, side, act, head);
      mem.turn = out[0];
      mem.swing = out[3];
      mem.fwd = out[1];
      mem.strafe = out[2];
      mem.evade = out[8];
      mem.lock = out[6];
      return act;
    },
  };
  return ctl;
}

// ---------------------------------------------------------------- transport

function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

// Compact transport for weights (base64 of a Float32Array).
export function encodeParams(p) {
  return toBase64(new Uint8Array(p.buffer, p.byteOffset, p.byteLength));
}

// An old-format mind is grown into the Large funnel. Pass grow = false for
// arrays that are not weights (optimizer state): they come back in their old
// shape for growMoments, so check the length.
export function decodeParams(b64, grow = true) {
  const bytes = fromBase64(b64);
  if (bytes.length % 4) return null;
  const n = bytes.length / 4;
  const legacy = isLegacyLength(n);
  if (!isMindLength(n) && !legacy) return null;
  let p = new Float32Array(n);
  new Uint8Array(p.buffer).set(bytes);
  for (let i = 0; i < p.length; i++) {
    if (!Number.isFinite(p[i])) return null;
    if (p[i] > 8) p[i] = 8; else if (p[i] < -8) p[i] = -8;
  }
  if (legacy && grow) p = growLegacy(p, n === V1.total ? V1 : V2, n === V1.total ? V1_INDEX : V2_INDEX);
  return p;
}

// Half-precision transport for the optimizer's running averages: they only
// steer the size of the next steps, so 16 bits is plenty and saves are smaller.
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function toHalf(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 0xff) - 127 + 15;
  let m = x & 0x7fffff;
  if (e >= 31) return sign | 0x7bff; // clamp to the largest finite half
  if (e <= 0) {
    if (e < -10) return sign;
    m = (m | 0x800000) >> (1 - e);
    return sign | ((m + 0x1000) >> 13);
  }
  return sign | (e << 10) | ((m + 0x1000) >> 13);
}
function fromHalf(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return s * 65504;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}
export function encodeHalf(p) {
  const h = new Uint16Array(p.length);
  for (let i = 0; i < p.length; i++) h[i] = toHalf(p[i]);
  return toBase64(new Uint8Array(h.buffer));
}
export function decodeHalf(b64) {
  const bytes = fromBase64(b64);
  if (bytes.length % 2) return null;
  const h = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
  const p = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) p[i] = fromHalf(h[i]);
  return p;
}

/** Plain-language summary of a mind's shape, for the UI. */
export function describeArch(A) {
  const S = SHAPE_BY_ID[A.shape], Z = SIZES.find((z) => z.id === A.size);
  return { shape: S, size: Z, weights: A.total };
}
