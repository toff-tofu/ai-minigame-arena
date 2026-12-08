// Original frontier silhouettes in Skirry's outlined, cel-shaded combat style.
// Feet are at the origin and the creature faces right, as in the Delve art.
import { TAU, blob, cel, dark, dots, ell, flat, glow, glowEye, limb, lines, mix, poly } from './inkkit.js';

const sin = Math.sin;
const diamond = (x, y, rx, ry) => poly([[x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y]]);
const wings = new Set(['bird', 'moth', 'ray']);
const walkers = new Set(['hound', 'boar', 'lizard', 'stilt']);
const heavy = new Set(['crab', 'beetle', 'golem']);

const ornament = {
  cask: 'band', vent: 'vent', shell: 'shell', leaf: 'leaf', honey: 'comb', fern: 'fern',
  lichen: 'lichen', shale: 'facet', iron: 'band', wool: 'wool', heather: 'sprig', grain: 'grain',
  ice: 'facet', pine: 'branch', bark: 'bark', frostwater: 'facet', eddy: 'wave', rope: 'rope',
  ochre: 'band', fruit: 'fruit', straw: 'grain', lantern: 'vent', mirror: 'wave', glass: 'facet',
};

// Crest cutouts give the larger encounters distinct silhouettes at a distance.
const crest = {
  cask: [[-33, -13], [-32, -31], [-21, -31], [-20, -19], [-12, -23], [-9, -15]],
  vent: [[-16, -27], [-18, -49], [-10, -50], [-6, -33], [0, -45], [8, -43], [6, -27]],
  shell: [[-24, -17], [-32, -33], [-21, -30], [-19, -45], [-11, -34], [-5, -42], [-3, -25]],
  leaf: [[-20, -40], [-30, -61], [-16, -56], [-19, -66], [-7, -58], [-1, -64], [1, -46]],
  honey: [[-12, -29], [-25, -39], [-26, -49], [-16, -49], [-11, -42], [-2, -47], [3, -39], [-4, -31]],
  fern: [[-3, -40], [-10, -65], [-5, -73], [6, -71], [9, -61], [4, -54], [0, -59], [3, -64], [-3, -65], [4, -41]],
  lichen: [[-20, -37], [-22, -46], [-13, -53], [-4, -53], [-6, -61], [4, -65], [15, -61], [14, -51], [19, -47], [19, -36]],
  shale: [[-19, -25], [-15, -47], [-9, -38], [-2, -50], [1, -33], [12, -42], [10, -26]],
  iron: [[-24, -23], [-23, -49], [-7, -51], [1, -42], [-6, -40], [-11, -43], [-17, -42], [-17, -22]],
  wool: [[9, -26], [4, -39], [8, -50], [22, -49], [27, -42], [23, -35], [16, -36], [18, -40], [20, -41], [15, -43], [12, -37], [17, -27]],
  heather: [[-23, -15], [-36, -35], [-27, -33], [-29, -43], [-20, -40], [-16, -32], [-10, -37], [-11, -17]],
  grain: [[-19, -42], [-6, -45], [-15, -66], [-5, -70], [4, -52], [9, -49], [4, -68], [14, -71], [21, -45], [19, -39]],
  ice: [[0, -41], [-7, -57], [-9, -73], [-2, -63], [3, -75], [8, -56], [14, -61], [12, -43]],
  pine: [[-27, -20], [-27, -37], [-20, -35], [-22, -50], [-11, -40], [-5, -52], [-3, -33], [5, -38], [8, -23]],
  bark: [[-8, -30], [-18, -45], [-15, -59], [-7, -49], [-1, -52], [-2, -59], [4, -66], [6, -50], [0, -42], [5, -32]],
  frostwater: [[-31, -37], [-33, -56], [-25, -61], [-20, -50], [-13, -57], [-12, -42], [-5, -41], [-8, -34]],
  eddy: [[-31, -15], [-39, -33], [-35, -43], [-32, -29], [-24, -33], [-24, -26], [-16, -27], [-16, -11]],
  rope: [[-9, -32], [-18, -52], [-12, -59], [-5, -55], [-6, -48], [-10, -49], [-8, -44], [0, -33]],
  ochre: [[-17, -26], [-22, -44], [-14, -51], [-1, -54], [11, -47], [15, -35], [9, -28], [7, -39], [1, -45], [-11, -42], [-12, -28]],
  fruit: [[-8, -33], [-13, -57], [-9, -64], [0, -59], [3, -51], [9, -62], [19, -61], [17, -50], [8, -48], [3, -32]],
  straw: [[-21, -39], [-28, -63], [-20, -60], [-13, -45], [-12, -65], [-4, -62], [-1, -45], [5, -65], [11, -62], [10, -42], [19, -58], [25, -52], [18, -38]],
  lantern: [[-18, -44], [-12, -61], [-3, -61], [3, -67], [11, -61], [16, -61], [23, -45]],
  mirror: [[5, -40], [11, -53], [10, -62], [19, -61], [25, -54], [20, -43]],
  glass: [[-32, -42], [-37, -56], [-29, -65], [-19, -48], [-12, -63], [-5, -59], [-4, -43], [1, -53], [7, -52], [5, -36]],
};

