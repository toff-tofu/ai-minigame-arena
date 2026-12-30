// Fight: matchmaking, invite codes, house rivals, and direct play against your bot.

import { played } from '../counts.js';
import { MAX_HP, HEARTS, SPIRIT_MAX, FIGHT, FFA_MIN, FFA_MAX, USUAL_CARD, ARENA_R, ARENAS, XP, XP_MULT, MAX_LEVEL, cardTarget, unlockLevel } from '../sim/constants.js';
import { Match, viewFromSnapshot } from '../sim/match.js';
import { captureBattle, restoreBattle } from '../sim/battle-checkpoint.js';
import { createWorld, spellCost, step } from '../sim/sim.js';
import { decodeParams } from '../sim/brain.js';
import { TITLES } from '../sim/today.js';
import { Autopilot } from '../sim/planner.js';
import { Arena } from '../render/arena.js';
import { portrait, iconCanvas, idlePose, drawVessel, WISP, BLOOD } from '../render/art.js';
import { $, el, heartsHTML, drawSealTicks, lobbyCard, partyInviteControls, partySlot, renderCommandCards, toast, fmt } from './widgets.js';
import { SelfFightControls } from './self-fight-controls.js';
import { usesTouch } from './touch-stick.js';
import { CombatRoster, captureCombatContext, combatContext, restoreCombatContext, vesselForFight, addSparring } from '../store.js';
import { Today, replayLink, shareText, watchReplay } from './today.js';
import { play } from '../audio.js';
import { battleTimestamp, newActivityId, restoreBattleTime } from '../activity-checkpoint.js';

const needsSpot = (c) => cardTarget(c) === 'spot';

// Ladder tiers by rating. Each is a step on the way to the brightest flame.
export const TIERS = [
  { min: -Infinity, name: 'Ash' },
  { min: 900, name: 'Wick' },
  { min: 1050, name: 'Candle' },
  { min: 1200, name: 'Lantern' },
  { min: 1350, name: 'Pyre' },
  { min: 1500, name: 'Eclipse' },
  { min: 1700, name: 'Starfall' },
  { min: 1900, name: 'Abyss' },
];
export const tierOf = (r) => [...TIERS].reverse().find((t) => r >= t.min);
const ID_KEY = 'skirry.id.v1';
const OLD_ID_KEY = 'relay.id.v1'; // identity from before the game was renamed
const loadId = () => { try { return JSON.parse(localStorage.getItem(ID_KEY) || localStorage.getItem(OLD_ID_KEY) || 'null') || {}; } catch { return {}; } };
function outcomeText({ result, team, delta }, where = '') {
  const outcome = result.winner < 0 ? 'A draw' : result.winner === team ? 'Victory' : 'Defeat';
  return `${outcome}${where}${delta ? ` (${delta > 0 ? '+' : '−'}${Math.abs(delta)} rating)` : ''}`;
}
const saveId = (v) => { try { localStorage.setItem(ID_KEY, JSON.stringify(v)); } catch { /* private mode */ } };
const clock = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const MODE_NAME = { duel: 'duel', team: 'pair fight', ffa: 'free-for-all', squad: 'squad fight', squad4: '4v4 squad fight', squad5: '5v5 squad fight' };
// Modes you can only see in your history, never queue for.
const HISTORY_NAME = { ...MODE_NAME, challenge: 'hall challenge', defense: 'hall defense', daily: 'daily challenge' };
const SQUAD_SIZES = { squad: 3, squad4: 4, squad5: 5 };
const MAX_SQUAD = 5;
const isSquad = (mode) => !!SQUAD_SIZES[mode];
const who = (v) => (v.owner && v.owner !== v.name ? `${v.name} (${v.owner})` : v.name);

const lerpAngle = (a, b, k) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

export class FightScreen {
  constructor(app) {
    this.app = app;
    this.arena = new Arena($('#ring'), { labels: false, aimLines: false, mine: 0, maxZoom: 1.6 });
    this.ws = null;
    this.mode = null; // 'local' | 'online'
    this.combatRoster = new CombatRoster();
    this.selfControls = new SelfFightControls(app, this.arena,
      () => this.app.active === 'fight' && (this.match?.phase === 'fight' || this.match?.phase === 'sudden'),
      () => this.endMatchView());
    this.rivals = [];
    this.net = { state: 'idle', since: 0, waiting: { duel: 0, team: 0, ffa: 0, squad: 0, squad4: 0, squad5: 0 }, online: 0, fights: 0, party: null, profile: null, ladder: [], hall: null };
    this.loadRivals();
    this.today = new Today(app, this);
    $('#seal-core').addEventListener('click', () => {
      if (this.gateMode === 'self') this.startSelf();
      else if (this.net.state === 'searching' || this.roomCode) this.cancel();
      else if (this.gateMode === 'friendly') this.host();
      else this.queue();
    });
    $('#host-room').addEventListener('click', () => this.host());
    $('#join-form').addEventListener('submit', (e) => { e.preventDefault(); this.join($('#join-code').value); });
    this.leaveDialog = $('#leave-rated');
    $('#leave-match').addEventListener('click', () => {
      if (this.mode === 'online' && this.rated && !this.match.result) this.leaveDialog.showModal();
      else this.endMatchView();
    });
    this.leaveDialog.addEventListener('close', () => {
      const leaving = this.leaveDialog.returnValue === 'leave';
      this.leaveDialog.returnValue = '';
      if (leaving && this.mode === 'online' && this.match && !this.match.result) this.endMatchView();
    });
    for (const b of document.querySelectorAll('#mode-seg [data-mode]')) {
      b.addEventListener('click', () => {
        const mode = b.dataset.mode;
        if (mode === this.gateMode) return;
        if (this.inPair && mode === 'duel') { toast('A party of two always fights as a pair. Leave the party to duel alone.'); return; }
        if (this.inPair && isSquad(mode)) { toast('Squad fights are one player a side. Leave the party to draft a squad.'); return; }
        this.gateOverride = MODE_NAME[mode] ? null : mode;
        if (!this.gateOverride) {
          this.s.settings.queueMode = mode;
          this.app.save(true);
        }
        if (this.roomCode || this.net.ffa) this.cancel();
        else if (this.net.state === 'searching') {
          if (this.gateOverride) this.cancel();
          else this.queue();
        }
        this.status('');
        this.paintGate();
        this.renderSquad();
        this.renderInvite();
      });
    }
    drawSealTicks($('#seal-ticks'));
    window.addEventListener('keydown', (e) => this.onKey(e));
    const ring = $('#ring');
    ring.addEventListener('pointermove', (e) => this.onPointer(e));
    ring.addEventListener('pointerleave', () => { this.pointer = null; this.arena.opts.ghostMark = null; });
    ring.addEventListener('click', (e) => this.onGroundClick(e));
    // Connect right away so automatic queueing works from any screen.
    setTimeout(() => this.connect(), 400);
    setInterval(() => this.tickGate(), 1000);
  }


  // ---------------------------------------------------------------- choosing a place

  groundAt(e) {
    const r = $('#ring').getBoundingClientRect();
    return this.arena.unproject(e.clientX - r.left, e.clientY - r.top);
  }

  onPointer(e) {
    if (!this.match || $('#match').hidden || this.matchMode === 'self') return;
    this.pointer = this.groundAt(e);
    if (this.targeting) {
      const card = this.vessels[this.cs].cards[this.targeting.card];
      this.arena.opts.ghostMark = { ...this.pointer, side: this.cs, sigil: card.sigil, name: card.name };
    }
  }

  onGroundClick(e) {
    if (!this.match || this.match.result || $('#match').hidden || this.matchMode === 'self') return;
    const at = this.groundAt(e);
    if (this.targeting) {
      const card = this.targeting.card;
      this.stopTargeting();
      this.holdAutoplay();
      this.command(card, at);
      return;
    }
    // Clicking the ground while a place card is active moves its marker.
    const cur = this.activeCard();
    if (cur >= 0 && needsSpot(this.vessels[this.cs].cards[cur])) {
      this.holdAutoplay();
      this.command(cur, at);
    }
  }

  startTargeting(card) {
    this.targeting = { card };
    $('#match').classList.add('targeting');
    const c = this.vessels[this.cs].cards[card];
    $('#target-hint').innerHTML = `Choose where to <b>${c.name}</b>: ${usesTouch() ? 'tap the ground.' : 'click the ground. Esc cancels.'}`;
    if (this.pointer) this.arena.opts.ghostMark = { ...this.pointer, side: this.cs, sigil: c.sigil, name: c.name };
  }

  stopTargeting() {
    this.targeting = null;
    this.arena.opts.ghostMark = null;
    $('#match').classList.remove('targeting');
  }

  get s() { return this.app.state; }

  // The seat whose cards you are calling. Only a squad fight lets it differ from your own.
  get cs() { return this.cmdSide ?? this.side; }

  // Picking a card yourself pauses auto cards, but only for the vessel it drives.
  holdAutoplay() {
    if (this.cs !== this.side) return;
    this.manualUntil = performance.now() + 8000;
    this.paintAutoPlay();
  }

  // ---------------------------------------------------------------- auto cards

  syncAutoPlay() {
    if (this.s.settings.autoPlay === false && this.matchMode === 'self' && this.match && !this.match.result) {
      this.match.setCommand(1, -1);
    }
    this.manualUntil = 0;
    this.paintAutoPlay();
  }

  paintAutoPlay(note) {
    const b = $('#autoplay-toggle'), on = this.s.settings.autoPlay !== false;
    const self = this.matchMode === 'self';
    const squad = this.own?.length > 1;
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('.autoplay-label').textContent = self ? 'Bot auto cards' : squad ? 'Lead auto cards' : 'Auto cards';
    b.querySelector('b').textContent = on ? 'on' : 'off';
    const held = on && performance.now() < (this.manualUntil || 0);
    const offNote = self ? 'Bot uses Usual' : squad ? 'You call the lead’s cards' : 'You call your cards';
    b.querySelector('small').textContent = !on ? offNote : held ? 'Paused while you play' : note || 'It calls the cards';
    b.title = self ? 'Let your bot choose from its strategy cards.' : 'When on, your vessel chooses its strategy cards. Picking a card yourself pauses it for 8 seconds.';
    if (squad) b.title += ' Squadmates can call their own cards.';
  }

