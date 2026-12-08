import test from 'node:test';
import assert from 'node:assert/strict';
import { QuestAtlasCamera } from '../public/js/ui/quest-atlas-camera.js';

const world = { left: -1000, top: -1200, right: 1000, bottom: 400 };
const point = ({ left, right, top, bottom }, cursor) => ({
  x: left + (right - left) * cursor.x,
  y: top + (bottom - top) * cursor.y,
});

test('Quest atlas wheel zoom keeps the point under the cursor steady', () => {
  const camera = new QuestAtlasCamera(world);
  const cursor = { x: 0.2, y: 0.75 };
  const before = point(camera.bounds, cursor);
  assert.ok(camera.zoom(4, cursor));
  assert.deepEqual(point(camera.bounds, cursor), before);
  assert.ok(camera.zoom(0.5, cursor));
  assert.deepEqual(point(camera.bounds, cursor), before);
});

test('Quest atlas pinch zoom follows the midpoint as two fingers move', () => {
  const camera = new QuestAtlasCamera(world);
  camera.zoom(3);
  const before = { x: 0.6, y: 0.5 }, after = { x: 0.75, y: 0.35 };
  const oldPoint = point(camera.bounds, before);
  assert.ok(camera.zoom(1.8, before, after));
  const newPoint = point(camera.bounds, after);
  assert.ok(Math.abs(oldPoint.x - newPoint.x) < 1e-8);
  assert.ok(Math.abs(oldPoint.y - newPoint.y) < 1e-8);
});

test('Quest atlas can locate a squad, stops at the map edges, and resets', () => {
  const camera = new QuestAtlasCamera(world);
  const squad = { x: 80, y: -100 };
  camera.fit({ left: -100, top: -500, right: 400, bottom: 0 }, squad);
  assert.deepEqual(point(camera.bounds, { x: 0.5, y: 0.5 }), squad);
  camera.pan(10, -10);
  assert.equal(camera.bounds.left, world.left);
  assert.equal(camera.bounds.bottom, world.bottom);
  camera.zoom(100);
  assert.equal(camera.zoomsBy(1.2), false);
  assert.ok(camera.fit(world));
  assert.deepEqual(camera.bounds, world);
  assert.equal(camera.zoomsBy(0.5), false);
});
