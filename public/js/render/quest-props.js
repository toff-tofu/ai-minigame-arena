import { INK, alpha } from './art.js';
import { blob, cel, ell, flat, glow, inside, limb, lines, poly, rune, style, TAU } from './inkkit.js';
import { makeRng, hashString } from '../sim/rng.js';

const S = style(1.75, false);
const TIMBER = ['#705744', '#84654f', '#665445', '#876e57', '#64514e'];
const STONE = ['#777b72', '#948b79', '#727e77', '#a29a87', '#7f726a'];
const LEAF = ['#4c674a', '#606e4a', '#4b6154', '#777c4e', '#638059'];
const CLOTH = ['#699182', '#ad8354', '#776879', '#9f635b', '#657783'];
const LIGHT = '#ccb088';
const IRON = '#53555b';

const PROFILE = {
  rock: [[-34, 6], [-29, -18], [-10, -37], [17, -34], [34, -17], [27, 7]],
  tree: [134, 157, 113, 147, 172, 125, 143, 161, 118, 155],
  column: [47, 77, 101, 56, 124, 64, 84, 109, 41, 94],
  shelter: [72, 91, 64, 83, 74, 92, 65, 84, 71, 78],
};

const SPEC = {
  rock: [52, 77], tree: [93, 218], log: [57, 57], column: [42, 147],
  crate: [47, 69], barrel: [37, 73], shelter: [84, 128], cart: [68, 100],
  rack: [54, 91], wreck: [72, 84], lantern: [35, 119], banner: [47, 147],
  fire: [42, 41], shrub: [49, 70], reed: [42, 71], fungi: [37, 43],
  saltbush: [54, 55], heather: [54, 62], copperTree: [118, 222], pine: [91, 212],
  cairn: [45, 121], hay: [52, 70], trough: [58, 42], hive: [34, 82], kiln: [58, 104], winch: [54, 102],
};

function shadow(ctx, w, d) {
  ctx.fillStyle = '#17202356';
  ctx.fill(ell(w * 0.12, d * 0.26, w * 1.18, d, -0.09));
}

function woodGrain(ctx, x, y, w, h, seed = 0) {
  const strokes = [];
  for (let i = 0; i < 4; i++) {
    const px = x + w * (0.17 + i * 0.19), dy = (seed + i * 13) % 9;
    strokes.push([px, y - 3, px - 2, y - h * 0.20 - dy, px + 2, y - h * 0.61, px + 1, y - h * 0.92]);
  }
  lines(ctx, strokes, alpha(LIGHT, 0.45), 0.95, S);
}

function rock(ctx, v, rng) {
  const [dx, peak, w] = [[0, 1, 1], [-8, 0.82, 1.14], [5, 1.33, 0.91], [-14, 0.8, 1.08], [8, 1.20, 1],
    [1, 0.77, 1.04], [-6, 1.07, 0.91], [9, 1.36, 1.08], [-8, 0.86, 1.12], [14, 1.07, 0.88]][v];
  shadow(ctx, 30, 10);
  const points = PROFILE.rock.map(([x, y], i) => [x * w + (i === 2 || i === 3 ? dx : 0), y * peak + (y < 0 ? rng.range(-4, 4) : 0)]);
  const shell = poly(points);
  cel(ctx, shell, STONE[v % 5], S, 5, 2);
  const [lx, ly] = points[1], [tx, ty] = points[2], [rx, ry] = points[3], [ex, ey] = points[4];
  flat(ctx, poly([[lx, ly], [tx, ty], [rx, ry], [ex, ey], [dx + 9, -12 * peak], [-13, -15 * peak]]),
    '#b1a58d55', S, 0.45);
  lines(ctx, [[tx + 2, ty + 3, -10 + dx / 2, -18, -6, -12, -16, 3], [rx - 1, ry + 8, 14, -19, 25, -12]],
    '#3e4442a8', 1.25, S);
  if (v % 3 !== 1) inside(ctx, shell, () => {
    for (let i = 0; i < 10; i++) {
      const x = rng.range(-32, 15), y = rng.range(-27, -9) + x * 0.24;
      ctx.fillStyle = rng.pick(['#63704b', '#88905b', '#a0a16b']);
      ctx.fill(ell(x, y, rng.range(1.5, 10), rng.range(0.8, 3), 0.11));
    }
  });
  if (v === 3 || v === 8) flat(ctx, poly([[12, 2], [23, -12], [38, -8], [34, 7], [19, 9]]), '#918776', S, 1.1);
}