  // Lets the vessel's own mind imagine each card a few seconds ahead and call the best one.
  autoplayTick(dt, now = performance.now()) {
    if (this.s.settings.autoPlay === false || !this.match || this.match.result || !this.pilot) return;
    if (this.manualUntil) {
      if (now < this.manualUntil) return;
      this.manualUntil = 0;
      this.paintAutoPlay();
    }
    if (this.match.phase !== 'fight' && this.match.phase !== 'sudden') return;
    let src, ring = null;
    if (this.mode === 'local') { src = this.match.world; ring = src.ring; }
    else {
      const v = this.view;
      if (!v) return;
      src = { ...v, burnDps: FIGHT.burnDps, fighters: v.fighters.map((f) => ({ ...f, x: f.tx ?? f.x, y: f.ty ?? f.y, aim: f.taim ?? f.aim })) };
      if (this.match.phase === 'fight') ring = { from: ARENA_R, to: FIGHT.ringTo, start: FIGHT.intro + FIGHT.ringStart, end: FIGHT.intro + FIGHT.ringEnd };
    }
    const self = this.matchMode === 'self';
    const side = self ? 1 : this.side;
    const d = this.pilot.tick(dt, { src, vessels: this.planVessels, side, ring });
    if (!d) return;
    const name = this.vessels[side].cards?.[d.card]?.name ?? USUAL_CARD.name;
    if (self) this.match.setCommand(side, d.card, d.x, d.y);
    else this.command(d.card, d.x !== undefined ? { x: d.x, y: d.y } : null, side);
    this.paintAutoPlay(`Called ${name}`);
  }


  // ---------------------------------------------------------------- lobby

  get combatActive() { return this.match ? !this.match.result : !!this.onlineActivity; }

  enter() {
    this.renderLobby();
    this.connect();
    this.send({ t: 'ladder' });
    this.send({ t: 'hall' });
    this.arena.resize();
    if (this.match) {
      $('#lobby').hidden = true;
      $('#match').hidden = false;
      if (this.savedControls != null && !this.match.result) this.selfControls.open(this.savedControls);
      this.savedControls = null;
      return;
    }
    this.preview(this.previewRival || this.rivals[0]);
  }


  // Behind the lobby, your vessel waits in the ring facing a rival.
  // Behind the lobby, your vessel waits in the ring facing a rival.
  preview(rival) {
    const { vessel } = this.app.character;
    this.previewRival = rival;
    const foe = rival
      ? { name: rival.name, look: rival.look, loadout: rival.loadout }
      : { name: '?', look: { ...vessel.look, wool: '#433746', cloak: '#2f2934' }, loadout: vessel.loadout };
    this.previewWorld = createWorld({
      fighters: [
        { name: vessel.name, look: vessel.look, loadout: vessel.loadout, x: -90, y: 30, aim: -0.2 },
        { ...foe, x: 90, y: -20, aim: Math.PI + 0.2 },
      ],
      seed: 1, hitstop: false, arena: this.myArena(),
    });
    this.arena.opts.mine = 0;
    this.arena.opts.viewShift = 0;
    this.arena.setArena(this.myArena());
    this.arena.setWorld(this.previewWorld);
    this.arena.reset(true);
  }


  leave() {
    this.selfControls.clearInput();
    this.stopTargeting();
    this.pointer = null;
  }


  renderLobby() {
    this.paintGate();
    this.renderSquad();
    this.renderParty();
    this.renderStanding();
    this.renderLadder();
    this.renderHall();
    this.renderRivals();
    this.renderInvite();
  }

  get inPair() { return this.net.party?.members.length > 1; }

  get gateMode() {
    const mode = this.s.settings.queueMode || 'duel';
    return this.gateOverride || (this.inPair && mode !== 'ffa' && !isSquad(mode) ? 'team' : mode);
  }

  get squadSize() { return SQUAD_SIZES[this.gateMode] || 3; }

  // ---------------------------------------------------------------- squad draft

  // Draft picks are saved as 'slot:<index>' for your own vessels or 'rival:<id>' for house rivals.
  squadPool() {
    const own = this.s.slots.map((slot, i) => ({
      key: `slot:${i}`, slot, name: slot.vessel.name, look: slot.vessel.look, loadout: slot.vessel.loadout,
      note: this.botNote(slot),
    }));
    const house = this.rivals.map((r) => ({ key: `rival:${r.id}`, rival: r, name: r.name, look: r.look, loadout: r.loadout, note: 'House rival' }));
    return [...own, ...house];
  }

  squadPicks() {
    const pool = this.squadPool();
    const keys = Array.isArray(this.s.settings.squad) ? this.s.settings.squad : [];
    return [...new Set(keys)].map((k) => pool.find((p) => p.key === k)).filter(Boolean).slice(0, this.squadSize);
  }

  setSquad(picks) {
    // Picks beyond the current size are kept, so a 5v5 draft survives a look at 3v3.
    const keys = Array.isArray(this.s.settings.squad) ? this.s.settings.squad : [];
    const rest = keys.filter((k) => !picks.some((p) => p.key === k)).slice(0, Math.max(0, MAX_SQUAD - picks.length));
    this.s.settings.squad = picks.length < this.squadSize ? picks.map((p) => p.key) : [...picks.map((p) => p.key), ...rest];
    this.app.save(true);
    if (this.net.state === 'searching' && isSquad(this.net.queueMode)) this.cancel();
    this.renderSquad();
    this.paintGate();
  }

  toggleSquad(entry) {
    const picks = this.squadPicks();
    const at = picks.findIndex((p) => p.key === entry.key);
    if (at >= 0) picks.splice(at, 1);
    else if (picks.length >= this.squadSize) { toast(`A ${this.squadSize}v${this.squadSize} squad holds ${this.squadSize}. Remove one first.`); return; }
    else picks.push(entry);
    play('pick');
    this.setSquad(picks);
  }

  renderSquad() {
    const host = $('#squad-draft');
    const live = this.mode === 'online' && this.match && !this.match.result;
    host.hidden = !isSquad(this.gateMode) || live;
    if (host.hidden) return;
    const size = this.squadSize;
    const picks = this.squadPicks();
    const picked = $('#squad-picked'), pool = $('#squad-pool');
    picked.innerHTML = '';
    pool.innerHTML = '';
    picked.style.gridTemplateColumns = `repeat(${size}, minmax(0, 1fr))`;
    for (let i = 0; i < size; i++) {
      const p = picks[i];
      if (!p) {
        picked.append(el('div', { class: 'party-slot empty' }, el('span', { class: 'plus', 'aria-hidden': 'true' }), el('small', { text: i === 0 ? 'Lead' : 'Open pick' })));
        continue;
      }
      const b = el('button', { type: 'button', class: `party-slot${i === 0 ? ' you' : ''}`, title: `Remove ${p.name} from the squad` },
        el('span', { class: 'squad-order', text: String(i + 1) }),
        portrait(p.look, p.loadout, 48, 48, { scale: 0.75, feet: -5 }),
        el('b', { text: p.name }), el('small', { text: i === 0 ? 'Lead' : p.note }));
      b.addEventListener('click', () => this.toggleSquad(p));
      picked.append(b);
    }
    $('#squad-hint').textContent = picks.length < size
      ? `Draft ${size - picks.length} more. Your own vessels bring their training and earn their own rating; house rivals fill gaps.`
      : `Your first pick leads: you start out calling its cards. Tab switches between your ${size} in the ring.`;
    const section = (label, list) => {
      if (!list.length) return;
      pool.append(el('span', { class: 'pool-label', text: label }));
      for (const p of list) {
        const on = picks.some((x) => x.key === p.key);
        const b = el('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), title: on ? `Remove ${p.name}` : `Draft ${p.name}` },
          portrait(p.look, p.loadout, 40, 40, { scale: 0.6, feet: -4 }), el('b', { text: p.name }), el('small', { text: p.note }));
        b.addEventListener('click', () => this.toggleSquad(p));
        pool.append(b);
      }
    };
    const all = this.squadPool();
    section('Your vessels', all.filter((p) => p.slot));
    section('House rivals', all.filter((p) => p.rival));
  }

  // What the server needs to field each pick.
  squadPayload() {
    return this.squadPicks().map((p) => p.rival ? { rival: p.rival.name } : { ...this.combatRoster.prepare(p.slot), name: p.name });
  }

  renderInvite() {
    const mode = this.gateMode;
    const ffa = mode === 'ffa' ? this.net.ffa : null;
    $('#gate-invite').hidden = mode !== 'ffa' && mode !== 'friendly';
    $('#host-room').hidden = mode !== 'ffa';
    $('#invite-actions').hidden = !!ffa;
    $('#ffa-room').hidden = !ffa;
    if (!ffa) return;
    const slots = $('#ffa-slots'), actions = $('#ffa-actions');
    slots.innerHTML = '';
    actions.innerHTML = '';
    for (let i = 0; i < ffa.max; i++) {
      const m = ffa.members[i];
      slots.append(m
        ? el('div', { class: `party-slot${m.you ? ' you' : ''}` },
          portrait(m.look, m.loadout, 48, 48, { scale: 0.75, feet: -5 }),
          el('b', { text: m.name }), el('small', { text: i === 0 ? 'Host' : m.you ? 'You' : 'Joined' }))
        : el('div', { class: 'party-slot empty' }, el('span', { class: 'plus', 'aria-hidden': 'true' }), el('small', { text: 'Open seat' })));
    }
    actions.append(el('span', { class: 'code', text: ffa.code }));
    if (ffa.host) {
      const start = el('button', { type: 'button', class: 'btn btn-primary', text: ffa.members.length < FFA_MIN ? `Waiting for ${FFA_MIN} players` : `Start with ${ffa.members.length} players` });
      start.disabled = ffa.members.length < FFA_MIN;
      start.addEventListener('click', () => this.send({ t: 'ffaStart' }));
      actions.append(start);
    }
    const leave = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Leave the circle' });
    leave.addEventListener('click', () => this.cancel());
    actions.append(leave);
  }