// Painted into shells, wings and armor, and engraved on the local sites.
function emblem(ctx, x, y, motif, color, S) {
  const mark = ornament[motif];
  switch (mark) {
    case 'facet':
      flat(ctx, diamond(x, y, 6, 10), color, S, 0.7);
      lines(ctx, [[x, y - 10, x + 1, y + 4, x - 6, y]], dark(color), 0.8, S);
      break;
    case 'band':
    case 'rope':
      lines(ctx, [[x - 8, y - 4, x, y + 1, x + 8, y - 4], [x - 8, y + 1, x, y + 6, x + 8, y + 1]], color, 1.8, S, mark === 'rope' ? [2, 2] : null);
      break;
    case 'leaf':
    case 'fern':
    case 'branch':
    case 'sprig':
    case 'grain':
      lines(ctx, [[x, y + 8, x + 1, y - 10]], color, 1.15, S);
      for (let i = -1; i <= 1; i++) {
        const h = y + i * 5, r = mark === 'fern' ? 7 + i * 2 : 6;
        flat(ctx, ell(x - 3, h, r * 0.62, 1.4, 0.5), color, S, 0.45);
        flat(ctx, ell(x + 4, h - 2, r * 0.62, 1.4, -0.55), color, S, 0.45);
      }
      break;
    case 'bark':
      lines(ctx, [[x - 5, y + 7, x - 1, y - 1, x - 3, y - 8], [x + 2, y + 6, x + 5, y, x + 3, y - 6]], color, 1.4, S);
      break;
    case 'shell':
    case 'wave':
    case 'wool':
      for (let i = -1; i <= 1; i++) {
        lines(ctx, [[x - 7, y + i * 3, x - 2, y - 7 + i * 3, x + 4, y + i * 3, x + 8, y - 3 + i * 3]], color, 1.35, S);
      }
      break;
    case 'vent':
      flat(ctx, blob([[x - 4, y + 6], [x - 7, y - 1], [x + 2, y - 10], [x + 3, y - 3], [x + 7, y], [x + 4, y + 6]]), color, S, 0.7);
      break;
    case 'comb':
      for (const [u, v] of [[0, -4], [-4, 3], [4, 3]]) {
        const hex = Array.from({ length: 6 }, (_, i) => [x + u + Math.cos(i * TAU / 6) * 4.4, y + v + sin(i * TAU / 6) * 4.4]);
        flat(ctx, poly(hex), color, S, 0.8);
      }
      break;
    case 'fruit':
    case 'lichen':
      dots(ctx, [[x - 5, y, 2], [x + 4, y + 2, 3], [x, y - 5, 2.6]], color, S);
      break;
  }
}

function winged(ctx, p, S, shape, motif, [body, trim, light]) {
  const moth = shape === 'moth', ray = shape === 'ray';
  const flap = sin(p.t * (moth ? 17 : 8)) * (p.k ? 3 : 8);
  const tail = ray ? -44 : -26, height = ray ? 25 : 31;
  ctx.translate(0, -18 + sin(p.t * 4) * 4 + p.k * 6);
  cel(ctx, limb([[-9, -13], [-22, -9], [tail + 8, -15], [tail, -8]], ray ? 8 : 12, 2), body, S);
  cel(ctx, blob([[10, -14], [-2, -22], [-23, -height - flap], [-34, -height - flap + 7], [-18, -12], [2, -8]]), body, S);
  cel(ctx, blob([[-18, -16], [-6, -24], [14, -22], [23, -13], [14, -8], [-2, -7]]), trim, S);
  const tip = ray ? -34 : -27;
  cel(ctx, blob([[12, -18], [0, -8], [tip, -4 + flap], [tip + 6, -18], [-11, -26], [4, -24]]), body, S);
  if (moth) cel(ctx, blob([[-8, -18], [-16, -36 - flap], [-24, -40 - flap], [-27, -28], [-20, -14]]), trim, S);
  emblem(ctx, -12, -15 + flap * 0.32, motif, light, S);
  const tipX = ray ? 28 : moth ? 24 : 32;
  flat(ctx, poly([[17, -17], [tipX + p.act * 4, -13], [17, -10]]), trim, S);
  glowEye(ctx, 15, -17, 1.85, light, S);
  if (moth) lines(ctx, [[17, -19, 21, -30, 28, -29], [12, -20, 13, -30, 19, -33]], light, 1, S);
}

