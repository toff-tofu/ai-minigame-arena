// Boss hats: a tiny copy of a beaten boss, sitting on a vessel's head. Each boss
// is painted once to its own small canvas, since the full art is far too much
// to redraw for every vessel on every frame.

import { setHatArt } from './art.js';
import { drawCreature, idleCreaturePose } from './creatures.js';
import { HATS } from '../sim/constants.js';

const PAINT = 900, K = 2.4; // the canvas a boss is painted on, and how large
const WIDE = 42, TALL = 36; // the most room a hat takes, in vessel units
const DETAIL = 4; // pixels for each vessel unit
const sprites = new Map();

// The part of a canvas that has paint on it.
function painted(ctx) {
  const { data } = ctx.getImageData(0, 0, PAINT, PAINT);
  let x0 = PAINT, y0 = PAINT, x1 = 0, y1 = 0;
  for (let i = 3, n = 0; i < data.length; i += 4, n++) {
    if (data[i] < 150) continue; // leave out glows and shadows
    const x = n % PAINT, y = (n / PAINT) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function hatSprite(id, flash) {
  const key = flash ? `${id}!` : id;
  if (sprites.has(key)) return sprites.get(key);
  const big = document.createElement('canvas');
  big.width = big.height = PAINT;
  const g = big.getContext('2d', { willReadFrequently: true });
  g.translate(PAINT / 2, PAINT * 0.8);
  g.scale(K, K);
  drawCreature(g, id, { ...idleCreaturePose(0.6), flash }, 3);
  const box = painted(g);
  const k = Math.min(WIDE / box.w, TALL / box.h);
  const small = document.createElement('canvas');
  small.width = Math.ceil(box.w * k * DETAIL); small.height = Math.ceil(box.h * k * DETAIL);
  const s = small.getContext('2d');
  s.imageSmoothingQuality = 'high';
  s.drawImage(big, box.x, box.y, box.w, box.h, 0, 0, small.width, small.height);
  const sprite = { canvas: small, w: box.w * k, h: box.h * k };
  sprites.set(key, sprite);
  return sprite;
}

// Drawn with (0, 0) at the crown of the head. It wobbles a little, as if it
// were still alive up there.
setHatArt((ctx, id, t, flash) => {
  if (!HATS.includes(id) || id === 'none') return;
  const { canvas, w, h } = hatSprite(id, !!flash);
  ctx.rotate(Math.sin(t * 2.2) * 0.05);
  ctx.scale(1, 1 + Math.sin(t * 4.4) * 0.025);
  ctx.drawImage(canvas, -w / 2, -h, w, h);
});