function tree(ctx, v, rng, colors = LEAF) {
  const top = PROFILE.tree[v];
  const widths = [51, 59, 67, 64, 47, 76, 72, 56, 58, 68];
  const width = widths[v];
  const lean = [-5, 9, -19, 19, -11, -3, 13, -7, 22, -23][v];
  const wood = TIMBER[v % 5];
  shadow(ctx, width * 0.72, 14);
  const trunk = [[-25, 1], [-13, -9], [-7, -41], [lean - 10, -top * 0.72],
    [lean + 7, -top * 0.73], [12, -39], [14, -7], [27, 3], [8, 8], [-9, 7]];
  cel(ctx, poly(trunk), wood, S, 5, 1.8);
  for (const side of [-1, 1]) {
    cel(ctx, limb([[side * 3, -top * 0.31], [lean * 0.69 + side * 20, -top * 0.52],
      [lean + side * width * 0.80, -top * 0.63]], 15, 4), wood, S);
  }
  woodGrain(ctx, -9, 1, 19, top * 0.51, v);
  const col = colors[v % 5];
  const crown = (cx, cy, r, h) => {
    const p = Array.from({ length: 13 }, (_, i) => {
      const a = (i / 13) * TAU, k = rng.range(0.79, 1.12);
      return [cx + r * Math.cos(a) * k, cy + h * Math.sin(a) * k];
    });
    const canopy = blob(p, 0.48);
    cel(ctx, canopy, col, S, 7, 2.2);
    inside(ctx, canopy, () => {
      for (let i = 0; i < 18; i++) {
        const x = cx + rng.range(-r, r), y = cy + rng.range(-h, h);
        const n = rng.range(2, 7);
        lines(ctx, [[x - n, y, x, y - 2, x + n, y + 1]], i % 3 ? '#9ca47655' : '#294c425f', 1.15, S);
      }
    });
  };
  crown(lean + width * 0.39, -top * 0.64, width * 0.61, top * 0.19);
  if (v !== 4) crown(lean - width * 0.41, -top * 0.70, width * 0.63, top * 0.21);
  crown(lean, -top * 0.87, width * (v % 3 === 0 ? 0.78 : 0.64), top * 0.21);
  if (v === 6 || v === 8) lines(ctx, [[-12, -4, -9, -26, 2, -38, 4, -67], [-7,-11,3,-13,3,-33]], '#90a182', 2.4, S);
}

function log(ctx, v, rng) {
  const w = 38 + (v % 3) * 3, end = v % 2 ? -1 : 1, h = 16 + (v % 4) * 3;
  ctx.scale(end, 1);
  shadow(ctx, w, 8);
  cel(ctx, blob([[-w, -h], [-w + 16, -h - 7], [w - 14, -h + 1], [w, -h], [w, 2], [w - 10, 7], [-w, 1]]),
    TIMBER[v % 5], S, 4, 2);
  cel(ctx, ell(w - 2, -h / 2, 9.5, h * 0.57, -0.2), '#aa8a62', S);
  for (let i = 1; i < 4; i++) {
    ctx.strokeStyle = '#6b5947';
    ctx.lineWidth = 0.7;
    ctx.stroke(ell(w - 2, -h / 2, 2.1 * i, h * (0.13 * i), -0.2));
  }
  for (let i = 0; i < 5; i++) {
    const y = -h * 0.85 + i * 3;
    lines(ctx, [[-w + 5, y - 2, -w * 0.6, y + 2, w * 0.18, y - 1, w - 12, y + 3]], '#4f403b', 1.1, S);
    if (v % 3 !== 1) flat(ctx, ell(rng.range(-w + 3, w - 16), -h - rng.range(0, 6), 6.5, 3.1), LEAF[v % 5], S, 0.65);
  }
}

function brick(ctx, x, y, w, h, color) {
  cel(ctx, poly([[x - w / 2, y - h + 2], [x + w * 0.44, y - h], [x + w / 2, y - h + 4],
    [x + w / 2, y - 1], [x - w * 0.45, y + 1], [x - w / 2, y - 6]]), color, S, 2.8, 1.3);
}

function column(ctx, v, rng) {
  const h = PROFILE.column[v], col = STONE[v % 5], w = 27 + v % 4 * 3;
  const lean = v % 3 === 0 ? -7 : v % 3 === 1 ? 5 : 1;
  shadow(ctx, w * 0.59, 10);
  brick(ctx, 0, 6, w + 12, 12, col);
  brick(ctx, 0, -5, w + 5, 14, col);
  const courseCount = Math.round((h - 12) / 16);
  for (let i = 0; i < courseCount; i++) {
    const y = -16 - i * 15;
    const x = lean * i / courseCount;
    brick(ctx, x, y, w - (i % 3 === 1 ? 2 : 0), 15.3, col);
    if (i % 2 === 1) lines(ctx, [[x + 7, y - 5, x + 4, y - 8, x + 9, y - 13]], '#3e4d47', 1.25, S);
  }
  if (v % 4 >= 2) {
    brick(ctx, lean, -h + 4, w + 13, 12, col);
    rune(ctx, lean, -h + 11, 4.5, '#c3b28a', v, S);
  } else {
    flat(ctx, poly([[lean - w / 2, -h + 2], [lean - w * 0.27, -h - 8],
      [lean + 5, -h - 12 + (v % 5) * 2], [lean + w / 2, -h + 2], [lean + 4, -h + 5]]), '#a4a28a', S, 0.9);
  }
  if (v % 2) {
    const ivy = Array.from({ length: 7 }, (_, i) => [rng.range(-10, 2) - 6, -i * h * 0.12 - 1.5]);
    lines(ctx, [ivy.slice(0, 4).flat(), ivy.slice(3, 7).flat()], '#6d8054', 1.65, S);
    ivy.forEach(([x, y], i) => flat(ctx, ell(x, y, 4 + i % 3, 2.8, i % 2 ? -0.9 : 0.7), LEAF[(i + v) % 5], S, 0.62));
  }
}

