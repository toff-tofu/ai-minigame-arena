import { played } from '../counts.js';
import { createWorld } from '../sim/sim.js';
import { initDungeonWorld } from '../sim/monsters.js';
import { QUEST_AREA_CHARTS, QUEST_CAMPS, QUEST_HALF, QUEST_LANDMARKS, QUEST_PIERS, QUEST_REGIONS, QUEST_SEED, QUEST_SQUAD_LIMIT, QUEST_START_CAMP, Tidelands, questCampById, questCampUnlocks, questMarch, questMoveInput, questRegion, questShore, questSiteSubarea } from '../sim/quest-data.js';
import { QUEST_CHART_VIEWS, QUEST_FRONTIER, frontierRegion, questSubarea } from '../sim/quest-frontier.js';
import { QUEST_RAID_SITES, QUEST_STRONGHOLDS, QUEST_TIDESTONES } from '../sim/quest-sites.js';
import { QUEST_RAID_WAVES } from '../sim/quest.js';
import { BARGE, QUEST_CLEARINGS, WEBBED_HALL } from '../sim/quest-adventures.js';
import { cardTarget } from '../sim/constants.js';
import { dungeonView } from '../sim/dungeon.js';
import { ALL } from '../sim/bestiary.js';
import { captureCombatContext, CombatRoster, restoreCombatContext } from '../store.js';
import { newActivityId } from '../activity-checkpoint.js';
import { portrait } from '../render/art.js';
import { QuestArena } from '../render/quest.js';
import { $, drawSealTicks, el, renderCommandCards, toast } from './widgets.js';
import { positionMarker, questAtlas } from './quest-atlas.js';
import { TouchStick, usesTouch } from './touch-stick.js';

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

