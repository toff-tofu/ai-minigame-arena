import { test } from 'node:test';
import assert from 'node:assert/strict';

// The art module constructs matrices at load time. Shake calculations don't use them.
globalThis.DOMMatrix ??= class DOMMatrix {};
const { Fx } = await import('../public/js/render/fx.js');
const { DungeonArena } = await import('../public/js/render/dungeon.js');

test('stacked screen shake caps the combined offset and preserves its direction', () => {
  const fx = new Fx();
  fx.shake(0, 1.5, -2);
  assert.deepEqual(fx.shakeOffset(), { x: 1.5, y: -2, rot: 0 });

  for (let i = 0; i < 10; i++) fx.shake(0, 1.5, -2);
  const { x, y } = fx.shakeOffset();
  assert.ok(Math.abs(Math.hypot(x, y) - 3) < 1e-9);
  assert.ok(Math.abs(x - 1.8) < 1e-9);
  assert.ok(Math.abs(y + 2.4) < 1e-9);

  fx.shake(1, -10, 0);
  for (let i = 0; i < 60; i++) {
    const offset = fx.shakeOffset();
    assert.ok(Math.hypot(offset.x, offset.y) <= 3 + 1e-9);
    assert.ok(Math.abs(offset.rot) <= 0.0045);
    fx.update(1 / 60);
  }
  const settled = fx.shakeOffset();
  assert.ok(Math.hypot(settled.x, settled.y) < 0.001);
});

test('clearing effects resets both screen shake and directional kick', () => {
  const fx = new Fx();
  fx.shake(1, 10, -5);
  fx.clear();
  assert.deepEqual(fx.shakeOffset(), { x: 0, y: 0, rot: 0 });
});

test('all three strokes of a sound wave fade as it expands', () => {
  const levels = [];
  const ctx = {
    beginPath() {}, arc() {}, setLineDash() {},
    stroke() { levels.push(Number(this.strokeStyle.match(/,([^,]+)\)$/)[1])); },
  };
  const wave = { x: 0, y: 0, r: 20, startR: 20, maxR: 320, width: 26, look: 'sound' };
  for (const r of [20, 170, 320]) DungeonArena.prototype.drawWaves(ctx, { waves: [{ ...wave, r }] });
  for (let i = 0; i < 3; i++) {
    assert.ok(levels[i] > levels[i + 3] && levels[i + 3] > levels[i + 6]);
    assert.equal(levels[i + 6], 0);
  }
});