function crateAt(ctx, x, y, w, h, v) {
  const col = TIMBER[v % 5];
  const q = w * 0.26;
  const a = x - w / 2, b = x + w / 2;
  cel(ctx, poly([[a, y - h], [b - q, y - h + 5], [b - q, y + 1], [a, y - 1]]), col, S);
  cel(ctx, poly([[b - q, y - h + 5], [b, y - h - 4], [b, y - 10], [b - q, y + 1]]), '#634d45', S, 2.4, 1);
  cel(ctx, poly([[a, y - h], [a + q, y - h - 10], [b, y - h - 4], [b - q, y - h + 5]]), '#a5865d', S, 2, 1);
  lines(ctx, [[a + 4, y - 6, b - q - 4, y - 2], [a + 4, y - h + 4, b - q - 4, y - h + 7],
    [b - q + 3, y - h + 8, b - 2, y - h - 1]], '#c9a778', 1.4, S);
  for (let i = 1; i < 4; i++) {
    const py = y - h + i * h * 0.22;
    lines(ctx, [[a + 1, py, b - q - 2, py + 3], [b - q, py + 3, b, py - 5]], '#513d36', 0.95, S);
  }
  if (v % 2 === 0) lines(ctx, [[a + 5, y - 6, b - q - 5, y - h + 9]], '#af8c68', 4, S);
  else rune(ctx, (a + b - q) / 2, y - h * 0.45, 4.4, '#d6b877', v, S);
}

function crate(ctx, v) {
  shadow(ctx, 25, 10);
  const w = 39 + (v % 4) * 4, h = 30 + (v % 3) * 5;
  crateAt(ctx, -2, 3, w, h, v);
  if (v === 1 || v === 4 || v === 7) crateAt(ctx, 3, -h + 2, w * 0.65, h * 0.51, v + 3);
}

function barrelAt(ctx, x, y, w, h, v) {
  const col = TIMBER[v % 5];
  const p = blob([[x - w * 0.39, y - h], [x - w * 0.49, y - h * 0.62], [x - w * 0.42, y - 5],
    [x, y + 3], [x + w * 0.42, y - 5], [x + w * 0.49, y - h * 0.62], [x + w * 0.39, y - h]]);
  cel(ctx, p, col, S, 3, 1.6);
  inside(ctx, p, () => woodGrain(ctx, x - w / 2, y, w, h, v));
  for (const k of [0.24, 0.73]) {
    const py = y - h * k;
    lines(ctx, [[x - w * 0.43, py - 2, x, py + 5, x + w * 0.43, py - 2]], '#4d4c50', 4.2, S);
    lines(ctx, [[x - w * 0.42, py - 3, x, py + 4, x + w * 0.42, py - 3]], '#98917b', 1.05, S);
  }
  flat(ctx, ell(x, y - h + 1, w * 0.41, w * 0.19), v % 3 ? '#9e805f' : '#423d3a', S, 1.3);
  if (v % 3 !== 0) lines(ctx, [[x - w * 0.30, y - h + 1, x + w * 0.26, y - h + 3]], '#5f4d46', 1.4, S);
}

function barrel(ctx, v) {
  shadow(ctx, 19, 10);
  const w = 30 + 2 * (v % 4);
  barrelAt(ctx, 0, 1, w, 30 + 4 * (v % 5), v);
  if (v === 3 || v === 8) lines(ctx, [[-10,-19,-6,-25,-3,-18], [-7,-24,-2,-24]], '#d9be88', 1.1, S);
}

