// Delve: gather a party of up to six vessels on the summoning circle, pick a
// dungeon, and descend through its rooms to the boss. As everywhere in Relay,
// the vessels' minds do the fighting; you call strategy cards for your own.
//
// House rivals never fill the circle's seats, but each player may bring up to
// two of their own trained bots (other vessel slots), which call their own cards.
// Unmatched solo runs stay in the page. Invite circles and online matches
// run on the server, which streams the rooms.

import { delveEnded, delveStarted, played } from '../counts.js';
import { MAX_HP, USUAL_CARD, XP_MULT, cardTarget } from '../sim/constants.js';
import { createWorld } from '../sim/sim.js';
import { DOOR_X, Dungeon, dungeonView, dungeonCardPick, MAX_PARTY, planRun, delveRewards, resize, runXp, DELVE } from '../sim/dungeon.js';
import { captureBattle, restoreBattle } from '../sim/battle-checkpoint.js';
import { DOORS, doorXp, roomRules } from '../sim/delve-doors.js';
import { MODIFIERS_BY_ID } from '../sim/delve-modifiers.js';
import { PILOT_IDLE, initDungeonWorld, spawnMonster } from '../sim/monsters.js';
import { DUNGEONS, STRANGE_DUNGEONS, DUNGEON_BY_ID, ALL } from '../sim/bestiary.js';
import { beatDungeon, deepestOpen, dungeonBefore, dungeonFinished, dungeonOpen, earnHat, strangeSideOf } from '../sim/delve-unlocks.js';
import { DungeonArena } from '../render/dungeon.js';
import { drawDelveGlyph } from '../render/delve-glyphs.js';
import { drawCreature, idleCreaturePose } from '../render/creatures.js';
import { portrait, tarotCanvas, CANDLE, BONE } from '../render/art.js';
import { BossControls } from './boss-controls.js';
import { usesTouch } from './touch-stick.js';
import { until } from './today.js';
import { $, el, drawSealTicks, lobbyCard, modeAccent, partyInviteControls, partySlot, renderCommandCards, toast, fmt } from './widgets.js';
import { CombatRoster, captureCombatContext, combatContext, restoreCombatContext, vesselForFight } from '../store.js';
import { play } from '../audio.js';
import { battleTimestamp, newActivityId, restoreBattleTime } from '../activity-checkpoint.js';

const ID_KEY = 'relay.id.v1';
const loadId = () => { try { return JSON.parse(localStorage.getItem(ID_KEY) || 'null') || {}; } catch { return {}; } };
const needsSpot = (c) => cardTarget(c) === 'spot';
const mmss = (s) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const MAX_DELVE_BOTS = 2;
const RISKY = '#ef8a99';
const inText = (D) => D.name.replace(/^The /, 'the ');
const lerpAngle = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };

export class DelveScreen {
  constructor(app) {
    this.app = app;
    this.arena = new DungeonArena($('#dv-canvas'), { mine: 0, maxZoom: 1.9 });
    this.party = null;
    this.search = null;
    this.lobbyMode = 'solo';
    this.ws = null;
    this.run = null;
    this.mode = null;
    this.combatRoster = new CombatRoster();
    this.bossControls = new BossControls(this.arena, (m) => this.send(m));
    for (const b of $('#dv-side').querySelectorAll('button')) {
      b.addEventListener('click', () => { this.strangeTab = b.dataset.side === 'strange'; play('pick'); this.renderDoors(); });
    }
    this.leaveDialog = $('#leave-delve');
    $('#dv-leave').addEventListener('click', () => this.askToLeave());
    $('#screen-delve').addEventListener('pointerdown', (e) => { if (!e.target.closest('#dv-mod-cards')) this.closeDetails(); });
    this.leaveDialog.addEventListener('close', () => {
      const leaving = this.leaveDialog.returnValue === 'leave';
      this.leaveDialog.returnValue = '';
      if (leaving && this.run && !this.result) this.endRunView();
    });
    const cv = $('#dv-canvas');
    cv.addEventListener('pointermove', (e) => this.onPointer(e));
    cv.addEventListener('pointerleave', () => { this.pointer = null; this.arena.opts.ghostMark = null; });
    cv.addEventListener('click', (e) => this.onGroundClick(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    drawSealTicks($('#dv-seal-ticks'));
    $('#dv-go').addEventListener('click', () => this.descend());
    $('#dv-daily-go').addEventListener('click', () => this.startDaily());
    for (const b of $('#dv-mode').querySelectorAll('button')) {
      b.addEventListener('click', () => {
        if (this.party || this.search || b.dataset.mode === this.lobbyMode) return;
        this.lobbyMode = b.dataset.mode;
        play('pick');
        this.renderCoven();
      });
    }
    setTimeout(() => this.connect(), 600);
  }

  get s() { return this.app.state; }
  get c() { return this.app.character; }
  get prefs() {
    const d = this.s.settings.delve ||= { dungeon: 'grove' };
    if (!DUNGEON_BY_ID[d.dungeon]) d.dungeon = 'grove';
    // A party can take a guest deeper than they have opened themselves.
    if (!this.party && !this.unlocked(DUNGEON_BY_ID[d.dungeon])) d.dungeon = deepestOpen(this.s.progress.delve).id;
    return d;
  }
  unlocked(D) { return dungeonOpen(this.s.progress.delve, D.id); }
  beaten(D) { return this.s.progress.delve.beaten.includes(D.id); }
  finished(D) { return dungeonFinished(this.s.progress.delve, D.id); }

  // Your other vessel slots that you picked to come along.
  botSlots() {
    const ids = Array.isArray(this.prefs.bots) ? this.prefs.bots : [];
    return ids.map((id) => this.s.slots.find((slot) => slot.vessel.id === id && slot !== this.c)).filter(Boolean).slice(0, MAX_DELVE_BOTS);
  }

  toggleBot(slot) {
    if (this.search) return;
    const picks = this.botSlots();
    const at = picks.indexOf(slot);
    if (at >= 0) picks.splice(at, 1);
    else if (picks.length >= MAX_DELVE_BOTS) { toast(`Bring at most ${MAX_DELVE_BOTS} bots. Remove one first.`); return; }
    else if (this.seats().length >= MAX_PARTY) { toast(`The circle holds ${MAX_PARTY} vessels.`); return; }
    else picks.push(slot);
    this.prefs.bots = picks.map((p) => p.vessel.id);
    this.app.save(true);
    play('pick');
    if (this.party) this.sendBots();
    this.renderCoven(); this.renderBots(); this.preview();
  }

  sendBots() {
    this.send({ t: 'dpBots', bots: this.botVessels() });
  }

  botVessels() { return this.botSlots().map((slot) => vesselForFight(slot)); }

  renderBots() {
    const pool = $('#dv-bots-pool');
    pool.innerHTML = '';
    const others = this.s.slots.filter((slot) => slot !== this.c);
    const picks = this.botSlots();
    $('#dv-bots').hidden = !others.length;
    $('#dv-bots-hint').textContent = picks.length
      ? `${picks.length} of ${MAX_DELVE_BOTS} bots coming along. They call their own cards.`
      : `Bring up to ${MAX_DELVE_BOTS} of your trained bots from your other vessel slots.`;
    for (const slot of others) {
      const on = picks.includes(slot);
      const v = slot.vessel;
      const b = el('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), title: on ? `Leave ${v.name} behind` : `Bring ${v.name}` },
        portrait(v.look, v.loadout, 40, 40, { scale: 0.6, feet: -4 }), el('b', { text: v.name }),
        el('small', { text: slot.mind.rounds ? `${fmt(slot.mind.rounds)} rounds` : 'Fresh mind' }));
      b.addEventListener('click', () => this.toggleBot(slot));
      b.disabled = !!this.search;
      pool.append(b);
    }
  }

  // ---------------------------------------------------------------- lobby

  get combatActive() { return this.run ? !this.result : !!this.onlineActivity; }

  enter() {
    this.connect();
    this.arena.resize();
    if (this.run) { $('#dv-lobby').hidden = true; $('#dv-run').hidden = false; this.resize(); return; }
    if (this.party) this.hello();
    this.send({ t: 'dday' });
    this.renderLobby();
  }

  leave() {
    this.stopTargeting();
    this.pointer = null;
    this.cancelSearch();
  }

  renderLobby() {
    $('#dv-lobby').hidden = false;
    $('#dv-run').hidden = true;
    this.renderCoven();
    this.renderBots();
    this.renderDoors();
    this.renderDaily();
    this.preview();
  }

  // ---------------------------------------------------------------- the daily delve

  get dailyLeft() { return this.today ? this.today.max - this.today.tries : 0; }

  renderDaily() {
    const d = this.today;
    $('#dv-daily').hidden = !d;
    if (!d) return;
    const D = DUNGEON_BY_ID[d.dungeon], left = this.dailyLeft;
    $('#dv-daily-title').textContent = `Daily delve ${d.number}: ${D.name}`;
    $('#dv-daily-ends').textContent = `New in ${until(d.ends)}`;
    $('#dv-daily-line').textContent = `Everyone gets the same rooms, doors and boss today, and goes in alone. Whichever dungeon comes up, it is as hard as ${inText(DUNGEON_BY_ID[d.tier])} and anyone can play it. Riskier rooms score more.`;
    $('#dv-daily-best').textContent = d.best === null ? 'You have no score yet today.' : this.dailyStanding();
    const go = $('#dv-daily-go');
    go.textContent = left ? `Enter the daily delve (${left} left)` : 'No tries left today';
    go.disabled = !left || !!this.party || !!this.search;
    $('#dv-daily-board').replaceChildren(...(d.top.length ? d.top.map((r) => el('li', { class: r.me ? 'me' : '' },
      el('span', { class: 'rk', text: String(r.rank) }),
      r.look ? portrait(r.look, { weapon: 'sword', spell: 'blast', cloak: 'moth' }, 30, 30, { scale: 0.42, feet: -4, weapon: false }) : el('span'),
      el('span', { class: 'nm', text: r.name }), el('small', { text: r.won ? 'Won' : '' }), el('b', { text: fmt(r.best) })))
      : [el('li', { class: 'empty', text: 'Nobody has a score yet today. Be the first.' })]));
  }

  dailyStanding() {
    const { best, rank, players } = this.today;
    return `Your best today is ${fmt(best)}, ranked ${rank} of ${players}.`;
  }

  startDaily() {
    if (this.run || this.party || this.search || this.app.combatBlock('delve', true)) return;
    this.withServer(() => { this.hello(); this.send({ t: 'ddayStart' }); play('pick'); }, () => toast('Cannot reach the server right now. The daily delve needs it.'));
  }

  // Who would walk in: the players on the circle and the bots they bring.
  seats() {
    const s = this.c;
    const me = { name: s.vessel.name, owner: this.app.username, look: s.vessel.look, loadout: s.vessel.loadout, you: true };
    if (this.party) return this.party.members;
    if (this.search?.members) return this.search.members;
    return [me, ...this.botSlots().map((slot) => ({ name: slot.vessel.name, owner: this.app.username, look: slot.vessel.look, loadout: slot.vessel.loadout, bot: true, mine: true }))];
  }

  renderCoven() {
    const host = $('#dv-seats');
    host.innerHTML = '';
    const seats = this.seats();
    const online = this.lobbyMode === 'online';
    for (const b of $('#dv-mode').querySelectorAll('button')) {
      const selected = b.dataset.mode === this.lobbyMode;
      b.classList.toggle('on', selected);
      b.setAttribute('aria-checked', String(selected));
      b.disabled = !!this.search || (!!this.party && !selected);
    }
    for (let i = 0; i < MAX_PARTY; i++) {
      const m = seats[i];
      let status = online ? 'For a player' : 'For a friend';
      if (m?.boss) status = `${m.you ? 'You are' : 'Is'} ${ALL[m.boss].name.replace(/^The /, 'the ')} · ${m.ready ? 'Ready' : 'Not ready'}`;
      else if (m?.ready !== undefined) status = `${m.you ? 'You · ' : ''}${m.ready ? 'Ready' : 'Not ready'}`;
      else if (m?.bot) status = m.mine ? 'Your bot' : 'Bot';
      else if (m) status = m.you ? 'You' : 'Party member';
      host.append(partySlot(m, status));
    }
    const n = seats.length;
    const foe = seats.find((m) => m.boss);
    const D = DUNGEON_BY_ID[this.party?.dungeon || this.prefs.dungeon];
    const core = $('#dv-go');
    $('#dv-seal').dataset.state = this.search ? 'searching' : 'idle';
    const locked = (!this.party || this.party.leader) && !this.unlocked(D);
    const blocked = this.app.combatBlock('delve');
    core.disabled = this.search?.phase === 'cancelling' || (!this.search && !this.party?.ready && (locked || !!blocked));
    if (this.party) core.setAttribute('aria-pressed', String(this.party.ready));
    else core.removeAttribute('aria-pressed');
    $('#dv-go-big').textContent = this.search ? 'Cancel' : this.party ? 'Ready' : online ? 'Find party' : 'Descend';
    const players = seats.filter((m) => !m.bot);
    $('#dv-go-small').textContent = this.party ? `${players.filter((m) => m.ready).length}/${players.length} ready` : `${n} ${n === 1 ? 'vessel' : 'vessels'}`;
    this.paintSearchTimer();
    $('#dv-code').textContent = this.party?.code ? `Code ${this.party.code}` : '';
    const line = $('#dv-line');
    if (blocked && !this.search && !this.party?.ready) line.textContent = blocked;
    else if (this.search?.phase === 'cancelling') line.textContent = 'Cancelling the search…';
    else if (this.search?.phase === 'matched') line.textContent = `${players.length} players matched for ${D.name}. Waiting for more players to join.`;
    else if (this.search?.phase === 'searching') line.textContent = `Searching for players in ${D.name}. A solo delve starts if nobody joins in time.`;
    else if (this.search) line.textContent = 'Connecting to Delve…';
    else if (foe && !this.party.ready) line.textContent = foe.you ? 'You fight for the dungeon. The others go straight to the boss room, and you are waiting in it.' : `${foe.owner || foe.name} is the boss. The party goes straight to the boss room.`;
    else if (this.party?.ready) line.textContent = 'Waiting for everyone to be ready. Press Ready again to unready.';
    else if (this.party) line.textContent = 'Press Ready when you’re set. The delve starts when everyone is ready.';
    else if (online) line.textContent = 'Find players in your chosen dungeon, or descend alone after 60 seconds.';
    else if (!this.c.mind.rounds && !this.c.mind.combat) line.textContent = 'Its mind is fresh. It can learn here or in Train.';
    else line.textContent = 'Share the code to bring friends, or descend alone with up to two of your bots. House rivals do not delve.';
    const act = $('#dv-party-actions');
    act.hidden = online;
    if (!online) act.replaceChildren(...partyInviteControls({
      code: this.party?.code,
      onCreate: () => this.sendInvite({ t: 'dpCreate', dungeon: this.prefs.dungeon }),
      onJoin: (code) => this.sendInvite({ t: 'dpJoin', code }),
      onLeave: () => this.send({ t: 'dpLeave' }),
    }));
    this.renderBossPick(seats, D);
  }

  // In a circle of friends, one of them can be the boss instead.
  renderBossPick(seats, D) {
    const host = $('#dv-be-boss');
    host.hidden = !this.party;
    if (!this.party) return;
    const foe = seats.find((m) => m.boss), alone = seats.filter((m) => !m.bot).length < 2;
    $('#dv-be-boss-line').textContent = foe && !foe.you ? `${foe.owner || foe.name} is the boss.`
      : alone ? 'When a friend joins, one of you can play the boss.'
        : `Fight your friends as one of this dungeon’s bosses. It is only the boss fight: the winning side gets ${fmt(Math.round(DELVE.bossFightWin * XP_MULT))} XP and the losing side ${fmt(Math.round(DELVE.bossFightLose * XP_MULT))}. It opens no dungeons and earns no hats.`;
    $('#dv-be-boss-pick').replaceChildren(...[null, ...D.bosses].map((id) => {
      const on = (foe?.you ? foe.boss : null) === id;
      const b = el('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), text: id ? ALL[id].name : 'Join the party' });
      b.disabled = alone || (!!foe && !foe.you);
      b.addEventListener('click', () => { this.send({ t: 'dpBoss', boss: id }); play('pick'); });
      return b;
    }));
  }

  renderDoors() {
    const host = $('#dv-doors');
    const focused = host.contains(document.activeElement) ? document.activeElement.dataset.dungeon : null;
    host.replaceChildren();
    const cur = this.party?.dungeon || this.prefs.dungeon;
    // Show the side the chosen dungeon is on, until the player looks at the other.
    if (cur !== this.tabFor) { this.tabFor = cur; this.strangeTab = !!DUNGEON_BY_ID[cur].of; }
    for (const b of $('#dv-side').querySelectorAll('button')) {
      const on = (b.dataset.side === 'strange') === this.strangeTab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    }
    $('#dv-side-line').hidden = !this.strangeTab;
    const leader = !this.party || this.party.leader;
    const selectedAccent = modeAccent(host);
    for (const D of this.strangeTab ? STRANGE_DUNGEONS : DUNGEONS) {
      const open = this.unlocked(D);
      const selected = D.id === cur;
      const rw = delveRewards(D.id);
      const locked = open ? '' : `Beat ${inText(dungeonBefore(D.id))} to open ${inText(D)}.`;
      const b = lobbyCard({
        label: D.name, note: [!open ? `Beat ${inText(dungeonBefore(D.id))} first` : this.finished(D) ? 'Beaten' : null, D.rules && `${D.rules[0][0]} and ${D.rules[1][0].toLowerCase()}`].filter(Boolean).join(' · ') || null,
        accent: selected ? selectedAccent : open ? D.tint || D.accent : '#6a5a70', selected,
        title: open ? `${D.line} Pays ${rw.mul}x XP.` : locked,
        art: (ctx, size) => drawDoorArt(ctx, size, D, open),
        onClick: () => {
          if (this.search) return;
          if (!open) { toast(locked); return; }
          if (!leader) { toast('Only the party leader chooses the dungeon.'); return; }
          if (this.party) this.send({ t: 'dpSet', dungeon: D.id });
          this.prefs.dungeon = D.id; this.app.save(true);
          this.renderDoors(); this.renderCoven(); this.preview();
        },
      });
      b.disabled = !!this.search;
      b.dataset.dungeon = D.id;
      host.append(b);
    }
    if (focused) $(`[data-dungeon="${focused}"]`, host)?.focus({ preventScroll: true });
    const D = DUNGEON_BY_ID[cur];
    const rw = delveRewards(D.id), xp = (v) => fmt(Math.round(v * XP_MULT));
    const { hard, twist = {} } = D, first = DUNGEONS[0].hard;
    $('#dv-door-line').textContent = `${D.line} ${D.rules ? `${D.rules.map(([, text]) => text).join(' ')} This holds in every room, the boss’s too. ` : ''}Eight to ten rooms, then one of its two bosses. After each room you pick between a safer door and a riskier one that pays more. The party heals fully before the boss.`;
    $('#dv-rewards').replaceChildren(
      el('dt', { text: 'XP multiplier' }), el('dd', { text: `${rw.mul}×` }),
      el('dt', { text: 'XP for each room' }), el('dd', { text: `${[1, 2, 3].map((n) => xp(rw.room * n)).join(', ')} and rising` }),
      el('dt', { text: 'XP for beating the boss' }), el('dd', { text: this.beaten(D) ? `${xp((rw.boss + rw.win) * DELVE.repeatShare)} (you had the full ${xp(rw.boss + rw.win)} for your first win)` : `${xp(rw.boss + rw.win)} the first time, then ${xp((rw.boss + rw.win) * DELVE.repeatShare)}` }),
      el('dt', { text: 'Monsters' }), el('dd', { text: `${Math.round(hard.hp * (twist.hp ?? 1) / first.hp * 100)}% health, ${Math.round(hard.dmg * (twist.dmg ?? 1) * (twist.enemy?.damage ?? 1) / first.dmg * 100)}% damage` }),
    );
  }

  // Behind the lobby: a room of the chosen dungeon, its monsters waiting,
  // the party standing at the door.
  preview() {
    if (this.run) return;
    const id = this.party?.dungeon || this.prefs.dungeon;
    const plan = planRun(id, 4242, 3, { rooms: 8 });
    const room = plan.rooms[3];
    const seats = this.seats();
    const w = createWorld({
      fighters: seats.map((m, k) => ({ name: m.name, look: m.look, loadout: m.loadout, team: 0, x: (k - (seats.length - 1) / 2) * 56, y: room.hh - 70 - (k % 2) * 24, aim: -Math.PI / 2 })),
      seed: 1, hitstop: false,
    });
    const { party, size = 1 } = roomRules(null, DUNGEON_BY_ID[id]);
    for (const f of w.fighters) resize(f, party || {});
    w.room = { hw: room.hw, hh: room.hh };
    w.borderR = 99999;
    w.traps = room.traps;
    w.props = room.props.map((p) => ({ ...p }));
    initDungeonWorld(w, { hp: 1, dmg: 1 });
    const D = DUNGEON_BY_ID[id];
    const types = [...D.enemies, D.bosses[0]];
    types.forEach((t, k) => {
      const boss = !!ALL[t].boss;
      const x = boss ? room.hw * 0.42 : -room.hw * 0.55 + (k % 3) * room.hw * 0.42, y = boss ? -room.hh * 0.38 : -room.hh * 0.45 + Math.floor(k / 3) * 140;
      const f = spawnMonster(w, t, x, y, 0, { size: boss ? Math.min(DELVE.giantBoss, size) : size });
      f.aim = Math.PI / 2 + (Math.random() - 0.5);
    });
    w.events.length = 0;
    this.previewWorld = w;
    this.arena.opts.mine = 0;
    this.arena.opts.doorOpen = false;
    this.arena.setWorld(w);
    this.arena.setRoom(id, { ...room, i: 3 }, 4242);
    this.arena.fade = this.arena.fadeTo = 0;
  }

  // ---------------------------------------------------------------- network

  connect() {
    if (this.ws && this.ws.readyState <= 1) return;
    clearTimeout(this.retry);
    try { this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); } catch { return; }
    this.ws.onopen = () => { this.hello(); this.send({ t: 'dday' }); };
    this.ws.onmessage = (e) => this.onNet(JSON.parse(e.data));
    // Render's free tier sleeps after 15 minutes without a message from a player, and a delve can play itself for longer.
    clearInterval(this.keepAwake);
    this.keepAwake = setInterval(() => { if (this.mode === 'online' && this.run && !this.result) this.send({ t: 'ping' }); }, 5 * 60_000);
    this.ws.onclose = () => {
      clearInterval(this.keepAwake);
      if (this.mode === 'online' && this.run && !this.result && this.app.active === 'delve') toast('Connection lost. Rejoining the delve…');
      if (this.search && this.app.active === 'delve') toast('Connection lost. Start another search to find a party.');
      this.party = null;
      this.ws = null;
      this.updateSearch(null);
      this.retry = setTimeout(() => this.connect(), 2000);
    };
  }
  withServer(fn, onFailure = () => toast('Cannot reach the server right now. You can still descend alone.')) {
    if (this.ws?.readyState === 1) { fn(); return; }
    this.connect();
    setTimeout(() => { if (this.ws?.readyState === 1) fn(); else onFailure(); }, 700);
  }
  send(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  hello() {
    if (this.ws?.readyState !== 1) return;
    this.send({ t: 'hello', vessel: this.combatRoster.prepare(this.c), ...loadId(), delve: true,
      resume: this.mode !== 'local', activity: this.onlineActivity?.id, dismiss: this.dismissedActivity });
  }
  characterChanged() {
    this.cancelSearch();
    if (this.mode !== 'online' || this.result) { this.hello(); if (this.party) this.sendBots(); }
    if (this.app.active === 'delve' && !this.run) { this.renderCoven(); this.renderBots(); }
  }

  sendInvite(msg) {
    if (this.app.combatBlock('delve', true)) return;
    this.withServer(() => {
      if (this.app.active !== 'delve' || this.run || this.party || this.lobbyMode !== 'solo' || this.app.combatBlock('delve', true)) return;
      this.hello();
      this.sendBots();
      this.send(msg);
    });
  }

  updateSearch(search) {
    this.search = search;
    if (this.app.active !== 'delve' || this.run) return;
    this.renderCoven();
    this.renderBots();
    this.renderDoors();
    this.renderDaily();
    this.preview();
  }

  paintSearchTimer() {
    if (this.search?.deadline === undefined || this.search.phase === 'cancelling') return;
    const timer = $('#dv-go-small');
    const value = mmss((this.search.deadline - performance.now()) / 1000);
    if (timer.textContent !== value) timer.textContent = value;
  }

  findParty(dungeon) {
    const search = { phase: 'connecting' };
    this.updateSearch(search);
    this.withServer(() => {
      if (this.search !== search) return;
      if (this.app.combatBlock('delve', true)) { this.updateSearch(null); return; }
      search.phase = 'searching';
      this.hello();
      this.send({ t: 'dqJoin', dungeon, bots: this.botVessels() });
    }, () => {
      if (this.search !== search) return;
      this.updateSearch(null);
      toast('Cannot reach Delve matchmaking. Try again or choose Solo Delve.');
    });
  }

  cancelSearch() {
    if (!this.search || this.search.phase === 'cancelling') return;
    if (this.search.phase === 'connecting') { this.updateSearch(null); return; }
    this.updateSearch({ ...this.search, phase: 'cancelling' });
    this.send({ t: 'dqCancel' });
  }

  onNet(m) {
    switch (m.t) {
      case 'dday':
        this.today = m;
        if (!this.run) this.renderDaily();
        else if (this.resultShown && this.daily) this.paintDailyResult();
        break;
      case 'dparty':
        this.party = m.code ? m : null;
        if (this.party) {
          this.lobbyMode = 'solo';
          this.prefs.dungeon = m.dungeon;
        }
        if (this.app.active === 'delve' && !this.run) { this.renderCoven(); this.renderDoors(); this.renderDaily(); this.preview(); }
        break;
      case 'dqState':
        if (m.phase === 'idle') this.updateSearch(null);
        else if (this.search && this.search.phase !== 'cancelling') this.updateSearch({
          phase: m.phase, members: m.members, deadline: performance.now() + m.remainingMs,
        });
        break;
      case 'dqSolo': {
        const start = this.search && this.search.phase !== 'cancelling' && this.app.active === 'delve' && !this.run;
        this.updateSearch(null);
        if (start) {
          toast('No party found. Starting a solo delve.');
          this.startLocal(m.dungeon);
        }
        break;
      }
      case 'note': if (this.app.active === 'delve') toast(m.text); break;
      case 'error': if (this.app.active === 'delve') toast(m.text); break;
      case 'dstart': this.startOnline(m); break;
      case 'dresumeMissing':
        if (m.activity === this.onlineActivity?.id && !this.result) {
          if (this.app.active === 'delve') toast('This delve is no longer available.');
          this.endRunView();
        }
        break;
      case 'dsnap': this.onSnap(m); break;
      case 'dover': this.onOver(m); break;
    }
  }

  // ---------------------------------------------------------------- starting a run

  descend() {
    if (this.run) return;
    if (this.search) { this.cancelSearch(); return; }
    if (!this.party?.ready && this.app.combatBlock('delve', true)) return;
    const D = DUNGEON_BY_ID[this.party?.dungeon || this.prefs.dungeon];
    if ((!this.party || this.party.leader) && !this.party?.ready && !this.unlocked(D)) { toast(`Beat ${inText(dungeonBefore(D.id))} to open ${inText(D)}.`); return; }
    if (this.party) this.send({ t: 'dpReady', ready: !this.party.ready, revision: this.party.revision });
    else if (this.lobbyMode === 'online') this.findParty(D.id);
    else this.startLocal(D.id);
  }

  startLocal(dungeonId) {
    if (this.app.combatBlock('delve', true)) return;
    const s = this.c;
    const me = { ...vesselForFight(s), owner: this.app.username, params: s.mind.params.slice() };
    const bots = this.botSlots().map((slot) => ({ ...vesselForFight(slot), owner: this.app.username, params: slot.mind.params.slice(), bot: true }));
    const vessels = [me, ...bots];
    const seed = (Math.random() * 1e9) | 0;
    this.battleId = newActivityId();
    this.openLocalRun(new Dungeon({ vessels, dungeon: dungeonId, seed, learn: [0] }), combatContext(s));
    played('delve', 'solo');
    delveStarted(dungeonId);
    this.app.checkpoint('delve');
  }

  openLocalRun(run, context) {
    this.vessels = run.vessels;
    this.side = 0;
    this.mode = 'local';
    this.dungeonId = run.plan.dungeon;
    this.tier = run.tier;
    this.daily = this.asBoss = false;
    this.seed = run.seed;
    this.combatContext = context;
    this.run = run;
    this.battleTime = performance.now();
    this.beginRunView();
    this.enterRoomView(run.world, run.layout());
  }

  captureActivity() {
    const dismissed = this.dismissedActivity;
    if (this.mode !== 'local' || !this.run) return this.onlineActivity
      ? { ...this.onlineActivity, dismissed } : dismissed ? { dismissed } : null;
    return {
      battle: captureBattle(this.run), id: this.battleId, study: captureCombatContext(this.combatContext),
      pilotT: this.pilotT, simulatedAt: battleTimestamp(this.battleTime),
      manualFor: this.manualUntil ? Math.max(0, this.manualUntil - this.battleTime) : 0, dismissed,
    };
  }

  restoreActivity(saved) {
    if (this.run) return;
    this.dismissedActivity = saved.dismissed;
    if (saved.online) { this.onlineActivity = saved; return; }
    if (!saved.id && saved.dismissed) return;
    if (!saved.id) throw new Error('Invalid delve checkpoint');
    const run = restoreBattle('delve', saved.battle);
    this.battleId = saved.id;
    this.openLocalRun(run, restoreCombatContext(this.s, saved.study));
    this.arena.fade = 0;
    this.pilotT = saved.pilotT;
    this.battleTime = restoreBattleTime(saved.simulatedAt);
    this.manualUntil = saved.manualFor ? this.battleTime + saved.manualFor : 0;
    this.paintAuto();
    if (run.boss) this.bossIntro({ who: run.boss.side, boss: run.boss.mon.type }, false);
    if (run.result) this.finishRun(run.result, run.experience.lessonsFor(this.side), 0);
  }

  startOnline(m) {
    if (!m.completed && this.app.combatBlock('delve', true)) {
      this.updateSearch(null);
      this.send({ t: 'dleave', activity: m.activity });
      return;
    }
    if (m.resumed && this.mode === 'local') return;
    if (m.completed && this.result && this.onlineActivity?.id === m.activity) return;
    this.search = null;
    this.daily = !!m.daily;
    this.asBoss = !!m.asBoss;
    if (!this.party && !this.daily) this.lobbyMode = 'online';
    if (m.resumed) {
      if (this.onlineActivity?.id !== m.activity) this.combatContext = null;
      else if (this.mode !== 'online') this.combatContext = restoreCombatContext(this.s, this.onlineActivity.study);
    } else this.combatContext = this.combatRoster.get(m.study);
    this.onlineActivity = { online: true, id: m.activity, study: captureCombatContext(this.combatContext) };
    this.dismissedActivity = null;
    this.mode = 'online';
    this.side = m.side;
    this.dungeonId = m.dungeon;
    this.tier = m.tier;
    this.seed = m.seed;
    this.lastK = m.snap.k;
    this.replayingResult = !!m.completed;
    this.vessels = m.vessels;
    this.layoutNow = m.snap.L;
    this.view = dungeonView(m.snap, m.vessels, this.layoutNow, null);
    this.view.fighters.forEach((f) => { f.tx = f.x; f.ty = f.y; f.taim = f.aim; });
    this.run = { online: true, phase: m.snap.ph, roomIndex: m.snap.ri, roomCount: this.layoutNow.n };
    this.beginRunView();
    this.enterRoomView(this.view, this.layoutNow);
    // Coming back during a boss fight, after its introduction has gone by.
    const boss = this.view.fighters.find((f) => f.mon?.boss);
    if (boss) this.bossIntro({ who: boss.side, boss: boss.mon.type }, false);
    this.app.checkpoint('delve');
    if (m.resumed && !location.hash) location.hash = '#delve';
    if (m.completed) return;
    if (!m.resumed) {
      const bossFight = this.layoutNow.n === 1;
      played('delve', this.daily ? 'daily' : bossFight ? 'boss' : 'party');
      if (!this.daily && !bossFight) delveStarted(m.dungeon);
    }
    if (this.asBoss) {
      const walk = usesTouch() ? 'Drag on the room to walk, and tap an attack to use it on the nearest vessel.' : 'Walk with WASD or the arrow keys, aim with the pointer, and attack with the number keys.';
      toast(`${walk} If you stop for ${PILOT_IDLE} seconds, the boss fights on its own.`, 9000);
    } else if (m.resumed && this.app.active === 'delve') {
      toast('Back in the dungeon. Your vessel kept fighting while you were away.', 4000);
    } else if (this.app.active !== 'delve') toast('Your party has entered the dungeon. Open Delve to watch and call cards.', 5000);
  }

  beginRunView() {
    this.result = null;
    this.app.refreshCombat();
    this.resultShown = false;
    this.combatLearned = false;
    this.lastXp = 0;
    this.pilotT = 1;
    $('#dv-lobby').hidden = true;
    $('#dv-run').hidden = false;
    $('#dv-result').hidden = true;
    $('#dv-boss').hidden = true;
    $('#dv-title').hidden = true;
    this.arena.opts.mine = this.side;
    this.arena.resize();
    this.buildParty();
    $('#dv-run').classList.toggle('as-boss', this.asBoss);
    this.arena.opts.aimSide = -1;
    this.buildCommands();
    this.syncAutoPlay();
    this.arena.opts.cardNames = this.vessels.map((v) => (v.cards || []).map((c) => c.name));
    this.arena.opts.cardSigils = this.vessels.map((v) => (v.cards || []).map((c) => c.sigil));
    if (this.app.active === 'delve' && !this.replayingResult) play('begin');
  }

  // A new room: point the renderer at it.
  enterRoomView(world, layout) {
    this.layoutNow = layout;
    this.arena.setWorld(world);
    this.arena.setRoom(this.dungeonId, layout, this.seed);
    this.arena.fade = 1;
    this.arena.fadeTo = 0;
    this.buildRosary();
    this.stopTargeting();
    this.doorsShown = null;
    $('#dv-choose').hidden = true;
    this.showModifiers(layout, this.run.phase === 'reveal');
    $('#dv-boss').hidden = true;
    this.bossSide = -1;
    this.frameRoom();
    this.arena.updateCamera(0, true);
    this.callout('');
  }

  // ---------------------------------------------------------------- online updates

  onSnap(m) {
    if (!this.run?.online) return;
    if (m.s.L) this.layoutNow = m.s.L;
    this.run.phase = m.s.ph;
    const prevView = this.view;
    const v = dungeonView(m.s, this.vessels, this.layoutNow, this.view);
    if (v !== prevView) {
      this.view = v;
      v.fighters.forEach((f) => { f.tx = f.x; f.ty = f.y; f.taim = f.aim; });
      this.enterRoomView(v, this.layoutNow);
    } else {
      const prev = v.fighters.map((f) => (f.tx !== undefined ? { x: f.x, y: f.y, aim: f.aim } : null));
      v.fighters.forEach((f, i) => {
        f.tx = f.x; f.ty = f.y; f.taim = f.aim;
        const p = prev[i];
        if (p && Math.hypot(f.tx - p.x, f.ty - p.y) < 140) { f.x = p.x; f.y = p.y; f.aim = p.aim; }
      });
    }
    this.syncModifiers(m.s.ph);
    if (m.e.length) {
      const saved = v.fighters.map((f) => [f.x, f.y]);
      v.fighters.forEach((f) => { if (f.tx !== undefined) { f.x = f.tx; f.y = f.ty; } });
      this.arena.onEvents(m.e);
      this.handleEvents(m.e);
      v.fighters.forEach((f, i) => { [f.x, f.y] = saved[i]; });
    }
    const dt = Math.max(0, m.s.k - (this.lastK ?? m.s.k)) / 60;
    this.lastK = m.s.k;
    if (dt) this.autoTick(dt);
  }

  onOver(m) {
    if (this.mode !== 'online' || !this.run || this.result || m.activity !== this.onlineActivity?.id) return;
    this.score = m.score;
    this.finishRun(m.result, m.lessons, this.run.phase === 'end' && !this.replayingResult && this.app.active === 'delve' ? 1600 : 0);
    if (this.app.active !== 'delve') {
      toast(m.result.won ? `Your party cleared ${DUNGEON_BY_ID[m.result.dungeon].name}.` : `Your party fell in room ${m.result.rooms + 1}.`, 5000);
    }
  }

  finishRun(result, lessons, delay) {
    const run = this.run;
    this.result = result;
    if (this.leaveDialog?.open) this.leaveDialog.close('');
    this.app.refreshCombat();
    // The daily delve has its own difficulty, so a win there opens nothing and
    // never uses up the full XP for beating the dungeon itself.
    const { asBoss } = this, bossFight = !!result.bossFight;
    const repeat = result.won && (this.daily || this.beaten(DUNGEON_BY_ID[result.dungeon]));
    const award = () => ({
      learned: asBoss ? false : this.app.learnCombat(this.combatContext, lessons),
      xp: this.app.gainXp(runXp(result, repeat, asBoss), 'delve'),
      ...(result.won && !this.daily && !bossFight && this.openNext(result.dungeon)),
      hat: result.won && !bossFight ? earnHat(this.s.progress, result.boss) : null,
    });
    const receipt = this.app.settleBattle(this.mode === 'local' ? this.battleId : this.onlineActivity.id, () => {
      if (!this.daily && !bossFight) delveEnded(result.dungeon, result);
      return award();
    });
    this.combatLearned = receipt.learned;
    this.lastXp = receipt.xp;
    this.opened = DUNGEON_BY_ID[receipt.opened] || null;
    this.openedStrange = DUNGEON_BY_ID[receipt.strange] || null;
    this.newHat = ALL[receipt.hat] ? receipt.hat : null;
    if (delay) setTimeout(() => { if (this.run === run) this.showResult(result); }, delay);
    else this.showResult(result);
    this.app.checkpoint('delve');
  }

  // Marks a win. Names the next dungeon and the strange side it opened, if any.
  openNext(id) {
    const { delve } = this.s.progress, side = strangeSideOf(id);
    // Beating a dungeon in turn also opens the strange side of one won earlier as a guest.
    const before = STRANGE_DUNGEONS.filter((D) => this.unlocked(D));
    const opened = beatDungeon(delve, id);
    const now = STRANGE_DUNGEONS.filter((D) => this.unlocked(D) && !before.includes(D));
    return { opened, strange: (now.includes(side) ? side : now[0])?.id ?? null };
  }

  // ---------------------------------------------------------------- events

  handleEvents(events, present = true) {
    for (const e of events) {
      switch (e.type) {
        case 'bossIntro': this.bossIntro(e); break;
        case 'begin': if (!this.isBossRoom()) this.callout('Fight'); break;
        case 'wave': if (e.index > 0) this.callout('More are coming', true); break;
        case 'clear':
          this.callout(e.boss ? 'The boss falls' : 'Cleared');
          this.buildRosary();
          if (this.mode === 'local') this.app.soloRoom(`${this.battleId}:${e.index}`);
          break;
        case 'dark': this.callout('The candles gutter', true); break;
        case 'bossPhase': this.flashBossBar(); break;
        case 'end':
          if (this.mode === 'local' && !this.result) this.finishRun(e, this.run.experience.lessonsFor(this.side), present ? 1800 : 0);
          break;
      }
    }
  }

  isBossRoom() { return this.layoutNow?.kind === 'boss'; }

  bossIntro(e, announce = true) {
    const def = ALL[e.boss];
    this.bossSide = e.who;
    if (announce) {
      const card = $('#dv-title');
      card.innerHTML = '';
      card.append(el('small', { text: def.title }), el('h2', { text: def.name }), el('p', { text: def.line }));
      card.hidden = false;
      card.classList.remove('show'); void card.offsetWidth; card.classList.add('show');
      clearTimeout(this.titleTimer);
      this.titleTimer = setTimeout(() => { card.hidden = true; }, 3600);
    }
    const bar = $('#dv-boss');
    bar.querySelector('b').textContent = def.name;
    bar.querySelector('small').textContent = def.title;
    const notches = bar.querySelector('.notches');
    notches.innerHTML = '';
    for (const ph of def.phases.slice(1)) notches.append(el('i', { style: `left:${ph.at * 100}%` }));
    bar.hidden = false;
    this.frameRoom();
  }

  flashBossBar() {
    const bar = $('#dv-boss');
    bar.classList.remove('hit'); void bar.offsetWidth; bar.classList.add('hit');
    this.callout('It grows furious', true);
  }

  callout(text, red = false) {
    const c = $('#dv-callout');
    c.textContent = text;
    c.classList.remove('show', 'red');
    if (!text) return;
    void c.offsetWidth;
    c.classList.add('show');
    c.classList.toggle('red', red);
  }

  // ---------------------------------------------------------------- room modifiers

  showModifiers(layout, revealing) {
    const host = $('#dv-modifiers');
    const cards = $('#dv-mod-cards');
    $('#dv-run .dv-mod-flight')?.remove();
    cards.replaceChildren();
    host.hidden = true;
    const door = this.doorEffect(layout), boons = layout.modifiers || {};
    const D = DUNGEON_BY_ID[layout.dungeon];
    const strange = D?.of && { name: D.name.replace(/^The /, ''), text: D.rules.map(([, text]) => text).join(' '), glyph: D.glyph };

    $('#dv-mod-room').textContent = `${layout.kind === 'boss' ? 'Boss room' : `Room ${layout.i + 1}`}${door ? `: ${door.name}` : ''}`;
    $('#dv-mod-line').textContent = door?.text || strange?.text || '';
    $('#dv-mod-line').classList.toggle('risky', !!door?.risky);
    for (const [side, label, accent, modifier] of [
      ['strange', 'Every room', D?.tint, strange],
      ['room', door?.label, door?.risky ? RISKY : CANDLE, door],
      ['party', 'Party boon', CANDLE, MODIFIERS_BY_ID[boons.party]],
      ['enemy', 'Enemy boon', RISKY, MODIFIERS_BY_ID[boons.enemy]],
    ]) {
      if (!modifier) continue;
      const art = (ctx, size) => drawDelveGlyph(ctx, size, modifier.glyph || modifier.id, accent);
      const face = tarotCanvas(180, 264, accent, true, (ctx, size) => {
        ctx.translate(0, -37);
        art(ctx, size * 0.7);
      });
      face.className = 'dv-mod-face';
      face.setAttribute('aria-hidden', 'true');
      const glyph = tarotCanvas(40, 50, accent, true, art);
      glyph.className = 'dv-mod-thumb';
      glyph.setAttribute('aria-hidden', 'true');
      const detailId = `dv-mod-${side}-detail`;
      const button = el('button', {
        type: 'button', class: 'dv-mod-summary', tabindex: revealing ? '-1' : '0',
        'aria-expanded': 'false', 'aria-controls': detailId, 'aria-describedby': detailId,
        onclick: () => {
          if (host.classList.contains('revealing')) return;
          const open = button.getAttribute('aria-expanded') === 'true';
          for (const other of cards.querySelectorAll('button')) other.setAttribute('aria-expanded', 'false');
          button.setAttribute('aria-expanded', String(!open));
        },
        onkeydown: (event) => {
          if (event.key === 'Escape') button.setAttribute('aria-expanded', 'false');
        },
      }, glyph, el('span', {},
        el('small', { text: label }), el('strong', { text: modifier.name })));
      cards.append(el('article', { class: `dv-mod-card ${side}${modifier.risky ? ' risky' : ''}`, style: side === 'strange' ? `--mod-ink: ${accent}` : null }, face, button,
        el('p', { class: 'dv-mod-detail', id: detailId, text: modifier.text })));
    }
    host.classList.toggle('revealing', revealing);
    host.hidden = !cards.childElementCount;
  }

  // What the party walked into, worded from the door data. XP follows the door
  // they picked, and a strange door has turned into another one by now.
  doorEffect({ door, picked }) {
    const D = DOORS[door];
    if (!D) return null;
    const xp = doorXp(picked);
    return {
      ...D,
      risky: !!DOORS[picked]?.risky,
      label: picked !== door && DOORS[picked] ? DOORS[picked].name : 'This room',
      text: xp > 1 ? `${D.text} Clearing it pays ${xp}×\u00a0XP.` : D.text,
    };
  }

  closeDetails() {
    for (const b of document.querySelectorAll('#dv-mod-cards [aria-expanded="true"]')) b.setAttribute('aria-expanded', 'false');
  }

  // Tells the camera how much height the controls take, so the room sits between them.
  frameRoom() {
    const run = $('#dv-run');
    if (!this.run || run.hidden) return;
    const box = run.getBoundingClientRect();
    if (!box.height) return;
    const stacked = getComputedStyle($('#dv-party')).position === 'relative';
    // The effects row is a full-screen reveal at first, so its height comes from here.
    const above = stacked ? $('#dv-party').getBoundingClientRect().bottom + 42 : $('.dv-top', run).getBoundingClientRect().bottom;
    this.arena.opts.insets = { top: above - box.top, bottom: box.bottom - $('#dv-commands').getBoundingClientRect().top };
  }

  // ---------------------------------------------------------------- picking a door

  get choice() { return (this.mode === 'local' ? this.run?.choice : this.view?.choice) || null; }

  syncDoors(phase) {
    const choice = this.choice;
    const host = $('#dv-choose');
    if (!choice) return;
    this.arena.opts.doorIds = choice.doors;
    this.arena.opts.doorPick = choice.pick;
    if (phase !== 'choose' || this.result) { host.hidden = true; return; }
    if (this.doorsShown !== this.layoutNow.i) this.showDoors(choice);
    const left = this.mode === 'local' ? this.run.chooseLeft : choice.left;
    $('#dv-choose-bar').style.width = `${(left / DELVE.choose) * 100}%`;
    const mine = choice.votes[this.side];
    for (const [k, b] of [...$('#dv-choose-doors').children].entries()) {
      b.setAttribute('aria-pressed', String(mine === k));
      const names = this.vessels.filter((v, i) => choice.votes[i] === k).map((v) => v.name).join(', ');
      const votes = b.querySelector('.dv-door-votes');
      if (votes.textContent !== names) votes.textContent = names;
    }
    const note = mine === null ? 'The party takes the safer door if time runs out.' : 'Waiting for the others to pick. The door with the most votes wins, and a tie goes to the safer one.';
    if ($('#dv-choose-note').textContent !== note) $('#dv-choose-note').textContent = note;
  }

  showDoors(choice) {
    this.doorsShown = this.layoutNow.i;
    const room = delveRewards(this.tier).room * (this.layoutNow.i + 2);
    $('#dv-choose-doors').replaceChildren(...choice.doors.map((id, k) => {
      const D = DOORS[id];
      const accent = D.risky ? RISKY : CANDLE;
      const face = tarotCanvas(72, 90, accent, true, (ctx, size) => drawDelveGlyph(ctx, size, D.glyph, accent));
      face.setAttribute('aria-hidden', 'true');
      const times = doorXp(id), xp = fmt(Math.round(room * times * XP_MULT));
      return el('button', { type: 'button', class: `dv-door${D.risky ? ' risky' : ''}`, 'aria-pressed': 'false', onclick: () => this.pickDoor(k) },
        face, el('span', {},
          el('small', { text: D.risky ? 'Riskier' : 'Safer' }), el('strong', { text: D.name }),
          el('span', { text: D.text }), el('b', { text: `${xp} XP${times > 1 ? ` (${times}×)` : ''}` }), el('em', { class: 'dv-door-votes' })));
    }));
    $('#dv-choose').hidden = false;
  }

  pickDoor(k) {
    if (!this.choice || this.result) return;
    if (this.mode === 'local') this.run.voteDoor(this.side, k);
    else this.send({ t: 'ddoor', door: k });
    play('pick');
  }

  syncModifiers(phase) {
    const host = $('#dv-modifiers');
    if (phase === 'reveal' || host.hidden || !host.classList.contains('revealing')) return;
    const cards = [...host.querySelectorAll('.dv-mod-card:not(.room, .strange)')];
    const run = $('#dv-run');
    const animate = this.app.active === 'delve' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = animate ? cards.map((card) => card.getBoundingClientRect()) : [];
    host.classList.remove('revealing');
    host.querySelectorAll('button').forEach((button) => { button.tabIndex = 0; });
    if (!animate || !start[0]?.width) return;

    const bounds = run.getBoundingClientRect();
    const flight = el('div', { class: 'dv-mod-flight revealing', 'aria-hidden': 'true', inert: true });
    run.append(flight);
    const duration = 470;
    for (const [i, card] of cards.entries()) {
      const from = start[i], to = card.querySelector('.dv-mod-thumb').getBoundingClientRect();
      const scale = to.width / from.width;
      const ghost = card.cloneNode(true);
      const face = card.querySelector('.dv-mod-face');
      ghost.querySelector('.dv-mod-face').getContext('2d').drawImage(face, 0, 0);
      ghost.querySelector('.dv-mod-detail').removeAttribute('id');
      Object.assign(ghost.style, {
        left: `${from.left - bounds.left}px`,
        top: `${from.top - bounds.top}px`,
        width: `${from.width}px`,
      });
      flight.append(ghost);
      ghost.animate([
        { transform: 'none', opacity: 1 },
        { opacity: 1, offset: 0.64 },
        { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${scale})`, opacity: 0 },
      ], { duration, easing: 'cubic-bezier(.22,.65,.29,1)' });
      const landing = card.animate([{ opacity: 0 }, { opacity: 0, offset: 0.52 }, { opacity: 1 }], duration);
      landing.onfinish = () => {
        ghost.remove();
        if (!flight.childElementCount) flight.remove();
      };
    }
  }

  // ---------------------------------------------------------------- HUD

  buildRosary() {
    const host = $('#dv-rosary');
    host.innerHTML = '';
    const n = this.layoutNow?.n ?? this.run?.roomCount ?? 9;
    const cur = this.layoutNow?.i ?? 0;
    for (let i = 0; i < n; i++) {
      const boss = i === n - 1;
      const state = i < cur ? 'done' : i === cur ? 'now' : 'ahead';
      host.append(el('li', { class: `bead ${state}${boss ? ' skull' : ''}`, title: boss ? 'The boss' : `Room ${i + 1}`, 'aria-label': boss ? `Boss room, ${state === 'now' ? 'you are here' : state === 'done' ? 'cleared' : 'ahead'}` : `Room ${i + 1}, ${state === 'now' ? 'you are here' : state === 'done' ? 'cleared' : 'ahead'}` }));
    }
  }

  buildParty() {
    const host = $('#dv-party');
    host.innerHTML = '';
    this.partyUnits = this.vessels.map((v, i) => {
      const unit = el('div', { class: `dv-unit${i === this.side ? ' self' : ''}` },
        el('span', { class: 'hud-portrait' }, portrait(v.look, v.loadout, 44, 44, { scale: 0.66, feet: -5, weapon: false })),
        el('b', { class: 'hud-name', text: v.name }, v.bot ? el('span', { class: 'owner', text: `${v.owner ? `${v.owner}'s` : 'A'} bot` }) : null),
        el('div', { class: 'dv-hp' }, el('i')),
        el('small', { class: 'dv-card' }));
      host.append(unit);
      return unit;
    });
  }

  updateHud() {
    const w = this.mode === 'local' ? this.run.world : this.view;
    if (!w) return;
    const n = this.vessels.length;
    for (let i = 0; i < n; i++) {
      const f = w.fighters[i], u = this.partyUnits[i];
      if (!f || !u) continue;
      const k = Math.max(0, f.hp) / (f.maxHp || MAX_HP);
      u.querySelector('.dv-hp i').style.width = `${(k * 100).toFixed(1)}%`;
      u.classList.toggle('down', f.st === 'dead');
      u.classList.toggle('low', k < 0.3 && f.st !== 'dead');
      const card = this.vessels[i].cards?.[f.cmd]?.name ?? USUAL_CARD.name;
      const txt = f.st === 'dead' ? 'Fallen, back next room' : `Playing ${card}`;
      const c = u.querySelector('.dv-card');
      if (c.textContent !== txt) c.textContent = txt;
    }
    const phase = this.mode === 'local' ? this.run.phase : this.view.phase;
    this.syncModifiers(phase);
    this.syncDoors(phase);
    const left = this.mode === 'local' ? this.run.timeLeft : this.view.timeLeft;
    const t = $('#dv-timer');
    const dark = w.borderR < 5000;
    const cleared = phase === 'clear' || phase === 'choose' || phase === 'travel';
    const clock = $('#dv-clock');
    clock.hidden = phase === 'reveal';
    clock.classList.toggle('stopped', cleared);
    t.textContent = mmss(left);
    $('#dv-clock-note').textContent = dark ? 'The dark is closing' : '';
    t.classList.toggle('hurry', dark || left <= 10);
    // Boss bar.
    if (this.bossSide >= 0) {
      const b = w.fighters[this.bossSide];
      if (b) $('#dv-boss .bar > i').style.width = `${Math.max(0, b.hp / b.maxHp) * 100}%`;
      if (b && b.st === 'dead' && !$('#dv-boss').hidden) { $('#dv-boss').hidden = true; this.frameRoom(); }
    }
    this.arena.opts.doorOpen = cleared || phase === 'end';
    this.paintCommands();
  }

  // ---------------------------------------------------------------- cards

  buildCommands() {
    if (this.asBoss) { this.bossControls.start(ALL[this.layoutNow.boss]); return; }
    this.bossControls.stop();
    renderCommandCards($('#dv-commands'), this.vessels[this.side].cards || [], (i) => this.pick(i, false));
  }

  activeCard() {
    const w = this.mode === 'local' ? this.run?.world : this.view;
    return w?.fighters[this.side]?.cmd ?? -1;
  }

  pick(i, fromKey) {
    if (!this.run || this.result) return;
    this.manualUntil = performance.now() + 8000;
    this.paintAuto();
    const card = this.vessels[this.side].cards?.[i];
    if (i >= 0 && needsSpot(card)) {
      if (fromKey && this.pointer) { this.stopTargeting(); this.command(i, this.pointer); return; }
      if (this.targeting?.card === i) { this.stopTargeting(); return; }
      this.targeting = { card: i };
      $('#dv-run').classList.add('targeting');
      $('#dv-hint').innerHTML = `Choose where to <b>${card.name}</b>: ${usesTouch() ? 'tap the floor.' : 'click the floor. Esc cancels.'}`;
      play('pick');
      return;
    }
    this.stopTargeting();
    this.command(i === this.activeCard() ? -1 : i);
  }

  stopTargeting() {
    this.targeting = null;
    this.arena.opts.ghostMark = null;
    $('#dv-run').classList.remove('targeting');
  }

  command(i, at = null) {
    if (!this.run || this.result) return;
    if (this.mode === 'local') this.run.setCommand(this.side, i, at?.x, at?.y);
    else {
      this.send({ t: 'dcmd', card: i, x: at?.x, y: at?.y });
      const f = this.view.fighters[this.side];
      f.cmd = i;
      const t = cardTarget(this.vessels[this.side].cards?.[i]);
      if (at && t === 'spot') f.mark = { x: at.x, y: at.y };
      else if (i < 0 || t === 'none') f.mark = null;
    }
    play(at ? 'mark' : 'card');
    this.paintCommands();
  }

  paintCommands() {
    if (this.asBoss) return;
    const cur = this.activeCard();
    for (const b of $('#dv-commands').children) {
      const on = +b.dataset.card === cur;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }

  syncAutoPlay() {
    this.manualUntil = 0;
    this.paintAuto();
  }

  paintAuto(note) {
    const b = $('#dv-auto'), on = this.s.settings.autoPlay !== false;
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('b').textContent = on ? 'on' : 'off';
    const held = on && performance.now() < (this.manualUntil || 0);
    b.querySelector('small').textContent = !on ? 'You call your cards' : held ? 'Paused while you play' : note || 'It calls the cards';
  }

  // Auto cards (yours, if on) and the house rivals' cards in a local run.
  autoTick(dt, now = performance.now()) {
    if (!this.run || this.result || this.asBoss) return;
    if (this.manualUntil && now >= this.manualUntil) {
      this.manualUntil = 0;
      this.paintAuto();
    }
    const w = this.mode === 'local' ? this.run.world : this.view;
    const phase = this.mode === 'local' ? this.run.phase : this.view.phase;
    if (phase !== 'fight') return;
    this.pilotT -= dt;
    if (this.pilotT > 0) return;
    this.pilotT = 1.5;
    if (this.s.settings.autoPlay !== false && !this.manualUntil) {
      const d = dungeonCardPick(w, this.side, this.vessels[this.side]);
      if (d) { this.command(d.card); this.paintAuto(`Called ${this.vessels[this.side].cards[d.card]?.name ?? USUAL_CARD.name}`); }
    }
    if (this.mode === 'local') {
      this.vessels.forEach((v, i) => {
        if (!v.bot) return;
        const d = dungeonCardPick(w, i, v);
        if (d) this.run.setCommand(i, d.card);
      });
    }
  }

  // ---------------------------------------------------------------- input

  groundAt(e) {
    const r = $('#dv-canvas').getBoundingClientRect();
    return this.arena.unproject(e.clientX - r.left, e.clientY - r.top);
  }
  onPointer(e) {
    if (!this.run || $('#dv-run').hidden) return;
    this.pointer = this.groundAt(e);
    if (this.asBoss) { if (e.pointerType === 'mouse') this.bossControls.pointer = this.pointer; return; }
    if (this.targeting) {
      const c = this.vessels[this.side].cards[this.targeting.card];
      this.arena.opts.ghostMark = { ...this.pointer, side: this.side, sigil: c.sigil, name: c.name };
    }
  }
  onGroundClick(e) {
    if (!this.run || this.result || this.asBoss || $('#dv-run').hidden) return;
    const at = this.groundAt(e);
    if (!$('#dv-choose').hidden) {
      const k = DOOR_X.findIndex((x) => Math.abs(at.x - x) < 80);
      if (k >= 0 && at.y < -this.layoutNow.hh + 40) this.pickDoor(k);
      return;
    }
    const card = this.targeting?.card ?? this.activeCard();
    if (card < 0 || !needsSpot(this.vessels[this.side].cards[card])) return;
    this.stopTargeting();
    this.manualUntil = performance.now() + 8000;
    this.paintAuto();
    this.command(card, at);
  }
  onKey(e) {
    if (this.app.active !== 'delve' || !this.run || $('#dv-run').hidden || e.target.tagName === 'INPUT') return;
    if (this.asBoss) { if (!this.result) this.bossControls.key(e); return; }
    if (!$('#dv-choose').hidden) { if (e.key === '1' || e.key === '2') this.pickDoor(+e.key - 1); return; }
    if (e.key === 'Escape' && this.targeting) { this.stopTargeting(); return; }
    if (e.key >= '1' && e.key <= '4') { const i = +e.key - 1; if (i < (this.vessels[this.side].cards?.length || 0)) this.pick(i, true); }
    else if (e.key === '0' || e.key === '`') this.pick(-1, true);
  }

  // ---------------------------------------------------------------- results

  showResult(r) {
    if (this.resultShown || !this.run) return;
    this.resultShown = true;
    const D = DUNGEON_BY_ID[r.dungeon], mul = delveRewards(r.tier || r.dungeon).mul;
    const boss = ALL[r.boss];
    const won = r.won !== !!this.asBoss;
    if (this.app.active === 'delve') play(won ? 'win' : 'lose');
    const why = r.bossFight ? this.bossFightLine(r, boss) : r.won
      ? `The party cleared all ${r.total - 1} rooms of ${D.name} and felled ${boss.name}.`
      : r.reachedBoss ? `${boss.name} broke the party in the final room${r.bossLeft == null ? '' : ` with ${Math.max(1, Math.round(r.bossLeft * 100))}% of its health left`}.` : `The party fell in room ${r.rooms + 1} of ${r.total - 1}.`;
    const order = this.vessels.map((_, i) => i);
    const row = (label, f) => [el('span', { text: label }), ...order.map((i) => el('b', { text: String(f(r.stats[i])) }))];
    const box = el('div', { class: 'result-box frame' },
      el('h2', { class: won ? 'win' : 'lose', text: this.asBoss ? (won ? 'Unbeaten' : 'Slain') : r.won ? 'Cleansed' : 'Fallen' }),
      el('p', { class: 'why', text: why }),
      el('p', { class: 'xp-gain', html: `<b>+${this.lastXp} XP</b>${r.bossFight ? `, in a fight of ${mmss(r.time)}` : `${mul > 1 ? ` (${mul}x dungeon)` : ''}, ${r.rooms} ${r.rooms === 1 ? 'room' : 'rooms'} cleared in ${mmss(r.time)}`}` }),
      this.combatLearned ? el('p', { class: 'xp-gain', text: 'Your vessel learned from this delve.' }) : null,
      this.opened ? el('p', { class: 'xp-gain', text: `${this.opened.name} is now open.` }) : null,
      this.openedStrange ? el('p', { class: 'xp-gain', text: `Something is wrong with ${inText(DUNGEON_BY_ID[this.openedStrange.of])}. Its strange side, ${inText(this.openedStrange)}, is now open.` }) : null,
      this.newHat ? this.hatPrize(this.newHat) : null,
      this.daily ? el('p', { class: 'xp-gain', id: 'dv-daily-result' }) : null,
      r.won && !this.daily && !r.bossFight && !this.unlocked(D) ? el('p', { class: 'xp-gain', text: `You came as a guest. Beat ${inText(dungeonBefore(D.id))} to open ${inText(D)} for yourself.` }) : null,
      el('div', { class: 'result-table', style: `grid-template-columns: 1fr repeat(${order.length}, auto)` },
        el('span', { class: 'h' }), ...order.map((i) => el('b', { class: `h ally${i === this.side ? ' me' : ''}`, text: this.vessels[i].name })),
        ...row('Damage dealt', (x) => Math.round(x.dealt)),
        ...row('Monsters slain', (x) => x.kos),
        ...row('Times fallen', (x) => x.downs),
        ...row('Hearts picked up', (x) => x.hearts),
      ),
    );
    const buttons = el('div', { class: 'row' });
    const deeper = this.party ? null : this.opened;
    if (deeper) {
      const next = el('button', { type: 'button', class: 'btn btn-primary', text: `Enter ${inText(deeper)}` });
      next.addEventListener('click', () => { this.prefs.dungeon = deeper.id; this.app.save(true); this.endRunView(); this.descend(); });
      buttons.append(next);
    }
    const strange = this.party ? null : this.openedStrange;
    if (strange) {
      const turn = el('button', { type: 'button', class: `btn ${deeper ? 'btn-quiet' : 'btn-primary'}`, text: `Enter ${inText(strange)}` });
      turn.addEventListener('click', () => { this.prefs.dungeon = strange.id; this.app.save(true); this.endRunView(); this.descend(); });
      buttons.append(turn);
    }
    const again = el('button', { type: 'button', class: `btn ${deeper || strange ? 'btn-quiet' : 'btn-primary'}`, text: 'Descend again' });
    again.addEventListener('click', () => { this.endRunView(); this.descend(); });
    const back = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Back to the circle' });
    back.addEventListener('click', () => this.endRunView());
    if (this.daily) {
      const retry = el('button', { type: 'button', class: 'btn btn-primary', id: 'dv-daily-again', text: 'Try again' });
      retry.addEventListener('click', () => { this.endRunView(); this.startDaily(); });
      buttons.append(retry);
    } else if (!this.party) buttons.append(again);
    buttons.append(back);
    box.append(buttons);
    const host = $('#dv-result');
    host.innerHTML = '';
    host.append(box);
    host.hidden = false;
    if (this.daily) this.paintDailyResult();
  }

  bossFightLine(r, boss) {
    const left = r.bossLeft == null ? '' : ` with ${Math.max(1, Math.round(r.bossLeft * 100))}% of its health left`;
    const you = `You were ${boss.name.replace(/^The /, 'the ')}.`;
    if (this.asBoss) return r.won ? `The party brought you down. ${you}` : `You broke the party${left}. ${you}`;
    return r.won ? `The party felled ${boss.name}, with a player behind it.` : `${boss.name} broke the party${left}. A player was behind it.`;
  }

  paintDailyResult() {
    $('#dv-daily-result').textContent = `Daily delve score: ${fmt(this.score)}. ${this.today?.best == null ? '' : this.dailyStanding()}`;
    $('#dv-daily-again').textContent = `Try again (${this.dailyLeft} left)`;
    $('#dv-daily-again').disabled = !this.dailyLeft;
  }

  // A hat won just now, with a button to put it on right away.
  hatPrize(id) {
    const { look, loadout, name } = this.c.vessel;
    const wear = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Wear it' });
    wear.addEventListener('click', () => {
      look.hat = id;
      wear.disabled = true;
      wear.textContent = 'Wearing it';
      play('pick');
      this.app.lookChanged();
    });
    return el('div', { class: 'hat-prize' },
      portrait({ ...look, hat: id }, loadout, 84, 96, { scale: 1, feet: 4, weapon: false }),
      el('p', { text: `New boss hat: ${ALL[id].name}. ${name} can wear it, and it is in Draft under Look.` }), wear);
  }

  // Leaving pays nothing, so ask once there is something to lose.
  askToLeave() {
    const cleared = this.roomsCleared;
    if (this.result || !cleared || this.asBoss) { this.endRunView(); return; }
    $('#leave-delve-help').textContent = `You have cleared ${cleared} ${cleared === 1 ? 'room' : 'rooms'}. If you leave now, the run ends for you and you get no XP for ${cleared === 1 ? 'it' : 'them'}.`;
    this.leaveDialog.showModal();
  }

  get roomsCleared() {
    const phase = this.mode === 'local' ? this.run.phase : this.view.phase;
    return this.layoutNow.i + (phase === 'clear' || phase === 'choose' || phase === 'travel' ? 1 : 0);
  }

  endRunView() {
    this.arena.opts.insets = null;
    if (this.onlineActivity) {
      this.dismissedActivity = this.onlineActivity.id;
      this.send({ t: 'dleave', activity: this.dismissedActivity });
      this.onlineActivity = null;
    }
    this.bossControls.stop();
    this.run = null;
    this.view = null;
    this.mode = null;
    this.result = null;
    this.stopTargeting();
    $('#dv-run').hidden = true;
    $('#dv-result').hidden = true;
    $('#dv-modifiers').hidden = true;
    $('#dv-choose').hidden = true;
    $('#dv-run .dv-mod-flight')?.remove();
    this.renderLobby();
    this.app.checkpoint('delve', true);
    this.app.refreshCombat();
  }

  // ---------------------------------------------------------------- frame

  get fps() { return this.run && !$('#dv-run').hidden ? 60 : 30; }

  get backgroundBattle() { return this.mode === 'local' && this.run && !this.result; }

  stepBattle(dt, present = true, now) {
    const before = this.run.roomIndex;
    const events = this.run.update(dt, []);
    if (this.run.roomIndex !== before) this.enterRoomView(this.run.world, this.run.layout());
    if (present) this.arena.onEvents(events);
    this.handleEvents(events, present);
    this.autoTick(dt, now);
  }

  frame(dt) {
    if (!this.run) {
      this.paintSearchTimer();
      if (this.previewWorld) {
        this.previewWorld.time += dt;
        this.arena.frame(dt);
      }
      return;
    }
    if (this.mode === 'online' && this.view) {
      const k = Math.min(1, dt * 18);
      for (const f of this.view.fighters) {
        if (f.tx === undefined) continue;
        f.x += (f.tx - f.x) * k;
        f.y += (f.ty - f.y) * k;
        f.aim = lerpAngle(f.aim, f.taim, k);
      }
    }
    this.updateHud();
    if (this.asBoss && this.view && !this.result && this.bossSide >= 0) this.bossControls.frame(this.view, this.bossSide);
    this.arena.frame(dt);
  }

  resize() { this.arena.resize(); this.frameRoom(); }
}

// A dungeon's door card: an arch opening onto its boss's silhouette.
function drawDoorArt(ctx, size, D, open) {
  const w = size * 0.62, h = size * 0.9;
  ctx.save();
  ctx.translate(0, size * 0.08);
  const arch = new Path2D();
  arch.moveTo(-w / 2, h / 2); arch.lineTo(-w / 2, -h * 0.1); arch.quadraticCurveTo(0, -h * 0.75, w / 2, -h * 0.1); arch.lineTo(w / 2, h / 2); arch.closePath();
  const g = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
  g.addColorStop(0, open ? D.tint || D.flame : '#4a3a50');
  g.addColorStop(1, '#120d17');
  ctx.fillStyle = g;
  ctx.fill(arch);
  ctx.save();
  ctx.clip(arch);
  if (open) {
    const boss = D.bosses[D.of ? 1 : 0];
    const p = idleCreaturePose(0.6, -1);
    ctx.translate(0, h * 0.5);
    const k = size / 170;
    ctx.scale(k, k);
    ctx.globalAlpha = 0.95;
    drawCreature(ctx, boss, p, 1.6);
  }
  ctx.restore();
  ctx.strokeStyle = open ? BONE : '#6a5a70';
  ctx.lineWidth = 2;
  ctx.stroke(arch);
  if (!open) {
    ctx.strokeStyle = '#8a7a90'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(0, h * 0.05, size * 0.09, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#8a7a90'; ctx.fillRect(-size * 0.12, h * 0.05, size * 0.24, size * 0.18);
  }
  ctx.restore();
}
