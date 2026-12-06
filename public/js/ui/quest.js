import { CLOAKS, KIND_NAMES, SPELLS, WEAPONS, cardTarget, cleanText } from '../sim/constants.js';
import { ALL } from '../sim/bestiary.js';
import { dungeonView } from '../sim/dungeon.js';
import { QUEST_BY_ID, QUEST_GEAR, QUEST_ITEMS, QUEST_LOOK, QUEST_MISSIONS, QUEST_PARTY_LIMIT, QUEST_START, partyMissions, questEquip, questLevel, questVisible } from '../sim/quest-data.js';
import { QuestRun, applyQuestAward } from '../sim/quest.js';
import { captureBattle, restoreBattle } from '../sim/battle-checkpoint.js';
import { loadActivity, newActivityId, saveActivity } from '../activity-checkpoint.js';
import { drawSpellIcon, drawVessel, drawWeaponIcon, idlePose, portrait, CANDLE, WISP, BLOOD } from '../render/art.js';
import { QuestArena, drawQuestChart } from '../render/quest.js';
import { vesselForFight } from '../store.js';
import { HORN_NAMES } from './names.js';
import { $, $$, drawSealTicks, el, partyInviteControls, partySlot, renderCommandCards, tarotButton, toast } from './widgets.js';

const SECTIONS = { weapon: 'Weapons', spell: 'Spells', cloak: 'Cloaks', looks: 'Looks', wool: 'Fur', cloakDye: 'Dyes' };
const LOOK_SECTIONS = { kind: 'Animal', horns: 'Horns' };
const COLOURS = {
  '#efe4d0': 'Ivory', '#7a8a5c': 'Alder', '#9a8c86': 'Chalk', '#5b6f8c': 'Sea mist', '#2a2430': 'Blackthorn',
  '#a8243a': 'Crimson', '#1f6b6b': 'Sea glass', '#3d5c8c': 'Deep water', '#2f2934': 'Pitch', '#6a3d7c': 'Storm', '#c08a2b': 'Beacon',
};
const ICONS = {
  landing: 'M3 17h18M7 17V6h10v11M10 6V3h4v3m-4 6h4m-11 8 3 1 3-1 3 1 3-1 3 1 3-1',
  grove: 'M12 3 5 12h4l-5 6h16l-5-6h4zM12 18v4',
  marsh: 'M3 17q3-4 6 0t6 0 6 0M3 21q3-4 6 0t6 0 6 0M8 14V5m4 8V3m4 11V7',
  wreck: 'M12 3v16m-4-9h8M4 14c0 5 4 7 8 7s8-2 8-7m-16 0 3 2m13-2-3 2',
  quarry: 'm2 19 7-14 5 8 3-5 5 11zM7 9l2 2 2-2',
  headland: 'M7 15c0-7 2-9 5-9s5 2 5 9l2 2H5zm3 5h4M12 6V3',
  hold: 'M7 21h10l-2-13H9zm0-13h10V4H7zM2 4h3m14 0h3M10 14h4',
  locked: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6zM12 14v3',
};
const displayName = (id) => {
  const item = QUEST_ITEMS[id];
  if (!item) return undefined;
  if (item.type === 'horns') return HORN_NAMES[item.value];
  return QUEST_GEAR[item.type]?.[item.value]?.name ?? KIND_NAMES[item.value] ?? COLOURS[item.value] ?? item.value;
};
const nodeIcon = (id) => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[id]);
  svg.append(path);
  return svg;
};

function gearArt(ctx, size, item, vessel) {
  const { type, value } = item;
  if (type === 'weapon') return drawWeaponIcon(ctx, value, size);
  if (type === 'spell') return drawSpellIcon(ctx, value, size);
  const look = QUEST_LOOK[type] ? { ...vessel.look, [QUEST_LOOK[type]]: value } : vessel.look;
  const loadout = type === 'cloak' ? { ...vessel.loadout, cloak: value } : vessel.loadout;
  const p = idlePose(look, loadout, 0.5, 1);
  p.showWeapon = false;
  p.blink = false;
  ctx.translate(0, size * 0.52);
  ctx.scale(size / 74, size / 74);
  drawVessel(ctx, p, 1.7);
}