function runner(ctx, p, S, shape, motif, [body, trim, light], boss) {
  const stilt = shape === 'stilt', boar = shape === 'boar', lizard = shape === 'lizard';
  const top = stilt ? -34 : lizard ? -23 : -28;
  const reach = p.act ? 7 : -p.k * 4;
  const walk = p.moving ? p.walk : p.t * 3;
  const stride = p.moving ? 5 : 1.2;
  ctx.translate(0, -p.hop * 9);
  for (let i = 0; i < 4; i++) {
    const x = 13 * (i % 2 ? 1 : -1) + (i < 2 ? -4 : 3);
    const step = sin(walk + i * 2.1) * stride;
    cel(ctx, limb([[x, top * 0.6], [x + 4 + step * 0.6, top * 0.28], [x + step, -2]], stilt ? 5 : 8, 4), i < 2 ? dark(body) : body, S);
    flat(ctx, ell(x + step + 1, -1.5, stilt ? 3 : 4, 2), trim, S, 0.65);
  }
  cel(ctx, limb([[-16, top + 8], [-23, top + 7], [-29, top - 5], [lizard ? -43 : -33, top + 8]], 10, 2), body, S);
  cel(ctx, blob([[-22, top + 9], [-11, top - 5], [9, top - 3], [20, top + 7], [11, top + 16], [-13, top + 14]]), body, S);
  if (boar || lizard) for (let i = 0; i < 4; i++) {
    const x = i * 9 - 17, y = top - 1 - i % 2 * 4;
    cel(ctx, poly([[x - 6, y + 6], [x - 3, y - 7 - (boss ? 4 : 0)], [x + 4, y - 3], [x + 7, y + 5]]), trim, S);
  }
  emblem(ctx, -5, top + 5, motif, light, S);
  ctx.save();
  ctx.translate(reach, stilt ? -6 : p.k * 4);
  if (stilt) cel(ctx, limb([[11, -22], [12, -34], [19, -43], [21, -45]], 13, 9), trim, S);
  const y = stilt ? -42 : top + 1;
  cel(ctx, blob([[9, y + 5], [13, y - 8], [23, y - 7], [27, y - 1], [32, y + 2], [27, y + 8], [17, y + 9]]), trim, S);
  const height = stilt && boss ? 24 : boar ? 11 : 9;
  if (!lizard) for (const dx of [0, 8]) {
    cel(ctx, poly([[11 + dx, y - 2], [7 + dx, y - height - dx * 0.4], [16 + dx, y - height + 4], [18 + dx, y - 4]]), body, S);
    if (stilt && boss) lines(ctx, [[11 + dx, y - 13, 6 + dx, y - 18, 2 + dx, y - 25]], light, 2.8, S);
  }
  if (boar) flat(ctx, poly([[26, y + 8], [34, y + 6], [35, y - 2], [30, y + 4]]), light, S);
  glowEye(ctx, 22, y - 2, 1.65, light, S);
  ctx.restore();
}

function armored(ctx, p, S, shape, motif, [body, trim, light]) {
  const crab = shape === 'crab', golem = shape === 'golem';
  const top = golem ? -47 : crab ? -28 : -34;
  const reach = p.k * -6 + p.act * 7;
  for (let i = 0; i < (golem ? 2 : 6); i++) {
    const x = (i - (golem ? 0.5 : 2.5)) * (golem ? 23 : 7);
    const stride = p.moving ? sin(p.walk + i * 1.3) * 5 : 0;
    cel(ctx, limb([[x, -15], [x * 1.35, -10], [x * 1.26 + stride, -2]], golem ? 15 : 6, golem ? 12 : 3), body, S);
  }
  const shell = golem ? poly([[-22, -10], [-28, -31], [-13, top], [15, top + 2], [26, -29], [16, -11]]) :
    blob([[-23, -9], [-24, -20], [-13, top - 3], [9, top], [21, -19], [18, -9], [0, -5]]);
  cel(ctx, shell, trim, S);
  for (const [x, y] of [[-14, top + 7], [0, top + 5], [12, top + 12]]) {
    flat(ctx, poly([[x - 6, y + 6], [x - 7, y], [x, y - 4], [x + 7, y], [x + 5, y + 6]]), body, S, 0.9);
  }
  emblem(ctx, -6, top + 16, motif, light, S);
  ctx.save();
  ctx.translate(reach, golem ? -10 : 0);
  cel(ctx, ell(14, top + 13, golem ? 10 : 7, 8), body, S);
  for (const [y, n] of [[top + 18, 8], [top + 25, 0]]) {
    cel(ctx, limb([[10, y + 3], [21, y + 1], [27, y - 2]], golem ? 11 : 7, golem ? 12 : 6), body, S);
    const x = 26 + n;
    const tip = crab ? x + 9 + p.act * 3 : x + 4;
    cel(ctx, poly([[x - 6, y + 7], [x - 8, y - 5], [x + 2, y - 8],
      [tip, y - 6], [x + 2, y], [tip, y + 2], [x + 3, y + 8]]), trim, S);
  }
  glowEye(ctx, 16, top + 12, 2, light, S);
  ctx.restore();
}