function shelter(ctx, v) {
  const h = PROFILE.shelter[v], w = 52, ridge = [-18, 11, 0, -14, 4, 16, -2, 18, 8, -11][v];
  const canvas = CLOTH[v % 5];
  shadow(ctx, 58, 22);
  cel(ctx, poly([[-w, -13], [-w + 14, -h * 0.69], [w - 15, -h * 0.66], [w, -13],
    [w - 7, 11], [-w + 16, 11]]), '#766450', S);
  for (const x of [-w + 13, w - 11]) {
    cel(ctx, poly([[x - 3, 10], [x - 2, -h * 0.62], [x + 4, -h * 0.62], [x + 5, 10]]), TIMBER[v % 5], S);
  }
  const roof = poly([[-w - 11, -h * 0.37], [ridge - 11, -h], [ridge + 15, -h + 6], [w + 13, -h * 0.34],
    [w - 11, -h * 0.23], [ridge + 2, -h * 0.52], [-w + 4, -h * 0.24]]);
  cel(ctx, roof, canvas, S, 5.5, 2.3);
  lines(ctx, [[ridge - 10,-h + 2,ridge + 2,-h * 0.52], [-w - 5,-h * 0.36,ridge + 2,-h * 0.52,w + 7,-h * 0.34]],
    '#dec59b85', 1.55, S);
  const entry = v % 2 === 0 ? 3 : -13;
  flat(ctx, poly([[entry - 16, 8], [entry - 16, -h * 0.28], [entry, -h * 0.43], [entry + 15, -h * 0.28], [entry + 17, 9]]), '#362f31', S);
  lines(ctx, [[entry - 16, 8, entry - 16, -h * 0.25, entry, -h * 0.41]], LIGHT, 1.8, S);
  if (v % 3 === 1) {
    inside(ctx, roof, () => {
      const patch = poly([[ridge + 16, -h + 12], [ridge + 38, -h + 22], [ridge + 39, -h + 37], [ridge + 17, -h + 30]]);
      flat(ctx, patch, '#a08063', S, 0.8);
      ctx.strokeStyle = '#d4be94';
      ctx.lineWidth = 0.85;
      ctx.setLineDash([3, 2]);
      ctx.stroke(patch);
      ctx.setLineDash([]);
    });
  } else {
    for (let i = 0; i < 4; i++) {
      const k = i * 12;
      lines(ctx, [[-w + 14 + k,-h * 0.39, ridge - 8 + k * 0.45,-h * 0.82]], '#342f363b', 1.4, S);
    }
  }
  flat(ctx, ell(37, -16, 5, 8), '#d5a45d', S, 1.1);
}

function cart(ctx, v, rng) {
  const side = v % 2 ? -1 : 1, wheel = 12 + v % 4 * 2;
  ctx.scale(side, 1);
  shadow(ctx, 44, 13);
  const box = poly([[-37, -23], [-30, -8], [31, -8], [39, -32], [31, -42], [-26, -42]]);
  cel(ctx, box, TIMBER[v % 5], S, 4.1, 1.8);
  cel(ctx, poly([[-38,-24],[-36,-11],[35,-11],[38,-25]]), '#95734f', S);
  lines(ctx, [[30,-18,57,-12], [30,-24,58,-20], [-32,-21,33,-20]], LIGHT, 1.5, S);
  if (v % 3 === 0) {
    for (let i = 0; i < 6; i++) {
      const x = -24 + i * 10, y = -35 + rng.range(-7, 5);
      flat(ctx, poly([[x - 8, y + 4], [x - 5, y - 10], [x + 6, y - 8], [x + 10, y + 1]]), STONE[i % 5], S, 0.8);
    }
  } else if (v % 3 === 1) {
    barrelAt(ctx, -9, -20, 26, 29, v);
    barrelAt(ctx, 17, -19, 24, 25, v + 2);
  } else {
    crateAt(ctx, -5, -19, 32, 31, v);
    crateAt(ctx, 22, -19, 20, 22, v + 3);
  }
  for (const x of [-25, 23]) {
    flat(ctx, ell(x, -wheel + 6, wheel * 0.91, wheel), '#4d4543', S, 1.6);
    flat(ctx, ell(x, -wheel + 6, wheel * 0.71, wheel * 0.79), '#5f5044', S, 1.2);
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6, y = -wheel + 6;
      lines(ctx, [[x, y, x + Math.cos(a) * wheel * 0.66, y + Math.sin(a) * wheel * 0.74]], '#a5885f', 2.3, S);
    }
    flat(ctx, ell(x, -wheel + 6, 4.2, 4.6), IRON, S);
  }
}

function rack(ctx, v, rng) {
  const h = 41 + (v % 5) * 6;
  shadow(ctx, 37, 8);
  for (const x of [-35, 33]) {
    cel(ctx, limb([[x - 1, 2], [x + 1, -h + 4], [x - 2, -h - 4]], 7, 5), TIMBER[v % 5], S);
  }
  cel(ctx, limb([[-38, -h + 3], [1, -h + 2], [37, -h]], 6, 7), '#967555', S);
  if (v % 3 === 0) {
    const net = poly([[-30,-h + 6],[28,-h + 4],[16,-h * 0.31],[-19,-h * 0.29]]);
    flat(ctx, net, '#6b6a54', S, 0.8);
    inside(ctx, net, () => {
      for (let i = -6; i < 6; i++) {
        const a = i * 9;
        lines(ctx, [[a, -h + 4, a + 32, -h * 0.22], [a + 32, -h + 4, a, -h * 0.22]], '#c2ae7d', 1.02, S);
      }
    });
  } else if (v % 3 === 1) {
    for (let i = 0; i < 4; i++) {
      const x = -24 + 15 * i, y = -h + 15 + rng.range(-4, 3);
      lines(ctx, [[x,-h + 3,x,y]], '#c8aa75', 1.3, S);
      cel(ctx, blob([[x,y - 3],[x + 5,y + 3],[x + 4,y + 14],[x,y + 20],[x - 5,y + 12],[x - 5,y + 2]]), '#929b83', S);
    }
  } else {
    flat(ctx, blob([[-26,-h + 5],[26,-h + 3],[22,-h * 0.27],[1,-h * 0.38],[-21,-h * 0.22]]), CLOTH[v % 5], S);
    lines(ctx, [[-12,-h + 8,-13,-h * 0.33], [12,-h + 8,10,-h * 0.39]], '#d5c09472', 1.1, S);
  }
}