export class QuestScreen {
  constructor(app) {
    this.app = app;
    this.arena = new QuestArena($('#qt-canvas'), { mine: 0 });
    this.fps = 40;
    this.selected = QUEST_START;
    this.inspect = QUEST_START;
    this.category = 'weapon';
    this.lookCategory = 'kind';
    this.party = null;
    this.mode = null;
    this.run = null;
    this.online = null;
    this.restored = false;
    this.side = 0;
    this.preview = null;
    this.events = [];
    this.health = [];
    this.guestKey = this.sessionKey();
    this.hosts = { lobby: $('#qt-lobby'), map: $('#qt-missions'), run: $('#qt-run'), pack: $('#qt-pack'),
      loot: $('#qt-loot'), commands: $('#qt-commands'), result: $('#qt-result') };
    this.nameInput = $('#qt-vessel-name');
    this.nameInput.addEventListener('blur', () => this.renameVessel());
    this.nameInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) this.nameInput.blur();
    });
    drawSealTicks($('#qt-seal-ticks'));
    $('#qt-go').addEventListener('click', () => this.depart());
    $('#qt-open-pack').addEventListener('click', () => this.openPack());
    $('#qt-main-route').addEventListener('click', () => this.route(false));
    $('#qt-branch-route').addEventListener('click', () => this.route(true));
    $('#qt-canvas').addEventListener('click', (event) => {
      if (this.target === undefined) return;
      const r = this.arena.canvas.getBoundingClientRect();
      const { x, y } = this.arena.unproject(event.clientX - r.left, event.clientY - r.top);
      this.sendCard(this.target, x, y);
    });
    window.addEventListener('keydown', (event) => this.keydown(event));
    window.addEventListener('pagehide', () => this.checkpoint());
    window.addEventListener('visibilitychange', () => { if (document.hidden) this.checkpoint(); });
  }

  get quest() { return this.app.state.quest; }
  get vessel() { return this.quest.slot.vessel; }
  get selectedMission() { return this.party?.mission ?? this.selected; }
  get backgroundBattle() { return this.mode === 'local' && !!this.run && !this.result; }
  get active() { return this.app.active === 'quest'; }

  sessionKey() {
    const key = 'skirry.quest.guest';
    try {
      const saved = localStorage.getItem(key);
      if (saved) return saved;
      const fresh = newActivityId();
      localStorage.setItem(key, fresh);
      return fresh;
    } catch { return newActivityId(); }
  }

  enter() {
    if (!this.restored) {
      this.restored = true;
      const saved = loadActivity(this.app.accountId, 'quest');
      try {
        if (saved?.mode === 'local') {
          this.beginLocal(saved.mission, saved);
        } else if (saved?.mode === 'online') this.online = { id: saved.id };
      } catch {
        this.mode = null;
        this.run = null;
        this.online = null;
        saveActivity(this.app.accountId, 'quest', null);
      }
    }
    this.connect();
    this.resize();
    if (!this.mode) this.renderLobby();
    else this.showRun();
  }

  leave() {
    if (this.hosts.pack.open) this.hosts.pack.close();
    if (this.departing) {
      this.request = null;
      this.send({ t: 'qCancel' });
      this.departing = false;
    }
    this.checkpoint();
  }

  resize() { this.arena.resize(); }

  checkpoint() {
    if (this.mode === 'local' && this.run) {
      saveActivity(this.app.accountId, 'quest', { id: this.activity, mode: 'local', mission: this.mission, battle: captureBattle(this.run) });
    } else if (this.online?.id) saveActivity(this.app.accountId, 'quest', { id: this.online.id, mode: 'online' });
  }

  connect() {
    if (this.ws?.readyState <= 1 || (!this.active && this.mode !== 'online')) return;
    clearTimeout(this.retry);
    try { this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); }
    catch { return; }
    this.ws.onopen = () => this.hello(true);
    this.ws.onmessage = (event) => this.onNet(JSON.parse(event.data));
    this.ws.onclose = () => {
      this.ws = null;
      this.connected = false;
      this.party = null;
      if (this.departing && this.mode !== 'online') {
        const mission = this.selectedMission;
        this.departing = false;
        this.request = null;
        this.beginLocal(mission);
      } else if (this.mode === 'online' && this.active && !this.result) toast('Reconnecting to the expedition…');
      else if (this.active && !this.mode) this.renderLobby();
      if (this.active || this.mode === 'online') this.retry = setTimeout(() => this.connect(), 1600);
    };
  }

  send(message) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(message));
  }

  hello(resume = false) {
    this.send({ t: 'qHello', key: this.guestKey, vessel: vesselForFight(this.quest.slot), progress: this.quest.progress,
      activity: this.online?.id, resume: resume && this.mode !== 'local', lessons: this.quest.slot.mind.combat });
  }

  withServer(message, fallback = null) {
    if (this.connected) { this.send(message); return; }
    this.request = message;
    this.connect();
    clearTimeout(this.requestTimer);
    this.requestTimer = setTimeout(() => {
      if (!this.request) return;
      this.request = null;
      if (fallback) fallback();
      else toast('Quest could not reach the party server.');
    }, 1350);
  }

  depart() {
    if (this.mode) return;
    if (this.departing) {
      this.request = null;
      this.send({ t: 'qCancel' });
      this.departing = false;
      this.renderLobby();
      return;
    }
    if (this.party) {
      this.send({ t: 'qReady', ready: !this.party.ready, revision: this.party.revision });
      return;
    }
    const mission = this.selected;
    if (!partyMissions([this.quest.progress]).includes(mission)) return;
    this.departing = true;
    this.renderLobby();
    this.withServer({ t: 'qQueue', mission }, () => {
      if (this.departing && !this.mode) this.beginLocal(mission);
    });
  }

  renderLobby() {
    if (this.mode) return;
    this.hosts.run.hidden = true;
    this.hosts.lobby.hidden = false;
    const p = this.party;
    const progress = this.quest.progress;
    const mission = QUEST_BY_ID[this.selectedMission];
    const go = $('#qt-go');
    $('#qt-seal').dataset.state = this.departing ? 'searching' : 'idle';
    $('#qt-go-big').textContent = this.departing ? 'Cancel' : p ? 'Ready' : 'Depart';
    $('#qt-go-small').textContent = p ? `${p.members.filter((m) => m.ready).length}/${p.members.length} ready` : mission.name;
    go.setAttribute('aria-pressed', String(!!p?.ready));
    $('#qt-line').textContent = this.departing ? 'Preparing to depart…' : p
      ? p.ready ? 'Waiting for the rest of the party.' : 'The expedition starts when everyone is ready.'
      : 'Depart for the far coast. Other vessels may sail with you.';
    $('#qt-code').textContent = p?.code ? `Code ${p.code}` : '';
    const members = p?.members || [{ ...this.vessel, you: true }];
    $('#qt-seats').replaceChildren(...Array.from({ length: QUEST_PARTY_LIMIT }, (_, i) => {
      const m = members[i];
      return partySlot(m, m ? p ? m.ready ? 'Ready' : 'Not ready' : 'You' : '');
    }));
    const actions = $('#qt-party-actions');
    const inviteCode = p?.code ?? null;
    if (inviteCode !== this.inviteCode) {
      this.inviteCode = inviteCode;
      actions.replaceChildren(...partyInviteControls({
        code: inviteCode,
        onCreate: () => this.withServer({ t: 'qCreate', mission: this.selected }),
        onJoin: (code) => this.withServer({ t: 'qJoin', code }),
        onLeave: () => this.send({ t: 'qLeave' }),
      }));
    }
    actions.inert = this.departing;
    if (document.activeElement !== this.nameInput) this.nameInput.value = this.vessel.name;
    this.nameInput.disabled = this.departing;
    $('#qt-level').textContent = `Quest level ${questLevel(progress.xp)}`;
    const xp = progress.xp % 100;
    $('#qt-xp').setAttribute('aria-valuenow', xp);
    $('#qt-xp i').style.width = `${xp}%`;
    $('#qt-lessons').textContent = this.quest.slot.mind.combat ? `${this.quest.slot.mind.combat} encounters studied` : 'A fresh mind';
    this.paintPortrait();
    this.renderMap();
    this.inventory($('#qt-loadout'));
    if (!this.preview) this.previewLanding();
  }

  renameVessel() {
    const name = cleanText(this.nameInput.value, this.nameInput.maxLength, this.vessel.name);
    this.nameInput.value = name;
    if (name === this.vessel.name) return;
    this.vessel.name = name;
    const seatName = $('#qt-seats .you b');
    if (seatName) seatName.textContent = name;
    this.app.save();
    this.hello();
  }

  paintPortrait() {
    $('#qt-portrait').replaceChildren(portrait(this.vessel.look, this.vessel.loadout, 174, 140, { scale: 1.52, feet: 15 }));
  }

  previewLanding() {
    this.preview = new QuestRun({
      mission: QUEST_START, seed: 48489, profiles: [this.quest.progress],
      vessels: [{ ...this.vessel, params: this.quest.slot.mind.params, cards: [], rules: this.quest.slot.rules }],
    });
    this.preview.world.quest = this.preview.snapshot().q;
    this.preview.world.phase = 'walk';
    this.arena.opts.mine = 0;
    this.arena.setWorld(this.preview.world);
    this.arena.setRoom('bog', this.preview.layout(), 48489);
  }

  renderMap() {
    const p = this.quest.progress;
    const missions = QUEST_MISSIONS.filter((m) => questVisible(m, p));
    const unlocked = this.party?.unlocked ?? partyMissions([p]);
    const present = this.inspect === this.selectedMission || missions.some((m) => m.id === this.inspect);
    const focus = present ? this.inspect : this.selectedMission;
    drawQuestChart($('#qt-chart'), missions, unlocked, p.completed);
    this.hosts.map.replaceChildren(...missions.map((m) => {
      const can = unlocked.includes(m.id);
      const cleared = p.completed.includes(m.id);
      return el('button', {
        type: 'button', class: `quest-node${can ? '' : ' locked'}${cleared ? ' cleared' : ''}${m.secret ? ' secret' : ''}`,
        title: `${m.name}${cleared ? ', cleared' : can ? '' : ', locked'}`,
        'aria-pressed': String(m.id === focus), style: `left:${m.at[0]}%;top:${m.at[1]}%`,
        onclick: () => this.inspectMission(m.id, can),
      }, nodeIcon(can ? m.id : 'locked'), el('small', { text: m.name }));
    }));
    const m = QUEST_BY_ID[focus];
    $('#qt-mission-title').textContent = m.name;
    $('#qt-mission-line').textContent = m.line;
    const missing = m.needs.filter((id) => !p.completed.includes(id)).map((id) => QUEST_BY_ID[id].name);
    $('#qt-mission-state').textContent = unlocked.includes(m.id)
      ? m.id === this.selectedMission ? p.completed.includes(m.id) ? 'Selected · Previously cleared' : 'Selected for departure'
        : this.party && !this.party.leader ? 'The party leader chooses the mission.' : 'Available'
      : missing.length ? `Clear ${missing.join(' and ')} to open this route.` : 'Everyone in the party needs to unlock this route.';
  }

  inspectMission(id, can) {
    this.inspect = id;
    if (can && !this.departing) {
      if (!this.party) this.selected = id;
      else if (this.party.leader) this.send({ t: 'qSelect', mission: id });
    }
    $('#qt-go-small').textContent = this.party
      ? `${this.party.members.filter((m) => m.ready).length}/${this.party.members.length} ready`
      : QUEST_BY_ID[this.selected].name;
    this.renderMap();
  }

  inventory(host) {
    const live = host.id === 'qt-pack-items';
    const f = live ? this.arena.world?.fighters[this.side] : null;
    const base = f || this.vessel;
    const progress = this.quest.progress;
    const owned = live ? [...new Set([...progress.items, ...(this.runItems || [])])] : progress.items;
    const canEquip = !live || this.snap?.q.ready;
    const looks = this.category === 'looks';
    const pickedType = looks ? this.lookCategory : this.category;
    const selectors = (labels, selected, ariaLabel, choose) =>
      el('div', { class: 'seg', role: 'group', 'aria-label': ariaLabel },
        ...Object.entries(labels).map(([id, name]) => el('button', {
          type: 'button', class: selected === id ? 'on' : '', 'aria-pressed': String(selected === id),
          text: name, onclick: () => { choose(id); this.inventory(host); },
        })));
    const groups = selectors(SECTIONS, this.category, 'Inventory category', (id) => { this.category = id; });
    const lookGroups = looks
      ? [selectors(LOOK_SECTIONS, this.lookCategory, 'Appearance category', (id) => { this.lookCategory = id; })]
      : [];
    const cards = owned.map((id) => QUEST_ITEMS[id]).filter((item) => item?.type === pickedType).map((item) => {
      const { id, type, value } = item;
      const selected = QUEST_GEAR[type] ? base.loadout[type] === value : base.look[QUEST_LOOK[type]] === value;
      const card = tarotButton({
        w: 62, h: 85, label: displayName(id), selected,
        accent: type === 'spell' ? WISP : type === 'cloak' ? BLOOD : CANDLE,
        title: QUEST_GEAR[type]?.[value]?.blurb ?? displayName(id),
        art: (ctx, size) => gearArt(ctx, size, item, base),
        onClick: () => this.equip(id, live),
      });
      card.disabled = !canEquip;
      return card;
    });
    const label = looks ? LOOK_SECTIONS[pickedType] : SECTIONS[pickedType];
    host.replaceChildren(groups, ...lookGroups, el('div', { class: 'quest-tarot-grid', role: 'radiogroup', 'aria-label': label }, ...cards));
    if (live) $('#qt-equip-status').textContent = canEquip ? 'Choose a card to equip it.' : 'Equipment can be changed between encounters.';
  }

  equip(id, live) {
    if (live) {
      if (this.mode === 'local') {
        if (this.run.equip(0, id)) this.acceptLocalSnapshot();
      } else this.sendRun({ t: 'qEquip', item: id });
      return;
    }
    if (this.departing || !questEquip(this.vessel, this.quest.progress, id)) return;
    this.app.save();
    if (this.preview) {
      const f = this.preview.world.fighters[0];
      f.look = this.vessel.look; f.loadout = this.vessel.loadout;
      f.weapon = WEAPONS[f.loadout.weapon]; f.spell = SPELLS[f.loadout.spell]; f.cloak = CLOAKS[f.loadout.cloak];
    }
    this.paintPortrait();
    this.inventory($('#qt-loadout'));
    this.hello();
  }

  openPack() {
    if (!this.mode || this.result || this.hosts.pack.open) return;
    this.inventory($('#qt-pack-items'));
    this.hosts.pack.showModal();
  }

  beginLocal(mission, saved = null) {
    const { slot, progress } = this.quest;
    this.mode = 'local';
    this.activity = saved?.id ?? newActivityId();
    this.mission = mission;
    this.side = 0;
    this.leader = true;
    this.group = 'seamless';
    this.run = saved ? restoreBattle('quest', saved.battle) : new QuestRun({
      mission, seed: Math.floor(Math.random() * 2 ** 31), profiles: [progress],
      vessels: [{ ...vesselForFight(slot), params: slot.mind.params, lessons: slot.mind.combat }],
    });
    this.vessels = this.run.vessels;
    this.runItems = this.run.earned[0].slice();
    this.departing = false;
    this.battleTime = performance.now();
    this.mount(this.run.snapshot(true), this.run.seed);
    if (this.run.result) this.finish(this.activity, this.run.award(0));
    this.checkpoint();
  }

  acceptLocalSnapshot() {
    this.runItems = this.run.earned[0].slice();
    this.snap = this.run.snapshot();
    this.arena.world.quest = this.snap.q;
    this.arena.world.phase = this.snap.ph;
    this.renderHud();
  }

  mount(snap, seed) {
    this.preview = null;
    this.target = undefined;
    this.hosts.run.classList.remove('targeting');
    $('#qt-hint').textContent = '';
    this.events = [];
    this.snap = snap;
    this.layout = snap.L;
    this.view = null;
    this.hudKey = null;
    this.lootKey = null;
    this.inventoryKey = null;
    this.arena.opts.mine = this.side;
    if (this.mode === 'local') {
      this.arena.setWorld(this.run.world);
      this.arena.world.quest = snap.q;
      this.arena.world.phase = snap.ph;
    } else this.networkWorld(snap);
    this.arena.setRoom(QUEST_BY_ID[this.mission].biome, this.layout, seed);
    renderCommandCards(this.hosts.commands, this.vessels[this.side].cards, (card) => this.callCard(card));
    this.buildHealth();
    this.showRun();
    this.renderHud();
  }

  networkWorld(snap) {
    this.view = dungeonView(snap, this.vessels, this.layout, this.view);
    this.view.quest = snap.q;
    snap.q.loadouts.forEach(([look, loadout, maxHp], i) => {
      const f = this.view.fighters[i];
      f.look = look; f.loadout = loadout; f.maxHp = maxHp; f.weapon = WEAPONS[loadout.weapon];
      f.spell = SPELLS[loadout.spell]; f.cloak = CLOAKS[loadout.cloak];
    });
    this.arena.setWorld(this.view);
  }

  showRun() {
    this.hosts.run.hidden = false;
    this.hosts.lobby.hidden = true;
    this.hosts.result.hidden = !this.result;
  }

  buildHealth() {
    this.health = [];
    $('#qt-health').replaceChildren(...this.vessels.flatMap((v, i) => {
      if (this.group !== 'invite' && i !== this.side) return [];
      const fill = el('i');
      const meter = el('div', { class: 'dv-hp', role: 'progressbar', 'aria-label': `${v.name} health`, 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill);
      const unit = el('div', { class: `dv-unit${i === this.side ? ' self' : ''}` },
        el('span', { class: 'hud-portrait' }, portrait(v.look, v.loadout, 44, 44, { scale: 0.66, feet: -5, weapon: false })),
        el('b', { class: 'hud-name', text: v.name }), meter);
      this.health.push({ side: i, meter, fill, unit });
      return [unit];
    }));
  }

  renderHud() {
    const { q, ph } = this.snap;
    const world = this.arena.world;
    const player = world.fighters[this.side];
    if (this.result) return;
    const headline = ph === 'fork' ? 'Choose a route' : ph === 'camp' ? 'Encounter cleared' : q.objective;
    const summary = ph === 'fight' ? `${world.fighters.filter((f) => f.mon && f.st !== 'dead').length} enemies remaining`
      : ph === 'camp' ? 'Catch your breath and gather drops' : QUEST_BY_ID[this.mission].name;
    const key = `${headline}|${summary}|${ph}|${this.leader}`;
    if (key !== this.hudKey) {
      this.hudKey = key;
      $('#qt-objective').textContent = headline;
      $('#qt-encounter').textContent = summary;
      $('#qt-fork').hidden = ph !== 'fork';
      $('#qt-fork-line').textContent = this.leader ? '' : 'Waiting for the party leader.';
      $('#qt-main-route').disabled = !this.leader;
      $('#qt-branch-route').disabled = !this.leader;
    }
    const boss = q.boss && world.fighters.find((f) => f.mon?.type === q.boss && f.st !== 'dead');
    const bar = $('#qt-boss');
    bar.hidden = !boss;
    if (boss) {
      $('b', bar).textContent = ALL[q.boss].name;
      $('small', bar).textContent = ALL[q.boss].title;
      $('.bar > i', bar).style.width = `${boss.hp / boss.maxHp * 100}%`;
    }
    for (const { side, fill, meter, unit } of this.health) {
      const f = world.fighters[side];
      const pct = Math.round(100 * Math.max(0, f.hp) / f.maxHp);
      if (meter.getAttribute('aria-valuenow') === String(pct)) continue;
      fill.style.width = `${pct}%`;
      meter.setAttribute('aria-valuenow', pct);
      unit.classList.toggle('low', pct < 25);
      unit.classList.toggle('down', pct <= 0);
    }
    for (const cmd of $$('.cmd', this.hosts.commands)) {
      const called = String(player.cmd) === cmd.dataset.card;
      if (cmd.getAttribute('aria-pressed') !== String(called)) cmd.setAttribute('aria-pressed', called);
    }
    const drops = q.drops.filter((d) => d.side === this.side);
    const lootKey = `${q.ready}|${drops.map((d) => d.id).join(',')}`;
    if (lootKey !== this.lootKey) {
      this.lootKey = lootKey;
      this.hosts.loot.replaceChildren(...drops.map((d) => el('button', {
        class: 'btn btn-quiet', type: 'button', text: `Collect ${displayName(d.item)}`, disabled: !q.ready,
        onclick: () => this.mode === 'local' ? this.run.collect(0, d.id) : this.sendRun({ t: 'qCollect', drop: d.id }),
      })));
    }
    const inventoryKey = JSON.stringify([player.look, player.loadout, q.ready, this.runItems]);
    if (inventoryKey !== this.inventoryKey) {
      this.inventoryKey = inventoryKey;
      if (this.hosts.pack.open) this.inventory($('#qt-pack-items'));
    }
  }

  keydown(event) {
    if (!this.active || !this.mode || this.result || event.repeat || /INPUT|SELECT|TEXTAREA/.test(event.target?.tagName)) return;
    if (event.key.toLowerCase() === 'i') {
      event.preventDefault();
      if (this.hosts.pack.open) this.hosts.pack.close();
      else this.openPack();
    } else if (!this.hosts.pack.open && /^[0-4]$/.test(event.key)) this.callCard(Number(event.key) - 1);
  }

  callCard(card) {
    if (this.result) return;
    if (card >= 0 && cardTarget(this.vessels[this.side].cards[card]) === 'spot') {
      this.target = card;
      this.hosts.run.classList.add('targeting');
      $('#qt-hint').textContent = 'Choose a spot for the marker.';
      return;
    }
    this.sendCard(card);
  }

  sendCard(card, x, y) {
    this.target = undefined;
    this.hosts.run.classList.remove('targeting');
    $('#qt-hint').textContent = '';
    if (this.mode === 'local') this.run.command(0, card, x, y);
    else this.sendRun({ t: 'qCard', card, x, y });
  }

  route(branch) {
    if (!this.leader) return;
    if (this.mode === 'local') {
      this.run.chooseRoute(branch);
      this.acceptLocalSnapshot();
    } else this.sendRun({ t: 'qRoute', branch });
  }

  sendRun(message) { this.send({ ...message, id: this.activity }); }

  onNet(message) {
    switch (message.t) {
      case 'qWelcome':
        this.connected = true;
        if (this.request) { this.send(this.request); this.request = null; }
        break;
      case 'qParty':
        this.connected = true;
        this.party = message.code ? message : null;
        if (!this.mode && this.active) this.renderLobby();
        break;
      case 'qDeparting':
        this.departing = message.active;
        if (!this.mode && this.active) this.renderLobby();
        break;
      case 'qMissing':
        this.online = null;
        if (this.mode === 'online') this.returnToPier();
        saveActivity(this.app.accountId, 'quest', null);
        if (this.active) toast('That expedition has ended.');
        break;
      case 'qStart':
        if (this.mode === 'local') return;
        this.connected = true;
        if (message.completed && !this.online?.id && this.quest.progress.receipts.includes(message.id)) {
          this.send({ t: 'qAck', id: message.id });
          this.hello();
          break;
        }
        this.departing = false;
        this.mode = 'online';
        this.activity = message.id;
        this.online = { id: message.id };
        this.side = message.side;
        this.mission = message.mission;
        this.leader = message.leader;
        this.group = message.group;
        this.vessels = message.vessels;
        this.runItems = message.snap.q.earned?.[this.side] || [];
        this.mount(message.snap, message.seed);
        this.checkpoint();
        break;
      case 'qLeader':
        this.leader = message.leader;
        break;
      case 'qSnap':
        if (this.mode !== 'online' || message.id !== this.activity || this.result) return;
        this.snap = message.snap;
        this.runItems = this.snap.q.earned?.[this.side] || this.runItems;
        this.networkWorld(this.snap);
        this.processEvents(message.events, this.active);
        break;
      case 'qEnd':
        if (this.mode === 'online' && message.id === this.activity) this.finish(message.id, message.award);
        break;
      case 'qError':
        if (this.departing) { this.departing = false; this.renderLobby(); }
        toast(message.text);
        break;
    }
  }

  processEvents(events, present) {
    if (!events.length) return;
    this.arena.onEvents(events, { sound: present });
    if (!present) return;
    for (const event of events) if (event.type === 'questLoot' && event.side === this.side) {
      toast(`Picked up ${displayName(event.item)}`);
    }
  }

  stepBattle(dt, present) {
    if (!this.backgroundBattle) return;
    this.events.length = 0;
    this.run.update(dt, this.events);
    this.processEvents(this.events, present);
    if (this.run.result) {
      this.acceptLocalSnapshot();
      this.finish(this.activity, this.run.award(0));
    }
  }

  frame(dt) {
    if (this.mode === 'local' && !this.result) this.acceptLocalSnapshot();
    else if (this.mode === 'online' && this.snap && !this.result) this.renderHud();
    this.arena.frame(dt);
    if (this.mode === 'local' && !this.result && performance.now() - (this.lastCheckpoint || 0) > 5000) {
      this.lastCheckpoint = performance.now();
      this.checkpoint();
    }
  }

  finish(id, award) {
    if (this.result) return;
    const { gained, xp } = this.app.settleBattle(`quest:${id}`, () => {
      const gained = applyQuestAward(this.quest, id, award);
      const xp = gained && award.won ? this.app.gainXp(award.xp, 'quest') : 0;
      return { gained, xp };
    });
    this.result = award;
    this.checkpoint();
    if (this.hosts.pack.open) this.hosts.pack.close();
    this.hosts.result.hidden = false;
    this.hosts.result.replaceChildren(el('div', { class: 'result-box frame quest-result' },
      el('h2', { class: award.won ? 'win' : 'lose', text: award.won ? 'Mission cleared' : 'Expedition ended' }),
      el('p', { class: 'why', text: QUEST_BY_ID[award.mission].name }),
      el('p', { class: 'delta up' }, el('b', { text: `+${award.xp} Quest XP` })),
      xp > 0 ? el('p', { class: 'delta up' }, el('b', { text: `+${xp} Account XP` })) : null,
      gained?.level > gained?.before ? el('p', { text: `Quest level ${gained.level}` }) : null,
      award.found ? el('p', { text: `Charted ${QUEST_BY_ID[award.found].name}` }) : null,
      award.items.length ? el('p', { text: award.items.map(displayName).join(' · ') }) : null,
      el('button', { type: 'button', class: 'btn btn-primary', text: 'Return to the pier', onclick: () => this.returnToPier() }),
    ));
  }

  returnToPier() {
    if (this.mode === 'online') this.sendRun({ t: 'qAck' });
    this.mode = null;
    this.run = null;
    this.online = null;
    this.activity = null;
    this.result = null;
    this.snap = null;
    this.preview = null;
    this.hosts.run.classList.remove('targeting');
    this.hosts.result.replaceChildren();
    saveActivity(this.app.accountId, 'quest', null);
    this.hello();
    this.renderLobby();
  }
}