  // The seal in the middle of the gate shows what matchmaking is doing.
  paintGate() {
    const n = this.net;
    const mode = this.gateMode;
    for (const b of document.querySelectorAll('#mode-seg [data-mode]')) {
      const on = b.dataset.mode === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    }
    const seal = $('#seal');
    const big = $('#seal-big'), small = $('#seal-small'), line = $('#gate-line');
    const leaderBlocked = mode === 'team' && n.party && !n.party.leader;
    const live = this.mode === 'online' && this.match && !this.match.result;
    const searching = n.state === 'searching' && n.queueMode === mode;
    const circle = mode === 'ffa' ? n.ffa : null;
    seal.hidden = !!circle;
    seal.classList.toggle('has-code', mode === 'friendly' && !!this.roomCode && !live && n.state !== 'offline');
    seal.dataset.state = live ? 'fighting' : mode === 'self' ? 'idle' : searching ? 'searching' : n.state === 'offline' ? 'offline' : 'idle';
    $('#gate-auto-label').textContent = mode === 'self' ? 'Auto cards for your bot' : isSquad(mode) ? 'Auto cards for your lead vessel' : 'Auto cards for your vessel';
    if (live) {
      big.textContent = 'Fighting';
      small.textContent = 'Your vessel is in the ring';
      line.textContent = '';
    } else if (mode === 'self') {
      big.textContent = 'Start practice';
      small.textContent = 'Play your own bot';
      line.textContent = 'Take direct control with the same loadout as your bot. Practice only.';
    } else if (n.state === 'offline') {
      big.textContent = 'Offline';
      small.textContent = 'Try again';
      line.textContent = 'Not connected to the server. Practice fights still work.';
    } else if (circle) {
      line.textContent = circle.host
        ? `Share the code below. ${circle.members.length} of ${circle.max} players joined.`
        : `Waiting for ${circle.members[0]?.name || 'the host'} to start.`;
    } else if (mode === 'friendly') {
      big.textContent = this.roomCode || 'Make a code';
      small.textContent = this.roomCode ? 'Cancel invite' : 'Invite a friend';
      line.textContent = 'Unrated duel. Share a four-letter code or join a friend.';
    } else if (searching) {
      big.textContent = clock(Date.now() - n.since);
      small.textContent = 'Stop looking';
      if (mode === 'ffa') {
        const waiting = n.waiting.ffa || 1;
        line.textContent = `Looking for a rated free-for-all. ${waiting} waiting. After 20 seconds, saved bots can fill the empty places.`;
      } else {
        const others = Math.max(0, (n.waiting[mode] || 0) - (n.party?.members.length || 1));
        line.textContent = `Looking for a ${MODE_NAME[mode]}. ${others ? `${others} other${others === 1 ? '' : 's'} looking too.` : 'Nobody else is looking yet.'}${Date.now() - n.since > 6000 ? ' If nobody turns up within 20 seconds, another player\'s saved bot steps in and the fight still counts. If none fits, you fight a house rival unrated.' : ''}`;
      }
    } else if (isSquad(mode)) {
      const size = this.squadSize;
      const short = size - this.squadPicks().length;
      big.textContent = short > 0 ? 'Draft a squad' : 'Find a fight';
      small.textContent = short > 0 ? `${short} pick${short === 1 ? '' : 's'} to go` : `${size} against ${size}`;
      line.textContent = short > 0
        ? `Rated. Draft ${size} vessels below, then face another player's squad.`
        : `Rated. ${n.waiting[mode] || 0} looking for a ${size}v${size} squad fight.`;
    } else if (mode === 'ffa') {
      big.textContent = 'Find a fight';
      small.textContent = 'Everyone for themselves';
      line.textContent = `Rated. ${FFA_MIN} fighters to start, up to ${FFA_MAX} in an invite circle.`;
    } else {
      big.textContent = leaderBlocked ? 'Ready' : 'Find a fight';
      small.textContent = leaderBlocked ? 'Your leader starts' : mode === 'team' ? 'Two against two' : 'One against one';
      const looking = Object.values(n.waiting).reduce((sum, count) => sum + count, 0);
      const { mind } = this.app.character;
      line.textContent = !mind.rounds && !mind.combat
        ? 'Its mind is fresh. It can learn here or in Train.'
        : `${n.online || 1} online, ${looking} looking, ${n.fights || 0} fight${n.fights === 1 ? '' : 's'} in the ring.`;
    }
    const blocked = this.app.combatBlock('fight');
    if (blocked) line.textContent = blocked;
    $('#seal-core').disabled = !!leaderBlocked || !!live || (!!blocked && !searching && !this.roomCode);
  }

  tickGate() {
    if (this.app.active === 'fight' && !$('#squad-draft').hidden && this.squadPoolSize !== this.squadPool().length) {
      this.squadPoolSize = this.squadPool().length;
      this.renderSquad();
    }
    if (this.net.state === 'searching' && this.app.active === 'fight') this.paintGate();
  }

  renderParty() {
    const n = this.net, { vessel } = this.app.character;
    const slots = $('#party-slots'), actions = $('#party-actions');
    slots.innerHTML = '';
    const members = n.party?.members?.length ? n.party.members : [{ name: vessel.name, owner: this.app.username, look: vessel.look, loadout: vessel.loadout, rating: n.profile?.rating ?? 1000, you: true }];
    for (let i = 0; i < 2; i++) {
      const m = members[i];
      const status = m ? `${m.you ? 'You' : 'Partner'}, ${m.rating}` : n.party ? `Share code ${n.party.code}` : 'Invite a friend to fight as a pair';
      slots.append(partySlot(m, status));
    }
    $('#party-code').textContent = n.party?.code ? `Code ${n.party.code}` : '';
    actions.replaceChildren(...partyInviteControls({
      code: n.party?.code,
      onCreate: () => this.withServer(() => this.send({ t: 'partyCreate' })),
      onJoin: (code) => this.withServer(() => this.send({ t: 'partyJoin', code })),
      onLeave: () => this.send({ t: 'partyLeave' }),
    }));
    $('#party-share').replaceChildren(el('button', { type: 'button', class: 'btn btn-quiet', text: `Share ${vessel.name}`, title: `Make a link that lets a friend fight ${vessel.name} without an account`,
      onclick: () => this.withServer(() => { this.hello(); this.send({ t: 'link' }); }) }));
  }

  renderStanding() {
    const host = $('#standing');
    const p = this.net.profile, { vessel } = this.app.character;
    host.innerHTML = '';
    const rating = p?.rating ?? 1000;
    const tier = tierOf(rating);
    const fights = p?.fights || 0;
    const rate = fights ? Math.round((p.wins / fights) * 100) : 0;
    host.append(
      el('div', { class: 'standing-top' },
        portrait(vessel.look, vessel.loadout, 96, 104, { scale: 1.2, feet: 6 }),
        el('div', { class: 'standing-name' },
          el('h2', { text: this.app.username }),
          el('p', { class: 'tier', html: `<b>${tier.name}</b> ${p?.rank ? `ranked ${p.rank} of ${p.players}` : 'unranked until its first rated fight'}` }),
          el('p', { class: 'rating', text: String(rating) }),
        )),
      el('dl', { class: 'lobby-stats' },
        el('dt', { text: 'Record' }), el('dd', { text: fights ? `${p.wins} won, ${p.losses} lost, ${p.draws} drawn` : 'No rated fights yet' }),
        el('dt', { text: 'Win rate' }), el('dd', {}, el('span', { class: 'meter' }, el('i', { style: `width:${rate}%` })), ` ${rate}%`),
        el('dt', { text: 'Knockouts' }), el('dd', { text: String(p?.kos || 0) }),
        el('dt', { text: 'Damage a fight' }), el('dd', { text: fights ? `${fmt(p.dealt / fights)} dealt, ${fmt(p.taken / fights)} taken` : '–' }),
        el('dt', { text: 'Best rating' }), el('dd', { text: String(p?.best ?? 1000) }),
        el('dt', { text: vessel.name }), el('dd', { text: this.botRecord(this.app.character)?.fights ? `${this.botRecord(this.app.character).rating}, ${tierOf(this.botRecord(this.app.character).rating).name} (this bot's own rating)` : 'No rated fights for this bot yet' }),
        el('dt', { text: 'Streak' }), el('dd', { text: !p?.streak ? 'None' : p.streak > 0 ? `${p.streak} won in a row` : `${-p.streak} lost in a row` }),
      ),
    );
    const hist = p?.history || [];
    if (hist.length) {
      host.append(el('ol', { class: 'recent', 'aria-label': 'Recent fights' }, ...hist.slice(0, 8).map((h) => el('li', { class: h.score === 1 ? 'w' : h.score === 0 ? 'l' : 'd', title: h.mode === 'defense' ? `Your bot ${h.bot} ${h.score === 1 ? 'held off' : h.score === 0 ? 'fell to' : 'drew with'} ${h.vs.join(' and ')} in the hall` : `${h.score === 1 ? 'Won' : h.score === 0 ? 'Lost' : 'Drew'} against ${h.vs.join(' and ')} (${HISTORY_NAME[h.mode] || 'duel'}, ${h.reason === 'ko' ? 'knockout' : 'time'})` },
        el('b', { text: h.score === 1 ? 'W' : h.score === 0 ? 'L' : 'D' }),
        el('span', { text: h.vs.join(' & ') }),
        el('small', { text: `${h.delta >= 0 ? '+' : '−'}${Math.abs(h.delta)}` }),
        h.replay && Date.now() - h.at < 7 * 864e5 ? el('button', { type: 'button', class: 'link', text: 'Watch', onclick: () => watchReplay(h.replay) }) : null))));
    }
  }

  renderLadder() {
    const host = $('#ladder-list');
    host.innerHTML = '';
    const me = this.net.profile?.id;
    const rows = this.net.ladder || [];
    $('#ladder-note').textContent = rows.length ? `Top ${rows.length}` : '';
    if (!rows.length) { host.append(el('li', { class: 'empty', text: 'Nobody is ranked yet. Win a rated fight to be first.' })); return; }
    for (const r of rows) {
      host.append(el('li', { class: r.id === me ? 'me' : '' },
        el('span', { class: 'rk', text: String(r.rank) }),
        r.look ? portrait(r.look, { weapon: 'sword', spell: 'blast', cloak: 'moth' }, 30, 30, { scale: 0.42, feet: -4, weapon: false }) : el('span'),
        el('span', { class: 'nm', text: r.name }),
        el('span', { class: 'tr', text: tierOf(r.rating).name }),
        el('b', { text: String(r.rating) }),
        el('small', { text: `${r.wins}–${r.losses}` })));
    }
  }


  // A vessel slot's own rating, once it has fought rated.
  botRecord(slot) { return this.net.profile?.bots?.[slot.vessel.id] || null; }
  botNote(slot) {
    const b = this.botRecord(slot);
    if (b?.fights) return `${b.rating} · ${tierOf(b.rating).name}`;
    return slot.mind.rounds ? `${fmt(slot.mind.rounds)} rounds` : 'Fresh mind';
  }