function wreck(ctx, v, rng) {
  const side = v % 2 === 0 ? -1 : 1;
  ctx.scale(side, 1);
  shadow(ctx, 53, 12);
  const h = 26 + (v % 4) * 8;
  cel(ctx, poly([[-54,-8],[-31,-h + 2],[-7,-h - 6],[v - 12,-h + 13],[37,-h + 7],[54,-h - 9],
    [46,-9],[24,4],[-19,5]]), TIMBER[v % 5], S, 4.6, 2);
  lines(ctx, [[-44,-8,-15,-h + 6,-1,-h + 2], [-32,-6,8,-15,47,-h + 1],
    [-16,1,27,-5,49,-15]], '#bb9c72', 1.8, S);
  for (let i = 0; i < 6; i++) {
    const x = i * 13 - 33, y = -10 + rng.range(-2, 3);
    lines(ctx, [[x,y,x + 7,y - 15,x + 8,y - 25]], '#463c39', 2.6, S);
  }
  if (v % 3 !== 0) {
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = '#b59c73';
      ctx.lineWidth = 1.1;
      ctx.stroke(ell(19, -14, 10 + i * 1.9, 3.5 + i * 0.9, -0.31));
    }
  }
}

const lanternHeight = (v) => 54 + (v % 5) * 8;
function lantern(ctx, v) {
  const h = lanternHeight(v), d = (v % 3 - 1) * 9;
  shadow(ctx, 13, 5);
  cel(ctx, poly([[-6,3],[-6,-h - 3],[4,-h - 7],[7,2]]), TIMBER[v % 5], S);
  lines(ctx, [[-2,-4,-1,-h + 4]], '#b18e65', 1.2, S);
  if (d) cel(ctx, limb([[0,-h - 1],[d,-h - 11],[d,-h - 17]], 7, 4), IRON, S);
  const py = -h - 7;
  const w = 7 + v % 4;
  flat(ctx, poly([[d - w,py + 6],[d - w + 2,py - 9],[d + w - 2,py - 9],[d + w,py + 6]]), '#dbab60', S, 1.5);
  cel(ctx, poly([[d - w - 3,py - 8],[d,py - 16 - v % 3 * 2],[d + w + 3,py - 8]]), IRON, S);
  lines(ctx, [[d,py + 5,d,py - 8], [d - w - 1,py + 7,d + w + 1,py + 7]], INK, 1.3, S);
}

function banner(ctx, v) {
  const h = 86 + (v % 5) * 7, col = CLOTH[v % 5];
  const side = v % 2 ? -1 : 1;
  ctx.scale(side, 1);
  shadow(ctx, 10, 5);
  cel(ctx, limb([[0, 4], [1, -h * 0.5], [-1, -h]], 9, 6), '#7d644e', S);
  flat(ctx, ell(-1, -h, 5, 5.5), '#b09262', S);
  const fly = 28 + v % 4 * 5;
  const flag = blob([[3,-h + 10],[12,-h + 7],[fly,-h + 11],[fly - 8,-h + 25],[fly - 1,-h + 34],
    [18,-h + 38],[4,-h + 37]], 0.42);
  cel(ctx, flag, col, S, 3.4, 1.4);
  rune(ctx, 17, -h + 23, 6.5, '#dec39c', v, S);
  lines(ctx, [[7,-h + 13,7,-h + 32], [22,-h + 34,fly - 6,-h + 32]], '#d6b88b99', 1.05, S);
}

function fire(ctx, v, rng) {
  shadow(ctx, 29, 12);
  flat(ctx, ell(0, 0, 28, 13), '#534841', S);
  for (let i = 0; i < 9; i++) {
    const a = (i + v * 0.19) / 9 * TAU;
    cel(ctx, ell(Math.cos(a) * 22, Math.sin(a) * 10, 5 + rng.range(0, 4), 4 + rng.range(0, 2), a * 0.4), STONE[(i + v) % 5], S, 2, 1);
  }
  cel(ctx, limb([[-13,0],[1,0.5],[13,-8]], 6, 6), '#795041', S);
  cel(ctx, limb([[12,0],[-1,-7],[-15,-9]], 7, 7), '#89634a', S);
  if (v % 3 === 1) lines(ctx, [[-21,0,-15,-23,16,-23,22,1]], '#514142', 2.5, S);
}

