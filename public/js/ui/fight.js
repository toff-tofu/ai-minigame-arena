// Fight: matchmaking, invite codes and practice against house rivals. During
// a match the minds fight on their own; the player steers only by calling
// strategy cards, which the mind obeys as well as it was trained to.

import { WEAPONS, SPELLS, CLOAKS, MAX_HP, FIGHT, MAX_CARDS, ARENA_R } from '../sim/constants.js';
import { Match, viewFromSnapshot } from '../sim/match.js';
import { createWorld, step } from '../sim/sim.js';
import { decodeParams, encodeParams } from '../sim/brain.js';
import { Arena } from '../render/arena.js';
import { portrait, drawSigil, tarotCanvas, iconCanvas, idlePose, drawVessel, WISP, BLOOD, CANDLE, BONE } from '../render/art.js';
import { $, el, heartsHTML, tarotButton, toast, fmt } from './widgets.js';
import { vesselForFight } from '../store.js';
import { play } from '../audio.js';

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
    this.rivals = [];
    this.loadRivals();
    $('#find-match').addEventListener('click', () => this.queue());
    $('#host-room').addEventListener('click', () => this.host());
    $('#join-form').addEventListener('submit', (e) => { e.preventDefault(); this.join($('#join-code').value); });
    $('#leave-match').addEventListener('click', () => this.leave());
    window.addEventListener('keydown', (e) => this.onKey(e));
    const ring = $('#ring');
    ring.addEventListener('pointermove', (e) => this.onPointer(e));
    ring.addEventListener('pointerleave', () => { this.pointer = null; this.arena.opts.ghostMark = null; });
    ring.addEventListener('click', (e) => this.onGroundClick(e));
  }

  // ---------------------------------------------------------------- choosing a place

  groundAt(e) {
    const r = $('#ring').getBoundingClientRect();
    return this.arena.unproject(e.clientX - r.left, e.clientY - r.top);
  }

  onPointer(e) {
    if (!this.match || $('#match').hidden) return;
    this.pointer = this.groundAt(e);
    if (this.targeting) {
      const card = this.vessels[this.side].cards[this.targeting.card];
      this.arena.opts.ghostMark = { ...this.pointer, side: this.side, sigil: card.sigil, name: card.name };
    }
  }

  onGroundClick(e) {
    if (!this.match || this.match.result || $('#match').hidden) return;
    const at = this.groundAt(e);
    if (this.targeting) {
      const card = this.targeting.card;
      this.stopTargeting();
      this.command(card, at);
      return;
    }
    // Clicking the ground while a place card is active moves its marker.
    const cur = this.activeCard();
    if (cur >= 0 && this.vessels[this.side].cards[cur]?.place) this.command(cur, at);
  }

  startTargeting(card) {
    this.targeting = { card };
    $('#match').classList.add('targeting');
    const c = this.vessels[this.side].cards[card];
    $('#target-hint').innerHTML = `Choose where to <b>${c.name}</b>: click the ground. Esc cancels.`;
    if (this.pointer) this.arena.opts.ghostMark = { ...this.pointer, side: this.side, sigil: c.sigil, name: c.name };
  }

  stopTargeting() {
    this.targeting = null;
    this.arena.opts.ghostMark = null;
    $('#match').classList.remove('targeting');
  }

  get s() { return this.app.state; }

  // ---------------------------------------------------------------- lobby

  enter() {
    this.renderLobby();
    this.connect();
    this.arena.resize();
    if (!this.match) this.preview(this.previewRival || this.rivals[0]);
  }

  // Behind the lobby, your vessel waits in the ring facing a rival.
  preview(rival) {
    const s = this.s;
    this.previewRival = rival;
    const foe = rival
      ? { name: rival.name, look: rival.look, loadout: rival.loadout }
      : { name: '?', look: { ...s.vessel.look, wool: '#433746', cloak: '#2f2934' }, loadout: s.vessel.loadout };
    this.previewWorld = createWorld({
      fighters: [
        { name: s.vessel.name, look: s.vessel.look, loadout: s.vessel.loadout, x: 70, y: 40, aim: -0.2 },
        { ...foe, x: 260, y: -30, aim: Math.PI + 0.2 },
      ],
      seed: 1, hitstop: false,
    });
    this.arena.opts.mine = 0;
    this.arena.opts.viewShift = innerWidth > 1100 ? 0.33 : 0;
    this.arena.setWorld(this.previewWorld);
    this.arena.reset(true);
  }

  leave() {
    if (this.mode === 'online' && this.ws?.readyState === 1) this.send({ t: 'leave' });
    this.endMatchView();
  }

  renderLobby() {
    const s = this.s;
    const lo = s.vessel.loadout;
    const host = $('#lobby-vessel');
    host.innerHTML = '';
    host.append(
      portrait(s.vessel.look, lo, 150, 170, { scale: 1.75, feet: 8 }),
      el('h2', { text: s.vessel.name }),
      el('dl', {},
        el('dt', { text: 'Weapon' }), el('dd', { text: WEAPONS[lo.weapon].name }),
        el('dt', { text: 'Spell' }), el('dd', { text: SPELLS[lo.spell].name }),
        el('dt', { text: 'Cloak' }), el('dd', { text: CLOAKS[lo.cloak].name }),
        el('dt', { text: 'Mind' }), el('dd', { text: s.mind.rounds ? `${fmt(s.mind.rounds)} rounds of training` : 'Untrained' }),
        el('dt', { text: 'Record' }), el('dd', { text: `${s.record.wins} won, ${s.record.losses} lost, ${s.record.draws} drawn` }),
      ),
      el('p', { class: 'fine', text: s.cards.length ? `Cards you can call: ${s.cards.map((c, i) => `${i + 1} ${c.name}`).join(', ')}. Press 0 to let it fight as usual.` : 'Your playbook is empty, so you can only watch. Add cards in Train.' }),
    );
    if (!s.mind.rounds) host.append(el('p', { class: 'status err', text: 'Its mind is untrained. It will wander the ring. Train it first.' }));
    this.renderRivals();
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
  }

  renderRivals() {
    const host = $('#rivals');
    if (!host) return;
    host.innerHTML = '';
    if (!this.rivals.length) { host.append(el('p', { class: 'fine', text: 'No house rivals are installed. Run npm run pretrain to make them.' })); return; }
    for (const r of this.rivals) {
      const b = tarotButton({
        w: 92, h: 128, label: r.name, accent: BLOOD, role: 'button', title: `${r.blurb} Trained ${fmt(r.rounds)} rounds.`,
        art: (ctx, size) => { const p = idlePose(r.look, r.loadout, 0.7, -1); p.blink = false; const k = size / 80; ctx.translate(0, size * 0.52); ctx.scale(k, k); drawVessel(ctx, p, 1.7); },
        onClick: () => this.startLocal(r),
      });
      b.addEventListener('pointerenter', () => { if (!this.match && this.previewRival !== r) this.preview(r); });
      b.addEventListener('focus', () => { if (!this.match && this.previewRival !== r) this.preview(r); });
      host.append(el('div', { class: 'rival' }, b, el('p', { text: r.blurb })));
    }
    if (!this.match && !this.previewRival && this.app.active === 'fight') this.preview(this.rivals[0]);
  }

  // ---------------------------------------------------------------- network

  connect() {
    if (this.ws && this.ws.readyState <= 1) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    try { this.ws = new WebSocket(url); } catch { this.status('Online play is unavailable from this page.', true); return; }
    this.ws.onopen = () => this.hello();
    this.ws.onmessage = (e) => this.onNet(JSON.parse(e.data));
    this.ws.onclose = () => {
      if (this.mode === 'online' && this.match) { toast('Lost the connection to the server.'); this.endMatchView(); }
      this.status('Not connected. Practice fights still work.', true);
      this.ws = null;
    };
  }

  send(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); }

  hello() { this.send({ t: 'hello', vessel: vesselForFight(this.s) }); }

  status(text, err = false) {
    const st = $('#net-status');
    st.textContent = text;
    st.classList.toggle('err', err);
  }

  queue() {
    if (!this.ws || this.ws.readyState !== 1) { this.connect(); this.status('Connecting…'); setTimeout(() => this.queue(), 600); return; }
    this.hello();
    this.send({ t: 'queue' });
    this.status('Looking for an opponent…');
  }

  host() {
    if (!this.ws || this.ws.readyState !== 1) { this.connect(); setTimeout(() => this.host(), 600); return; }
    this.hello();
    this.send({ t: 'host' });
  }

  join(code) {
    if (!code.trim()) { this.status('Type the four-letter code your friend sees.', true); return; }
    if (!this.ws || this.ws.readyState !== 1) { this.connect(); setTimeout(() => this.join(code), 600); return; }
    this.hello();
    this.send({ t: 'join', code });
  }

  onNet(m) {
    switch (m.t) {
      case 'online':
        if (!this.match && !$('#net-status').textContent.startsWith('Looking') && !this.roomCode) this.status(`${m.count} ${m.count === 1 ? 'player' : 'players'} online${m.waiting ? `, ${m.waiting} waiting for a fight` : ''}.`);
        break;
      case 'queued': this.status('Looking for an opponent… If nobody shows up, practice against a rival while you wait.'); break;
      case 'room': this.roomCode = m.code; this.status(`Your code is ${m.code}. Your friend types it under Join.`); break;
      case 'cancelled': this.status('Stopped looking.'); break;
      case 'error': this.status(m.text, true); break;
      case 'start': this.roomCode = null; this.startOnline(m); break;
      case 'snap': this.onSnap(m); break;
      case 'over': this.onOver(m.result); break;
      case 'opponentLeft': toast('Your opponent left. Their vessel keeps fighting on its usual habits.'); break;
      case 'rematchAsked': toast('Your opponent wants a rematch.'); break;
      case 'rematchWaiting': toast('Waiting for your opponent to accept.'); break;
      case 'opponentGone': this.rematchGone = true; break;
    }
  }

  // ---------------------------------------------------------------- matches

  showMatch() {
    this.arena.opts.viewShift = 0;
    this.stopTargeting();
    this.resultShown = false;
    this.pendingEnd = null;
    $('#lobby').hidden = true;
    $('#match').hidden = false;
    $('#result').hidden = true;
    this.arena.resize();
    this.buildHud();
    this.buildCommands();
    this.lastHp = [MAX_HP, MAX_HP];
    this.callout('');
    this.introBeats = [3, 2, 1];
  }

  endMatchView() {
    this.match = null;
    this.view = null;
    this.mode = null;
    $('#match').hidden = true;
    $('#lobby').hidden = false;
    this.renderLobby();
    this.preview(this.previewRival || this.rivals[0]);
  }

  startLocal(rival) {
    const s = this.s;
    const me = { ...vesselForFight(s), params: s.mind.params.slice() };
    const foe = { name: rival.name, look: rival.look, loadout: rival.loadout, cards: rival.cards, params: decodeParams(rival.params), rounds: rival.rounds };
    if (!foe.params) { toast(`${rival.name} could not be loaded.`); return; }
    this.mode = 'local';
    this.side = 0;
    this.rival = rival;
    this.vessels = [me, foe];
    this.match = new Match({ vessels: [me, foe], seed: (Math.random() * 1e9) | 0 });
    this.view = this.match.world;
    this.coach = { t: 2 + Math.random() * 2 };
    this.arena.opts.mine = 0;
    this.setCardArt();
    this.arena.setWorld(this.view);
    this.arena.reset(true);
    this.showMatch();
  }

  startOnline(m) {
    this.mode = 'online';
    this.side = m.side;
    this.vessels = m.vessels;
    this.view = viewFromSnapshot(m.snap, m.vessels);
    this.view.fighters.forEach((f) => { f.tx = f.x; f.ty = f.y; f.taim = f.aim; });
    this.match = { online: true, phase: m.snap.ph, result: null };
    this.arena.opts.mine = m.side;
    this.setCardArt();
    this.arena.setWorld(this.view);
    this.arena.reset(true);
    this.status('');
    this.showMatch();
    play('pick');
  }

  onSnap(m) {
    if (!this.view) return;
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
    if (m.e.length) {
      // Events refer to current positions, so place fighters first.
      const saved = v.fighters.map((f) => [f.x, f.y]);
      v.fighters.forEach((f) => { f.x = f.tx; f.y = f.ty; });
      this.arena.onEvents(m.e);
      this.handleEvents(m.e);
      v.fighters.forEach((f, i) => { [f.x, f.y] = saved[i]; });
    }
  }

  onOver(result) {
    if (!this.match) return;
    this.showResult(result);
  }

  setCardArt() {
    this.arena.opts.cardNames = this.vessels.map((v) => (v.cards || []).map((c) => c.name));
    this.arena.opts.cardSigils = this.vessels.map((v) => (v.cards || []).map((c) => c.sigil));
  }

  // ---------------------------------------------------------------- HUD

  buildHud() {
    const [a, b] = this.side === 0 ? [0, 1] : [1, 0];
    const v = this.vessels;
    const side = (i, cls) => {
      const host = $(cls);
      host.innerHTML = '';
      host.append(
        el('div', { class: 'hud-portrait' }, portrait(v[i].look, v[i].loadout, 64, 64, { scale: 0.95, feet: -8, weapon: false })),
        el('div', { class: 'hud-name', text: v[i].name }),
        el('div', { class: 'hearts', html: heartsHTML(MAX_HP, MAX_HP, i === this.side ? '#e0a22e' : '#c4263d') }),
        el('div', { class: 'spirit' }, el('i')),
        el('div', { class: 'hud-card' }),
      );
    };
    side(a, '#hud-me');
    side(b, '#hud-foe');
    this.hudFor = [];
    this.hudFor[a] = $('#hud-me');
    this.hudFor[b] = $('#hud-foe');
  }

  buildCommands() {
    const host = $('#commands');
    host.innerHTML = '';
    const cards = this.vessels[this.side].cards || [];
    const mineCards = this.s.cards;
    const all = [{ i: -1, name: 'Usual', sigil: null, key: '0' }, ...cards.slice(0, MAX_CARDS).map((c, i) => ({ i, name: c.name, sigil: c.sigil, place: c.place, key: String(i + 1) }))];
    const mid = (all.length - 1) / 2;
    all.forEach((c, n) => {
      const practiced = c.i < 0 || mineCards[c.i]?.practice !== false;
      const b = el('button', {
        type: 'button', class: `cmd${practiced ? '' : ' untrained'}${c.place ? ' needs-place' : ''}`, 'aria-pressed': 'false',
        title: c.i < 0 ? 'Let it fight its usual way' : c.place ? `Call ${c.name}, then choose a spot on the ground` : `Call ${c.name}`,
        style: `--tilt:${(n - mid) * 5}deg; --drop:${Math.abs(n - mid) * 7}px`,
      },
      tarotCanvas(66, 92, WISP, false, (ctx, size) => {
        if (c.sigil) drawSigil(ctx, c.sigil, size * 0.95, BONE);
        else { ctx.strokeStyle = BONE; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, size * 0.28, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = BONE; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill(); }
      }),
      el('span', { text: c.name }), el('kbd', { text: c.key }));
      if (c.place) b.append(el('i', { class: 'place-badge', text: 'Choose a place' }));
      b.addEventListener('click', () => this.pick(c.i, false));
      b.dataset.card = c.i;
      host.append(b);
    });
    this.paintCommands();
  }

  // Calling a card. Cards that need a place either use the spot under the
  // cursor (keyboard) or wait for a click on the ground.
  pick(i, fromKey) {
    if (!this.match || this.match.result) return;
    const card = this.vessels[this.side].cards?.[i];
    if (i >= 0 && card?.place) {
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
    return this.view?.fighters[this.side]?.cmd ?? -1;
  }

  command(i, at = null) {
    if (!this.match || this.match.result) return;
    if (this.mode === 'local') this.match.setCommand(this.side, i, at?.x, at?.y);
    else {
      this.send({ t: 'cmd', card: i, x: at?.x, y: at?.y });
      const f = this.view.fighters[this.side];
      f.cmd = i;
      if (at && this.vessels[this.side].cards?.[i]?.place) f.mark = { x: at.x, y: at.y };
      else if (i < 0 || !this.vessels[this.side].cards?.[i]?.place) f.mark = null;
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
    if (!this.match || $('#match').hidden || e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape' && this.targeting) { this.stopTargeting(); return; }
    if (e.key >= '1' && e.key <= '4') {
      const i = +e.key - 1;
      if (i < (this.vessels[this.side].cards?.length || 0)) this.pick(i, true);
    } else if (e.key === '0' || e.key === '`') this.pick(-1, true);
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

  handleEvents(events) {
    for (const e of events) {
      if (e.type === 'begin') this.callout('Begin');
      else if (e.type === 'ringMoves') { this.callout('The ring closes', true); }
      else if (e.type === 'sudden') this.callout('Sudden death', true);
      else if (e.type === 'end' && this.mode === 'local') this.pendingEnd = { result: e, at: 2.4 };
    }
  }

  updateHud(dt) {
    const v = this.view;
    if (!v) return;
    v.fighters.forEach((f, i) => {
      const host = this.hudFor[i];
      if (!host) return;
      const hp = Math.max(0, f.hp);
      if (Math.abs(hp - this.lastHp[i]) > 0.01) {
        host.querySelector('.hearts').innerHTML = heartsHTML(hp, MAX_HP, i === this.side ? '#e0a22e' : '#c4263d');
        if (hp < this.lastHp[i]) {
          const svgs = host.querySelectorAll('.hearts svg');
          const idx = Math.min(svgs.length - 1, Math.floor(hp / (MAX_HP / 5)));
          svgs[idx]?.classList.add('lost');
        }
        this.lastHp[i] = hp;
      }
      host.querySelector('.spirit i').style.width = `${Math.max(0, Math.min(100, f.spirit))}%`;
      const card = f.cmd >= 0 ? this.vessels[i].cards?.[f.cmd]?.name : null;
      const cardEl = host.querySelector('.hud-card');
      const txt = card ? `Playing <b>${card}</b>` : 'Fighting as usual';
      if (cardEl.innerHTML !== txt) cardEl.innerHTML = txt;
    });
    const phase = this.mode === 'local' ? this.match.phase : v.phase;
    const left = this.mode === 'local' ? this.match.timeLeft : v.timeLeft;
    const clock = $('#clock');
    clock.textContent = phase === 'sudden' ? '0' : String(Math.ceil(left ?? FIGHT.limit));
    clock.classList.toggle('hurry', phase === 'sudden' || (left ?? 99) <= 10);
    let note = '';
    const fightT = FIGHT.limit - (left ?? FIGHT.limit);
    if (phase === 'intro') note = 'Minds waking up';
    else if (phase === 'sudden') note = 'The ring collapses';
    else if (fightT < FIGHT.ringStart) note = `Ring closes in ${Math.ceil(FIGHT.ringStart - fightT)}`;
    else if (v.borderR > FIGHT.ringTo + 1) note = 'The ring is closing';
    else note = 'The ring is at its smallest';
    $('#clock-note').textContent = note;
    // Countdown beats during the intro.
    if (phase === 'intro') {
      const t = this.mode === 'local' ? this.match.world.time : v.time;
      const beat = Math.ceil(FIGHT.intro - 0.2 - t);
      if (beat >= 1 && beat <= 3 && this.introBeats.includes(beat)) {
        this.introBeats = this.introBeats.filter((b) => b !== beat);
        this.callout(String(beat));
        play('tick');
      }
    }
    this.paintCommands();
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
    if (pick >= 0 && cards[pick].place) {
      if (cards[pick].name === 'Drive there') {
        // Pick a spot past the foe, at the edge of the ring, to drive them into the dark.
        const d = Math.hypot(foe.x, foe.y) || 1;
        const a = d > 40 ? Math.atan2(foe.y, foe.x) : Math.random() * Math.PI * 2;
        const r = Math.min(w.borderR + 40, 500);
        x = Math.cos(a) * r; y = Math.sin(a) * r;
      } else {
        // Hold a spot near the middle, on its own side.
        x = me.x * 0.35 + (Math.random() - 0.5) * 80; y = me.y * 0.35 + (Math.random() - 0.5) * 80;
      }
    }
    this.match.setCommand(1, pick, x, y);
  }

  // ---------------------------------------------------------------- results

  showResult(result) {
    if (!this.match || this.resultShown) return;
    this.match.result = result;
    this.resultShown = true;
    const s = this.s;
    const me = this.side, foe = 1 - this.side;
    const won = result.winner === me, draw = result.winner < 0;
    if (draw) s.record.draws++; else if (won) s.record.wins++; else s.record.losses++;
    this.app.save();
    play(draw ? 'tick' : won ? 'win' : 'lose');
    const v = this.vessels;
    const why = result.reason === 'ko'
      ? `${won ? v[foe].name : v[me].name} was knocked out at ${result.time} seconds.`
      : `Time ran out with ${result.hp[me]} health to ${result.hp[foe]}.`;
    const st = result.stats;
    const row = (label, a, b) => [el('span', { text: label }), el('b', { text: String(a) }), el('b', { text: String(b) })];
    const box = el('div', { class: 'result-box frame' },
      el('h2', { class: draw ? '' : won ? 'win' : 'lose', text: draw ? 'Draw' : won ? 'Victory' : 'Defeat' }),
      el('p', { class: 'why', text: why }),
      el('div', { class: 'result-table' },
        el('span', { class: 'h' }), el('b', { class: 'h', text: v[me].name }), el('b', { class: 'h', text: v[foe].name }),
        ...row('Damage dealt', Math.round(st[me].dealt), Math.round(st[foe].dealt)),
        ...row('Melee hits', st[me].hits, st[foe].hits),
        ...row('Spells landed', st[me].spellHits, st[foe].spellHits),
        ...row('Dodges', st[me].dodges, st[foe].dodges),
        ...row('Burned by the ring', Math.round(st[me].burned), Math.round(st[foe].burned)),
        ...row('Cards called', st[me].cards, st[foe].cards),
      ),
    );
    const buttons = el('div', { class: 'row' });
    if (this.mode === 'local') {
      const again = el('button', { type: 'button', class: 'btn btn-primary', text: 'Fight again' });
      again.addEventListener('click', () => this.startLocal(this.rival));
      buttons.append(again);
    } else if (!this.rematchGone) {
      const again = el('button', { type: 'button', class: 'btn btn-primary', text: 'Ask for a rematch' });
      again.addEventListener('click', () => { this.send({ t: 'rematch' }); again.disabled = true; });
      buttons.append(again);
    }
    const spar = el('button', { type: 'button', class: 'btn', text: `Spar with ${v[foe].name} in training` });
    spar.addEventListener('click', () => { this.addEcho(v[foe]); spar.disabled = true; });
    const back = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Back to the lobby' });
    back.addEventListener('click', () => this.endMatchView());
    buttons.append(spar, back);
    box.append(buttons);
    const r = $('#result');
    r.innerHTML = '';
    r.append(box);
    r.hidden = false;
  }

  addEcho(v) {
    const s = this.s;
    const params = v.params instanceof Float32Array ? v.params : decodeParams(v.params);
    if (!params) return;
    const id = Math.random().toString(36).slice(2, 8);
    if (s.echoes.length >= 8) s.echoes.shift();
    s.echoes.push({ id, name: v.name, rounds: v.rounds || 0, params: params.slice(), loadout: { ...v.loadout }, look: { ...v.look }, source: 'rival', at: Date.now() });
    if (!s.training.partners.includes(`echo:${id}`)) s.training.partners.push(`echo:${id}`);
    this.app.save();
    toast(`${v.name} joined your sparring partners in Train.`);
  }

  // ---------------------------------------------------------------- frame

  frame(dt) {
    if (!this.match || $('#match').hidden) {
      if (this.previewWorld) {
        this.previewAcc = (this.previewAcc || 0) + dt;
        while (this.previewAcc >= 1 / 60) { this.previewAcc -= 1 / 60; step(this.previewWorld, [{}, {}]); }
        this.arena.frame(dt);
      }
      return;
    }
    if (this.mode === 'local') {
      const events = this.match.update(dt, []);
      this.arena.onEvents(events);
      this.handleEvents(events);
      this.coachRival(dt);
      if (this.pendingEnd) {
        this.pendingEnd.at -= dt;
        if (this.pendingEnd.at <= 0) { const r = this.pendingEnd.result; this.pendingEnd = null; this.showResult(r); }
      }
    } else if (this.view) {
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