  // Your bots with their own ratings, and other players' saved bots to challenge.
  renderHall() {
    const h = this.net.hall;
    const mine = $('#hall-mine'), list = $('#hall-list');
    if (!mine) return;
    mine.innerHTML = '';
    list.innerHTML = '';
    const after = h?.after ?? 2;
    $('#hall-line').textContent = `Each bot keeps its own rating. After ${after} rated fights it is saved here. You may duel each saved bot once a day, and the hall picks which one at random: its rating, and some of yours, ride on it.`;
    const rows = h?.mine || [];
    const owner = this.app.username;
    if (!rows.length) mine.append(el('li', { class: 'empty', text: 'Your bots have no rated fights yet.' }));
    for (const b of rows) {
      mine.append(el('li', { class: 'me' },
        b.look ? portrait(b.look, b.loadout || { weapon: 'sword', spell: 'blast', cloak: 'moth' }, 30, 30, { scale: 0.42, feet: -4, weapon: false }) : el('span'),
        el('span', { class: 'nm', text: b.name }, el('small', { text: `${b.wins}–${b.losses}` }), this.titlePicker(b)),
        el('span', { class: 'tr', text: tierOf(b.rating).name }),
        el('b', { text: String(b.rating) }),
        el('span', { class: `tag${b.saved ? ' saved' : ''}`, text: b.saved ? 'In the hall' : `${b.toGo} to go` })));
    }
    const others = h?.others || [];
    const left = h?.left ?? others.filter((b) => b.ready).length;
    const busy = (this.match && !this.match.result) || this.net.state === 'searching';
    const go = el('button', { type: 'button', class: 'btn', text: left ? `Duel a random bot (${left} left)` : others.length ? 'All dueled today' : 'No bots to duel', title: left ? 'The hall picks a saved bot you have not dueled today. Rated.' : !others.length ? 'Other players\u2019 bots appear here after their rated fights.' : 'You have dueled every saved bot today. They are ready again after midnight UTC.' });
    go.disabled = !left || busy;
    go.addEventListener('click', () => this.challenge());
    $('#hall-note').replaceChildren(go);
    const tab = $('#tab-hall');
    if (tab) tab.textContent = left ? `${left} to duel` : '';
    if (!others.length) list.append(el('li', { class: 'empty', text: 'No one else has a saved bot yet.' }));
    for (const b of others) {
      list.append(el('li', {},
        portrait(b.look, b.loadout || { weapon: 'sword', spell: 'blast', cloak: 'moth' }, 30, 30, { scale: 0.42, feet: -4, weapon: false }),
        el('span', { class: 'nm', text: b.name }, b.title ? el('small', { class: 'title', text: b.title }) : null, el('small', { text: `${b.owner} · ${b.wins}–${b.losses}` })),
        el('span', { class: 'tr', text: tierOf(b.rating).name }),
        el('b', { text: String(b.rating) }),
        el('span', { class: `tag${b.ready ? '' : ' saved'}`, text: b.ready ? 'Ready' : 'Dueled today' })));
    }
  }

  // Earned titles for one of your bots. The best is worn until you pick another.
  titlePicker(b) {
    if (!b.titles?.length) return el('small', { class: 'title', text: 'No title yet. Win a rated fight.' });
    const pick = el('select', { class: 'title', 'aria-label': `Title for ${b.name}`, title: TITLES.map((t) => `${t.name}: ${t.how}`).join('\n') },
      ...b.titles.map((t) => el('option', { value: t.id, text: t.name, selected: t.name === b.title })));
    pick.addEventListener('change', () => this.send({ t: 'wear', bot: b.botId, title: pick.value }));
    return pick;
  }

  renderRivalry(rivals) {
    const host = $('#rivalry');
    host.hidden = !rivals.length;
    host.replaceChildren(el('div', { class: 'panel-head' }, el('h3', { text: 'Rivalries' })),
      el('dl', { class: 'lobby-stats' }, ...rivals.flatMap((r) => [el('dt', { text: r.name }),
        el('dd', { text: `${r.wins} won, ${r.losses} lost${r.nemesis ? ' · your nemesis' : ''}` })])));
  }

  // Scars come from the ladder, not the save, so they stay out of what gets saved.
  showScars() {
    for (const slot of this.s.slots) {
      Object.defineProperty(slot.vessel.look, 'scars', { value: this.botRecord(slot)?.scars || 0, enumerable: false, configurable: true });
    }
  }

  challenge(revenge) {
    if (revenge) location.hash = '#fight';
    if (this.app.combatBlock('fight', true)) return;
    if (this.mode === 'local' && this.match && !this.match.result) return;
    if (this.net.state === 'searching' || this.roomCode || this.net.ffa) this.cancel();
    this.withServer(() => { this.hello(); this.send({ t: 'challenge', revenge }); play('pick'); });
  }

  async loadRivals() {
    try {
      const idx = await (await fetch('rivals/index.json')).json();
      this.rivals = await Promise.all(idx.map(async (r) => ({ ...(await (await fetch(`rivals/${r.file}`)).json()), id: r.id })));
    } catch (err) {
      console.warn('No house rivals found', err);
      this.rivals = [];
    }
    this.renderRivals();
    this.renderSquad();
  }

  renderRivals() {
    const host = $('#rivals');
    if (!host) return;
    host.innerHTML = '';
    const pick = $('#arena-pick');
    if (pick) {
      pick.innerHTML = '';
      for (const a of ARENAS) {
        const open = this.app.unlocked('arena', a.id);
        const b = el('button', { type: 'button', class: `${this.myArena() === a.id ? 'on' : ''}${open ? '' : ' locked'}`, title: open ? a.line : `${a.line} Unlocks at level ${unlockLevel('arena', a.id)}.`, text: open ? a.name : `${a.name} (Lv ${unlockLevel('arena', a.id)})` });
        b.addEventListener('click', () => {
          if (!open) { toast(`${a.name} unlocks at level ${unlockLevel('arena', a.id)}.`); return; }
          this.app.character.training.arena = a.id; this.app.save(true); this.renderRivals();
          if (!this.match) this.preview(this.previewRival || this.rivals[0]);
        });
        pick.append(b);
      }
    }
    const own = $('#own-rivals');
    if (own) {
      own.innerHTML = '';
      const others = this.s.slots.filter((slot) => slot !== this.app.character);
      if (!others.length) own.append(el('p', { class: 'fine', text: 'Make another vessel above the pedestal in Draft, and its mind can fight this one here.' }));
      for (const slot of others) {
        const v = slot.vessel;
        const r = { name: v.name, look: v.look, loadout: v.loadout };
        const b = lobbyCard({
          label: v.name, accent: WISP, role: 'button',
          title: `Your vessel ${v.name}. ${slot.mind.rounds ? `Trained ${fmt(slot.mind.rounds)} rounds.` : 'Fresh mind.'} Click to have ${this.app.character.vessel.name} fight it.`,
          art: (ctx, size) => { const p = idlePose(v.look, v.loadout, 0.7, -1); p.blink = false; const k = size / 80; ctx.translate(0, size * 0.52); ctx.scale(k, k); drawVessel(ctx, p, 1.7); },
          onClick: () => this.startOwn(slot),
        });
        b.addEventListener('pointerenter', () => { if (!this.match) this.preview(r); });
        b.addEventListener('focus', () => { if (!this.match) this.preview(r); });
        own.append(b);
      }
    }
    if (!this.rivals.length) { host.append(el('p', { class: 'fine', text: 'No house rivals are installed. Run npm run pretrain to make them.' })); return; }
    for (const r of this.rivals) {
      const b = lobbyCard({
        label: r.name, note: r.blurb, accent: BLOOD, role: 'button', title: `Trained ${fmt(r.rounds)} rounds. Click to fight.`,
        art: (ctx, size) => { const p = idlePose(r.look, r.loadout, 0.7, -1); p.blink = false; const k = size / 80; ctx.translate(0, size * 0.52); ctx.scale(k, k); drawVessel(ctx, p, 1.7); },
        onClick: () => this.startLocal(r),
      });
      b.addEventListener('pointerenter', () => { if (!this.match && this.previewRival !== r) this.preview(r); });
      b.addEventListener('focus', () => { if (!this.match && this.previewRival !== r) this.preview(r); });
      host.append(b);
    }
    if (!this.match && !this.previewRival && this.app.active === 'fight') this.preview(this.rivals[0]);
  }


  // ---------------------------------------------------------------- network

  connect() {
    if (this.ws && this.ws.readyState <= 1) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    try { this.ws = new WebSocket(url); } catch { this.net.state = 'offline'; this.paintGate(); return; }
    this.ws.onopen = () => { if (this.net.state === 'offline') this.net.state = 'idle'; this.hello(); this.send({ t: 'ladder' }); this.send({ t: 'hall' }); };
    this.ws.onmessage = (e) => this.onNet(JSON.parse(e.data));
    this.ws.onclose = () => {
      if (this.mode === 'online' && this.match && !this.match.result && this.app.active === 'fight') toast('Connection lost. Rejoining the fight…');
      this.net.state = 'offline';
      this.net.party = null;
      this.net.ffa = null;
      this.roomCode = null;
      this.status('');
      this.ws = null;
      if (this.app.active === 'fight') this.renderLobby();
      // Try again later; the server may simply have restarted.
      clearTimeout(this.retry);
      this.retry = setTimeout(() => this.connect(), 2000);
    };
  }

  withServer(fn) {
    if (this.ws?.readyState === 1) { fn(); return; }
    this.connect();
    setTimeout(() => { if (this.ws?.readyState === 1) fn(); else toast('Cannot reach the server right now.'); }, 700);
  }