function shrub(ctx, v, rng, colors = LEAF) {
  const col = colors[v % 5], n = 4 + (v % 5);
  shadow(ctx, 24, 7);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * 51 - 26, h = rng.range(12, 37) + (v % 2) * 7;
    const stem = blob([[x * 0.36,2],[x - 7,-h * 0.49],[x - 4,-h * 0.89],[x + 2,-h],[x + 11,-h * 0.55],[x + 8, -h * 0.26]], 0.53);
    cel(ctx, stem, i % 3 ? col : colors[(v + 2) % 5], S, 2.5, 1.0);
    lines(ctx, [[x * 0.54, 1, x + 3, -h * 0.65, x + 2, -h + 3]], '#9da37986', 1.12, S);
    if ((v % 3 === 1 || v % 3 === 2) && i % 2 === 0) {
      flat(ctx, ell(x + 1, -h * 0.69, 3, 2.4), v % 3 === 1 ? '#c7a969' : '#9f665f', S, 0.9);
    }
  }
}

function reed(ctx, v, rng) {
  const col = LEAF[v % 5], count = 5 + v % 5;
  shadow(ctx, 20, 4.5);
  for (let i = 0; i < count; i++) {
    const x = rng.range(-31, 32), h = rng.range(13, 48) + (v % 3) * 3;
    cel(ctx, limb([[x * 0.28,2],[x * 0.65, -h * 0.62], [x,-h]], 2.8, 1.1), i % 2 ? col : '#a3a470', S, 1, 0.65);
    if (i % 3 === v % 3) flat(ctx, ell(x, -h, 2.75, 6.2, x * 0.019), '#786047', S, 0.68);
    else lines(ctx, [[x * 0.52,-h * 0.48,x * 0.52 - 8,-h * 0.60,x * 0.52 - 10,-h * 0.75]], '#a6a573', 1.55, S);
  }
}

function fungi(ctx, v, rng) {
  const count = 2 + v % 5;
  shadow(ctx, 19, 5);
  for (let i = 0; i < count; i++) {
    const x = i / (count - 1) * 49 - 25, y = rng.range(-2, 5);
    const w = rng.range(5, 9), h = rng.range(10, 26);
    cel(ctx, limb([[x,y],[x - 1,y - h * 0.6],[x + 2,y - h]], 4.8, 3.3), '#b19a77', S, 1.8, 1);
    cel(ctx, blob([[x - w,y - h + 1],[x - w * 0.67,y - h - 5],[x + 1,y - h - 9],
      [x + w * 0.84,y - h - 3],[x + w, y - h + 1],[x,y - h + 3]]), CLOTH[(v + i % 2) % 5], S, 2, 1.5);
    lines(ctx, [[x - 2, y - h - 4, x + 1, y - h - 6]], '#e6c58db5', 1.6, S);
  }
}

function pine(ctx, v, rng) {
  const height = PROFILE.tree[v] + 21, lean = (v % 5 - 2) * 6;
  shadow(ctx, 49, 13);
  cel(ctx, poly([[-14, 5], [-7, -58], [lean - 4, -height + 10], [lean + 5, -height + 10], [10, -53], [17, 3]]), TIMBER[v % 5], S);
  const colors = ['#41685b', '#4d6a5f', '#527362', '#577261', '#45635b'];
  for (let i = 3; i >= 0; i--) {
    const y = -height * (0.25 + i * 0.16), cx = lean * i / 4;
    const w = 45 + (3 - i) * 4 + rng.range(-5, 7) - i * 7;
    const tier = poly([[cx - w, y + 7], [cx - w * 0.69, y - 10], [cx - w * 0.37, y - 18],
      [cx + 2, y - height * 0.30], [cx + w * 0.45, y - 11], [cx + w, y + 5],
      [cx + w * 0.48, y + 2], [cx + 7, y + 14], [cx - w * 0.28, y + 8]]);
    cel(ctx, tier, colors[(v + i) % colors.length], S, 6, 3);
    lines(ctx, [[cx - w * 0.6, y, cx - w * 0.25, y - 8, cx, y - 17],
      [cx + 9, y - 9, cx + w * 0.54, y - 2]], i % 2 ? '#a8ae8c91' : '#a4bbaf55', 1.4, S);
  }
}

function cairn(ctx, v, rng) {
  shadow(ctx, 28, 11);
  const count = 3 + v % 4;
  let base = 4;
  for (let i = 0; i < count; i++) {
    const w = 30 - i * 3 + rng.range(-4, 3), h = 13 + rng.range(-3, 5);
    const x = rng.range(-5, 5);
    cel(ctx, poly([[x - w, base - 2], [x - w + 5, base - h + 4], [x - w * 0.29, base - h],
      [x + w * 0.79, base - h + 1], [x + w, base - 4], [x + w * 0.59, base + 2]]), STONE[(v + i) % 5], S, 4, 2);
    lines(ctx, [[x - w * 0.54, base - 3, x + 4, base - 2, x + w * 0.6, base - 5]], '#a7a586b5', 1.05, S);
    base -= h - 2;
  }
  if (v % 2) rune(ctx, 0, base + 12, 4, '#d8c38c', v, S);
}

