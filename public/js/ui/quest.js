import { createWorld } from '../sim/sim.js';
import { initDungeonWorld } from '../sim/monsters.js';
import { QUEST_AREA_CHARTS, QUEST_CAMPS, QUEST_HALF, QUEST_LANDMARKS, QUEST_PIERS, QUEST_REGIONS, QUEST_SEED, QUEST_SQUAD_LIMIT, QUEST_START_CAMP, Tidelands, questCampById, questCampUnlocks, questMarch, questMoveInput, questRegion, questShore, questSiteSubarea } from '../sim/quest-data.js';
import { QUEST_CHART_VIEWS, QUEST_FRONTIER, QUEST_SUBAREAS, frontierRegion, questSubarea } from '../sim/quest-frontier.js';
import { QUEST_RAID_SITES, QUEST_STRONGHOLDS, QUEST_TIDESTONES } from '../sim/quest-sites.js';
import { QUEST_RAID_WAVES } from '../sim/quest.js';
import { CLOAKS, SPELLS, WEAPONS } from '../sim/constants.js';
import { dungeonView } from '../sim/dungeon.js';
import { ALL } from '../sim/bestiary.js';
import { captureCombatContext, CombatRoster, restoreCombatContext } from '../store.js';
import { loadActivity, newActivityId, saveActivity } from '../activity-checkpoint.js';
import { portrait } from '../render/art.js';
import { drawQuestChart, QuestArena } from '../render/quest.js';
import { $, drawSealTicks, el, toast } from './widgets.js';

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const EMPTY_INPUT = { x: 0, y: 0 };
const LAYOUT = { traps: [], props: [], hw: QUEST_HALF, hh: QUEST_HALF, kind: 'outdoor' };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function setText(selector, text) {
  const node = $(selector);
  if (node.textContent !== text) node.textContent = text;
}


const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
const GEAR = [['weapon', WEAPONS], ['spell', SPELLS], ['cloak', CLOAKS]];
const CHAT_LINES = 9;

// A compass arrow and a rough distance from one point to another.
function bearing(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy);
  if (d < 260) return 'here';
  return `${ARROWS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8]} ${(d / 1000).toFixed(1)}k`;
}

function nearest(from, sites) {
  let best = null, shortest = Infinity;
  for (const site of sites) {
    const d = (site.x - from.x) ** 2 + (site.y - from.y) ** 2;
    if (d < shortest) { best = site; shortest = d; }
  }
  return best;
}

function readClientKey() {
  const key = 'skirry.quest.guest';
  try {
    const saved = localStorage.getItem(key);
    if (saved) return saved;
    const id = newActivityId();
    localStorage.setItem(key, id);
    return id;
  } catch { return newActivityId(); }
}

function inChart(x, y, { left, top, right, bottom }) {
  return x >= left && x <= right && y >= top && y <= bottom;
}

function positionMarker(node, x, y, bounds) {
  const { left, top, right, bottom } = bounds;
  node.hidden = !inChart(x, y, bounds);
  if (!node.hidden) {
    node.style.left = `${(x - left) / (right - left) * 100}%`;
    node.style.top = `${(y - top) / (bottom - top) * 100}%`;
  }
}

const areaCharts = new Map(QUEST_AREA_CHARTS.map((area) => [area.id, area]));