  send(msg) {
    if (['queue', 'host', 'join', 'challenge', 'rematch', 'ffaStart'].includes(msg.t) && this.app.combatBlock('fight', true)) return;
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  hello() {
    if (this.ws?.readyState !== 1) return;
    this.sentCharacter = this.app.character;
    this.send({ t: 'hello', vessel: this.combatRoster.prepare(this.sentCharacter), ...loadId(),
      resume: this.mode !== 'local', activity: this.onlineActivity?.id, dismiss: this.dismissedActivity });
  }

  characterChanged() {
    this.renderRivals();
    if (this.net.state !== 'fighting') this.hello();
  }



  status(text, err = false) {
    const st = $('#net-status');
    st.hidden = !text;
    st.textContent = text;
    st.classList.toggle('err', err);
  }


  queue(auto = false) {
    if (this.app.combatBlock('fight', true)) return;
    if (this.mode === 'local' && this.match && !this.match.result) return;
    const mode = this.gateMode;
    if (!MODE_NAME[mode]) return;
    this.withServer(() => {
      if (this.gateMode !== mode || (this.mode === 'local' && this.match && !this.match.result)) return;
      this.hello();
      if (isSquad(mode)) {
        if (this.squadPicks().length < this.squadSize) { toast(`Draft ${this.squadSize} vessels first.`); return; }
        this.send({ t: 'queue', mode, squad: this.squadPayload() });
      } else this.send({ t: 'queue', mode });
      this.net.auto = auto;
      if (!auto) play('pick');
    });
  }

  cancel() {
    this.net.auto = false;
    this.send({ t: 'cancel' });
  }


  host() {
    if (this.app.combatBlock('fight', true)) return;
    const choice = this.gateMode;
    this.withServer(() => {
      if (this.gateMode !== choice) return;
      this.status('');
      this.hello();
      this.send({ t: 'host', mode: choice === 'ffa' ? 'ffa' : 'duel' });
    });
  }


  join(code) {
    if (this.app.combatBlock('fight', true)) return;
    if (!code.trim()) { this.status('Type the four-letter code your friend sees.', true); return; }
    const choice = this.gateMode;
    this.withServer(() => {
      if (this.gateMode !== choice) return;
      this.status('');
      this.hello();
      this.send({ t: 'join', code, mode: choice === 'ffa' ? 'ffa' : 'duel' });
    });
  }


  onNet(m) {
    if (this.today.onNet(m)) return;
    const n = this.net;
    const lobby = () => { if (this.app.active === 'fight') this.renderLobby(); };
    switch (m.t) {
      case 'welcome':
        if (m.key) saveId({ id: m.id, key: m.key });
        n.profile = m.profile;
        this.showScars();
        lobby();
        break;
      case 'online':
        n.online = m.count; n.waiting = m.waiting || n.waiting; n.fights = m.fights || 0;
        if (this.app.active === 'fight') this.paintGate();
        break;
      case 'queued':
        n.state = 'searching';
        n.queueMode = m.mode;
        n.since = m.since || Date.now();
        if (m.mode === 'team' && m.mode !== this.gateMode && this.inPair && !n.party.leader) {
          this.gateOverride = null;
          this.s.settings.queueMode = 'team';
        }
        lobby();
        break;
      case 'cancelled':
        n.state = 'idle';
        if (m.why) toast(m.why);
        lobby();
        break;
      case 'room':
        this.roomCode = m.code;
        if (this.roomCode) n.state = 'idle';
        lobby();
        break;
      case 'ffaRoom':
        n.ffa = m.code ? { code: m.code, host: m.host, max: m.max, members: m.members } : null;
        if (n.ffa) { n.state = 'idle'; this.status(''); }
        lobby();
        break;
      case 'party':
        n.party = m.code ? { code: m.code, leader: m.leader, members: m.members } : null;
        lobby();
        break;
      case 'note': toast(m.text); break;
      case 'ladder': n.ladder = m.top; if (m.me) n.profile = m.me; lobby(); break;
      case 'hall': n.hall = m; if (this.app.active === 'fight') { this.renderHall(); this.renderSquad(); } break;
      case 'error': this.status(m.text, true); toast(m.text); break;
      case 'start': this.roomCode = null; n.ffa = null; n.state = m.completed ? 'idle' : 'fighting'; this.startOnline(m); break;
      case 'resumeMissing':
        if (m.activity === this.onlineActivity?.id && !this.match?.result) {
          if (this.app.active === 'fight') toast('This fight is no longer available.');
          this.endMatchView();
        }
        break;
      case 'snap': this.onSnap(m); break;
      case 'over': this.onOver(m); break;
      case 'leftOver':
        n.profile = m.profile;
        this.showScars();
        toast(`The fight you left is over. ${outcomeText(m)}.`, 7000);
        this.send({ t: 'ladder' });
        lobby();
        break;
      case 'opponentLeft': toast(m.ally ? `${m.name || 'Your partner'} left. Their vessel keeps fighting on its usual habits.` : `${m.name || 'Your opponent'} left. Their vessel keeps fighting on its usual habits.`); break;
      case 'rematchAsked': toast(m.ffa ? `${m.name} wants to fight again.` : 'Your opponent wants a rematch.'); break;
      case 'rematchWaiting': toast(m.ffa ? `Waiting for ${m.waiting} more to accept.` : 'Waiting for your opponent to accept.'); break;
      case 'opponentGone': {
        this.rematchGone = true;
        const b = $('#rematch-btn');
        if (b) { b.disabled = true; b.textContent = this.matchMode === 'ffa' ? `Rematch needs ${FFA_MIN} players` : 'Your opponent has left'; }
        break;
      }
    }
  }


  // ---------------------------------------------------------------- matches

  showMatch() {
    const self = this.matchMode === 'self';
    $('#match').classList.toggle('self-match', self);
    $('#commands').hidden = self;
    $('#self-controls-open').hidden = !self;
    this.arena.opts.aimLines = self;
    this.arena.opts.labels = self || this.own?.length > 1;
    this.arena.opts.viewShift = 0;
    this.stopTargeting();
    this.resultShown = false;
    this.combatLearned = false;
    this.pendingEnd = null;
    $('#lobby').hidden = true;
    $('#match').hidden = false;
    $('#result').hidden = true;
    this.arena.resize();
    this.buildHud();
    this.buildSquadSwitch();
    if (!self) this.buildCommands();
    this.callout('');
    this.introBeats = [3, 2, 1];
    this.pilot = new Autopilot();
    this.syncAutoPlay();
    this.app.refreshCombat();
  }

  endMatchView() {
    if (this.mode === 'online' || this.onlineActivity) {
      this.dismissedActivity = this.onlineActivity?.id;
      this.send({ t: 'leave', activity: this.dismissedActivity });
    }
    this.onlineActivity = null;
    this.savedControls = null;
    const self = this.matchMode === 'self';
    this.selfControls.stop();
    this.arena.opts.aimLines = false;
    this.arena.opts.labels = false;
    this.match = null;
    this.view = null;
    this.mode = null;
    this.matchMode = null;
    this.own = null;
    this.cmdSide = null;
    $('#squad-switch').hidden = true;
    if (this.net.state === 'fighting') this.net.state = 'idle';
    $('#match').hidden = true;
    $('#lobby').hidden = false;
    this.renderLobby();
    this.preview(this.previewRival || this.rivals[0]);
    this.send({ t: 'ladder' });
    this.send({ t: 'hall' });
    if (self) $('#seal-core').focus({ preventScroll: true });
    this.app.checkpoint('fight', true);
    this.app.refreshCombat();
  }

  startSelf() {
    if (this.app.combatBlock('fight', true)) return;
    if (this.mode === 'online' && this.match && !this.match.result) return;
    if (this.net.state === 'searching' || this.roomCode || this.net.ffa) this.cancel();
    this.roomCode = null;
    this.status('');
    const s = this.app.character;
    const bot = structuredClone({ ...vesselForFight(s), owner: this.app.username, params: s.mind.params });
    const player = { ...bot, cards: [] };
    this.matchMode = 'self';
    this.startPractice([player, bot], s, (fighter, time) => this.selfControls.action(fighter, time));
    this.selfControls.start(bot.loadout);
    this.app.checkpoint('fight');
  }

  startLocal(rival) {
    if (this.app.combatBlock('fight', true)) return;
    const s = this.app.character;
    if (this.net.state === 'searching' || this.roomCode || this.net.ffa) this.cancel();
    const me = { ...vesselForFight(s), owner: this.app.username, params: s.mind.params.slice() };
    const foe = { name: rival.name, look: rival.look, loadout: rival.loadout, cards: rival.cards, rules: rival.rules, params: decodeParams(rival.params), rounds: rival.rounds };
    if (!foe.params) { toast(`${rival.name} could not be loaded.`); return; }
    this.matchMode = 'duel';
    this.rival = rival;
    this.ownFoe = null;
    this.startPractice([me, foe], s);
    this.app.checkpoint('fight');
  }

  // Your active vessel against another of your own vessel slots, both minds fighting.
  startOwn(slot) {
    if (this.app.combatBlock('fight', true)) return;
    const s = this.app.character;
    if (slot === s || !this.s.slots.includes(slot)) return;
    if (this.net.state === 'searching' || this.roomCode || this.net.ffa) this.cancel();
    const me = { ...vesselForFight(s), owner: this.app.username, params: s.mind.params.slice() };
    const foe = { ...vesselForFight(slot), owner: this.app.username, params: slot.mind.params.slice() };
    this.matchMode = 'duel';
    this.rival = null;
    this.ownFoe = slot;
    this.startPractice([me, foe], s);
    this.app.checkpoint('fight');
  }

  startPractice(vessels, slot, playerAction = null) {
    this.battleId = newActivityId();
    played('fight', playerAction ? 'self' : 'practice');
    const match = new Match({ vessels, seed: (Math.random() * 1e9) | 0, playerAction, learn: [playerAction ? 1 : 0], arena: this.myArena() });
    this.openPractice(match, combatContext(slot));
  }

  openPractice(match, context) {
    this.mode = 'local';
    this.side = 0;
    this.cmdSide = 0;
    this.own = [0];
    this.vessels = match.vessels;
    this.planVessels = this.vessels;
    this.rated = false;
    this.combatContext = context;
    this.match = match;
    this.battleTime = performance.now();
    this.view = match.world;
    this.coach = match.playerAction ? null : { t: 2 + Math.random() * 2 };
    this.arena.opts.mine = 0;
    this.arena.setArena(match.arena);
    this.setCardArt();
    this.arena.setWorld(this.view);
    this.arena.reset(true);
    this.showMatch();
  }

  captureActivity() {
    const dismissed = this.dismissedActivity;
    if (this.mode !== 'local' || !this.match) return this.onlineActivity
      ? { ...this.onlineActivity, dismissed } : dismissed ? { dismissed } : null;
    return {
      battle: captureBattle(this.match), id: this.battleId, mode: this.matchMode,
      study: captureCombatContext(this.combatContext),
      ownFoe: this.ownFoe?.vessel.id, rival: this.rival?.id,
      controls: this.selfControls.dialog.open ? this.selfControls.preFight : this.savedControls,
      coach: this.coach, pilotT: this.pilot.t,
      simulatedAt: battleTimestamp(this.battleTime),
      manualFor: this.manualUntil ? Math.max(0, this.manualUntil - this.battleTime) : 0, dismissed,
    };
  }

  restoreActivity(saved) {
    if (this.match) return;
    this.dismissedActivity = saved.dismissed;
    if (saved.online) { this.onlineActivity = saved; return; }
    if (!saved.id && saved.dismissed) return;
    if (!saved.id || !['duel', 'self'].includes(saved.mode)) throw new Error('Invalid practice checkpoint');
    const self = saved.mode === 'self';
    const action = self ? (fighter, time) => this.selfControls.action(fighter, time) : null;
    const match = restoreBattle('fight', saved.battle, action);
    this.battleId = saved.id;
    this.matchMode = saved.mode;
    this.ownFoe = saved.ownFoe ? this.s.slots.find((item) => item.vessel.id === saved.ownFoe) : null;
    this.rival = self || this.ownFoe ? null : { ...saved.battle.vessels[1], id: saved.rival };
    this.openPractice(match, restoreCombatContext(this.s, saved.study));
    this.coach = saved.coach;
    this.pilot.t = saved.pilotT;
    this.battleTime = restoreBattleTime(saved.controls == null ? saved.simulatedAt : null);
    this.manualUntil = saved.manualFor ? this.battleTime + saved.manualFor : 0;
    this.paintAutoPlay();
    if (self && !match.result) {
      const active = this.app.active === 'fight';
      if (!active) this.savedControls = saved.controls;
      this.selfControls.start(this.vessels[1].loadout, active ? saved.controls ?? null : null);
    }
    if (match.result) this.showResult(match.result);
  }


  startOnline(m) {
    if (!m.completed && this.app.combatBlock('fight', true)) {
      this.net.state = 'idle';
      this.send({ t: 'leave', activity: m.activity });
      return;
    }
    if (m.resumed && this.mode === 'local') return;
    if (m.completed && this.match?.result && this.onlineActivity?.id === m.activity) return;
    const previous = this.onlineActivity?.id === m.activity ? this.onlineActivity : null;
    const studyIds = (m.studies || [m.study]).filter(Boolean);
    if (!previous || !this.onlineContexts) {
      this.onlineContexts = new Map(studyIds.map((study) => [study, m.resumed
        ? restoreCombatContext(this.s, previous?.studies?.[study]) : this.combatRoster.get(study)]));
    }
    const studies = Object.fromEntries(Array.from(this.onlineContexts, ([id, context]) => [id, captureCombatContext(context)]));
    this.onlineActivity = { online: true, id: m.activity, studies };
    this.dismissedActivity = null;
    this.gateOverride = m.mode === 'friendly' ? 'friendly' : null;
    if (m.mode === 'ffa') this.s.settings.queueMode = 'ffa';
    this.mode = 'online';
    this.side = m.side;
    this.cmdSide = m.side;
    this.own = Array.isArray(m.own) && m.own.length ? m.own : [m.side];
    this.matchMode = m.mode;
    this.vessels = m.vessels;
    this.planVessels = m.vessels.map((v) => ({ ...v, params: decodeParams(v.params) }));
    this.lastSnapK = m.snap.k;
    this.rated = m.rated !== false && m.mode !== 'friendly';
    this.vsBots = !!m.vsBots;
    this.rematchGone = false;
    this.view = viewFromSnapshot(m.snap, m.vessels, null, m.arena || 'grove');
    this.view.fighters.forEach((f) => { f.tx = f.x; f.ty = f.y; f.taim = f.aim; });
    this.match = { online: true, phase: m.snap.ph, result: null };
    this.combatContext = this.onlineStudy(m.study);
    this.selfControls.stop();
    this.arena.opts.mine = m.side;
    // Six vessels are hard to tell apart without their names over them.
    this.arena.opts.labels = this.own.length > 1;
    this.arena.setArena(m.arena || 'grove');
    this.setCardArt();
    this.arena.setWorld(this.view);
    this.arena.reset(true);
    this.status('');
    this.showMatch();
    this.app.checkpoint('fight');
    if (m.resumed && !location.hash) location.hash = '#fight';
    if (m.completed) return;
    if (!m.resumed) played('fight', m.mode);
    if (this.app.active === 'fight') play('pick');
    if (m.resumed && this.app.active === 'fight') {
      toast('Back in the fight. Your vessel kept fighting while you were away.', 4000);
    } else if (m.mode === 'daily') toast('Today\'s challenge. Your best score of three tries counts.', 4000);
    else if (!m.resumed && this.vsBots) toast('Nobody else was looking, so a house rival stepped in. This fight is unrated.', 5000);
    const ghosts = m.vessels.filter((v) => v.ghost);
    if (ghosts.length && m.mode !== 'challenge' && !m.resumed) toast(`Nobody else was looking, so ${ghosts.length === 1 ? `${who(ghosts[0])} stepped` : 'saved bots stepped'} in. This fight is rated.`, 5000);
    if (m.mode === 'challenge' && !m.resumed) {
      const foe = m.vessels.find((v) => v.team !== m.team);
      toast(`A rated duel against ${foe ? who(foe) : 'a saved bot'}${foe?.botRating ? `, rated ${foe.botRating}` : ''}.`, 5000);
    }
  }


  onSnap(m) {
    if (this.mode !== 'online' || !this.view || this.match.result) return;
    const v = this.view;
    const prev = v.fighters.map((f) => ({ x: f.x, y: f.y, aim: f.aim }));
    viewFromSnapshot(m.s, this.vessels, v);
    // Keep drawing from where we were and glide toward the new state.
    v.fighters.forEach((f, i) => {
      f.tx = f.x; f.ty = f.y; f.taim = f.aim;
      const jump = Math.hypot(f.tx - prev[i].x, f.ty - prev[i].y) > 140;
      if (!jump) { f.x = prev[i].x; f.y = prev[i].y; f.aim = prev[i].aim; }
    });
    this.match.phase = m.s.ph;
    // Snapshots keep arriving on other screens and in hidden tabs, so online auto cards run from here.
    const dt = Math.max(0, m.s.k - (this.lastSnapK ?? m.s.k)) / 60;
    this.lastSnapK = m.s.k;
    if (dt) this.autoplayTick(dt);
    if (m.e.length) {
      // Events refer to current positions, so place fighters first.
      const saved = v.fighters.map((f) => [f.x, f.y]);
      v.fighters.forEach((f) => { f.x = f.tx; f.y = f.ty; });
      this.arena.onEvents(m.e);
      this.handleEvents(m.e);
      v.fighters.forEach((f, i) => { [f.x, f.y] = saved[i]; });
    }
  }

  onOver(m) {
    if (this.mode !== 'online' || !this.match || this.match.result || m.activity !== this.onlineActivity?.id) return;
    this.net.state = 'idle';
    if (this.leaveDialog.open) this.leaveDialog.close('');
    if (m.profile) { this.net.profile = m.profile; this.showScars(); }
    this.showResult(m.result, m);
    if (this.sentCharacter !== this.app.character) this.hello();
    if (this.app.active !== 'fight') {
      // It fought while you were elsewhere: tell you, and keep the result for later.
      toast(`${outcomeText(m, ' in the ring')}.`, 5000);
    }
  }

  onlineStudy(study) { return this.onlineContexts.get(study); }


  setCardArt() {
    this.arena.opts.cardNames = this.vessels.map((v) => (v.cards || []).map((c) => c.name));
    this.arena.opts.cardSigils = this.vessels.map((v) => (v.cards || []).map((c) => c.sigil));
  }

  // ---------------------------------------------------------------- HUD

  buildHud() {
    const v = this.vessels;
    const self = this.matchMode === 'self';
    const myTeam = v[this.side].team ?? this.side;
    const team = (i) => v[i].team ?? i;
    this.hudFor = [];
    for (const [cls, mine] of [['#hud-me', true], ['#hud-foe', false]]) {
      const host = $(cls);
      host.innerHTML = '';
      const ids = v.map((_, i) => i).filter((i) => (team(i) === myTeam) === mine).sort((a, b) => (a === this.side ? -1 : b === this.side ? 1 : a - b));
      host.classList.toggle('pair', ids.length === 2);
      host.classList.toggle('crowd', ids.length > 2);
      for (const i of ids) {
        const unit = el('div', { class: `hud-unit${i === this.side ? ' self' : ''}` },
          el('div', { class: 'hud-portrait' }, portrait(v[i].look, v[i].loadout, 64, 64, { scale: 0.95, feet: -8, weapon: false })),
          el('div', { class: 'hud-name', text: self && !mine ? `Bot · ${v[i].name}` : v[i].name },
            !self && v[i].owner && v[i].owner !== v[i].name ? el('span', { class: 'owner hud-owner', text: v[i].ghost ? `${v[i].owner}'s saved bot` : v[i].owner }) : null,
            v[i].title ? el('span', { class: 'owner hud-owner title', text: v[i].title }) : null),
          el('div', { class: 'hearts', html: heartsHTML(v[i].maxHp || MAX_HP, v[i].maxHp || MAX_HP, mine ? '#e0a22e' : '#c4263d') }),
          el('div', { class: 'spirit' }, el('i')),
          self ? el('div', { class: 'hud-values' }) : null,
          self ? el('div', { class: 'hud-spell' }) : null,
          el('div', { class: 'hud-card', hidden: self && mine }),
        );
        host.append(unit);
        this.hudFor[i] = unit;
      }
    }
    this.lastHp = v.map((x) => x.maxHp || MAX_HP);
  }


  buildCommands() {
    renderCommandCards($('#commands'), this.vessels[this.cs].cards || [], (i) => this.pick(i, false));
    this.paintCommands();
  }

  // Calling a card. Cards that need a place either use the spot under the
  // cursor (keyboard) or wait for a click on the ground.
  pick(i, fromKey) {
    if (!this.match || this.match.result) return;
    this.holdAutoplay();
    const card = this.vessels[this.cs].cards?.[i];
    if (i >= 0 && needsSpot(card)) {
      if (fromKey && this.pointer) { this.stopTargeting(); this.command(i, this.pointer); return; }
      if (this.targeting?.card === i) { this.stopTargeting(); return; }
      this.startTargeting(i);
      play('pick');
      return;
    }
    this.stopTargeting();
    this.command(i === this.activeCard() ? -1 : i);
  }

  activeCard() {
    return this.view?.fighters[this.cs]?.cmd ?? -1;
  }

  command(i, at = null, side = this.cs) {
    if (!this.match || this.match.result) return;
    if (this.mode === 'local') this.match.setCommand(side, i, at?.x, at?.y);
    else {
      this.send({ t: 'cmd', card: i, x: at?.x, y: at?.y, ...(side !== this.side && { side }) });
      const f = this.view.fighters[side];
      f.cmd = i;
      const t = cardTarget(this.vessels[side].cards?.[i]);
      if (at && t === 'spot') f.mark = { x: at.x, y: at.y };
      else if (i < 0 || t === 'none') f.mark = null;
    }
    play(at ? 'mark' : 'card');
    this.paintCommands();
  }

  paintCommands() {
    const cur = this.activeCard();
    for (const b of $('#commands').children) {
      const on = +b.dataset.card === cur;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }

  onKey(e) {
    if (this.app.active !== 'fight' || !this.match || $('#match').hidden || this.matchMode === 'self' || e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape' && this.targeting) { this.stopTargeting(); return; }
    if (e.key === 'Tab' && this.own?.length > 1 && !this.match.result) {
      e.preventDefault();
      this.cycleSquad(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key >= '1' && e.key <= '4') {
      const i = +e.key - 1;
      if (i < (this.vessels[this.cs].cards?.length || 0)) this.pick(i, true);
    } else if (e.key === '0' || e.key === '`') this.pick(-1, true);
  }

  // ---------------------------------------------------------------- squad switching

  buildSquadSwitch() {
    const host = $('#squad-switch');
    host.innerHTML = '';
    host.hidden = !(this.own?.length > 1);
    if (host.hidden) return;
    this.own.forEach((side, n) => {
      const v = this.vessels[side];
      const b = el('button', { type: 'button', role: 'radio', title: `Call cards for ${v.name}` },
        portrait(v.look, v.loadout, 30, 30, { scale: 0.5, feet: -3, weapon: false }),
        el('span', { text: v.name }), el('kbd', { text: n === 0 ? 'Lead' : '' }));
      b.dataset.side = side;
      b.addEventListener('click', () => this.commandSeat(side));
      host.append(b);
    });
    this.paintSquadSwitch();
  }

  paintSquadSwitch() {
    const host = $('#squad-switch');
    if (host.hidden) return;
    for (const b of host.children) {
      const side = +b.dataset.side;
      const on = side === this.cs;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
      b.classList.toggle('down', this.view?.fighters[side]?.st === 'dead');
    }
  }

  commandSeat(side) {
    if (!this.own?.includes(side) || side === this.cs) return;
    this.stopTargeting();
    this.cmdSide = side;
    this.buildCommands();
    this.paintSquadSwitch();
    play('card');
  }

  // Tab skips vessels that are already down.
  cycleSquad(dir) {
    const own = this.own;
    const at = own.indexOf(this.cs);
    for (let k = 1; k <= own.length; k++) {
      const side = own[(at + dir * k + own.length * k) % own.length];
      if (this.view?.fighters[side]?.st !== 'dead') { this.commandSeat(side); return; }
    }
  }

  callout(text, red = false) {
    const c = $('#callout');
    c.textContent = text;
    c.classList.remove('show', 'red');
    if (!text) return;
    void c.offsetWidth;
    c.classList.add('show');
    c.classList.toggle('red', red);
  }

  handleEvents(events, present = true) {
    for (const e of events) {
      if (present && e.type === 'begin') this.callout('Begin');
      else if (present && e.type === 'ringMoves') { this.callout('The ring closes', true); }
      else if (present && e.type === 'sudden') this.callout('Sudden death', true);
      else if (e.type === 'end' && this.mode === 'local') {
        this.pendingEnd = { result: e, at: 2.4 };
      }
    }
  }

  updateHud(dt) {
    const v = this.view;
    if (!v) return;
    const self = this.matchMode === 'self';
    v.fighters.forEach((f, i) => {
      const host = this.hudFor[i];
      if (!host) return;
      const hp = Math.max(0, f.hp);
      if (Math.abs(hp - this.lastHp[i]) > 0.01) {
        const ally = (this.vessels[i].team ?? i) === (this.vessels[this.side].team ?? this.side);
        host.querySelector('.hearts').innerHTML = heartsHTML(hp, this.vessels[i].maxHp || MAX_HP, ally ? '#e0a22e' : '#c4263d');
        host.classList.toggle('down', hp <= 0);
        if (hp < this.lastHp[i]) {
          const svgs = host.querySelectorAll('.hearts svg');
          const idx = Math.min(svgs.length - 1, Math.floor(hp / ((this.vessels[i].maxHp || MAX_HP) / HEARTS)));
          svgs[idx]?.classList.add('lost');
        }
        this.lastHp[i] = hp;
      }
      host.querySelector('.spirit i').style.width = `${Math.max(0, Math.min(100, 100 * f.spirit / SPIRIT_MAX))}%`;
      const card = this.vessels[i].cards?.[f.cmd]?.name ?? USUAL_CARD.name;
      const cardEl = host.querySelector('.hud-card');
      if (self) {
        const cost = spellCost(f);
        const charged = f.st === 'free' && f.spellCd <= 0 && f.spirit >= cost && !(f.silenceT > 0);
        const status = f.st === 'dead' ? 'Down'
          : f.st === 'cast' || f.st === 'dash' ? 'Casting'
          : f.silenceT > 0 ? `Silenced ${f.silenceT.toFixed(1)}s`
          : f.spellCd > 0 ? `Cooldown ${f.spellCd.toFixed(1)}s`
          : f.spirit < cost ? `Charging · needs ${Math.ceil(cost)} spirit`
          : charged ? 'Ready' : 'Charged';
        const spell = host.querySelector('.hud-spell');
        const spellText = `${f.spell.name} · ${status}`;
        const hpSpirit = `HP ${Math.ceil(hp)}/${f.maxHp} · Spirit ${Math.floor(f.spirit)}/${SPIRIT_MAX}`;
        const values = host.querySelector('.hud-values');
        if (values.textContent !== hpSpirit) values.textContent = hpSpirit;
        if (spell.textContent !== spellText) spell.textContent = spellText;
        spell.classList.toggle('ready', charged);
        const cardText = `Playing ${card}`;
        if (i !== this.side && cardEl.textContent !== cardText) cardEl.textContent = cardText;
      } else {
        if (cardEl.textContent !== `Playing ${card}`) cardEl.replaceChildren('Playing ', el('b', { text: card }));
      }
    });
    const phase = this.mode === 'local' ? this.match.phase : v.phase;
    const left = this.mode === 'local' ? this.match.timeLeft : v.timeLeft;
    const clock = $('#clock');
    clock.textContent = phase === 'sudden' ? '0' : String(Math.ceil(left ?? FIGHT.limit));
    clock.classList.toggle('hurry', phase === 'sudden' || (left ?? 99) <= 10);
    let note = '';
    const fightT = FIGHT.limit - (left ?? FIGHT.limit);
    if (phase === 'intro') note = self ? 'Get ready' : 'Minds waking up';
    else if (phase === 'sudden') note = 'The ring collapses';
    else if (fightT < FIGHT.ringStart) note = `Ring closes in ${Math.ceil(FIGHT.ringStart - fightT)}`;
    else if (v.borderR > FIGHT.ringTo + 1) note = 'The ring is closing';
    else note = 'The ring is at its smallest';
    $('#clock-note').textContent = note;
    // Countdown beats during the intro.
    if (phase === 'intro' && !(self && this.selfControls.dialog.open)) {
      const t = this.mode === 'local' ? this.match.world.time : v.time;
      const beat = Math.ceil(FIGHT.intro - 0.2 - t);
      if (beat >= 1 && beat <= 3 && this.introBeats.includes(beat)) {
        this.introBeats = this.introBeats.filter((b) => b !== beat);
        this.callout(String(beat));
        play('tick');
      }
    }
    if (!self) this.paintCommands();
    if (this.own?.length > 1) {
      this.hudFor.forEach((unit, i) => unit?.classList.toggle('commanded', i === this.cs));
      this.paintSquadSwitch();
    }
  }

  // Rivals call their own cards, the way a player might.
  coachRival(dt) {
    const c = this.coach;
    if (!c || !this.match || this.match.phase === 'intro' || this.match.result) return;
    c.t -= dt;
    if (c.t > 0) return;
    c.t = 2.5 + Math.random() * 3;
    const w = this.match.world;
    const me = w.fighters[1], foe = w.fighters[0];
    const cards = this.vessels[1].cards || [];
    const find = (name) => cards.findIndex((x) => x.name === name);
    let pick = -1;
    const low = me.hp < me.maxHp * 0.35;
    if (low && me.hp < foe.hp && find('Guard') >= 0) pick = find('Guard');
    else if (w.borderR < 300 && find('Drive there') >= 0 && Math.random() < 0.6) pick = find('Drive there');
    else if (w.borderR < 280 && find('Hold center') >= 0 && Math.hypot(me.x, me.y) > w.borderR * 0.6) pick = find('Hold center');
    else if (me.hp > foe.hp + 25 && find('Press') >= 0) pick = find('Press');
    else if (Math.random() < 0.4 && cards.length) pick = Math.floor(Math.random() * cards.length);
    let x, y;
    if (pick >= 0 && needsSpot(cards[pick])) {
      // Hold a spot near the middle, on its own side.
      x = me.x * 0.35 + (Math.random() - 0.5) * 80; y = me.y * 0.35 + (Math.random() - 0.5) * 80;
    }
    this.match.setCommand(1, pick, x, y);
  }

  // ---------------------------------------------------------------- results

  recordResult(result, team, online = this.mode === 'online') {
    const s = this.s;
    const won = result.winner === team, draw = result.winner < 0;
    if (draw) s.record.draws++; else if (won) s.record.wins++; else s.record.losses++;
    this.app.save();
    const ranked = online && this.rated !== false;
    // Ranked pays well, and a win streak pays more for each win in a row.
    const streak = won ? Math.min(XP.rankedStreakMax, Math.max(0, (this.net.profile?.streak ?? 1) - 1)) : 0;
    this.lastStreakXp = ranked ? streak * XP.rankedStreak : 0;
    const xp = ranked ? XP.ranked + (won ? XP.rankedWin : 0) + this.lastStreakXp
      : XP.practice + (won ? XP.practiceWin : 0);
    this.lastXp = this.app.gainXp(xp, ranked ? 'fight' : 'practice');
  }

  myArena() {
    const a = this.app.character.training.arena;
    return this.app.unlocked('arena', a) ? a : 'grove';
  }

  showResult(result, extra = {}) {
    if (!this.match && !extra.team && extra.team !== 0) return;
    if (this.resultShown) return;
    if (this.match) this.match.result = result;
    this.app.refreshCombat();
    this.resultShown = true;
    const v = this.vessels;
    const self = this.matchMode === 'self';
    const myTeam = extra.team ?? v[this.side].team ?? this.side;
    const won = result.winner === myTeam, draw = result.winner < 0;
    if (this.mode === 'local') {
      const receipt = this.app.settleBattle(this.battleId, () => {
        const lessons = this.match.experience.lessonsFor(self ? 1 : 0);
        const learned = this.app.learnCombat(this.combatContext, lessons);
        if (!self) this.recordResult(result, myTeam);
        return { learned, xp: self ? 0 : this.lastXp };
      });
      this.lastXp = receipt.xp;
      this.lastStreakXp = 0;
      this.combatLearned = receipt.learned;
    } else {
      const receipt = this.app.settleBattle(this.onlineActivity.id, () => {
        let learned = false;
        if (Array.isArray(extra.squadLessons)) {
          for (const { study, lessons } of extra.squadLessons) {
            if (this.app.learnCombat(this.onlineStudy(study), lessons)) learned = true;
          }
        } else learned = this.app.learnCombat(this.combatContext, extra.lessons);
        this.recordResult(result, myTeam);
        return { learned, xp: this.lastXp, streakXp: this.lastStreakXp };
      });
      this.combatLearned = receipt.learned;
      this.lastXp = receipt.xp;
      this.lastStreakXp = receipt.streakXp;
    }
    if (self) {
      this.selfControls.stop();
      $('#self-controls-open').hidden = true;
    }
    if (this.app.active === 'fight') play(draw ? 'tick' : won ? 'win' : 'lose');
    const team = (i) => v[i].team ?? i;
    const order = v.map((_, i) => i).sort((a, b) => (team(a) === myTeam ? 0 : 1) - (team(b) === myTeam ? 0 : 1) || a - b);
    const foes = order.filter((i) => team(i) !== myTeam);
    const ffa = this.matchMode === 'ffa';
    const champ = v.findIndex((_, i) => team(i) === result.winner);
    const why = self && draw ? 'Both fighters went down.'
      : ffa
      ? draw ? 'Nobody was left standing.'
        : result.reason === 'ko'
          ? `${won ? 'Your vessel was' : `${v[champ]?.name} was`} the last one standing, at ${result.time} seconds.`
          : `Time ran out. ${won ? 'Your vessel' : v[champ]?.name} had the most health left.`
      : result.reason === 'ko'
      ? `${won ? foes.map((i) => v[i].name).join(' and ') : 'Your side'} went down at ${result.time} seconds.`
      : `Time ran out. ${won ? 'Your side' : 'Their side'} had more health left.`;
    const st = result.stats;
    const cols = order.length;
    const xpProgress = this.app.level >= MAX_LEVEL ? ` · Level ${MAX_LEVEL} cap reached` : ` toward level ${this.app.level + 1}`;
    const row = (label, f) => [el('span', { text: label }), ...order.map((i) => el('b', { text: String(f(st[i])) }))];
    const box = el('div', { class: 'result-box frame' },
      el('h2', { class: draw ? '' : won ? 'win' : 'lose', text: draw ? 'Draw' : won ? (ffa ? 'Last one standing' : 'Victory') : 'Defeat' }),
      el('p', { class: 'why', text: why }),
      this.matchMode === 'daily' ? el('p', { class: 'delta up', html: `Score <b>${extra.score ?? 0}</b>` })
        : this.mode === 'online' && !this.rated
        ? el('p', { class: 'delta', text: this.vsBots ? 'Unrated: fights with house rivals do not change your rating or record.' : 'Friendly: no rating change and nothing added to your record.' })
        : extra.delta !== undefined && this.mode === 'online' && this.rated
        ? el('p', { class: `delta ${extra.delta >= 0 ? 'up' : 'down'}`, html: `Rating <b>${extra.delta >= 0 ? '+' : '−'}${Math.abs(extra.delta)}</b> to ${this.net.profile?.rating ?? ''}, ${tierOf(this.net.profile?.rating ?? 1000).name}${extra.repeat ? `<br><small>Worth ${Math.round(Math.max(0.1, 0.6 ** extra.repeat) * 100)}%: fight ${extra.repeat + 1} against them in a day. Repeat fights count for less.</small>` : ''}` })
        : null,
      // Each of your bots in the fight moves its own rating.
      ...(this.mode === 'online' && this.rated ? (extra.bots || []).map((b) => el('p', { class: `delta ${b.delta >= 0 ? 'up' : 'down'}`, html: `${b.name}: <b>${b.delta >= 0 ? '+' : '−'}${Math.abs(b.delta)}</b> to ${b.rating}${b.savedNow ? '<br><small>Saved to the hall. Other players can now duel it once each.</small>' : b.toGo ? `<br><small>${b.toGo} more rated ${b.toGo === 1 ? 'fight' : 'fights'} until it is saved to the hall.</small>` : ''}` })) : []),
      self ? null
        : el('p', { class: 'xp-gain', html: `<b>+${this.lastXp || 0} XP</b>${xpProgress}${this.lastStreakXp ? `, ${Math.round(this.lastStreakXp * XP_MULT)} of it for your win streak` : ''}` }),
      (extra.learned ?? this.combatLearned) ? el('p', { class: 'xp-gain', text: 'Your vessel learned from this fight.' }) : null,
      el('div', { class: 'result-table', style: `grid-template-columns: 1fr repeat(${cols}, auto)` },
        el('span', { class: 'h' }), ...order.map((i) => el('b', { class: `h${team(i) === myTeam ? ' ally' : ' foe'}`, text: v[i].name, title: v[i].owner ? `${v[i].name}, ${v[i].owner}'s bot` : v[i].name })),
        ...row('Damage dealt', (x) => Math.round(x.dealt)),
        ...row('Knockouts', (x) => x.kos || 0),
        ...row('Melee hits', (x) => x.hits),
        ...row('Spells landed', (x) => x.spellHits),
        ...row('Burned by the ring', (x) => Math.round(x.burned)),
        ...row('Cards called', (x) => x.cards),
      ),
    );
    const buttons = el('div', { class: 'row' });
    if (this.mode === 'local') {
      const again = el('button', { type: 'button', class: 'btn btn-primary', text: 'Fight again' });
      again.addEventListener('click', () => self ? this.startSelf() : this.ownFoe ? this.startOwn(this.ownFoe) : this.startLocal(this.rival));
      buttons.append(again);
    } else {
      if (this.matchMode === 'daily') {
        const again = el('button', { type: 'button', class: 'btn btn-primary', text: 'Try again' });
        again.addEventListener('click', () => { this.endMatchView(); this.today.startDaily(); });
        buttons.append(again);
      } else if (this.matchMode !== 'friendly' && this.matchMode !== 'challenge') {
        const find = el('button', { type: 'button', class: 'btn btn-primary', text: 'Find another fight' });
        find.addEventListener('click', () => { this.endMatchView(); this.queue(); });
        buttons.append(find);
      }
      if ((v.length === 2 || ffa) && !this.rematchGone && !['challenge', 'daily'].includes(this.matchMode) && !v.some((x) => x.ghost)) {
        const again = el('button', { type: 'button', id: 'rematch-btn', class: 'btn', text: ffa ? 'Fight again with this group' : 'Ask for a rematch' });
        again.addEventListener('click', () => { this.send({ t: 'rematch' }); again.disabled = true; });
        buttons.append(again);
      }
    }
    if (extra.replay) {
      const watch = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Watch replay' });
      watch.addEventListener('click', () => watchReplay(extra.replay));
      const share = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Share' });
      share.addEventListener('click', () => shareText({ title: 'Share this fight', note: 'Anyone can watch it for 7 days, without an account.', text: replayLink(extra.replay) }));
      buttons.append(watch, share);
    }
    const back = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Back to the gate' });
    back.addEventListener('click', () => this.endMatchView());
    buttons.append(back);
    box.append(buttons);
    // Keep a foe's mind as it was in this fight, to spar with in Train.
    const keepable = self || (this.mode === 'local' && this.ownFoe) ? [] : foes.filter((i) => v[i].params);
    if (keepable.length) {
      const spar = el('div', { class: 'row spar-row' });
      for (const i of keepable) {
        const f = v[i];
        const b = el('button', { type: 'button', class: 'btn', text: `Spar with ${f.name} in training` });
        b.addEventListener('click', () => {
          const rival = addSparring(this.app.state, f);
          if (!rival) { toast(`${f.name} could not be kept.`); return; }
          const list = this.app.character.training.partners;
          if (!list.includes(`rival:${rival.id}`)) list.push(`rival:${rival.id}`);
          this.app.save();
          b.disabled = true;
          b.textContent = `${f.name} is in training`;
          toast(`${f.name} joined your sparring partners in Train.`);
        });
        spar.append(b);
      }
      box.append(spar);
    }
    const r = $('#result');
    r.innerHTML = '';
    r.append(box);
    r.hidden = false;
    this.app.checkpoint('fight');
  }


  // ---------------------------------------------------------------- frame

  // The ring needs every frame; the lobby's little preview does not.
  get fps() { return this.match && !$('#match').hidden ? 60 : 30; }

  get controlsPaused() { return this.matchMode === 'self' && (this.selfControls.dialog.open || this.savedControls != null); }

  get backgroundBattle() {
    return this.mode === 'local' && this.match && !this.resultShown && !this.controlsPaused;
  }

  stepBattle(dt, present = true, now) {
    const events = this.match.update(dt, []);
    if (present) this.arena.onEvents(events);
    this.handleEvents(events, present);
    this.coachRival(dt);
    this.autoplayTick(dt, now);
    if (this.pendingEnd && (!present || (this.pendingEnd.at -= dt) <= 0)) {
      const { result } = this.pendingEnd;
      this.pendingEnd = null;
      this.showResult(result);
    }
  }

  frame(dt) {
    if (!this.match || $('#match').hidden) {
      if (this.previewWorld) {
        this.previewAcc = (this.previewAcc || 0) + dt;
        while (this.previewAcc >= 1 / 60) { this.previewAcc -= 1 / 60; step(this.previewWorld, [{}, {}]); }
        this.arena.frame(dt);
      }
      return;
    }
    if (this.controlsPaused) {
      this.updateHud(dt);
      this.arena.frame(dt);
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
    this.updateHud(dt);
    this.arena.frame(dt);
  }

  resize() { this.arena.resize(); }
}
