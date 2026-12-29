import { QUEST_AREA_CHARTS, QUEST_CAMPS, QUEST_LANDMARKS, QUEST_REGIONS, questRegion } from '../sim/quest-data.js';
import { QUEST_BOUNDS, QUEST_FRONTIER, QUEST_SUBAREAS, questSubarea } from '../sim/quest-frontier.js';
import { QUEST_STRONGHOLDS, QUEST_TIDESTONES } from '../sim/quest-sites.js';
import { ALL } from '../sim/bestiary.js';
import { drawQuestChart } from '../render/quest.js';
import { QuestAtlasCamera } from './quest-atlas-camera.js';
import { spreadNames } from './quest-atlas-names.js';
import { el } from './widgets.js';
import { BARGE, QUEST_CLEARINGS } from '../sim/quest-adventures.js';

const areaCharts = new Map(QUEST_AREA_CHARTS.map((area) => [area.id, area]));
const zoomStep = 1.45;
const keys = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] };

export function positionMarker(node, x, y, { left, top, right, bottom }) {
  node.hidden = x < left || x > right || y < top || y > bottom;
  if (node.hidden) return;
  node.style.left = `${(x - left) / (right - left) * 100}%`;
  node.style.top = `${(y - top) / (bottom - top) * 100}%`;
}

function bindGestures(viewport, camera, redraw) {
  const pointers = new Map();
  let dragging = false;
  let suppressClick = false;
  const relative = ({ x, y }) => {
    const rect = viewport.getBoundingClientRect();
    return {
      x: (x - rect.left - viewport.clientLeft) / viewport.clientWidth,
      y: (y - rect.top - viewport.clientTop) / viewport.clientHeight,
    };
  };
  const location = (event) => ({ x: event.clientX, y: event.clientY });
  const midpoint = (a, b) => relative({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const capture = (id) => {
    if (!viewport.hasPointerCapture(id)) viewport.setPointerCapture(id);
  };

  viewport.addEventListener('wheel', (event) => {
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1);
    const factor = Math.exp(-Math.max(-350, Math.min(350, pixels)) * 0.0024);
    if (camera.zoom(factor, relative(location(event)))) redraw();
  }, { passive: false });

  viewport.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) suppressClick = false;
    pointers.set(event.pointerId, location(event));
    if (pointers.size === 2) {
      dragging = suppressClick = true;
      viewport.dataset.dragging = 'true';
      for (const id of pointers.keys()) capture(id);
    }
  });

  viewport.addEventListener('pointermove', (event) => {
    const id = event.pointerId, before = pointers.get(id);
    if (!before) return;
    const after = location(event);
    if (!dragging && distance(before, after) < 5) return;
    dragging = suppressClick = true;
    viewport.dataset.dragging = 'true';
    capture(id);
    pointers.set(id, after);
    const other = [...pointers].find(([pointerId]) => pointerId !== id)?.[1];
    const changed = other
      ? camera.zoom(Math.max(1, distance(after, other)) / Math.max(1, distance(before, other)),
        midpoint(before, other), midpoint(after, other))
      : camera.pan((after.x - before.x) / viewport.clientWidth, (after.y - before.y) / viewport.clientHeight);
    if (changed) redraw();
  });

  const finish = ({ pointerId }) => {
    pointers.delete(pointerId);
    if (pointers.size) return;
    dragging = false;
    delete viewport.dataset.dragging;
  };
  viewport.addEventListener('pointerup', finish);
  viewport.addEventListener('pointercancel', finish);
  viewport.addEventListener('lostpointercapture', (event) => {
    // A touch often starts with implicit capture on a camp pin before the map takes over.
    if (event.target === viewport) finish(event);
  });
  viewport.addEventListener('pointerleave', (event) => {
    if (!viewport.hasPointerCapture(event.pointerId)) finish(event);
  });
  viewport.addEventListener('click', (event) => {
    if (suppressClick && event.detail > 0) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  viewport.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const offset = keys[event.key];
    let changed;
    if (offset) changed = camera.pan(...offset);
    else if (event.key === '+' || event.key === '=') changed = camera.zoom(zoomStep);
    else if (event.key === '-' || event.key === '_') changed = camera.zoom(1 / zoomStep);
    else if (event.key === 'Home') changed = camera.fit(QUEST_BOUNDS);
    else return;
    event.preventDefault();
    event.stopPropagation();
    if (changed) redraw();
  });
}