function chart(canvas, markers, select, summary, onCamp) {
  const pins = [];
  const place = (node, x, y, show = 'all', site = null) => {
    markers.append(node);
    pins.push({ node, x, y, show, site });
    return node;
  };
  const regionLabel = (text, x, y, show) => place(el('span', { class: 'quest-region-name', text }), x, y, show);
  regionLabel('Tidelands', 0, 1000, 'world');
  for (const region of Object.values(QUEST_FRONTIER)) regionLabel(region.name, ...region.chart, 'world');
  for (const [province, { areas }] of Object.entries(QUEST_SUBAREAS)) {
    for (const { name, x, y } of areas) regionLabel(name, x, y, province);
  }
  for (const [id, region] of Object.entries(QUEST_REGIONS)) {
    if (!QUEST_FRONTIER[id]) regionLabel(region.name, ...region.chart, 'core');
  }
  for (const boss of QUEST_LANDMARKS) {
    const label = `${boss.name} · ${ALL[boss.type].name}`;
    place(el('span', { class: 'quest-landmark', title: label }, el('span', { class: 'sr', text: label })), boss.x, boss.y, 'all', boss);
  }
  const pin = (cls, site, label) => {
    const marker = el('span', { class: cls, title: label }, cls === 'quest-hold-pin' ? el('b', { text: label }) : null);
    return [site.id, place(marker, site.x, site.y, 'detail', site)];
  };
  const holds = new Map(QUEST_STRONGHOLDS.map((hold) => pin('quest-hold-pin', hold, hold.name)));
  const stones = new Map(QUEST_TIDESTONES.map((stone) => pin('quest-stone-pin', stone, stone.name ?? 'Tidestone')));
  const camps = new Map(QUEST_CAMPS.map((camp) => {
    const marker = onCamp
      ? el('button', { class: 'quest-camp-pin', type: 'button', onclick: () => onCamp(camp.id) })
      : el('span', { class: 'quest-camp-pin', role: 'img' });
    return [camp.id, place(marker, camp.x, camp.y, 'all', camp)];
  }));
  const option = ({ id, name }) => el('option', { value: id, text: name });
  const [world, core, ...provinces] = QUEST_CHART_VIEWS;
  select.replaceChildren(option(world), option(core), ...provinces.map((province) =>
    el('optgroup', { label: province.name }, option({ ...province, name: `${province.name} overview` }),
      ...QUEST_AREA_CHARTS.filter(({ region }) => region === province.id).map(option))));
  let view;
  return {
    camps, holds, stones,
    get view() { return view; },
    show(id) {
      if (id === view?.id) return;
      const area = areaCharts.get(id);
      view = area ?? QUEST_CHART_VIEWS.find((item) => item.id === id) ?? world;
      const overview = view.id === 'world';
      select.value = view.id;
      canvas.parentElement.dataset.overview = String(overview);
      summary.hidden = !area;
      if (area) summary.textContent = [
        `${area.camps.length} camps`, `${area.lairs.length} boss sites`,
        `${area.strongholds.length} strongholds`, `${area.stones.length} Tidestones`,
      ].join(' · ');
      drawQuestChart(canvas, view.bounds, overview, area);
      for (const { node, x, y, show, site } of pins) {
        const matches = area ? site && questSiteSubarea(site) === area.id
          : show === 'all' || show === view.id || (show === 'detail' && !overview);
        if (matches) positionMarker(node, x, y, view.bounds);
        else node.hidden = true;
      }
    },
  };
}