function hay(ctx, v, rng) {
  shadow(ctx, 35, 10);
  const w = 30 + v % 5 * 2, h = 27 + v % 4 * 4, lean = v % 2 ? -4 : 5;
  const stack = blob([[-w, 4], [-w + 3, -h * 0.61], [lean - 13, -h], [lean + 10, -h - 6],
    [w - 7, -h * 0.74], [w, 3], [w * 0.4, 9], [-w * 0.5, 8]]);
  const colors = ['#a58c54', '#ad915c', '#9b8556', '#b19357', '#9a794d'];
  cel(ctx, stack, colors[v % 5], S, 5, 2);
  inside(ctx, stack, () => {
    for (let i = 0; i < 25; i++) {
      const x = rng.range(-w - 5, w + 5), y = rng.range(-h - 4, 9);
      lines(ctx, [[x - 3, y + 1, x + 12, y - 3]], rng.pick(['#dbc18592', '#725c3fb8']), 1.05, S);
    }
    for (const x of [-12, 15]) lines(ctx, [[x, 10, x - 8, -4, x + 2, -h + 2, x + 5, -h - 6]], '#56483a', 2.4, S);
  });
}

function trough(ctx, v, rng) {
  shadow(ctx, 46, 9);
  const w = 36 + v % 4 * 3;
  for (const x of [-w + 5, w - 5]) brick(ctx, x, 7, 10, 16, TIMBER[v % 5]);
  cel(ctx, poly([[-w, -15], [-w + 6, 0], [w - 5, 0], [w, -15], [w - 8, -26], [-w + 8, -26]]),
    TIMBER[v % 5], S, 4, 2);
  flat(ctx, blob([[-w + 5, -15], [-w + 12, -22], [w - 12, -22], [w - 5, -15], [w - 9, -11], [-w + 8, -11]]),
    v % 3 ? '#628982' : '#777151', S, 1.2);
  for (let i = 0; i < 5; i++) {
    const x = rng.range(-w + 11, w - 21);
    lines(ctx, [[x, -15 - i, x + 9, -15 - i]], i % 2 ? '#b6c2a0' : '#435c57', 1.1, S);
  }
}

function hive(ctx, v) {
  const h = 32 + v % 5 * 5, w = 16 + v % 4 * 2;
  shadow(ctx, 21, 8);
  for (const x of [-13, 13]) brick(ctx, x, 5, 7, 17, TIMBER[v % 5]);
  for (let i = 0; i < 4; i++) {
    const span = w * (1 - Math.abs(i - 1.35) * 0.13), y = -i * h / 4;
    cel(ctx, blob([[-span, y - 4], [-span + 4, y - 12], [span - 3, y - 11], [span, y - 5], [span - 6, y + 1], [-span + 4, y + 2]]),
      ['#a57748', '#ac8558', '#b49665', '#bd995f'][(i + v) % 4], S);
  }
  flat(ctx, ell(v % 2 ? 5 : -4, -7, 4, 2.2), '#342d27', S);
  if (v % 3 === 0) cel(ctx, poly([[-w - 5, -h + 4], [-4, -h - 9], [w + 4, -h + 4], [w - 7, -h + 10]]), CLOTH[v % 5], S);
}

function kiln(ctx, v) {
  shadow(ctx, 42, 16);
  const h = 55 + v % 5 * 5, w = 31 + v % 4 * 3, chimney = (v % 3 - 1) * 12;
  const dome = blob([[-w - 1, 4], [-w, -h * 0.55], [-17, -h + 7], [0, -h], [18, -h + 7], [w, -h * 0.56], [w + 2, 1], [13, 9]]);
  cel(ctx, dome, ['#876957', '#9b795d', '#8e725f', '#a47d62', '#86766b'][v % 5], S, 6, 2.5);
  inside(ctx, dome, () => {
    for (let i = 1; i < 5; i++) {
      const y = 2 - i * h * 0.19;
      lines(ctx, [[-w, y, -w * 0.42, y - 6, w * 0.42, y - 8, w, y],
        [Math.sin(v + i) * 16, y - 4, Math.sin(v + i) * 16, y + 7]], '#55463f9b', 1.4, S);
    }
  });
  brick(ctx, chimney, -h + 17, 15, 28, STONE[v % 5]);
  flat(ctx, blob([[-13, 4], [-13, -15], [-6, -27], [5, -28], [14, -17], [15, 4]]), '#332b2b', S);
  lines(ctx, [[-8, 0, -4, -5, 0, -4, 4, -9, 11, 0]], '#d99659', 2, S);
}

function winch(ctx, v) {
  shadow(ctx, 36, 10);
  const h = 37 + v % 5 * 5, w = 31 + v % 3 * 4;
  for (const x of [-w, w]) brick(ctx, x, 7, 13, h + 14, TIMBER[v % 5]);
  cel(ctx, poly([[-w, -h + 5], [w, -h - 2], [w, -h + 15], [-w, -h + 18]]), '#987855', S);
  const wheel = 12 + v % 4 * 2;
  flat(ctx, ell(w - 9, -h + 12, wheel, wheel), '#4f4a48', S);
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + v;
    lines(ctx, [[w - 9, -h + 12, w - 9 + Math.cos(a) * wheel * 0.85, -h + 12 + Math.sin(a) * wheel * 0.85]], '#b39971', 2, S);
  }
  for (let i = 0; i < 6; i++) lines(ctx, [[-10 + i * 3, -h + 9, -9 + i * 3, -h + 20]], '#ccb47a', 1.43, S);
  lines(ctx, [[7, -h + 20, 7, -8, 1, -3]], '#b9a17a', 1.8, S);
}