export function questAtlas({ canvas, markers, controls, summary, onCamp, onLocate, onView }) {
  const viewport = canvas.parentElement;
  const camera = new QuestAtlasCamera(QUEST_BOUNDS);
  const pins = [];
  const place = (node, x, y, layer = 'always') => {
    node.hidden = true;
    markers.append(node);
    pins.push({ node, x, y, layer });
    return node;
  };
  // Names that would print over each other: the wider places come first.
  const names = [];
  const label = (text, x, y, layer) => name(place(el('span', { class: 'quest-region-name', text }), x, y, layer));
  const name = (node, text = node) => { names.push({ node, text }); return node; };
  label('Tidelands', 0, 1000, 'overview');
  for (const region of Object.values(QUEST_FRONTIER)) label(region.name, ...region.chart, 'overview');
  for (const [id, region] of Object.entries(QUEST_REGIONS)) {
    if (!QUEST_FRONTIER[id]) label(region.name, ...region.chart, 'detail');
  }
  for (const { areas } of Object.values(QUEST_SUBAREAS)) {
    for (const { name, x, y } of areas) label(name, x, y, 'detail');
  }
  for (const boss of QUEST_LANDMARKS) {
    const name = `${boss.name} · ${ALL[boss.type].name}`;
    place(el('span', { class: 'quest-landmark', role: 'img', 'aria-label': name, title: name }), boss.x, boss.y);
  }
  const pin = (cls, site, title, caption) => {
    const text = caption ? el('b', { text: title }) : null;
    const node = place(el('span', { class: cls, title }, text), site.x, site.y, 'detail');
    if (text) name(node, text);
    return [site.id, node];
  };
  const holds = new Map(QUEST_STRONGHOLDS.map((hold) => pin('quest-hold-pin', hold, hold.name, true)));
  const stones = new Map(QUEST_TIDESTONES.map((stone) => pin('quest-stone-pin', stone, stone.name ?? 'Tidestone')));
  for (const clearing of QUEST_CLEARINGS) pin('quest-adventure-pin clearing', clearing, clearing.name, true);
  pin('quest-adventure-pin barge', BARGE.dock, BARGE.name, true);
  const camps = new Map(QUEST_CAMPS.map((camp) => {
    const marker = onCamp
      ? el('button', { class: 'quest-camp-pin', type: 'button', onclick: () => onCamp(camp.id) })
      : el('span', { class: 'quest-camp-pin', role: 'img' });
    return [camp.id, place(marker, camp.x, camp.y)];
  }));
  const zoomIn = controls.querySelector('[data-atlas="in"]');
  const zoomOut = controls.querySelector('[data-atlas="out"]');
  const world = controls.querySelector('[data-atlas="world"]');
  let queued = false;

  function redraw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const bounds = camera.bounds;
      const overview = camera.scale < 2.2;
      const x = (bounds.left + bounds.right) / 2, y = (bounds.top + bounds.bottom) / 2;
      const area = camera.scale >= 3.5 && areaCharts.get(questSubarea(questRegion(x, y), x, y)?.id);
      viewport.dataset.overview = String(overview);
      summary.hidden = !area;
      if (area) {
        const text = `${area.name} · ${area.camps.length} camps · ${area.lairs.length} boss sites · ${area.strongholds.length} strongholds · ${area.stones.length} Tidestones`;
        if (summary.textContent !== text) summary.textContent = text;
      }
      drawQuestChart(canvas, bounds, overview);
      for (const { node, x, y, layer } of pins) {
        if (layer === 'always' || (overview ? layer === 'overview' : layer === 'detail')) positionMarker(node, x, y, bounds);
        else node.hidden = true;
      }
      spreadNames(names, viewport);
      zoomIn.disabled = !camera.zoomsBy(zoomStep);
      zoomOut.disabled = world.disabled = !camera.zoomsBy(1 / zoomStep);
      onView?.(bounds);
    });
  }

  zoomIn.addEventListener('click', () => { if (camera.zoom(zoomStep)) redraw(); });
  zoomOut.addEventListener('click', () => { if (camera.zoom(1 / zoomStep)) redraw(); });
  world.addEventListener('click', () => { if (camera.fit(QUEST_BOUNDS)) redraw(); });
  controls.querySelector('[data-atlas="locate"]')?.addEventListener('click', onLocate);
  bindGestures(viewport, camera, redraw);
  return {
    camps, holds, stones, redraw,
    get bounds() { return camera.bounds; },
    fit(bounds, center) {
      camera.fit(bounds, center);
      redraw();
    },
  };
}