function drifter(ctx, p, S, shape, motif, [body, trim, light]) {
  const jelly = shape === 'jelly', serpent = shape === 'serpent';
  const drift = sin(p.t * 5) * 3;
  const top = jelly ? -39 : serpent ? -35 : -51;
  ctx.translate(p.act * 5 - p.k * 4, drift + p.k * -3);
  if (serpent) {
    cel(ctx, limb([[-42, -12 + drift], [-30, 9], [18, -1], [5, -19], [2, -28], [17, -26]], 16, 7), body, S);
    for (let i = 0; i < 4; i++) {
      const x = i * 9 - 24;
      cel(ctx, poly([[x - 4, -12], [x - 7, -23 - sin(i) * 4], [x + 1, -22], [x + 5, -10]]), trim, S);
    }
  } else for (let i = -2; i <= 2; i++) {
    const x = i * 7, s = sin(p.t * 5 + i) * 6;
    cel(ctx, limb([[x, -23], [x - 4, -16], [x + s - 4, -10], [x + s, jelly ? -6 : -1]], jelly ? 5 : 8, 1.5), body, S);
  }
  const hood = jelly ? blob([[-22, -20], [-24, -28], [-12, top], [10, top - 3], [25, -28], [23, -17], [3, -16]]) :
    serpent ? blob([[-4, -23], [1, top - 5], [18, top - 4], [28, -31], [31, -23], [20, -20], [7, -22]]) :
      poly([[-19, -15], [-16, -36], [-22, top + 8], [-4, top], [16, top - 1], [24, -33], [29, -17], [11, -21], [2, -9]]);
  cel(ctx, hood, trim, S);
  emblem(ctx, serpent ? 7 : -5, top + 11, motif, light, S);
  const eyeY = jelly ? -24 : serpent ? -32 : -34;
  glowEye(ctx, jelly ? 11 : 15, eyeY, 2.4, light, S);
  glowEye(ctx, jelly ? 18 : 22, eyeY + 1, 1.4, light, S);
}

export function drawQuestCreature(ctx, p, S, { shape, motif, colors, role, expansion }) {
  const lair = role === 'lair', captain = role === 'hold';
  const boss = lair || captain;
  const scale = lair ? 2.2 : captain ? 1.72 : 1.06;
  const [body, trim, light] = colors;
  const palette = p.phase ? [mix(body, trim, 0.25), mix(trim, light, 0.22), light] : colors;
  const pen = { ...S, ol: S.ol * (boss ? 0.85 : 1), sd: 2.5, ld: 1.2 };
  ctx.save();
  ctx.scale(scale, scale);
  if (p.k > 0.15 || p.phase || p.roar) {
    const strength = p.roar ? 0.66 : Math.max(p.k * 0.48, p.phase ? 0.28 : 0);
    glow(ctx, 9, -26, (boss ? 36 : 28) + p.k * 14, light, strength);
  }
  if (lair) {
    const [x, y] = crest[motif][2];
    cel(ctx, poly(crest[motif]), trim, pen);
    emblem(ctx, x + 3, y + 7, motif, light, pen);
  }
  if (expansion) {
    const peak = lair ? -48 : -35;
    cel(ctx, poly([[-25, -15], [-32, peak + 3], [-26, peak - 5], [-17, peak + 8], [-11, -20]]), body, pen);
    flat(ctx, diamond(-24, peak + 10, 4, 7), light, pen);
  }
  if (wings.has(shape)) winged(ctx, p, pen, shape, motif, palette);
  else if (walkers.has(shape)) runner(ctx, p, pen, shape, motif, palette, boss);
  else if (heavy.has(shape)) armored(ctx, p, pen, shape, motif, palette);
  else drifter(ctx, p, pen, shape, motif, palette);
  if (captain) {
    // Officers wear a pennant with the same mark as the fort.
    const x = -22, y = -40;
    lines(ctx, [[x, y + 17, x - 3, y - 9]], light, 1.7, pen);
    flat(ctx, poly([[x - 3, y - 9], [x - 20, y - 9], [x - 16, y - 4], [x - 22, y + 1], [x - 2, y + 2]]), expansion ? body : trim, pen);
    if (expansion) lines(ctx, [[x - 18, y - 7, x - 11, y - 3, x - 18, y + 1]], light, 1.3, pen);
  }
  ctx.restore();
}

export function drawQuestEmblem(ctx, motif, x, y, scale, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  emblem(ctx, 0, 0, motif, color, { ol: 0.8, flash: false });
  ctx.restore();
}