const DRAW = {
  rock, tree, log, column, crate, barrel, shelter, cart, rack, wreck, lantern, banner, fire, shrub, reed, fungi,
  pine, cairn, hay, trough, hive, kiln, winch,
  copperTree: (ctx, v, rng) => tree(ctx, v, rng, ['#926247', '#aa734e', '#9d8249', '#846344', '#b08055']),
  saltbush: (ctx, v, rng) => shrub(ctx, v, rng, ['#698579', '#879481', '#7f958e', '#a09e89', '#6f877c']),
  heather: (ctx, v, rng) => shrub(ctx, v, rng, ['#787060', '#856e71', '#746177', '#9b797b', '#766b65']),
};

export function createQuestPropCache(density) {
  const images = new Map();
  const resolution = Math.min(2.35, Math.max(1.35, density * 1.15));
  return (kind, variant) => {
    const key = kind + variant;
    if (!images.has(key)) {
      const [half, height] = SPEC[kind];
      const canvas = document.createElement('canvas');
      const width = half * 2, fullHeight = height + 36;
      canvas.width = Math.ceil(width * resolution);
      canvas.height = Math.ceil(fullHeight * resolution);
      const ctx = canvas.getContext('2d');
      ctx.scale(canvas.width / width, canvas.height / fullHeight);
      ctx.translate(half, height);
      DRAW[kind](ctx, variant, makeRng(hashString(key)));
      images.set(key, { canvas, half, height, width, fullHeight });
    }
    return images.get(key);
  };
}

export function drawQuestPropLife(ctx, kind, v, time, phase) {
  if (kind === 'lantern') {
    const y = -lanternHeight(v) - 8, x = (v % 3 - 1) * 9;
    const pulse = 0.75 + 0.16 * Math.sin(time * 10 + phase) + 0.09 * Math.sin(time * 17 + phase);
    glow(ctx, x, y, 38, '#edb657', pulse * 0.7);
    ctx.fillStyle = '#ffeab1';
    ctx.fill(ell(x - 2, y + 1, 2, 3.5));
  } else if (kind === 'fire') {
    const sway = Math.sin(time * 8 + phase) * 4;
    glow(ctx, 0, -10, 61, '#efab57', 0.55 + sway * 0.026);
    flat(ctx, blob([[-11, -4], [-10, -15], [-3, -20], [sway + 3, -38], [13, -17], [8, -2], [0, 1]]), '#e99954', S, 0.4);
    ctx.fillStyle = '#ffdb8e';
    ctx.fill(blob([[-4,-2],[-6,-11],[sway * 0.64,-23],[7,-12],[5,-4]]));
    for (let i = 0; i < 5; i++) {
      const p = (time * (0.26 + i * 0.018) + i * 0.19 + phase) % 1;
      const x = Math.sin(p * 3 + i) * p * 16 + p * p * 26;
      ctx.fillStyle = alpha(i % 2 === 0 ? '#bbb2a0' : '#f0b36c', (1 - p) * (i % 2 === 0 ? 0.23 : 0.86));
      ctx.fill(ell(x, -28 - p * 103, 1.1 + p * (i % 2 ? 1.1 : 8), 1.2 + p * (i % 2 ? 1 : 5)));
    }
  } else if (kind === 'kiln' || kind === 'hive') {
    const smoke = kind === 'kiln';
    for (let i = 0; i < 4; i++) {
      const k = (time * 0.32 + i * 0.24 + phase) % 1;
      const x = smoke ? (v % 3 - 1) * 12 + k * 32 : Math.sin(k * TAU * 2) * (28 + i * 3);
      const y = smoke ? -58 - v % 5 * 5 - k * 37 : -29 + Math.cos(k * TAU * 3) * 15;
      ctx.fillStyle = alpha(smoke ? '#bba99b' : '#efd684', (1 - k) * (smoke ? 0.21 : 0.8));
      ctx.fill(ell(x, y, smoke ? 3 + k * 11 : 2.1, smoke ? 3 + k * 7 : 1.25));
    }
  } else if (['shrub', 'reed', 'fungi', 'heather', 'saltbush'].includes(kind) && v % 4 === 0) {
    for (let i = 0; i < 3; i++) {
      const a = time * 0.7 + 7 * i + phase;
      ctx.fillStyle = alpha('#e5db9d', Math.max(0.05, Math.sin(a * 2 + i)) * 0.82);
      ctx.fill(ell(Math.cos(a) * 34, -16 + Math.sin(a * 1.3) * 21, 1.65, 1.3));
    }
  }
}