export class QuestScreen {
  constructor(app) {
    this.app = app;
    this.fps = 60;
    this.arena = new QuestArena($('#qt-canvas'));
    this.map = new Tidelands();
    this.arena.setTerrain(this.map);
    this.clientKey = readClientKey();
    this.roster = new CombatRoster();
    this.contexts = new Map();
    this.pressed = new Set();
    this.seq = 0;
    this.input = EMPTY_INPUT;
    this.lobby = $('#qt-lobby');
    this.hud = $('#qt-run');
    this.mapDialog = $('#qt-world-map');
    this.retry = 0;
    this.completeXP = 0;
    this.entities = new Map();
    this.healthRows = new Map();
    this.unlockedCamps = questCampUnlocks();
    this.alive = false;

    drawSealTicks($('#qt-seal-ticks'));
    this.campSelect = $('#qt-camp-select');
    const lobbyView = $('#qt-chart-view'), liveView = $('#qt-live-view');
    this.lobbyChart = chart($('#qt-chart'), $('#qt-chart-labels'), lobbyView, $('#qt-chart-summary'), (id) => this.selectCamp(id));
    this.lobbyCampPins = this.lobbyChart.camps;
    this.livePins = chart($('#qt-live-chart'), $('#qt-live-labels'), liveView, $('#qt-live-summary'));
    this.liveCampPins = this.livePins.camps;
    lobbyView.addEventListener('change', () => this.lobbyChart.show(lobbyView.value));
    liveView.addEventListener('change', () => this.showLiveChart(liveView.value));
    this.players = [];
    this.squadIds = [];
    this.loadoutDialog = $('#qt-loadout');
    this.chatInput = $('#qt-chat-input');
    $('#qt-stance').addEventListener('click', () => this.toggleStance());
    $('#qt-open-loadout').addEventListener('click', () => this.showLoadout());
    this.loadoutDialog.addEventListener('close', () => this.arena.canvas.focus({ preventScroll: true }));
    $('#qt-chat-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const text = this.chatInput.value.trim();
      if (text) this.send({ t: 'qChat', text });
      this.chatInput.value = '';
      this.arena.canvas.focus({ preventScroll: true });
    });
    this.chatInput.addEventListener('focus', () => this.stop());
    this.chatInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { this.chatInput.value = ''; this.arena.canvas.focus({ preventScroll: true }); }
    });
    this.campSelect.addEventListener('change', () => this.selectCamp(this.campSelect.value));
    $('#qt-go').addEventListener('click', () => this.join());
    $('#qt-leave').addEventListener('click', () => this.returnToPier());
    $('#qt-open-map').addEventListener('click', () => this.showMap());
    this.mapDialog.addEventListener('close', () => this.arena.canvas.focus({ preventScroll: true }));
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.stop());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); });
  }

  get active() { return this.app.active === 'quest'; }
  get picked() {
    const slots = this.app.state.slots;
    const ids = this.app.state.settings.questSquad || [];
    const picks = Array.isArray(ids) ? [...new Set(ids)].slice(0, QUEST_SQUAD_LIMIT)
      .map((id) => slots.find((slot) => slot.vessel.id === id)).filter(Boolean) : [];
    return picks.length ? picks : [this.app.character];
  }

  get selectedCamp() {
    const id = this.app.state.settings.questStartCamp;
    return this.unlockedCamps.has(id) ? id : QUEST_START_CAMP.id;
  }

  selectCamp(id) {
    if (this.pending || this.alive || !this.unlockedCamps.has(id) || this.selectedCamp === id) return;
    this.app.state.settings.questStartCamp = id;
    this.app.save();
    this.paintCamps();
  }

  paintCamps() {
    const selected = this.selectedCamp;
    const ids = QUEST_CAMPS.filter(({ id }) => this.unlockedCamps.has(id));
    const known = ids.map(({ id }) => id).join(',');
    if (this.campSelect.dataset.camps !== known) {
      this.campSelect.replaceChildren(...ids.map(({ id, name }) => el('option', { value: id, text: name })));
      this.campSelect.dataset.camps = known;
    }
    this.campSelect.value = selected;
    this.campSelect.disabled = this.pending;
    setText('#qt-camp-count', `${ids.length} / ${QUEST_CAMPS.length} discovered`);
    setText('#qt-live-camp-count', `${ids.length} / ${QUEST_CAMPS.length} camps discovered`);
    for (const { id, name } of QUEST_CAMPS) {
      const unlocked = this.unlockedCamps.has(id), picked = id === selected;
      const label = unlocked ? name : `${name} (undiscovered)`;
      const lobby = this.lobbyCampPins.get(id);
      lobby.dataset.camp = picked ? 'selected' : unlocked ? 'unlocked' : 'locked';
      lobby.disabled = !unlocked || this.pending;
      lobby.setAttribute('aria-label', label);
      lobby.setAttribute('aria-pressed', String(picked));
      lobby.title = label;
      const live = this.liveCampPins.get(id);
      live.dataset.camp = unlocked ? 'unlocked' : 'locked';
      live.title = label;
      live.setAttribute('aria-label', label);
    }
  }

  paintStones(ids) {
    const attuned = new Set(ids);
    const count = `${attuned.size} / ${QUEST_TIDESTONES.length} Tidestones attuned`;
    setText('#qt-stone-count', count);
    setText('#qt-live-stone-count', count);
    for (const { id, name = 'Tidestone' } of QUEST_TIDESTONES) {
      const lit = attuned.has(id);
      const label = `${name} (${lit ? 'attuned' : 'unattuned'})`;
      for (const pin of [this.lobbyChart.stones.get(id), this.livePins.stones.get(id)]) {
        pin.dataset.lit = lit ? '1' : '0';
        pin.title = label;
        pin.setAttribute('role', 'img');
        pin.setAttribute('aria-label', label);
      }
    }
  }

  enter() {
    if (!this.readActivity) {
      this.readActivity = true;
      const saved = loadActivity(this.app.accountId, 'quest');
      if (saved?.world === true) {
        this.instance = saved.instance;
        this.completeXP = saved.xp || 0;
        this.contexts = new Map((saved.contexts || []).map(([id, context]) => [id, restoreCombatContext(this.app.state, context)]));
      }
    }
    this.resize();
    if (!this.lobbyChart.view) this.lobbyChart.show('world');
    this.paintLobby();
    this.preview();
    this.connect();
  }

  leave() { this.returnToPier(); }
  resize() { this.arena.resize(); }
  characterChanged() { if (!this.alive && this.active) this.paintLobby(); }

  preview() {
    if (this.alive || this.arena.guide) return;
    this.arena.guide = { x: QUEST_PIERS[1] - 2, y: questShore(QUEST_PIERS[1]) + 60 };
    const world = createWorld({ fighters: [] });
    world.room = LAYOUT;
    world.borderR = QUEST_HALF * 2;
    initDungeonWorld(world);
    this.arena.setWorld(world);
    this.arena.updateCamera(1, true);
  }

  checkpoint() {
    const data = this.instance ? {
      world: true, instance: this.instance, xp: this.completeXP,
      contexts: [...this.contexts].filter(([, ctx]) => ctx).map(([id, ctx]) => [id, captureCombatContext(ctx)]),
    } : null;
    saveActivity(this.app.accountId, 'quest', data);
  }

  connect() {
    if (this.ws?.readyState <= 1 || !this.active) return;
    clearTimeout(this.retry);
    this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws.onopen = () => this.send({ t: 'qHello', key: this.clientKey, resume: !!this.instance, instance: this.instance });
    this.ws.onmessage = ({ data }) => this.receive(JSON.parse(data));
    this.ws.onclose = () => {
      this.ws = null;
      this.ready = false;
      this.pending = false;
      this.stop();
      if (!this.active) return;
      if (this.alive) $('#qt-region-status').textContent = 'Reconnecting to Tidelands…';
      else this.paintLobby();
      this.retry = setTimeout(() => this.connect(), 1500);
    };
  }

  send(message) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(message)); }

  join() {
    if (this.pending || this.alive) return;
    if (!this.ready) { this.connect(); this.paintLobby(); return; }
    this.pending = true;
    this.completeXP = 0;
    this.contexts.clear();
    const vessels = this.picked.map((slot) => {
      const spec = this.roster.prepare(slot);
      this.contexts.set(spec.id, this.roster.get(spec.study));
      return spec;
    });
    this.paintLobby();
    this.send({ t: 'qEnter', vessels, camp: this.selectedCamp });
  }

  toggle(slot) {
    if (this.pending || this.alive) return;
    let selected = this.picked;
    if (selected.includes(slot)) {
      if (selected.length === 1) return;
      selected = selected.filter((member) => member !== slot);
    } else {
      if (selected.length >= QUEST_SQUAD_LIMIT) { toast('Your circle holds five vessels.'); return; }
      selected.push(slot);
    }
    this.app.state.settings.questSquad = selected.map((member) => member.vessel.id);
    this.app.save();
    this.paintLobby();
  }

  paintLobby() {
    this.lobby.hidden = this.alive;
    this.hud.hidden = !this.alive;
    if (this.alive) return;
    this.paintCamps();
    const picks = this.picked;
    $('#qt-go').disabled = this.pending;
    $('#qt-seal').dataset.state = this.pending ? 'searching' : this.ready ? 'idle' : 'offline';
    $('#qt-go-big').textContent = this.pending ? 'Entering' : this.ready ? 'Enter world' : 'Connect';
    $('#qt-go-small').textContent = `${picks.length} / ${QUEST_SQUAD_LIMIT} vessels`;
    $('#qt-world-status').textContent = this.ready
      ? 'Shared world online'
      : 'Connecting to the world…';
    $('#qt-picks').textContent = `${picks.length}/${QUEST_SQUAD_LIMIT} selected`;
    $('#qt-squad-pool').replaceChildren(...this.app.state.slots.map((slot) => {
      const { vessel, mind } = slot;
      const picked = picks.includes(slot);
      return el('button', {
        type: 'button', class: picked ? 'on' : '', 'aria-pressed': String(picked), disabled: this.pending,
        onclick: () => this.toggle(slot),
      }, portrait(vessel.look, vessel.loadout, 49, 49, { scale: 0.75, feet: -4 }),
      el('b', { text: vessel.name }), el('small', { text: mind.rounds || mind.combat ? 'Trained' : 'Fresh mind' }));
    }));
  }

  showMap() {
    if (!this.alive || this.mapDialog.open) return;
    this.stop();
    let view = 'world';
    if (this.guide) {
      const { x, y } = this.guide;
      const region = frontierRegion(x, y);
      const area = areaCharts.get(questSubarea(region, x, y)?.id);
      view = area && inChart(x, y, area.bounds) ? area.id : region ?? 'core';
    }
    this.showLiveChart(view);
    this.mapDialog.showModal();
  }

  showLiveChart(id) {
    this.livePins.show(id);
    if (this.guide) positionMarker($('#qt-you-are-here'), this.guide.x, this.guide.y, this.livePins.view.bounds);
    this.paintPlayers();
  }

  // Other squads and the raid, redrawn on the open chart about once a second.
  paintPlayers() {
    const bounds = this.livePins.view.bounds;
    const pins = this.players.map(([x, y, name, foe]) => {
      const marker = el('span', { class: 'quest-squad-pin', 'data-foe': String(foe), title: name }, el('b', { text: name }));
      positionMarker(marker, x, y, bounds);
      return marker;
    });
    const site = this.raid && QUEST_RAID_SITES[this.raid[0]];
    if (site) {
      const marker = el('span', { class: 'quest-raid-pin', title: `Raid at ${site.name}` }, el('b', { text: `Raid · ${site.name}` }));
      positionMarker(marker, site.x, site.y, bounds);
      pins.push(marker);
    }
    $('#qt-live-pins').replaceChildren(...pins);
  }

  toggleStance() {
    if (!this.alive || this.respawn) return;
    this.send({ t: 'qStance', hostile: !this.hostile });
  }

  showLoadout() {
    if (!this.alive || this.loadoutDialog.open) return;
    if (!this.camp) { toast('Loadouts can only be changed inside a camp.'); return; }
    this.stop();
    const slots = this.squadIds.map((id) => this.app.state.slots.find((slot) => slot.vessel.id === id)).filter(Boolean);
    $('#qt-loadout-list').replaceChildren(...slots.map((slot) => {
      const { vessel } = slot;
      const face = el('span', { class: 'hud-portrait' }, portrait(vessel.look, vessel.loadout, 44, 44, { scale: 0.66, feet: -5, weapon: false }));
      const picks = GEAR.map(([key, table]) => {
        const options = Object.entries(table).filter(([id, def]) => !def.hidden && (this.app.unlocked(key, id) || vessel.loadout[key] === id));
        const select = el('select', { 'aria-label': `${vessel.name} ${key}` },
          options.map(([id, def]) => el('option', { value: id, text: def.name.replace(/ cloak$/, '') })));
        select.value = vessel.loadout[key];
        select.addEventListener('change', () => this.refit(slot, key, select.value));
        return el('label', { class: 'field' }, el('span', { text: key[0].toUpperCase() + key.slice(1) }), select);
      });
      return el('div', { class: 'quest-armory-row' }, face, el('b', { text: vessel.name }), picks);
    }));
    this.loadoutDialog.showModal();
  }

  refit(slot, key, value) {
    if (!this.camp || !this.alive) return;
    slot.vessel.loadout[key] = value;
    this.app.save(true);
    this.app.refreshChip?.();
    const spec = this.roster.prepare(slot);
    this.contexts.set(spec.id, this.roster.get(spec.study));
    this.send({ t: 'qRefit', vessel: spec });
    this.checkpoint();
  }

  say(name, text, cls = '') {
    const log = $('#qt-chat-log');
    log.append(el('li', { class: cls }, name ? el('b', { text: name }) : null, text));
    while (log.children.length > CHAT_LINES) log.firstChild.remove();
  }

  key(event, pressed) {
    if (!this.alive || !this.active) return;
    if (pressed && (event.metaKey || event.ctrlKey || event.altKey || event.target?.matches?.('input, textarea, select, [contenteditable]'))) return;
    if (pressed && event.code === 'KeyM' && !event.repeat && !this.loadoutDialog.open) {
      event.preventDefault();
      if (this.mapDialog.open) this.mapDialog.close();
      else this.showMap();
      return;
    }
    if (pressed && event.code === 'KeyL' && !event.repeat && !this.mapDialog.open) {
      event.preventDefault();
      if (this.loadoutDialog.open) this.loadoutDialog.close();
      else this.showLoadout();
      return;
    }
    const modal = this.mapDialog.open || this.loadoutDialog.open;
    if (pressed && !event.repeat && !modal && (event.code === 'KeyF' || event.code === 'Enter')) {
      event.preventDefault();
      if (event.code === 'KeyF') this.toggleStance();
      else this.chatInput.focus({ preventScroll: true });
      return;
    }
    if (!MOVE_KEYS[event.code] || modal) return;
    event.preventDefault();
    if (pressed) this.pressed.add(event.code);
    else this.pressed.delete(event.code);
    let x = 0, y = 0;
    for (const code of this.pressed) { x += MOVE_KEYS[code][0]; y += MOVE_KEYS[code][1]; }
    const next = questMoveInput(x, y);
    if (next.x === this.input.x && next.y === this.input.y) return;
    this.input = next;
    this.sendInput();
  }

  sendInput() {
    if (!this.alive) return;
    this.lastSend = performance.now();
    this.send({ t: 'qMove', seq: ++this.seq, ...this.input });
  }

  stop() {
    this.pressed.clear();
    if (this.input.x === 0 && this.input.y === 0) return;
    this.input = EMPTY_INPUT;
    this.sendInput();
  }

  receive(msg) {
    switch (msg.t) {
      case 'qWelcome':
        this.ready = true;
        this.unlockedCamps = questCampUnlocks(msg.camps);
        this.paintStones(msg.stones);
        if (this.alive) this.paintCamps();
        else this.paintLobby();
        break;
      case 'qCamps': {
        this.unlockedCamps = questCampUnlocks(msg.camps);
        this.paintCamps();
        const camp = questCampById(msg.discovered);
        if (camp && this.active) toast(`Discovered ${camp.name}`);
        break;
      }
      case 'qStones':
        this.paintStones(msg.stones);
        break;
      case 'qChat':
        if (!this.alive) break;
        this.say(msg.name, msg.text, msg.id === this.arena.quest.id ? 'mine' : '');
        this.arena.say(msg.id, msg.text);
        break;
      case 'qNote':
        toast(msg.text);
        break;
      case 'qRefit':
        toast('Loadout changed.');
        break;
      case 'qStart':
        if (!this.active) { this.send({ t: 'qLeave' }); return; }
        this.pending = false;
        this.alive = true;
        this.instance = msg.instance;
        this.seq = Math.max(0, msg.seq);
        this.view = null;
        this.ids = [];
        this.spawn = null;
        this.map = new Tidelands(msg.seed ?? QUEST_SEED);
        this.arena.setTerrain(this.map);
        this.entities.clear();
        this.squadIds = msg.roster.map(({ botId }) => botId);
        this.goalKey = '';
        $('#qt-chat-log').replaceChildren();
        for (const { study, botId } of msg.roster) {
          if (!this.contexts.has(botId) && this.roster.get(study)) this.contexts.set(botId, this.roster.get(study));
        }
        this.accept(msg);
        this.paintStones(msg.goals.stones);
        this.paintLobby();
        this.arena.canvas.focus({ preventScroll: true });
        this.checkpoint();
        break;
      case 'qSnap':
        if (this.alive) this.accept(msg);
        break;
      case 'qReward': {
        const receipt = this.app.settleBattle(`quest-field:${msg.id}`, () => {
          for (const [id, lessons] of msg.lessons) this.app.learnCombat(this.contexts.get(id), lessons);
          const xp = this.app.gainXp(msg.xp, 'quest');
          this.completeXP += xp;
          return { xp };
        });
        this.send({ t: 'qAck', id: msg.id });
        if (receipt.xp) this.paintXP();
        this.checkpoint();
        break;
      }
      case 'qExit':
        this.reset();
        break;
      case 'qError':
        this.pending = false;
        if (this.alive) this.reset();
        else this.paintLobby();
        toast(msg.text);
        break;
    }
  }

  accept(msg) {
    for (const [id, data] of msg.metadata) this.entities.set(id, data);
    const index = new Map(msg.ids.map((id, i) => [id, i]));
    const previous = new Map((this.ids || []).map((id, i) => [id, i]));
    const respawn = msg.spawn !== this.spawn;
    const oldFighters = this.view?.fighters;
    const oldAnim = this.arena.anim;
    const from = new Map(oldFighters?.map((f, i) => [this.ids[i], { x: f.x, y: f.y, aim: f.aim }]) || []);
    if (this.view && !respawn) this.view.fighters = msg.ids.map((id) => oldFighters[previous.get(id)]);
    else this.view = null;
    const vessels = msg.ids.map((id, i) => this.entities.get(id) || (msg.snap.f[i][22] ? null : { name: 'Vessel', look: {}, loadout: {} }));
    this.arena.anim = respawn ? [] : msg.ids.map((id) => oldAnim[previous.get(id)]);
    this.remapEffects(msg.snap, index);
    this.view = dungeonView(msg.snap, vessels, LAYOUT, this.view);
    // Vessels of a squad at odds with yours are drawn as the other side.
    const foes = new Set(msg.foes);
    this.targets = this.view.fighters.map((f, i) => {
      f.side = i;
      if (!f.mon) f.team = foes.has(msg.ids[i]) ? 2 : 0;
      const target = { x: f.x, y: f.y, aim: f.aim };
      const old = from.get(msg.ids[i]);
      if (!respawn && old && Math.hypot(f.x - old.x, f.y - old.y) < 185) Object.assign(f, old);
      return target;
    });
    this.ids = msg.ids;
    this.arena.setWorld(this.view);
    this.arena.guides = msg.guides;
    this.authority = { x: msg.center[0], y: msg.center[1], at: performance.now() };
    if (respawn || !this.guide || Math.hypot(this.authority.x - this.guide.x, this.authority.y - this.guide.y) > 500) {
      this.guide = { x: this.authority.x, y: this.authority.y };
      this.arena.guide = this.guide;
      this.arena.reset(false);
      this.arena.updateCamera(1, true);
    }
    this.spawn = msg.spawn;
    this.respawn = msg.respawn;
    this.hostile = !!msg.hostile;
    this.raid = msg.raid || null;
    if (this.camp && !msg.camp && this.loadoutDialog.open) this.loadoutDialog.close();
    this.camp = msg.camp;
    Object.assign(this.arena.quest, { id: msg.id, stones: new Set(msg.goals.stones), attune: msg.goals.attune || null, raid: this.raid, hostile: this.hostile });
    if (msg.players) {
      this.players = msg.players;
      if (this.mapDialog.open) this.paintPlayers();
    }
    for (const line of msg.news) this.say('', line, 'news');
    if (msg.news.length && this.active) toast(msg.news.at(-1), 4200);
    this.arena.opts.mine = index.get(msg.mine[0]) ?? 0;
    this.paintHud(msg, index);
    const events = msg.events.flatMap((e) => {
      const event = { ...e };
      for (const key of ['who', 'to', 'by']) {
        if (!Number.isInteger(e[key]) || e[key] < 0) continue;
        if (!index.has(e[key])) return [];
        event[key] = index.get(e[key]);
      }
      return [event];
    });
    if (this.active && events.length) this.arena.onEvents(events);
    for (const id of this.entities.keys()) if (!index.has(id)) this.entities.delete(id);
  }

  remapEffects(s, index) {
    const id = (side) => index.get(side) ?? -1;
    for (const a of s.ar) { a[7] = id(a[7]); a[11] = id(a[11]); }
    for (const a of s.h) a[5] = id(a[5]);
    for (const a of s.wl) a[7] = id(a[7]);
    for (const a of s.sh) a[4] = id(a[4]);
  }

  paintHud(msg, index) {
    const region = QUEST_REGIONS[msg.region];
    const subarea = questSubarea(msg.region, ...msg.center);
    setText('#qt-region', QUEST_FRONTIER[msg.region] ? region.name : 'Tidelands');
    setText('#qt-subarea', subarea?.name ?? region.name);
    const camp = questCampById(msg.respawnCamp);
    setText('#qt-region-status', msg.respawn && camp ? `Respawning at ${camp.name} in ${msg.respawn}…` : '');
    setText('#qt-kills', `${msg.kills} defeated${msg.bosses ? ` · ${msg.bosses} ${msg.bosses === 1 ? 'boss' : 'bosses'}` : ''}`);
    this.paintXP();
    this.paintGoals(msg, subarea);
    const host = $('#qt-health');
    if (msg.mine.some((id) => !this.healthRows.has(id)) || msg.mine.length !== this.healthRows.size) {
      this.healthRows.clear();
      host.replaceChildren(...msg.mine.map((id) => {
        const f = this.view.fighters[index.get(id)];
        const fill = el('i');
        const bar = el('div', { class: 'dv-hp', role: 'progressbar', 'aria-label': `${f.name} health`, 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill);
        const node = el('div', { class: 'dv-unit self' },
          el('span', { class: 'hud-portrait' }, portrait(f.look, f.loadout, 44, 44, { scale: 0.66, feet: -5, weapon: false })),
          el('b', { class: 'hud-name', text: f.name }), bar);
        this.healthRows.set(id, { node, bar, fill });
        return node;
      }));
    }
    for (const id of msg.mine) {
      const f = this.view.fighters[index.get(id)], { node, bar, fill } = this.healthRows.get(id);
      const hp = Math.round(clamp(f.hp / f.maxHp * 100, 0, 100));
      if (bar.getAttribute('aria-valuenow') === String(hp)) continue;
      bar.setAttribute('aria-valuenow', hp);
      fill.style.width = `${hp}%`;
      node.classList.toggle('down', hp === 0);
      node.classList.toggle('low', hp > 0 && hp < 28);
    }
    const f = this.view.fighters.filter((f) => f.mon && f.mon.boss && f.st !== 'dead'
      && f.hp < f.maxHp && Math.hypot(f.x - this.guide.x, f.y - this.guide.y) < 850)
      .sort((a, b) => Math.hypot(a.x - this.guide.x, a.y - this.guide.y) - Math.hypot(b.x - this.guide.x, b.y - this.guide.y))[0];
    const boss = $('#qt-boss');
    boss.hidden = !f;
    if (f) {
      $('b', boss).textContent = f.name;
      $('small', boss).textContent = f.mon.move?.name ?? ALL[f.mon.type].title;
      $('.bar > i', boss).style.width = `${Math.round(f.hp / f.maxHp * 100)}%`;
    }
  }

  paintGoals(msg, subarea) {
    const { goals, raid } = msg, here = this.guide;
    setText('#qt-stance-label', this.hostile ? (msg.feud ? `Blades raised · ${msg.feud}s` : 'Blades raised') : 'Blades sheathed');
    $('#qt-stance').setAttribute('aria-pressed', String(this.hostile));
    $('#qt-open-loadout').disabled = !msg.camp;
    const rows = [];
    if (raid) {
      const site = QUEST_RAID_SITES[raid[0]], clock = `${Math.floor(raid[3] / 60)}:${String(raid[3] % 60).padStart(2, '0')}`;
      const stage = raid[1] ? `wave ${raid[1]}/${QUEST_RAID_WAVES} · ${raid[2]} left` : 'gathering';
      rows.push(['raid', `Raid · ${site.name}`, `${bearing(here, site)} · ${clock}`], ['raid', stage, '']);
    }
    const [type, have, need] = goals.hunt;
    rows.push(['', `Hunt · ${ALL[type].name}`, `${have}/${need}`]);
    const local = (site) => subarea ? questSiteSubarea(site) === subarea.id
      : (site.region ?? questRegion(site.x, site.y)) === msg.region;
    const siteGoal = (sites, label, done, named = false) => {
      const nearby = sites.filter(local), remaining = nearby.filter((site) => !done(site));
      const next = nearest(here, remaining);
      const progress = `${nearby.length - remaining.length}/${nearby.length}`;
      if (!nearby.length) return;
      rows.push([next ? '' : 'done', named && next ? next.name : label,
        next ? `${progress} · ${bearing(here, next)}` : progress]);
    };
    siteGoal(QUEST_TIDESTONES, 'Tidestones', ({ id }) => goals.stones.includes(id));
    siteGoal(QUEST_STRONGHOLDS, 'Strongholds', ({ id }) => goals.slain.includes(id), true);
    siteGoal(QUEST_LANDMARKS, 'Great foes', ({ name }) => goals.slain.includes(name), true);
    siteGoal(QUEST_CAMPS, 'Camps', ({ id }) => this.unlockedCamps.has(id));
    if (goals.hunts || goals.raids || goals.duels) {
      rows.push(['', 'Deeds', [goals.hunts && `${goals.hunts} hunts`, goals.raids && `${goals.raids} raids`, goals.duels && `${goals.duels} duels`].filter(Boolean).join(' · ')]);
    }
    const key = JSON.stringify(rows);
    if (key === this.goalKey) return;
    this.goalKey = key;
    $('#qt-goals').replaceChildren(...rows.map(([cls, label, value]) =>
      el('li', { class: cls }, el('span', { text: label }), el('span', { text: value }))));
    for (const [id, pin] of this.livePins.holds) pin.dataset.broken = goals.slain.includes(id) ? '1' : '0';
  }

  paintXP() { setText('#qt-world-xp', this.completeXP ? `+${this.completeXP.toLocaleString()} XP` : ''); }

  returnToPier() {
    if (this.mapDialog.open) this.mapDialog.close();
    if (this.loadoutDialog.open) this.loadoutDialog.close();
    this.stop();
    if (this.alive || this.pending || this.instance) this.send({ t: 'qLeave' });
    this.reset();
  }

  reset() {
    this.alive = false;
    this.pending = false;
    this.instance = null;
    this.guide = null;
    this.arena.guide = null;
    this.arena.guides = [];
    this.arena.bubbles.clear();
    this.players = [];
    this.raid = null;
    this.camp = null;
    this.hostile = false;
    this.view = null;
    this.healthRows.clear();
    this.pressed.clear();
    this.input = EMPTY_INPUT;
    this.arena.reset(false);
    this.checkpoint();
    this.paintLobby();
    if (this.active) this.preview();
  }

  frame(dt) {
    if (this.alive && this.guide && this.view) {
      if ((this.input.x || this.input.y) && performance.now() - (this.lastSend || 0) > 105) this.sendInput();
      const input = this.respawn || performance.now() - this.authority.at > 400 ? EMPTY_INPUT : this.input;
      const drift = input.x || input.y ? clamp((performance.now() - this.authority.at) / 1000, 0, 0.12) : 0;
      const target = questMarch(this.map, this.authority, input, drift);
      const estimate = questMarch(this.map, this.guide, input, dt);
      const correction = 1 - Math.exp(-dt * 9);
      Object.assign(this.guide, this.map.moveGuide(estimate, (target.x - estimate.x) * correction, (target.y - estimate.y) * correction));
      if (this.mapDialog.open) positionMarker($('#qt-you-are-here'), this.guide.x, this.guide.y, this.livePins.view.bounds);
      const k = 1 - Math.exp(-dt * 18);
      this.view.fighters.forEach((f, i) => {
        const target = this.targets[i];
        f.x += (target.x - f.x) * k;
        f.y += (target.y - f.y) * k;
        f.aim += Math.atan2(Math.sin(target.aim - f.aim), Math.cos(target.aim - f.aim)) * k;
      });
    }
    this.arena.frame(dt);
  }
}