const areaCharts = new Map(QUEST_AREA_CHARTS.map((area) => [area.id, area]));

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
    this.lobbyChart = questAtlas({
      canvas: $('#qt-chart'), markers: $('#qt-chart-labels'), controls: $('#qt-chart-tools'), summary: $('#qt-chart-summary'),
      onCamp: (id) => this.selectCamp(id),
    });
    this.lobbyCampPins = this.lobbyChart.camps;
    this.liveMarkers = [];
    this.livePins = questAtlas({
      canvas: $('#qt-live-chart'), markers: $('#qt-live-labels'), controls: $('#qt-live-tools'), summary: $('#qt-live-summary'),
      onLocate: () => this.locateSquad(), onView: (bounds) => this.positionMapPlayers(bounds),
    });
    this.liveCampPins = this.livePins.camps;
    this.players = [];
    this.deployed = [];
    this.squadDialog = $('#qt-squad');
    this.chatInput = $('#qt-chat-input');
    $('#qt-stance').addEventListener('click', () => this.toggleStance());
    $('#qt-interact').addEventListener('click', () => this.interact());
    $('#qt-open-squad').addEventListener('click', () => this.showSquad());
    $('#qt-squad-apply').addEventListener('click', () => this.applySquad());
    this.squadDialog.addEventListener('close', () => { if (this.active) this.arena.canvas.focus({ preventScroll: true }); });
    this.arena.canvas.addEventListener('click', (event) => this.placeCard(event));
    this.stick = new TouchStick(this.arena.canvas,
      () => this.alive && this.active && !this.cardTarget && !this.mapDialog.open && !this.squadDialog.open,
      (x, y) => this.steer(questMoveInput(x, y)));
    $('#qt-goals-toggle').addEventListener('click', (event) => {
      const open = this.hud.classList.toggle('show-goals');
      event.currentTarget.setAttribute('aria-expanded', String(open));
    });
    if (usesTouch()) this.chatInput.placeholder = 'Chat with the world';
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
      const unavailable = !unlocked || this.pending;
      lobby.setAttribute('aria-disabled', String(unavailable));
      lobby.tabIndex = unavailable ? -1 : 0;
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
    this.resize();
    this.lobbyChart.redraw();
    this.paintLobby();
    this.preview();
    this.connect();
  }

  leave() {
    if (this.mapDialog.open) this.mapDialog.close();
    if (this.squadDialog.open) this.squadDialog.close();
    this.clearCardTarget();
    this.stop();
  }
  get combatActive() { return this.alive || this.pending || !!this.instance || !!this.remoteInstance; }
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

  captureActivity() {
    return this.instance ? {
      world: true, instance: this.instance, xp: this.completeXP, leaving: this.leaving,
      contexts: [...this.contexts].filter(([, ctx]) => ctx).map(([id, ctx]) => [id, captureCombatContext(ctx)]),
    } : null;
  }

  restoreActivity(saved) {
    if (saved.world !== true) return;
    this.instance = saved.instance;
    this.leaving = !!saved.leaving;
    this.completeXP = saved.xp || 0;
    this.contexts = new Map((saved.contexts || []).map(([id, context]) => [id, restoreCombatContext(this.app.state, context)]));
  }

  checkpoint(clear = false) { this.app.checkpoint('quest', clear); }

  connect() {
    if (this.ws?.readyState <= 1) return;
    clearTimeout(this.retry);
    this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws.onopen = () => this.send({ t: 'qHello', key: this.clientKey, resume: true, instance: this.instance });
    this.ws.onmessage = ({ data }) => this.receive(JSON.parse(data));
    this.ws.onclose = () => {
      this.ws = null;
      this.ready = false;
      this.pending = false;
      this.squadSaving = false;
      this.clearCardTarget();
      if (this.squadDialog.open) this.paintSquadChoices();
      this.stop();
      this.app.refreshCombat();
      if (!this.active && !this.combatActive) return;
      if (this.alive) $('#qt-region-status').textContent = 'Reconnecting to Tidelands…';
      else this.paintLobby();
      this.retry = setTimeout(() => this.connect(), 1500);
    };
  }

  send(message) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(message)); }

  join() {
    if (this.pending || this.alive) return;
    if (this.app.combatBlock('quest', true)) return;
    if (!this.ready) { this.connect(); this.paintLobby(); return; }
    this.pending = true;
    if (this.remoteInstance || this.instance) {
      this.send({ t: 'qEnter' });
      this.app.refreshCombat();
      return;
    }
    this.completeXP = 0;
    this.contexts.clear();
    const vessels = this.picked.map((slot) => {
      const spec = this.roster.prepare(slot);
      this.contexts.set(spec.id, this.roster.get(spec.study));
      return spec;
    });
    this.app.refreshCombat();
    this.send({ t: 'qEnter', vessels, camp: this.selectedCamp });
    played('quest', 'run');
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
    const blocked = this.app.combatBlock('quest');
    $('#qt-go').disabled = this.pending || !!blocked;
    $('#qt-seal').dataset.state = this.pending ? 'searching' : this.ready ? 'idle' : 'offline';
    $('#qt-go-big').textContent = this.pending ? 'Entering' : !this.ready ? 'Connect' : this.combatActive ? 'Resume Quest' : 'Enter world';
    $('#qt-go-small').textContent = `${picks.length} / ${QUEST_SQUAD_LIMIT} vessels`;
    $('#qt-world-status').textContent = blocked || (this.ready
      ? 'Shared world online'
      : 'Connecting to the world…');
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
    this.clearCardTarget();
    this.stop();
    this.mapDialog.showModal();
    this.locateSquad();
    this.paintPlayers();
    $('#qt-live-viewport').focus({ preventScroll: true });
  }

  locateSquad() {
    const world = QUEST_CHART_VIEWS[0];
    if (!this.guide) { this.livePins.fit(world.bounds); return; }
    const { x, y } = this.guide;
    const region = frontierRegion(x, y);
    const area = areaCharts.get(questSubarea(region, x, y)?.id);
    const view = area ?? QUEST_CHART_VIEWS.find(({ id }) => id === (region ?? 'core')) ?? world;
    this.livePins.fit(view.bounds, this.guide);
  }

  positionMapPlayers(bounds) {
    if (this.guide) positionMarker($('#qt-you-are-here'), this.guide.x, this.guide.y, bounds);
    for (const { marker, x, y } of this.liveMarkers) positionMarker(marker, x, y, bounds);
  }

  // Other squads and the raid, redrawn on the open chart about once a second.
  paintPlayers() {
    this.liveMarkers = this.players.map(([x, y, name, foe]) => {
      const marker = el('span', { class: 'quest-squad-pin', 'data-foe': String(foe), title: name }, el('b', { text: name }));
      return { marker, x, y };
    });
    const site = this.raid && QUEST_RAID_SITES[this.raid[0]];
    if (site) {
      const marker = el('span', { class: 'quest-raid-pin', title: `Raid at ${site.name}` }, el('b', { text: `Raid · ${site.name}` }));
      this.liveMarkers.push({ marker, x: site.x, y: site.y });
    }
    $('#qt-live-pins').replaceChildren(...this.liveMarkers.map(({ marker }) => marker));
    this.positionMapPlayers(this.livePins.bounds);
  }

  toggleStance() {
    if (!this.alive || this.respawn) return;
    this.send({ t: 'qStance', hostile: !this.hostile });
  }

  interact() {
    if (!this.ready || this.respawn || !this.interaction) return;
    this.send({ t: 'qInteract', id: this.interaction.id });
  }

  showSquad() {
    if (!this.alive || this.squadDialog.open || !this.deployed.length) return;
    this.clearCardTarget();
    this.stop();
    this.squadPicks = this.deployed.map(({ botId }) => botId);
    this.squadDialog.showModal();
    this.paintDeployed();
    this.paintSquadChoices();
  }

  paintDeployed() {
    if (!this.deployed.some(({ botId }) => botId === this.cardBot)) this.cardBot = this.deployed[0].botId;
    $('#qt-deployed').replaceChildren(...this.deployed.map(({ botId, name, look, loadout }) => el('button', {
      type: 'button', class: 'btn btn-quiet', 'data-bot': botId, 'aria-pressed': String(this.cardBot === botId),
      onclick: () => {
        this.cardBot = botId;
        for (const button of $('#qt-deployed').children) button.setAttribute('aria-pressed', String(button.dataset.bot === botId));
        this.paintCardHand();
      },
    }, portrait(look, loadout, 32, 32, { scale: 0.48, feet: -4, weapon: false }), name)));
    this.paintCardHand();
  }

  paintCardHand() {
    const member = this.deployed.find(({ botId }) => botId === this.cardBot);
    const hand = $('#qt-card-hand');
    hand.setAttribute('aria-label', `${member.name} strategy cards`);
    renderCommandCards(hand, member.cards, (card) => this.callCard(card));
    this.paintCardState();
  }

  paintCardState() {
    const fighter = this.squadFighters?.get(this.cardBot);
    for (const button of $('#qt-card-hand').children) {
      button.disabled = !this.ready || !fighter || fighter.st === 'dead' || !!this.respawn;
      const selected = Number(button.dataset.card) === fighter?.cmd;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }

  get canEditSquad() { return this.ready && !!this.camp && !this.respawn && !this.leaving; }

  paintSquadChoices() {
    const editable = this.canEditSquad;
    const picks = this.squadPicks;
    const current = this.deployed.map(({ botId }) => botId);
    setText('#qt-squad-count', `${picks.length} / ${QUEST_SQUAD_LIMIT} selected`);
    setText('#qt-squad-hint', !this.ready ? 'Reconnecting…' : editable ? 'Choose which Draft vessels to deploy.' : 'Return to a camp to change your squad.');
    $('#qt-squad-count').hidden = !editable;
    const apply = $('#qt-squad-apply');
    apply.hidden = !editable;
    apply.disabled = this.squadSaving || !picks.length || picks.join() === current.join();
    const host = $('#qt-squad-choices');
    host.hidden = !editable;
    if (!editable) return;
    const options = new Map(this.app.state.slots.map(({ vessel }) => [vessel.id, vessel]));
    for (const member of this.deployed) if (!options.has(member.botId)) options.set(member.botId, member);
    const focused = host.contains(document.activeElement) ? document.activeElement.dataset.bot : null;
    host.replaceChildren(...[...options].map(([id, { name, look, loadout }]) => {
      const picked = picks.includes(id);
      return el('button', {
        type: 'button', class: picked ? 'on' : '', 'data-bot': id, 'aria-pressed': String(picked), disabled: this.squadSaving,
        onclick: () => {
          if (!picked && picks.length >= QUEST_SQUAD_LIMIT) { toast('Your circle holds five vessels.'); return; }
          this.squadPicks = picked ? picks.filter((pick) => pick !== id) : [...picks, id];
          this.paintSquadChoices();
        },
      }, portrait(look, loadout, 43, 43, { scale: 0.64, feet: -4, weapon: false }), el('b', { text: name }));
    }));
    if (focused) [...host.children].find((button) => button.dataset.bot === focused)?.focus({ preventScroll: true });
  }

  applySquad() {
    if (!this.canEditSquad || this.squadSaving || !this.squadPicks.length) return;
    const current = new Set(this.deployed.map(({ botId }) => botId));
    const slots = new Map(this.app.state.slots.map((slot) => [slot.vessel.id, slot]));
    const vessels = this.squadPicks.map((id) => current.has(id) ? id : slots.get(id));
    if (vessels.some((pick) => !pick)) { this.paintSquadChoices(); return; }
    this.squadSaving = true;
    this.send({ t: 'qSquad', vessels: vessels.map((pick) => typeof pick === 'string' ? pick : this.roster.prepare(pick)) });
    this.paintSquadChoices();
  }

  syncRoster(roster, changed = false) {
    const existing = new Set(this.deployed.map(({ botId }) => botId));
    for (const { botId, study } of roster) {
      const context = this.roster.get(study);
      if (context?.slot.vessel.id === botId && (changed ? !existing.has(botId) : !this.contexts.has(botId))) this.contexts.set(botId, context);
    }
    this.deployed = roster;
    this.arena.opts.cardNames = roster.map(({ cards }) => cards.map(({ name }) => name));
    this.arena.opts.cardSigils = roster.map(({ cards }) => cards.map(({ sigil }) => sigil));
    if (changed) {
      this.squadSaving = false;
      this.app.state.settings.questSquad = roster.map(({ botId }) => botId);
      this.app.save();
      this.checkpoint();
    }
    if (this.squadDialog.open) {
      this.squadPicks = roster.map(({ botId }) => botId);
      this.paintDeployed();
      this.paintSquadChoices();
    }
  }

  callCard(card) {
    const botId = this.cardBot;
    const fighter = this.squadFighters?.get(botId);
    if (!this.ready || !fighter || fighter.st === 'dead' || this.respawn) return;
    const member = this.deployed.find((entry) => entry.botId === botId);
    const definition = member.cards[card];
    if (cardTarget(definition) === 'spot') {
      this.cardTarget = { botId, card };
      this.squadDialog.close();
      const prompt = $('#qt-card-target');
      prompt.textContent = `Choose ground near your squad for ${definition.name}.${usesTouch() ? '' : ' Esc cancels.'}`;
      prompt.hidden = false;
      this.arena.canvas.classList.add('quest-picking');
    } else this.send({ t: 'qCard', botId, card });
  }

  placeCard(event) {
    if (!this.active || !this.alive || !this.cardTarget || this.mapDialog.open) return;
    const rect = this.arena.canvas.getBoundingClientRect();
    const point = this.arena.unproject(event.clientX - rect.left, event.clientY - rect.top);
    this.send({ t: 'qCard', ...this.cardTarget, ...point });
    this.clearCardTarget();
  }

  clearCardTarget() {
    this.cardTarget = null;
    $('#qt-card-target').hidden = true;
    this.arena.canvas.classList.remove('quest-picking');
  }

  say(name, text, cls = '') {
    const log = $('#qt-chat-log');
    log.append(el('li', { class: cls }, name ? el('b', { text: name }) : null, text));
    while (log.children.length > CHAT_LINES) log.firstChild.remove();
  }

  key(event, pressed) {
    if (!this.alive || !this.active) return;
    if (pressed && (event.metaKey || event.ctrlKey || event.altKey || event.target?.matches?.('input, textarea, select, [contenteditable]'))) return;
    if (pressed && event.key === 'Escape' && this.cardTarget) {
      this.clearCardTarget();
      return;
    }
    if (pressed && event.code === 'KeyM' && !event.repeat && !this.squadDialog.open) {
      event.preventDefault();
      if (this.mapDialog.open) this.mapDialog.close();
      else this.showMap();
      return;
    }
    if (pressed && event.code === 'KeyL' && !event.repeat && !this.mapDialog.open) {
      event.preventDefault();
      if (this.squadDialog.open) this.squadDialog.close();
      else this.showSquad();
      return;
    }
    if (pressed && !event.repeat && this.squadDialog.open && /^[0-9]$/.test(event.key)) {
      const card = [...$('#qt-card-hand').children].find((button) => Number(button.dataset.card) === Number(event.key) - 1);
      if (card && !card.disabled) { event.preventDefault(); card.click(); }
      return;
    }
    const modal = this.mapDialog.open || this.squadDialog.open;
    if (pressed && !event.repeat && !modal && ['KeyE', 'KeyF', 'Enter'].includes(event.code)) {
      event.preventDefault();
      if (event.code === 'KeyE') this.interact();
      else if (event.code === 'KeyF') this.toggleStance();
      else this.chatInput.focus({ preventScroll: true });
      return;
    }
    if (!MOVE_KEYS[event.code] || modal) return;
    event.preventDefault();
    if (pressed) this.pressed.add(event.code);
    else this.pressed.delete(event.code);
    let x = 0, y = 0;
    for (const code of this.pressed) { x += MOVE_KEYS[code][0]; y += MOVE_KEYS[code][1]; }
    this.steer(questMoveInput(x, y));
  }

  steer(next) {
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
    this.stick.release();
    if (this.input.x === 0 && this.input.y === 0) return;
    this.input = EMPTY_INPUT;
    this.sendInput();
  }

  receive(msg) {
    switch (msg.t) {
      case 'qWelcome':
        this.ready = true;
        this.remoteInstance = msg.instance || null;
        this.unlockedCamps = questCampUnlocks(msg.camps);
        this.paintStones(msg.stones);
        if (this.alive) this.paintCamps();
        this.app.refreshCombat();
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
      case 'qStart':
        this.pending = false;
        this.alive = true;
        this.squadSaving = false;
        this.clearCardTarget();
        if (this.instance && this.instance !== msg.instance) {
          this.completeXP = 0;
          this.leaving = false;
          this.contexts.clear();
        }
        this.instance = msg.instance;
        this.remoteInstance = null;
        $('#qt-leave').disabled = !!this.leaving;
        this.seq = Math.max(0, msg.seq);
        this.view = null;
        this.ids = [];
        this.spawn = null;
        this.map = new Tidelands(msg.seed ?? QUEST_SEED);
        this.arena.setTerrain(this.map);
        this.entities.clear();
        this.syncRoster(msg.roster);
        this.goalKey = '';
        $('#qt-chat-log').replaceChildren();
        this.accept(msg);
        this.paintStones(msg.goals.stones);
        this.paintLobby();
        if (this.leaving) this.send({ t: 'qLeave' });
        else if (this.active) {
          this.arena.canvas.focus({ preventScroll: true });
          if (usesTouch()) toast('Drag anywhere on the world to lead your squad.', 5000);
        }
        this.checkpoint();
        this.app.refreshCombat();
        break;
      case 'qSnap':
        if (this.alive) {
          if (msg.roster) this.syncRoster(msg.roster, msg.rosterChanged);
          this.accept(msg);
        }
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
      case 'qRun':
        this.remoteInstance = msg.instance;
        this.app.refreshCombat();
        break;
      case 'qTransferred':
        this.leave();
        this.remoteInstance = msg.instance;
        this.reset(false);
        if (this.active) toast('Your squad is open in another tab.');
        break;
      case 'qError':
        this.pending = false;
        this.squadSaving = false;
        if (this.squadDialog.open) this.paintSquadChoices();
        this.app.refreshCombat();
        toast(msg.text);
        break;
    }
  }

  accept(msg) {
    const couldEditSquad = this.canEditSquad;
    for (const [id, data] of msg.metadata) this.entities.set(id, data);
    const index = new Map(msg.ids.map((id, i) => [id, i]));
    const previous = new Map((this.ids || []).map((id, i) => [id, i]));
    const respawn = msg.spawn !== this.spawn;
    const crossing = msg.crossing !== this.crossing;
    const oldFighters = this.view?.fighters;
    const oldAnim = this.arena.anim;
    const from = new Map(oldFighters?.map((f, i) => [this.ids[i], { x: f.x, y: f.y, aim: f.aim }]) || []);
    if (this.view && !respawn && !crossing) this.view.fighters = msg.ids.map((id) => oldFighters[previous.get(id)]);
    else this.view = null;
    const vessels = msg.ids.map((id, i) => this.entities.get(id) || (msg.snap.f[i][22] ? null : { name: 'Vessel', look: {}, loadout: {} }));
    this.arena.anim = respawn || crossing ? [] : msg.ids.map((id) => oldAnim[previous.get(id)]);
    this.remapEffects(msg.snap, index);
    this.view = dungeonView(msg.snap, vessels, LAYOUT, this.view);
    // Vessels of a squad at odds with yours are drawn as the other side.
    const foes = new Set(msg.foes);
    this.targets = this.view.fighters.map((f, i) => {
      f.side = i;
      if (!f.mon) f.team = foes.has(msg.ids[i]) ? 2 : 0;
      else if (vessels[i]?.name) f.name = vessels[i].name;
      const target = { x: f.x, y: f.y, aim: f.aim };
      const old = from.get(msg.ids[i]);
      if (!respawn && !crossing && old && Math.hypot(f.x - old.x, f.y - old.y) < 185) Object.assign(f, old);
      return target;
    });
    this.ids = msg.ids;
    this.arena.setWorld(this.view);
    this.arena.guides = msg.guides;
    this.authority = { x: msg.center[0], y: msg.center[1], at: performance.now() };
    if (respawn || crossing || !this.guide || Math.hypot(this.authority.x - this.guide.x, this.authority.y - this.guide.y) > 500) {
      this.guide = { x: this.authority.x, y: this.authority.y };
      this.arena.guide = this.guide;
      this.arena.reset(false);
      this.arena.updateCamera(1, true);
    }
    this.spawn = msg.spawn;
    this.crossing = msg.crossing;
    this.respawn = msg.respawn;
    this.hostile = !!msg.hostile;
    this.raid = msg.raid || null;
    this.camp = msg.camp;
    this.squadFighters = new Map(this.deployed.map(({ botId }, rank) => [botId, this.view.fighters[index.get(msg.mine[rank])]]));
    if (this.squadDialog.open) {
      this.paintCardState();
      if (couldEditSquad !== this.canEditSquad) this.paintSquadChoices();
    }
    Object.assign(this.arena.quest, { id: msg.id, stones: new Set(msg.goals.stones), attune: msg.goals.attune || null, raid: this.raid, hostile: this.hostile });
    this.arena.setExpeditions(msg.expeditions);
    this.paintExpeditions(msg.expeditions);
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

  paintExpeditions(expeditions) {
    this.interaction = expeditions?.action ?? null;
    $('#qt-interact').hidden = !this.interaction;
    if (this.interaction) setText('#qt-interact-label', this.interaction.label);
    const escort = expeditions?.escort;
    $('#qt-escort').hidden = !escort;
    if (!escort) return;
    const route = BARGE.routes[escort.route];
    setText('#qt-escort-status', route
      ? escort.away ? 'Return to the lantern barge' : `${route.name} · ${escort.progress}% to the landing`
      : 'Choose a route at the lanterns');
    $('#qt-escort-routes').hidden = !!route;
    $('#qt-escort-hull').value = escort.hp;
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
    const { goals, raid, expeditions } = msg, here = this.guide;
    setText('#qt-stance-label', this.hostile ? (msg.feud ? `Blades raised · ${msg.feud}s` : 'Blades raised') : 'Blades sheathed');
    $('#qt-stance').setAttribute('aria-pressed', String(this.hostile));
    const rows = [];
    if (expeditions?.escort?.route === -1) {
      for (const [i, route] of BARGE.routes.entries()) rows.push(['expedition', route.name, `${i ? 'Safer' : 'Faster'} · ${bearing(here, route.choice)}`]);
    } else if (!expeditions?.escort && !expeditions?.passages?.includes('barge') && Math.hypot(here.x - BARGE.dock.x, here.y - BARGE.dock.y) < 5400) {
      rows.push(['expedition', BARGE.name, bearing(here, BARGE.dock)]);
    }
    const clearing = QUEST_CLEARINGS.find(({ id }) => id === expeditions?.clearing);
    if (clearing) rows.push(['danger', clearing.name, `Danger · ${bearing(here, clearing)}`]);
    if (expeditions?.web && !expeditions.web.cleared) {
      if (expeditions.web.freed === null) rows.push(['expedition', 'Trapped scouts', bearing(here, WEBBED_HALL.scouts)]);
      if (!expeditions.web.cut) rows.push(['expedition', 'Web winch', bearing(here, WEBBED_HALL.winch)]);
    }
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
    this.leave();
    if (!this.instance) return;
    this.leaving = true;
    $('#qt-leave').disabled = true;
    this.checkpoint();
    this.send({ t: 'qLeave' });
  }

  reset(clear = true) {
    if (this.squadDialog.open) this.squadDialog.close();
    this.clearCardTarget();
    this.alive = false;
    this.pending = false;
    this.squadSaving = false;
    this.deployed = [];
    this.cardBot = null;
    this.squadFighters = null;
    this.instance = null;
    this.leaving = false;
    $('#qt-leave').disabled = false;
    if (clear) this.remoteInstance = null;
    this.guide = null;
    this.arena.guide = null;
    this.arena.guides = [];
    this.arena.setExpeditions();
    this.paintExpeditions();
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
    if (clear) this.checkpoint(true);
    this.paintLobby();
    if (this.active) this.preview();
    this.app.refreshCombat();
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
      if (this.mapDialog.open) positionMarker($('#qt-you-are-here'), this.guide.x, this.guide.y, this.livePins.bounds);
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
