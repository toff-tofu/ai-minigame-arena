// Train: the live sandbox, the controls that shape learning, and the views
// that show what the mind is doing and how it is changing.

import {
  DT, DECIDE_EVERY, ARENA_R, PRAISE, PRAISE_GROUPS, PRAISE_MAX, RULES, CARD_TARGETS, CARD_TEMPLATES, CARD_SIGILS, USUAL_CARD,
  MAX_CARDS, DEFAULT_PRAISE, TRAIN_HP, ARENAS, hasRules, unlockLevel,
} from '../sim/constants.js';
import { createWorld, step } from '../sim/sim.js';
import { mindController, SENSES, ACTIONS, N_IN, N_OUT, reflexIndex, archOf, archFor, SHAPES, SIZES, SHAPE_BY_ID, DEFAULT_ARCH } from '../sim/brain.js';
import { DRILLS, DRILL_ORDER, isDrill, makeDrillWorld, drillDungeon, drillFace, drillDuration } from '../sim/drills.js';
import { partnerSpec, makePartner, makeSchedule, readSkills, scheduleFollower, isRival, makeBout, teamSize, TEAM_SIZES } from '../sim/episode.js';
import { headRules } from '../sim/rules.js';
import { DEFAULT_SETTINGS } from '../sim/es.js';
import { PARTNERS, PARTNER_ORDER } from '../sim/partners.js';
import { makeRng } from '../sim/rng.js';
import { Arena } from '../render/arena.js';
import { ownPartnerId } from '../train/trainer.js';
import { DungeonArena } from '../render/dungeon.js';
import { drawCreature } from '../render/creatures.js';
import { drawVessel, idlePose, drawSigil, iconCanvas, INK, BONE, BLOOD, CANDLE, WISP, alpha, mix } from '../render/art.js';
import { $, $$, el, slider, tarotButton, toast, fmt, revealInFolio } from './widgets.js';
import { resetMind, swapVersion, versionOf, seedCardHead, removeCard, cardFrom, removeSparring, MAX_SPARRING } from '../store.js';
import { play } from '../audio.js';

const SKILLS = [
  { key: 'aim', label: 'Aim', hint: 'Share of time its aim points at the foe', pct: true },
  { key: 'footwork', label: 'Footwork', hint: 'Share of time within striking distance', pct: true },
  { key: 'accuracy', label: 'Accuracy', hint: 'Swings that land', pct: true },
  { key: 'spell', label: 'Spells', hint: 'Casts that hit', pct: true },
  { key: 'ratio', label: 'Trades', hint: 'Its share of all damage dealt in the bout', pct: true },
  { key: 'ring', label: 'Ring sense', hint: 'Time spent inside the closing ring', pct: true },
  { key: 'clear', label: 'Danger sense', hint: 'Time spent out of the path of shots and red marks', pct: true },
  { key: 'koRate', label: 'Knockouts', hint: 'Bouts it wins by knockout (or clears the room, in drills)', pct: true },
];

// Which behavior proves each kind of praise is being followed.
const OBEY_METRIC = {
  hit: { key: 'dealtPerMin', dir: 1, text: 'Damage dealt a minute' },
  hurt: { key: 'takenPerMin', dir: -1, text: 'Damage taken a minute' },
  close: { key: 'avgDist', dir: -1, text: 'Distance to the foe' },
  far: { key: 'avgDist', dir: 1, text: 'Distance to the foe' },
  spell: { key: 'spellPerMin', dir: 1, text: 'Spell damage a minute' },
  center: { key: 'avgCenter', dir: -1, text: 'Distance from the center' },
  inside: { key: 'outside', dir: -1, text: 'Time outside the ring', pct: true },
  care: { key: 'whiffRate', dir: -1, text: 'Swings that miss', pct: true },
  face: { key: 'aim', dir: 1, text: 'Time aimed at the foe', pct: true },
  clear: { key: 'marked', dir: -1, text: 'Time in the path of shots and marks', pct: true },
  mark: { key: 'markDist', dir: -1, text: 'Distance to the marker' },
  herd: { key: 'herdDist', dir: -1, text: "Foe's distance to the marker" },
};
const PLACE_KEYS = new Set(['mark', 'herd']);
const GROUP_COLOR = { fight: CANDLE, safe: WISP, where: '#b99be0', marker: '#e98a5a' };
const CURVE_TAKEN = '#ef8a99';
const CURVE_MARKS = {
  praise: { label: 'Praise changed', color: alpha(BONE, 0.55), dash: [5, 3] },
  coach: { label: 'Partners changed', color: alpha(CANDLE, 0.65), dash: [2, 3] },
  back: { label: 'Went back to its best', color: alpha(CURVE_TAKEN, 0.75), dash: [6, 2] },
};
const pct = (v) => `${Math.round(v * 100)}%`;
const LESSONS_UNTESTED = 20; // lessons from real fights before the panel suggests a test
const trim = (v) => v.toFixed(2).replace(/\.?0+$/, '') || '0';
const hasTarget = (c) => !!c && c.target && c.target !== 'none';
const SENSE_GROUPS = [['all', 'All'], ['foe', 'The foe'], ['threat', 'Shots and marks'], ['self', 'Itself'], ['world', 'The world'], ['ally', 'Allies'], ['mark', 'The marker'], ['card', 'Cards']];
const ruleText = (r) => RULES.flatMap((x) => (r?.[x.key] && r[x.key] !== 'free' ? [x.options.find(([v]) => v === r[x.key])?.[1]] : [])).filter(Boolean);

// A drill card shows a monster from the dungeon that matches the training arena.
function drillArt(kind, state) {
  return (ctx, size) => {
    const type = drillFace(kind, state.training.arena);
    const k = size / 78;
    ctx.translate(0, size * 0.42);
    ctx.scale(k * (kind === 'boss' ? 0.95 : 1.5), k * (kind === 'boss' ? 0.95 : 1.5));
    drawCreature(ctx, type, { t: 0.4, facing: 1, k: 0, act: 0, ak: 0, rec: 0, kind: null, walk: 0, moving: false, hop: 0, flash: false, hurt: false, dead: false, deadT: 0, spawn: 1, hidden: false, lurk: 0, air: false, z: 0, phase: 0, roar: 0 }, 1.6);
  };
}

// The small diagram on each mind-shape card.
function shapeArt(id) {
  return (ctx, size) => {
    // The window's center is the origin.
    const w = size * 0.8, H = size * 0.8, x0 = -w / 2, y0 = -H / 2;
    ctx.lineWidth = 1;
    const dot = (x, y, r = 2.3, c = BONE) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
    const line = (a, b, c = alpha(WISP, 0.35)) => { ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
    const col = (x, n, top = y0, span = H) => Array.from({ length: n }, (_, i) => [x, top + (i + 0.5) / n * span]);
    const wire = (A, B, c) => { for (const a of A) for (const b of B) line(a, b, c); };
    const draw = (cols) => cols.forEach((c, i) => c.forEach(([x, y]) => dot(x, y, 2.3, i === 0 ? '#9d8fa6' : i === cols.length - 1 ? CANDLE : BONE)));
    let cols;
    switch (id) {
      case 'funnel': cols = [col(x0, 7), col(x0 + w * 0.33, 6, y0 + H * 0.04, H * 0.92), col(x0 + w * 0.66, 4, y0 + H * 0.12, H * 0.76), col(x0 + w, 3, y0 + H * 0.2, H * 0.6)]; for (let i = 0; i < 3; i++) wire(cols[i], cols[i + 1]); break;
      case 'sprawl': cols = [col(x0, 6), col(x0 + w * 0.5, 11, y0 - H * 0.06, H * 1.12), col(x0 + w, 3, y0 + H * 0.2, H * 0.6)]; wire(cols[0], cols[1]); wire(cols[1], cols[2]); break;
      case 'echo': {
        cols = [col(x0, 6), col(x0 + w * 0.42, 5), col(x0 + w, 3, y0 + H * 0.2, H * 0.6)];
        wire(cols[0], cols[1]); wire(cols[1], cols[2]);
        ctx.strokeStyle = alpha(CANDLE, 0.85); ctx.lineWidth = 1.4;
        for (const [x, y] of cols[1]) { ctx.beginPath(); ctx.arc(x + 6, y, 4.5, -2.4, 2.4); ctx.stroke(); }
        break;
      }
      case 'coven': {
        const ex = [0, 1, 2].map((k) => col(x0 + w * 0.48, 2, y0 + k * H * 0.36, H * 0.26));
        cols = [col(x0, 6), ...ex, col(x0 + w, 3, y0 + H * 0.2, H * 0.6)];
        for (const e of ex) { wire(cols[0], e); wire(e, cols[4], alpha(CANDLE, 0.45)); }
        break;
      }
      case 'twin': {
        const a = col(x0 + w * 0.48, 3, y0, H * 0.44), b = col(x0 + w * 0.48, 3, y0 + H * 0.56, H * 0.44);
        cols = [col(x0, 6), a, b, col(x0 + w, 3, y0 + H * 0.2, H * 0.6)];
        wire(cols[0].slice(0, 3), a, alpha(WISP, 0.5)); wire(cols[0].slice(3), b, alpha(BLOOD, 0.6));
        wire(a, cols[3]); wire(b, cols[3]);
        break;
      }
      case 'watcher': {
        cols = [col(x0, 5, y0, H * 0.7), col(x0 + w * 0.5, 4, y0, H * 0.7), col(x0 + w, 3, y0 + H * 0.1, H * 0.5)];
        wire(cols[0], cols[1]); wire(cols[1], cols[2]);
        const ey = y0 + H * 0.95;
        for (let k = 0; k < 5; k++) { const tx = x0 + w * (0.05 + k * 0.22); line([tx, ey], cols[1][3], alpha(CANDLE, 0.6)); dot(tx, ey, 2, BLOOD); }
        break;
      }
    }
    draw(cols);
  };
}

function partnerArt(kind, state, rival = null) {
  return (ctx, size) => {
    const p = rival || PARTNERS[kind];
    const look = p?.look || state.vessel.look;
    const loadout = p?.loadout || state.vessel.loadout;
    const pose = idlePose(look, loadout, 0.6, 1);
    pose.blink = false;
    const k = size / 78;
    ctx.translate(0, size * 0.5);
    ctx.scale(k, k);
    if (kind === 'mirror') {
      ctx.save(); ctx.globalAlpha = 0.45; ctx.translate(-14, 0); ctx.scale(-1, 1); drawVessel(ctx, pose, 1.7); ctx.restore();
      ctx.translate(10, 0);
    }
    drawVessel(ctx, pose, 1.7);
  };
}

export class TrainScreen {
  constructor(app) {
    this.app = app;
    this.trainer = app.trainer;
    this.ringArena = this.arena = new Arena($('#sandbox'), { labels: true, aimLines: true, mine: 0, maxZoom: 2 });
    this.roomArena = null; // made the first time a drill runs
    this.rng = makeRng((Math.random() * 1e9) | 0);
    this.speed = 1;
    this.boutIndex = 0;
    this.world = null;
    this.active = false;
    this.praiseTab = 0;
    this.mindHover = null;
    this.mindT = 0;
    this.reflexT = 0;
    this.adviceSkip = new Set();
    this.reflexFilter = 'all';
    this.build();
    this.trainer.on((type, data) => this.onTrainer(type, data));
    // Training pauses while the browser tab is hidden and picks up again on return.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.trainer.running) { this.resumeOnShow = true; this.trainer.stop({ test: false }); }
      } else if (this.resumeOnShow) {
        this.resumeOnShow = false;
        this.trainer.start();
      }
    });
  }

  get s() { return this.app.character; }

  // ---------------------------------------------------------------- build

  build() {
    $('#train-toggle').addEventListener('click', () => {
      if (this.trainer.running) this.trainer.stop();
      else this.trainer.start();
    });
    $$('[data-speed]').forEach((b) => b.addEventListener('click', () => {
      this.speed = +b.dataset.speed;
      $$('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
    }));
    $$('[data-pace]').forEach((b) => {
      b.addEventListener('click', () => {
        this.s.training.pace = b.dataset.pace;
        $$('[data-pace]').forEach((x) => x.classList.toggle('on', x === b));
        this.app.save(true);
      });
    });
    $$('.tabs [role=tab]').forEach((b) => b.addEventListener('click', () => {
      $$('.tabs [role=tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      $$('.tab-panel').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.tab; });
      this.tab = b.dataset.tab;
      if (this.tab === 'reflex') this.buildReflex();
      if (this.tab === 'cards') this.renderObey();
      this.resizeCanvases();
    }));
    this.tab = 'progress';

    this.buildPartners();
    this.buildPraise();
    this.buildPlaybook();
    this.buildLearn();
    this.buildShape();
    this.buildSkills();
    $('#card-add').addEventListener('click', () => this.addCard());
    $('#mind-reset').addEventListener('click', () => {
      if (!confirm(`Start a new mind for ${this.s.vessel.name}? This will erase its training progress.`)) return;
      this.trainer.stop({ test: false });
      resetMind(this.s);
      this.app.save();
      this.app.refreshChip();
      this.buildShape();
      this.refreshTrainingViews();
      this.startBout();
      toast('A fresh mind. It can barely stand.');
    });
    $('#mind-jolt').addEventListener('click', () => {
      this.keepBest();
      const p = this.s.mind.params, r = makeRng((Math.random() * 1e9) | 0);
      for (let i = 0; i < p.length; i++) p[i] += r.gauss() * 0.15;
      this.app.save(true);
      toast('Jolted. Every weight moved a little at random.');
    });
    $('#mind-calm').addEventListener('click', () => {
      this.keepBest();
      const p = this.s.mind.params;
      for (let i = 0; i < p.length; i++) p[i] *= 0.85;
      this.app.save(true);
      toast('Calmed. Every weight shrank by 15%.');
    });
    const cv = $('#curve');
    cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); this.curveHover = e.clientX - r.left; this.drawCurve(); });
    cv.addEventListener('pointerleave', () => { this.curveHover = null; this.drawCurve(); });
    const mv = $('#mindview');
    mv.addEventListener('pointermove', (e) => { const r = mv.getBoundingClientRect(); this.mindHover = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    mv.addEventListener('pointerleave', () => { this.mindHover = null; });
  }

  // Jolting and calming are gambles, so the mind as it was stays within reach.
  keepBest() {
    const { mind } = this.s;
    this.trainer.cancelTest();
    if (mind.spare?.role !== 'best') mind.spare = versionOf(mind, 'best');
    mind.report = null;
    this.renderVersion();
  }

  buildPartners() {
    const s = this.s;
    const host = $('#partners');
    host.innerHTML = '';
    $('#partners-note').textContent = 'Bouts are drawn from every partner you pick. Start with the straw dummy until it can walk, aim and swing, then add tougher ones. Drills put it in a dungeon room of the dungeon that matches your training arena.';
    // One-on-one or team bouts: in a team bout the mind fights beside copies of
    // itself against a squad of the picked partners.
    const team = $('#team-size');
    team.replaceChildren(...TEAM_SIZES.map((n) => {
      const on = teamSize(s.training.settings.team) === n;
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: on ? 'on' : '', text: n === 1 ? '1v1' : `${n}v${n}`, title: n === 1 ? 'One-on-one bouts' : `${n} against ${n}: your mind fights beside ${n - 1} copies of itself. Bouts run longer and train more slowly.` });
      b.addEventListener('click', () => {
        s.training.settings.team = n;
        this.app.save(true);
        this.buildPartners();
        if (!this.trainer.running) this.startBout();
      });
      return b;
    }));
    const arenaHost = $('#train-arena');
    arenaHost.replaceChildren(...ARENAS.map((a) => {
      const open = this.app.unlocked('arena', a.id);
      const on = this.trainArena() === a.id;
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: `${on ? 'on' : ''}${open ? '' : ' locked'}`, text: open ? a.name.split(' ').pop() : `Lv ${unlockLevel('arena', a.id)}`, title: open ? `${a.name}: ${a.line}` : `${a.name} unlocks at level ${unlockLevel('arena', a.id)}.` });
      b.addEventListener('click', () => {
        if (!open) { toast(`${a.name} unlocks at level ${unlockLevel('arena', a.id)}.`); return; }
        s.training.arena = a.id;
        this.app.save(true);
        this.buildPartners();
        this.startBout();
      });
      return b;
    }));
    const toggle = (id, b) => {
      const list = s.training.partners;
      const i = list.indexOf(id);
      if (i >= 0) { if (list.length > 1) list.splice(i, 1); else { toast('Keep at least one partner.'); return; } }
      else list.push(id);
      b.setSelected(list.includes(id));
      this.app.save(true);
    };
    for (const id of PARTNER_ORDER) {
      const partner = PARTNERS[id];
      const b = tarotButton({
        w: 62, h: 88, label: partner.name, title: partner.blurb, role: 'checkbox', accent: BLOOD,
        selected: s.training.partners.includes(id), art: partnerArt(id, s),
        onClick: () => toggle(id, b),
      });
      host.append(b);
    }
    // Dungeon drills: one room of real monsters and traps.
    for (const id of DRILL_ORDER) {
      const drill = DRILLS[id];
      const b = tarotButton({
        w: 62, h: 88, label: drill.name, title: drill.blurb, role: 'checkbox', accent: CANDLE, tag: 'Drill',
        selected: s.training.partners.includes(id), art: drillArt(id, s),
        onClick: () => toggle(id, b),
      });
      host.append(b);
    }
    // Foes kept from fights. Every vessel can spar with them.
    const rivals = this.app.state.sparring;
    for (const r of [...rivals].reverse()) {
      const id = `rival:${r.id}`;
      const b = tarotButton({
        w: 62, h: 88, label: r.name, accent: WISP, tag: 'Rival',
        title: `A foe you fought, its mind kept at ${fmt(r.rounds)} rounds trained. It fights as it did then.`,
        role: 'checkbox', selected: s.training.partners.includes(id), art: partnerArt(id, s, r),
        onClick: () => toggle(id, b),
      });
      const forget = el('button', { type: 'button', class: 'rival-forget', title: `Forget ${r.name}`, 'aria-label': `Forget ${r.name}`, text: '×' });
      forget.addEventListener('click', () => {
        if (!confirm(`Forget ${r.name}? Every vessel stops sparring with it.`)) return;
        removeSparring(this.app.state, r.id);
        this.app.save();
        this.buildPartners();
      });
      host.append(el('div', { class: 'rival-partner' }, b, forget));
    }
    if (rivals.length) $('#partners-note').textContent += ` Rivals are foes you kept after a fight (${rivals.length} of ${MAX_SPARRING}).`;
    // Your other vessels: their minds as they are now, picked up again each round.
    const own = this.app.state.slots.filter((slot) => slot !== s);
    for (const slot of own) {
      const id = ownPartnerId(slot);
      const v = slot.vessel;
      const b = tarotButton({
        w: 62, h: 88, label: v.name, accent: WISP, tag: 'Yours',
        title: `Your vessel ${v.name} (${slot.mind.rounds ? `${fmt(slot.mind.rounds)} rounds trained` : 'fresh mind'}). It spars with the mind it has now, so training it later makes it tougher here too.`,
        role: 'checkbox', selected: s.training.partners.includes(id), art: partnerArt(id, s, v),
        onClick: () => toggle(id, b),
      });
      host.append(b);
    }
    if (own.length) $('#partners-note').textContent += ' Cards marked Yours are your other vessels, fighting with their current minds.';
  }

  buildTrainingCards() {
    const s = this.s;
    const host = $('#training-cards');
    const options = { w: 42, h: 60, role: 'checkbox', accent: CANDLE };
    const select = (indices) => {
      s.training.selectedCards = indices;
      const cycleSelected = indices.length === 0;
      if ((cycle.getAttribute('aria-checked') === 'true') !== cycleSelected) cycle.setSelected(cycleSelected);
      buttons.forEach((button, i) => {
        const selected = indices.includes(i - 1);
        if ((button.getAttribute('aria-checked') === 'true') !== selected) button.setSelected(selected);
      });
      this.refreshCardPractice();
      this.app.save();
    };
    const cycle = tarotButton({
      ...options, label: 'Cycle all', title: 'Rotate through Usual and every card in the Playbook',
      selected: !s.training.selectedCards.length, art: (ctx, size) => drawSigil(ctx, 'knot', size, CANDLE),
      onClick: () => { if (s.training.selectedCards.length) select([]); },
    });
    const buttons = [USUAL_CARD, ...s.cards].map((card, i) => {
      const index = i - 1;
      return tarotButton({
        ...options, label: card.name, title: `Train ${card.name}`, selected: s.training.selectedCards.includes(index),
        art: (ctx, size) => drawSigil(ctx, card.sigil, size, WISP),
        onClick: () => {
          const indices = s.training.selectedCards;
          select(indices.includes(index) ? indices.filter((i) => i !== index) : [...indices, index]);
        },
      });
    });
    host.replaceChildren(cycle, ...buttons);
  }

  refreshCardPractice() {
    this.s.lastObey = null;
    if (this.tab === 'cards') this.renderObey();
    if (this.active) this.startBout();
  }

  buildPraise() {
    const s = this.s;
    const tabs = $('#praise-tabs');
    tabs.innerHTML = '';
    if (this.praiseTab > s.cards.length) this.praiseTab = 0;
    const entries = [USUAL_CARD, ...s.cards];
    entries.forEach((c, i) => {
      const b = el('button', { type: 'button', role: 'tab', 'aria-selected': String(i === this.praiseTab) });
      b.append(iconCanvas(18, 18, (ctx) => { ctx.translate(9, 9); drawSigil(ctx, c.sigil, 18, WISP); }));
      b.append(c.name);
      b.addEventListener('click', () => { this.praiseTab = i; this.buildPraise(); });
      tabs.append(b);
    });
    const card = this.praiseTab === 0 ? null : s.cards[this.praiseTab - 1];
    const profile = card ? card.praise : s.praise;
    const marked = hasTarget(card);
    $('#praise-note').textContent = !card
      ? 'How it is judged while playing Usual, its default card. Only the balance between sliders matters.'
      : marked
        ? `While ${card.name} is active it is judged by these instead. In training its marker goes to ${CARD_TARGETS.find((t) => t.id === card.target).name.toLowerCase()}, so it learns to use it in a fight.`
        : `While ${card.name} is active it is judged by these instead.`;

    const host = $('#praise-sliders');
    host.innerHTML = '';
    for (const grp of PRAISE_GROUPS) {
      if (grp.key === 'marker' && !marked) continue;
      host.append(el('h4', { class: 'praise-group', style: `--c:${GROUP_COLOR[grp.key]}`, text: grp.label }));
      for (const p of PRAISE.filter((x) => x.group === grp.key)) {
        let row = null;
        row = slider({
          label: p.label, hint: p.hint, min: 0, max: PRAISE_MAX, step: 0.25, value: profile[p.key] ?? 0,
          format: (v) => (v ? trim(v) : 'off'),
          onInput: (v) => { profile[p.key] = v; s.praiseChanged = true; row.classList.toggle('off', !v); this.paintBalance(profile, marked); this.app.save(true); },
        });
        row.style.setProperty('--c', GROUP_COLOR[grp.key]);
        row.classList.toggle('off', !profile[p.key]);
        host.append(row);
      }
    }
    this.paintBalance(profile, marked);
    this.buildRules(card ? card.rules : s.rules, card);
  }

  // A ribbon showing what share of all praise each slider holds.
  paintBalance(profile, marked) {
    const keys = PRAISE.filter((p) => (p.group !== 'marker' || marked) && (profile[p.key] || 0) > 0);
    const total = keys.reduce((a, p) => a + profile[p.key], 0) || 1;
    const bar = el('div', { class: 'balance-bar', role: 'img', 'aria-label': 'Share of praise per slider' });
    for (const p of keys) {
      const share = profile[p.key] / total;
      bar.append(el('i', { style: `flex:${share}; --c:${GROUP_COLOR[p.group]}`, title: `${p.label}: ${Math.round(share * 100)}%` }));
    }
    const top = [...keys].sort((a, b) => profile[b.key] - profile[a.key]).slice(0, 3);
    const host = $('#balance');
    host.innerHTML = '';
    host.append(bar, el('p', { class: 'fine', html: top.length ? `Chases most: ${top.map((p) => `<b>${p.label}</b>`).join(', ')}` : 'Nothing is praised, so nothing will be learned.' }));
  }

  buildRules(rules, card) {
    const host = $('#rules');
    host.innerHTML = '';
    host.append(
      el('h4', { class: 'praise-group', style: '--c:#ef8a99', text: 'Strict rules' }),
      el('p', { class: 'fine', text: card ? `Hard limits while ${card.name} is active. The mind cannot break them, in training or in a fight.` : 'Hard limits when no card is active. The mind cannot break them, in training or in a fight.' }),
    );
    for (const r of RULES) {
      const opts = r.options.filter(([v]) => v !== 'mark' || hasTarget(card));
      const seg = el('div', { class: 'seg rule-seg', role: 'radiogroup', 'aria-label': r.label });
      for (const [v, label] of opts) {
        const on = (rules[r.key] || 'free') === v;
        const b = el('button', { type: 'button', role: 'radio', class: on ? `on${v === 'free' ? '' : ' strict'}` : '', 'aria-checked': String(on), text: label });
        b.addEventListener('click', () => { rules[r.key] = v; this.app.save(true); this.buildRules(rules, card); this.buildPlaybook(); });
        seg.append(b);
      }
      host.append(el('div', { class: 'rule' }, el('span', { text: r.label }), seg));
    }
  }


  buildPlaybook() {
    const s = this.s;
    const host = $('#playbook');
    host.innerHTML = '';
    this.buildTrainingCards();
    const editProfile = (index) => {
      this.praiseTab = index;
      this.buildPraise();
      const tabs = $('#praise-tabs');
      revealInFolio(tabs);
      tabs.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const usualRules = ruleText(s.rules);
    host.append(el('div', { class: 'pcard' },
      iconCanvas(40, 40, (ctx) => { ctx.translate(20, 20); drawSigil(ctx, USUAL_CARD.sigil, 34, WISP); }),
      el('span', { class: 'pcard-name', text: USUAL_CARD.name }), el('span', { class: 'key', text: '0' }),
      el('p', { class: 'pcard-rules', text: usualRules.length ? `Rules: ${usualRules.join(', ')}` : 'No strict rules' }),
      el('div', { class: 'pcard-meta' }, el('button', { type: 'button', class: 'link', text: 'Goals and rules', onclick: () => editProfile(0) })),
    ));
    s.cards.forEach((c, i) => {
      const sig = el('button', { type: 'button', class: 'pcard-sigil', title: 'Change the sigil', 'aria-label': `Change sigil for ${c.name}` },
        iconCanvas(40, 40, (ctx) => { ctx.fillStyle = '#2a1f33'; ctx.beginPath(); ctx.arc(20, 20, 19, 0, Math.PI * 2); ctx.fill(); ctx.translate(20, 20); drawSigil(ctx, c.sigil, 34, WISP); }));
      sig.addEventListener('click', () => {
        c.sigil = CARD_SIGILS[(CARD_SIGILS.indexOf(c.sigil) + 1) % CARD_SIGILS.length];
        this.buildPlaybook(); this.buildPraise(); this.app.save(true);
      });
      const name = el('input', { type: 'text', value: c.name, maxlength: 14, 'aria-label': `Card ${i + 1} name` });
      name.addEventListener('change', () => { c.name = name.value.trim().slice(0, 14) || `Card ${i + 1}`; this.buildTrainingCards(); this.buildPraise(); this.app.save(true); });
      const target = el('select', { 'aria-label': `Marker for ${c.name}` });
      for (const t of CARD_TARGETS) target.append(el('option', { value: t.id, text: t.name, selected: c.target === t.id ? true : undefined }));
      target.addEventListener('change', () => {
        c.target = target.value;
        if (hasTarget(c) && !c.praise.mark && !c.praise.herd) c.praise.mark = 2;
        if (!hasTarget(c) && c.rules.step === 'mark') c.rules.step = 'free';
        this.praiseTab = i + 1;
        this.buildPlaybook(); this.buildPraise(); this.app.save(true);
        toast(CARD_TARGETS.find((t) => t.id === c.target).line);
      });
      const edit = el('button', { type: 'button', class: 'link', text: 'Goals and rules', onclick: () => editProfile(i + 1) });
      const remove = el('button', { type: 'button', class: 'link', text: 'Remove', 'aria-haspopup': 'dialog' });
      remove.addEventListener('click', () => this.confirmCardDeletion(s, c));
      const rules = ruleText(c.rules);
      host.append(el('div', { class: 'pcard' },
        sig, name, el('span', { class: 'key', text: `${i + 1}` }),
        el('label', { class: 'pcard-target' }, el('span', { text: 'Marker' }), target),
        el('p', { class: 'pcard-rules', text: rules.length ? `Rules: ${rules.join(', ')}` : 'No strict rules' }),
        el('div', { class: 'pcard-meta' }, edit, remove),
      ));
    });
    $('#card-add').disabled = s.cards.length >= MAX_CARDS;
  }

  confirmCardDeletion(s, card) {
    const dialog = $('#card-delete');
    if (dialog.open) return;
    $('#card-delete-title').textContent = `Delete ${card.name}?`;
    dialog.returnValue = 'cancel';
    dialog.showModal();
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'delete' || !this.active || this.s !== s) return;
      const index = s.cards.indexOf(card);
      if (index < 0) return;
      removeCard(s, index);
      this.praiseTab = 0;
      this.refreshCardPractice();
      this.buildPlaybook(); this.buildPraise(); this.app.save();
      $('#card-add').focus();
    }, { once: true });
  }

  addCard() {
    const s = this.s;
    if (s.cards.length >= MAX_CARDS) return;
    const used = new Set(s.cards.map((c) => c.name));
    const t = CARD_TEMPLATES.find((x) => !used.has(x.name)) || { name: `Card ${s.cards.length + 1}`, sigil: CARD_SIGILS[s.cards.length], praise: { ...DEFAULT_PRAISE } };
    s.cards.push(cardFrom(t));
    seedCardHead(s, s.cards.length - 1);
    this.praiseTab = s.cards.length;
    this.buildPlaybook();
    this.buildPraise();
    this.app.save();
    toast(`${t.name} starts out acting like your vessel usually does. Train with it to make it different.`);
  }


  buildLearn() {
    const s = this.s, t = s.training, st = t.settings;
    const host = $('#learn-sliders');
    host.innerHTML = '';
    const save = () => this.app.save(true);
    host.append(
      slider({ label: 'Curiosity', hint: 'How different each experiment is from the current mind', min: 0.02, max: 0.15, step: 0.01, value: st.curiosity, format: (v) => v.toFixed(2), onInput: (v) => { st.curiosity = v; save(); } }),
      slider({ label: 'Learning pace', hint: 'How far the mind moves toward better experiments each round', min: 0.005, max: 0.05, step: 0.005, value: st.pace, format: (v) => v.toFixed(3), onInput: (v) => { st.pace = v; save(); } }),
      slider({ label: 'Experiments a round', hint: 'More experiments give a clearer signal but take longer', min: 16, max: 96, step: 8, value: st.experiments, onInput: (v) => { st.experiments = v; save(); } }),
      slider({ label: 'Bouts each', hint: 'Bouts every experiment fights before it is judged', min: 1, max: 4, step: 1, value: st.bouts, onInput: (v) => { st.bouts = v; save(); } }),
      slider({ label: 'Bout length', hint: 'Seconds per training bout', min: 8, max: 24, step: 1, value: st.duration, format: (v) => `${v}s`, onInput: (v) => { st.duration = v; save(); } }),
    );
    const bind = (id, get, set) => { const box = $(id); box.checked = get(); box.onchange = () => { set(box.checked); save(); }; };
    bind('#opt-ring', () => st.ring, (v) => { st.ring = v; });
    $('#learn-defaults').onclick = () => { Object.assign(st, DEFAULT_SETTINGS); this.buildLearn(); save(); toast('Learning settings are back to their defaults.'); };
  }


  // ---------------------------------------------------------------- mind shape

  buildShape() {
    const s = this.s;
    const A = archOf(s.mind.params) || DEFAULT_ARCH;
    if (!this.shapePick || this.shapeFor !== s) { this.shapePick = { shape: A.shape, size: A.size }; this.shapeFor = s; }
    const pick = this.shapePick;
    const host = $('#shapes');
    host.innerHTML = '';
    for (const S of SHAPES) {
      const b = tarotButton({
        w: 62, h: 88, label: S.name, title: S.line, role: 'radio', accent: WISP,
        selected: pick.shape === S.id, tag: A.shape === S.id ? 'Now' : null, art: shapeArt(S.id),
        onClick: () => { pick.shape = S.id; this.buildShape(); },
      });
      host.append(b);
    }
    const sizes = $('#shape-sizes');
    sizes.innerHTML = '';
    for (const Z of SIZES) {
      const n = archFor(pick.shape, Z.id).total;
      const b = el('button', { type: 'button', class: pick.size === Z.id ? 'on' : '', title: Z.line, text: `${Z.name} · ${fmt(n)}` });
      b.addEventListener('click', () => { pick.size = Z.id; this.buildShape(); });
      sizes.append(b);
    }
    const S = SHAPE_BY_ID[pick.shape], Z = SIZES.find((z) => z.id === pick.size);
    const target = archFor(pick.shape, pick.size);
    const same = target === A;
    $('#shape-info').replaceChildren(
      el('p', {}, el('b', { text: `${S.name}. ` }), S.line),
      el('p', { class: 'fine' }, el('b', { text: 'Edge: ' }), S.edge),
      el('p', { class: 'fine' }, el('b', { text: 'Best for: ' }), S.best, `. ${Z.name}: ${Z.line}`),
      el('p', { class: 'fine', text: same
        ? `This is ${s.vessel.name}'s mind now: ${fmt(A.total)} weights.`
        : `Its mind is now a ${SHAPE_BY_ID[A.shape].name} (${SIZES.find((z) => z.id === A.size).name}, ${fmt(A.total)} weights). Changing shape starts a fresh mind with ${fmt(target.total)} weights.` }),
    );
    const go = $('#shape-apply');
    go.disabled = same;
    go.textContent = same ? 'In use' : `Grow a new ${S.name} mind`;
    go.onclick = () => {
      if (same) return;
      if (s.mind.rounds > 0 && !confirm(`Give ${s.vessel.name} a new ${S.name} mind? Its ${fmt(s.mind.rounds)} rounds of training will be erased.`)) return;
      this.trainer.stop({ test: false });
      resetMind(s, pick.shape, pick.size);
      this.app.save();
      this.app.refreshChip();
      this.buildShape();
      this.refreshTrainingViews();
      this.startBout();
      toast(`A fresh ${S.name} mind. It can barely stand.`);
    };
  }

  buildSkills() {
    const host = $('#skills');
    host.innerHTML = '';
    host.append(el('div', { class: 'panel-head' }, el('h3', { text: 'Skills' }), el('span', { text: 'Measured each round' })));
    this.skillEls = {};
    for (const k of SKILLS) {
      const bar = el('i');
      const val = el('b', { text: '0%' });
      host.append(el('div', { class: 'skill', title: k.hint }, el('span', { text: k.label }), el('div', { class: 'bar' }, bar), val));
      this.skillEls[k.key] = { bar, val };
    }
  }

  // ---------------------------------------------------------------- trainer events

  onTrainer(type, data) {
    if (type === 'state') {
      if (data) this.pausedFor = null;
      const b = $('#train-toggle');
      b.textContent = data ? 'Pause training' : 'Start training';
      b.classList.toggle('running', data);
      $('#sandbox-hint').hidden = data || this.s.mind.rounds > 0;
      if (!data) {
        this.renderAdvice();
        this.renderProgress();
      }
      this.renderVersion();
    } else if (type === 'error') {
      toast(`Training stopped: ${data}`);
    } else if (type === 'test') {
      this.renderVersion();
    } else if (type === 'back') {
      this.renderVersion();
      const { name } = data.slot.vessel;
      if (this.active) toast(data.returns > 1
        ? `This training keeps making ${name} weaker, so it went back to its best version again. Try tougher partners or other goals.`
        : `Those rounds made ${name} weaker, so it went back to its best version and is trying again.`, 6000);
    } else if (type === 'report') {
      const { slot, report } = data;
      if (slot === this.s) { this.renderVersion(); if (this.tab === 'reflex') this.buildReflex(); }
      if (!this.active || slot !== this.s) {
        if (report.verdict === 'back' && !report.helped) toast(`${slot.vessel.name}'s last training made it weaker, so it went back to its stronger version.`, 6000);
        else if (report.verdict === 'better' || report.helped) toast(`Training paid off: ${slot.vessel.name} now wins ${pct(report.kept ?? report.now)} of its test fights, up from ${pct(report.before)}.`, 6000);
      }
    } else if (type === 'round') {
      this.s.lastRound = data;
      this.app.refreshChip();
      if (this.world) this.updateTag();
      if (this.active && !document.hidden) {
        // Rounds can come 15+ times a second; the charts only need a few redraws.
        const now = performance.now();
        if (now - (this.progressAt || 0) > 300) { this.progressAt = now; this.renderProgress(); }
        else $('#stat-rounds').textContent = fmt(this.s.mind.rounds);
      }
    }
  }

  // Whether training made it stronger, and the way back to its other version.
  renderVersion() {
    const host = $('#version');
    const { mind } = this.s, { spare, report } = mind;
    const T = this.trainer.test;
    host.replaceChildren();
    if (this.trainer.running) {
      if (spare?.role === 'best' && spare.rounds) host.append(el('p', { class: 'fine', text: `Its best version, from round ${fmt(spare.rounds)}, is kept safe. Test fights check for a better one every so often.` }));
      return;
    }
    if (T?.slot === this.s) {
      host.append(el('div', { class: 'note' },
        el('p', { text: 'Testing what it learned in real-length fights…' }),
        el('progress', { max: T.total, value: T.done, 'aria-label': 'Test fights played' })));
      return;
    }
    if (!spare) return;
    const fought = mind.combat - (report?.combat ?? spare.combat);
    const tested = report && report.rounds === mind.rounds && fought < LESSONS_UNTESTED;
    const swap = (text) => {
      const b = el('button', { type: 'button', class: 'btn btn-quiet', text });
      b.addEventListener('click', () => this.switchVersion());
      return b;
    };
    let text, tone = '', actions;
    if (tested && report.verdict === 'switched') {
      text = 'You switched to its other version.';
      actions = [swap('Switch back')];
    } else if (tested) {
      const kept = pct(report.kept), now = pct(report.now), before = pct(report.before);
      if (report.verdict === 'better') {
        tone = 'good';
        text = `That made it stronger. It wins ${now} of its test fights, up from ${before}.`;
        actions = [swap('Undo this training')];
      } else if (report.verdict === 'back') {
        text = report.helped
          ? `Its strongest version came earlier, at round ${fmt(report.from)}, so it went back to that one. It wins ${kept} of its test fights, up from ${before} before you trained.`
          : `That made it weaker: it won ${now} of its test fights, and its version from round ${fmt(report.from)} won ${kept}. It went back to that version.`;
        actions = [swap('Use the newer one')];
      } else if (report.verdict === 'worse') {
        tone = 'bad';
        text = `It wins ${now} of its test fights now, and ${kept} before. That can be the price of new goals, so the choice is yours.`;
        actions = [swap('Go back to before')];
      } else {
        text = `About as strong as before. It won ${now} of its test fights, and ${before} before.`;
        actions = [swap('Go back to before')];
      }
    } else if (mind.rounds > spare.rounds || fought >= LESSONS_UNTESTED || !report) {
      if (mind.rounds === spare.rounds && fought < LESSONS_UNTESTED && mind.combat !== spare.combat) return;
      const test = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Test it now' });
      test.addEventListener('click', () => this.trainer.testNow());
      text = 'It has changed since its last test fights.';
      actions = [test, swap('Go back to before')];
    } else return;
    host.append(el('div', { class: `note ${tone}` }, el('p', { text }), el('div', { class: 'row' }, ...actions)));
  }

  switchVersion() {
    const { mind } = this.s;
    if (this.trainer.running || this.trainer.test?.slot === this.s || !swapVersion(mind)) return;
    mind.report = { rounds: mind.rounds, combat: mind.combat, verdict: 'switched' };
    mind.edited = false;
    this.trainer.session = null;
    this.app.mindChanged(this.s);
    this.renderVersion();
    if (this.tab === 'reflex') this.buildReflex();
    this.startBout();
  }

  // Plain suggestions from the latest skills, each with a one-click fix.
  renderAdvice() {
    const host = $('#advice');
    const s = this.s, r = this.s.lastRound;
    host.innerHTML = '';
    if (!r || s.mind.rounds < 25) return;
    const k = r.skills, P = s.praise, t = s.training;
    const bump = (key, by = 1) => () => { P[key] = Math.min(PRAISE_MAX, (P[key] || 0) + by); };
    const notes = [];
    const partners = this.trainer.partners();
    if (k.aim < 0.3) notes.push({ id: 'aim', text: 'It rarely points at the foe, so its swings and spells miss.', fix: 'Raise Face the foe', apply: bump('face') });
    if (k.whiffRate > 0.6 && k.hitsPerMin > 0) notes.push({ id: 'whiff', text: `Most of its swings (${Math.round(k.whiffRate * 100)}%) hit air.`, fix: 'Raise Careful swings', apply: bump('care') });
    if (k.outside > 0.06) notes.push({ id: 'ring', text: 'It spends time in the closing dark and burns.', fix: 'Raise Stay inside the ring', apply: bump('inside') });
    if (k.koRate > 0.85 && partners.every((p) => p === 'straw' || p === 'wander')) notes.push({ id: 'easy', text: 'It beats its partners almost every time. It needs tougher ones.', fix: 'Add the brawler and hexer', apply: () => { for (const p of ['brawler', 'hexer']) if (!t.partners.includes(p)) t.partners.push(p); } });
    if (k.ratio < 0.4 && partners.some((p) => p !== 'straw' && p !== 'wander')) notes.push({ id: 'trades', text: `It takes more damage than it deals (${Math.round(k.ratio * 100)}% of the damage is its own).`, fix: 'Raise Avoid hits', apply: bump('hurt') });
    if (k.marked > 0.12) {
      const drilled = partners.some((p) => p === 'gauntlet' || p === 'volley');
      notes.push(drilled
        ? { id: 'marks', text: `It spends ${Math.round(k.marked * 100)}% of the time where a shot or a mark is about to land.`, fix: 'Raise Keep out of red marks', apply: bump('clear') }
        : { id: 'marks', text: `It spends ${Math.round(k.marked * 100)}% of the time where a shot or a mark is about to land.`, fix: 'Add the volley archer and trap gauntlet', apply: () => { for (const p of ['volley', 'gauntlet']) if (!t.partners.includes(p)) t.partners.push(p); } });
    }
    if (P.spell > 0 && k.spellPerMin < 1 && s.mind.rounds > 120) notes.push({ id: 'spell', text: 'It almost never lands its spell.', fix: 'Raise Spell hits', apply: bump('spell') });
    const h = s.history;
    if (h.length > 120) {
      const a = h.slice(-120, -60).reduce((x, p) => x + p.fit, 0) / 60, b = h.slice(-60).reduce((x, p) => x + p.fit, 0) / 60;
      if (b - a < Math.abs(a) * 0.02 + 0.05 && t.settings.curiosity > 0.035) notes.push({ id: 'stall', text: 'Its score has stopped climbing.', fix: 'Fine-tune: lower curiosity', apply: () => { t.settings.curiosity = Math.max(0.03, +(t.settings.curiosity * 0.75).toFixed(3)); } });
    }
    for (const n of notes.filter((x) => !this.adviceSkip.has(x.id)).slice(0, 2)) {
      const fix = el('button', { type: 'button', class: 'btn btn-quiet', text: n.fix });
      fix.addEventListener('click', () => { n.apply(); this.adviceSkip.add(n.id); this.app.save(); this.buildPraise(); this.buildLearn(); this.buildPartners(); this.renderAdvice(); toast('Done. Give it a few dozen rounds to show.'); });
      const skip = el('button', { type: 'button', class: 'link', text: 'Not now' });
      skip.addEventListener('click', () => { this.adviceSkip.add(n.id); this.renderAdvice(); });
      host.append(el('div', { class: 'note' }, el('p', { text: n.text }), el('div', { class: 'row' }, fix, skip)));
    }
  }


  renderProgress() {
    const s = this.s;
    $('#stat-rounds').textContent = fmt(s.mind.rounds);
    $('#stat-rate').textContent = this.trainer.rate ? this.trainer.rate.toFixed(1) : '0';
    $('#stat-bouts').textContent = fmt(s.mind.boutsTried);
    const r = this.s.lastRound;
    const sk = r ? { ...r.skills, ring: 1 - r.skills.outside } : {};
    for (const k of SKILLS) {
      const v = Math.max(0, Math.min(1, sk[k.key] || 0));
      this.skillEls[k.key].bar.style.width = `${v * 100}%`;
      this.skillEls[k.key].val.textContent = `${Math.round(v * 100)}%`;
    }
    $('#lesson').textContent = r ? `Round ${fmt(r.round)}: ${r.lesson.text}` : 'Start training to see what the experiments try.';
    $('#exp-count').textContent = r ? `${r.experiments.length} tried` : '';
    if (r?.obey && this.tab === 'cards') this.renderObey();
    this.drawCurve();
    this.drawExperiments();
  }

  renderObey() {
    const host = $('#obey');
    const s = this.s;
    host.innerHTML = '';
    const ob = this.s.lastObey;
    const rotation = this.trainer.cardRotation();
    if (!rotation.some((i) => i >= 0)) { host.append(el('p', { class: 'obey-empty', text: 'Usual is the baseline for card drills. Select another card to compare it with Usual.' })); return; }
    if (!ob) { host.append(el('p', { class: 'obey-empty', text: 'Start training. Every dozen rounds the mind fights a few bouts holding each card, and this tab compares how it behaves against its usual self.' })); return; }
    const usual = ob.results.find((r) => r.hold === -1 && (r.ghost === undefined || r.ghost < 0));
    for (const r of ob.results) {
      if (r.hold < 0 || !rotation.includes(r.hold)) continue;
      const card = s.cards[r.hold];
      if (!card) continue;
      // Place cards are compared with where the usual mind wanders relative to the same hidden markers.
      const ghost = ob.results.find((x) => x.ghost === r.hold);
      const base = readSkills((hasTarget(card) && ghost ? ghost : usual).stats);
      const sk = readSkills(r.stats);
      const lines = [];
      let ok = 0, total = 0;
      const seen = new Set();
      for (const p of PRAISE) {
        // Judge only what the card asks for more of than usual.
        const diff = (card.praise[p.key] ?? 0) - (s.praise[p.key] ?? 0);
        const m = OBEY_METRIC[p.key];
        if (PLACE_KEYS.has(p.key) && !hasTarget(card)) continue;
        if (!m || diff < 0.75 || seen.has(m.key)) continue;
        seen.add(m.key);
        const want = m.dir;
        const a = sk[m.key], b = base[m.key];
        const good = (a - b) * want > Math.max(0.02, Math.abs(b) * 0.08);
        total++;
        if (good) ok++;
        const show = (v) => (m.pct ? `${Math.round(v * 100)}%` : fmt(v));
        lines.push(el('div', { class: `obey-line ${good ? 'ok' : 'bad'}` }, el('span', { text: `${m.text} (${want > 0 ? 'more' : 'less'})` }), el('b', { text: `${show(a)} vs ${show(b)}` })));
      }
      const head = el('h4', {}, iconCanvas(20, 20, (ctx) => { ctx.translate(10, 10); drawSigil(ctx, card.sigil, 20, WISP); }), card.name,
        el('small', { text: total ? `obeys ${ok} of ${total}` : 'asks for nothing different' }));
      const rules = ruleText(card.rules);
      if (rules.length) lines.push(el('div', { class: 'obey-line ok' }, el('span', { text: `Strict: ${rules.join(', ')}` }), el('b', { text: 'always' })));
      host.append(el('div', { class: 'obey-card' }, head, ...lines));
    }
    host.append(el('p', { class: 'obey-empty', text: `Measured at round ${fmt(ob.round)}. Each card is compared with the vessel's usual behavior against the same partners.` }));
  }

  // ---------------------------------------------------------------- charts

  sizeCanvas(c) {
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W: r.width, H: r.height };
  }

  // Two stacked charts that share the round axis: the score it earns in fixed
  // test bouts (top), and damage it deals and takes a minute (bottom).
  drawCurve() {
    if (this.tab !== 'progress') return;
    const h = this.s.history;
    $('#curve-chart').hidden = h.length < 2;
    $('#curve-placeholder').hidden = h.length >= 2;
    if (h.length < 2) return;
    const { ctx, W, H } = this.sizeCanvas($('#curve'));
    ctx.clearRect(0, 0, W, H);
    ctx.font = '14px "Alegreya Sans", "Gill Sans", system-ui, sans-serif';
    const smooth = (vals) => {
      const k = Math.max(1, Math.round(vals.length / 40));
      return vals.map((_, i) => { let sum = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(vals.length - 1, i + k); j++) { sum += vals[j]; n++; } return sum / n; });
    };
    const nice = (lo, hi) => { if (hi - lo < 1e-6) { hi += 1; lo -= 1; } const pad = (hi - lo) * 0.08; return [lo - pad, hi + pad]; };
    const ticks = (lo, hi, format) => [0.08, 0.5, 0.92].map((p) => {
      const value = lo + p * (hi - lo);
      return { value, label: format(value) };
    });
    const fit = h.map((p) => p.fit), fitS = smooth(fit);
    const [flo, fhi] = nice(Math.min(...fit), Math.max(...fit));
    const scoreTicks = ticks(flo, fhi, (v) => v.toFixed(fhi - flo < 10 ? 1 : 0));
    const dealt = smooth(h.map((p) => p.dealt)), taken = smooth(h.map((p) => p.taken));
    const [, dhi] = nice(0, Math.max(10, ...dealt, ...taken));
    const damageTicks = ticks(0, dhi, fmt);

    const L = Math.ceil(Math.max(...[...scoreTicks, ...damageTicks].map(({ label }) => ctx.measureText(label).width))) + 8;
    const R = 8, gap = 16, plotHeight = H - 32 - gap;
    const top = { y: 6, h: plotHeight * 0.56 };
    const bot = { y: top.y + top.h + gap, h: plotHeight * 0.44 };
    const plotWidth = W - L - R;
    if (plotWidth <= 0) return;
    const xs = (i) => L + (i / (h.length - 1)) * plotWidth;
    const axis = (panel, lo, hi, labels) => {
      const ys = (v) => panel.y + (1 - (v - lo) / (hi - lo)) * panel.h;
      ctx.strokeStyle = 'rgba(234,215,178,0.09)'; ctx.lineWidth = 1;
      ctx.fillStyle = '#bba98f'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (const { value, label } of labels) {
        const y = ys(value);
        ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke();
        ctx.fillText(label, L - 6, y);
      }
      if (lo < 0 && hi > 0) { ctx.strokeStyle = 'rgba(234,215,178,0.28)'; ctx.beginPath(); ctx.moveTo(L, ys(0)); ctx.lineTo(W - R, ys(0)); ctx.stroke(); }
      return ys;
    };
    const line = (vals, ys, color, width) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
      ctx.beginPath();
      vals.forEach((v, i) => { if (i) ctx.lineTo(xs(i), ys(v)); else ctx.moveTo(xs(i), ys(v)); });
      ctx.stroke();
    };
    const ys1 = axis(top, flo, fhi, scoreTicks);
    const ys2 = axis(bot, 0, dhi, damageTicks);

    // Draw change markers behind the data lines. The key explains their styles.
    h.forEach((p, i) => {
      if (!p.note) return;
      const mark = CURVE_MARKS[p.note] || CURVE_MARKS.praise;
      const x = xs(i);
      ctx.strokeStyle = mark.color; ctx.setLineDash(mark.dash);
      ctx.beginPath(); ctx.moveTo(x, top.y); ctx.lineTo(x, bot.y + bot.h); ctx.stroke();
    });
    ctx.setLineDash([]);
    line(fit, ys1, alpha(WISP, 0.35), 1);
    line(fitS, ys1, WISP, 2.4);
    line(dealt, ys2, CANDLE, 2);
    line(taken, ys2, CURVE_TAKEN, 2);

    // Round axis.
    const firstRound = `Round ${fmt(h[0].r)}`, lastRound = `Round ${fmt(h[h.length - 1].r)}`;
    const labelWidth = ctx.measureText(firstRound).width + ctx.measureText(lastRound).width + 8;
    ctx.fillStyle = '#bba98f'; ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left'; ctx.fillText(firstRound, labelWidth <= plotWidth ? L : 0, H - 5);
    ctx.textAlign = 'right'; ctx.fillText(lastRound, W - R, H - 5);

    // Hover readout.
    const read = $('#curve-read');
    if (this.curveHover != null && this.curveHover >= L) {
      const i = Math.min(h.length - 1, Math.round((this.curveHover - L) / plotWidth * (h.length - 1)));
      const x = xs(i);
      ctx.strokeStyle = alpha(BONE, 0.5); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, top.y); ctx.lineTo(x, bot.y + bot.h); ctx.stroke();
      for (const [v, ys, c] of [[fitS[i], ys1, WISP], [dealt[i], ys2, CANDLE], [taken[i], ys2, CURVE_TAKEN]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, ys(v), 3.5, 0, Math.PI * 2); ctx.fill(); }
      const point = h[i];
      const mark = CURVE_MARKS[point.note] || CURVE_MARKS.praise;
      const change = point.note ? ` · ${mark.label}` : '';
      read.textContent = `Round ${fmt(point.r)} · Score ${point.fit} · ${fmt(point.dealt)} dealt/min · ${fmt(point.taken)} taken/min${change}`;
    } else read.textContent = 'Hover over the chart for round details.';
  }


  drawExperiments() {
    if (this.tab !== 'progress') return;
    const { ctx, W, H } = this.sizeCanvas($('#exp-bars'));
    ctx.clearRect(0, 0, W, H);
    const r = this.s.lastRound;
    if (!r) return;
    const xs = [...r.experiments].sort((a, b) => b.fitness - a.fitness);
    const lo = Math.min(...xs.map((x) => x.fitness)), hi = Math.max(...xs.map((x) => x.fitness));
    const bw = W / xs.length;
    const q = Math.max(1, Math.floor(xs.length / 4));
    xs.forEach((x, i) => {
      const k = hi - lo > 1e-6 ? (x.fitness - lo) / (hi - lo) : 0.5;
      const h = 6 + k * (H - 10);
      ctx.fillStyle = i < q ? WISP : i >= xs.length - q ? alpha(BLOOD, 0.85) : alpha(BONE, 0.3);
      ctx.fillRect(i * bw + 1, H - h, Math.max(1, bw - 2), h);
    });
  }

  // ---------------------------------------------------------------- mind view

  drawMind() {
    const c = $('#mindview');
    const { ctx, W, H } = this.sizeCanvas(c);
    ctx.clearRect(0, 0, W, H);
    const brain = this.me?.brain;
    if (!brain || !brain.arch) return;
    const p = brain.params;
    const A = brain.arch;
    if (A.total !== p.length) return;
    const acts = brain.cols;
    const head = brain.head || 0;
    // Big tiers would be a solid wall of lines: show at most 40 nodes a column.
    const MAXN = 40;
    const cols = A.cols.map((col, li) => {
      const shown = li === 0 || li === A.cols.length - 1 ? col.n : Math.min(col.n, MAXN);
      return { n: col.n, shown, label: col.label, x: 90 + (li / (A.cols.length - 1)) * (W - 220) };
    });
    const nodeOf = (l, i) => (cols[l].shown === cols[l].n ? i : Math.floor(i * cols[l].shown / cols[l].n));
    const pos = cols.map((col) => Array.from({ length: col.shown }, (_, i) => [col.x, 14 + ((i + 0.5) / col.shown) * (H - 28)]));
    // Show senses grouped without changing the wiring.
    const groupOrder = ['foe', 'threat', 'self', 'world', 'ally', 'mark', 'card'];
    const order = SENSES.map((sn, i) => i).sort((a, b) => groupOrder.indexOf(SENSES[a].group) - groupOrder.indexOf(SENSES[b].group) || a - b);
    const slotOf = new Int32Array(N_IN);
    order.forEach((i, k) => { slotOf[i] = k; });
    // The old roll output does nothing now, so it gets no dot, no lines and no gap.
    const lastCol = cols.length - 1, live = ACTIONS.filter((a) => a.key !== 'roll');
    pos[lastCol] = ACTIONS.map((a) => (a.key === 'roll' ? null : [cols[lastCol].x, 14 + ((live.indexOf(a) + 0.5) / live.length) * (H - 28)]));
    pos[0] = SENSES.map((_, i) => [cols[0].x, 14 + ((slotOf[i] + 0.5) / N_IN) * (H - 28)]);
    // Connections: brighter for stronger weights; for big tiers, only the strongest.
    ctx.lineWidth = 1;
    const links = [...A.links, ...A.headLinks(head)];
    const cut = (L) => (L.blk.nIn * L.blk.nOut > 4000 ? 0.55 : 0.25);
    for (const L of links) {
      const B = L.blk, min = cut(L);
      for (let j = 0; j < B.nOut; j++) {
        const b = pos[L.to][nodeOf(L.to, L.toOff + j)];
        if (!b) continue;
        for (let k = 0; k < L.inCount; k++) {
          const i = L.inStart + k;
          const w = p[B.w + j * B.nIn + i];
          const m = Math.abs(w);
          if (m < min) continue;
          const src = L.inMap ? L.inMap[i] : L.fromOff + k;
          const a = pos[L.from][nodeOf(L.from, src)];
          ctx.strokeStyle = alpha(w > 0 ? WISP : BLOOD, Math.min(0.5, m * 0.14));
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
      }
    }
    // Node dots light up with live activity.
    let hover = null;
    const last = cols.length - 1;
    pos.forEach((col, l) => col.forEach((at, i) => {
      if (!at) return;
      const [x, y] = at;
      const v = l === 0 ? acts[0][i] : acts[l][cols[l].shown === cols[l].n ? i : Math.floor(i * cols[l].n / cols[l].shown)];
      const r = l === 0 || l === last ? 3.4 : 3;
      ctx.fillStyle = v >= 0 ? mix('#3a2a44', WISP, Math.min(1, Math.abs(v))) : mix('#3a2a44', BLOOD, Math.min(1, Math.abs(v)));
      ctx.strokeStyle = INK;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (this.mindHover && Math.hypot(this.mindHover.x - x, this.mindHover.y - y) < 6) hover = { l, i, v };
    }));
    // Column titles.
    ctx.font = '11px "Alegreya Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9d8fa6';
    cols.forEach((col, l) => { if (l > 0 && l < last) ctx.fillText(col.shown < col.n ? `${col.label} (${col.n})` : col.label, col.x, 10); });
    // Labels: sense groups on the left, actions on the right.
    ctx.font = '11.5px "Alegreya Sans", sans-serif';
    ctx.textAlign = 'right';
    const groups = [];
    order.forEach((i) => {
      const sn = SENSES[i];
      const g = groups[groups.length - 1];
      if (g && g.group === sn.group) g.end = i; else groups.push({ group: sn.group, start: i, end: i });
    });
    const gName = { self: 'itself', foe: 'the foe', threat: 'shots, marks', world: 'the world', ally: 'allies', mark: 'the marker', card: 'cards' };
    for (const g of groups) {
      const y0 = pos[0][g.start][1], y1 = pos[0][g.end][1];
      ctx.strokeStyle = alpha(BONE, 0.25);
      ctx.beginPath(); ctx.moveTo(72, y0); ctx.lineTo(72, y1); ctx.stroke();
      ctx.fillStyle = '#9d8fa6';
      ctx.fillText(gName[g.group], 66, (y0 + y1) / 2 + 4);
    }
    ctx.textAlign = 'left';
    ctx.font = '11px "Alegreya Sans", sans-serif';
    ACTIONS.forEach((a, i) => {
      if (a.key === 'roll') return;
      const [x, y] = pos[last][i];
      const v = acts[last][i];
      ctx.fillStyle = BONE;
      ctx.fillText(`${a.label} ${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`, x + 9, y + 4);
    });
    const hostText = $('#mind-hover');
    const S = SHAPE_BY_ID[A.shape];
    if (hover) {
      const what = hover.l === 0 ? `Sense: <b>${SENSES[hover.i].label}</b>`
        : hover.l === last ? `Action: <b>${ACTIONS[hover.i].label}</b>${ACTIONS[hover.i].hint ? `. ${ACTIONS[hover.i].hint}` : ''}`
        : `A unit in <b>${cols[hover.l].label}</b>`;
      hostText.innerHTML = `${what}. Right now it reads ${hover.v >= 0 ? '+' : '−'}${Math.abs(hover.v).toFixed(2)}.`;
    } else if (!this.mindHover) {
      const card = this.me && this.world ? this.world.fighters[0].cmd : -1;
      hostText.innerHTML = `A <b>${S.name}</b> mind with ${fmt(A.total)} weights. Point at a node to see what it senses or does. Showing the <b>${card >= 0 ? this.s.cards[card]?.name : 'usual'}</b> head, which the active card picks.`;
    }
  }

  // ---------------------------------------------------------------- reflex grid

  buildReflex() {
    const filt = $('#reflex-filter');
    if (!filt.childElementCount) {
      for (const [id, label] of SENSE_GROUPS) {
        const b = el('button', { type: 'button', class: id === this.reflexFilter ? 'on' : '', text: label });
        b.addEventListener('click', () => { this.reflexFilter = id; for (const x of filt.children) x.classList.toggle('on', x === b); this.buildReflex(); });
        filt.append(b);
      }
    }
    const host = $('#reflex-grid');
    host.innerHTML = '';
    const shown = ACTIONS.map((a, j) => j).filter((j) => ACTIONS[j].key !== 'roll');
    host.style.gridTemplateColumns = `minmax(150px, max-content) repeat(${shown.length}, minmax(56px, 1fr))`;
    host.append(el('span', { class: 'corner' }));
    const heads = [];
    for (const j of shown) heads[j] = el('span', { class: 'ch', text: ACTIONS[j].label, title: ACTIONS[j].hint || '' });
    host.append(...shown.map((j) => heads[j]));
    this.reflexCells = [];
    const p = this.s.mind.params;
    const A = archOf(p) || DEFAULT_ARCH;
    SENSES.forEach((sn, i) => {
      if (this.reflexFilter !== 'all' && sn.group !== this.reflexFilter) return;
      const rh = el('span', { class: 'rh', text: sn.label });
      host.append(rh);
      for (const j of shown) {
        const idx = reflexIndex(A, i, j);
        const cell = el('div', { class: 'cell', title: `${sn.label} → ${ACTIONS[j].label}`, tabindex: '0', role: 'slider', 'aria-label': `${sn.label} to ${ACTIONS[j].label}` });
        const set = (v) => { v = Math.max(-4, Math.min(4, v)); this.s.mind.params[idx] = v; this.s.mind.edited = true; this.paintCell(cell, v); };
        let startY = 0, startV = 0, dragging = false;
        cell.addEventListener('pointerdown', (e) => { dragging = true; startY = e.clientY; startV = this.s.mind.params[idx]; cell.setPointerCapture(e.pointerId); });
        cell.addEventListener('pointermove', (e) => { if (dragging) set(startV + (startY - e.clientY) * 0.03); });
        cell.addEventListener('pointerup', () => { dragging = false; this.app.save(true); });
        cell.addEventListener('pointercancel', () => { dragging = false; this.app.save(true); });
        // Plain scrolling moves the grid; Option/Alt + scroll changes the weight.
        cell.addEventListener('wheel', (e) => { if (!e.altKey) return; e.preventDefault(); set(this.s.mind.params[idx] - Math.sign(e.deltaY) * 0.1); this.app.save(true); }, { passive: false });
        cell.addEventListener('keydown', (e) => {
          const d = e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowDown' ? -0.1 : 0;
          if (d) { e.preventDefault(); set(this.s.mind.params[idx] + d); this.app.save(true); }
          if (e.key === 'Delete' || e.key === 'Backspace' || e.key === '0') { set(0); this.app.save(true); }
        });
        cell.addEventListener('dblclick', () => { set(0); this.app.save(true); });
        cell.addEventListener('pointerenter', () => { rh.classList.add('hot'); heads[j].classList.add('hot'); });
        cell.addEventListener('pointerleave', () => { rh.classList.remove('hot'); heads[j].classList.remove('hot'); });
        this.paintCell(cell, p[idx]);
        this.reflexCells.push({ cell, idx });
        host.append(cell);
      }
    });
  }


  paintCell(cell, v) {
    const m = Math.min(1, Math.abs(v) / 2);
    cell.style.background = mix('#2a2033', v >= 0 ? WISP : BLOOD, m);
    cell.style.color = m > 0.55 ? INK : BONE;
    cell.textContent = Math.abs(v) >= 0.05 ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}` : '';
    cell.setAttribute('aria-valuenow', v.toFixed(2));
  }


  // ---------------------------------------------------------------- live bout

  // Ring bouts and dungeon drills share the sandbox canvas, each with its own renderer.
  useView(room) {
    if (room && !this.roomArena) this.roomArena = new DungeonArena($('#sandbox'), { labels: true, aimLines: true, mine: 0, maxZoom: 1.9 });
    const next = room ? this.roomArena : this.ringArena;
    if (next !== this.arena) { this.arena = next; this.arena.resize(); }
  }

  startBout() {
    const s = this.s;
    const partners = this.trainer.partners();
    const pk = partners[this.boutIndex++ % partners.length];
    const rival = isRival(pk) ? this.trainer.rivals()[pk] : null;
    const rng = makeRng(this.rng.seed());
    const dur = s.training.settings.duration;
    const rules = headRules(s.rules, s.cards);
    const drill = isDrill(pk);
    if (drill) {
      const dungeon = drillDungeon(s.training.arena);
      this.world = makeDrillWorld(pk, dungeon, rng.seed(), { name: s.vessel.name, look: s.vessel.look, loadout: s.vessel.loadout }, TRAIN_HP);
      this.world.useHitstop = true;
      this.partner = null;
      this.partners = null;
      this.teamN = 1;
      this.duration = drillDuration(dur);
      this.partnerName = DRILLS[pk].name;
    } else {
      const team = teamSize(s.training.settings.team);
      const long = dur * (team > 1 ? 1.5 : 1);
      const ring = s.training.settings.ring ? { from: ARENA_R, to: 190, start: long * 0.25, end: long * 0.9 } : null;
      const bout = makeBout({
        spec: { name: s.vessel.name, look: s.vessel.look, loadout: s.vessel.loadout }, partner: pk, rival,
        params: s.mind.params, rules, mirrorParams: s.mind.params, ring, arena: this.trainArena(), team, hitstop: true,
      }, rng);
      this.world = bout.world;
      this.partners = bout.partners;
      this.partner = null;
      this.duration = long;
      this.partnerName = `${team > 1 ? `${team} ` : ''}${rival ? rival.name : PARTNERS[pk].name}${team > 1 ? 's' : ''}`;
      this.teamN = team;
    }
    this.me = mindController(s.mind.params, rules);
    const rotation = this.trainer.cardRotation();
    const cardsOnly = s.training.selectedCards.length > 0;
    const places = s.cards.map((c) => (hasTarget(c) ? c.target : null));
    this.follow = scheduleFollower(makeSchedule(rng, rotation, this.duration, undefined, places, -1, cardsOnly));
    this.followP = pk === 'mirror' && this.teamN === 1 ? scheduleFollower(makeSchedule(rng, rotation, dur, undefined, places, -1, cardsOnly)) : null;
    this.follow(this.world, 0);
    if (this.followP) this.followP(this.world, 1);
    this.acc = 0;
    this.freeze = 0;
    this.endT = 0;
    this.acts = this.world.fighters.map(() => ({}));
    this.useView(drill);
    this.arena.opts.cardNames = [s.cards.map((c) => c.name), pk === 'mirror' ? s.cards.map((c) => c.name) : []];
    this.arena.opts.cardSigils = [s.cards.map((c) => c.sigil), pk === 'mirror' ? s.cards.map((c) => c.sigil) : []];
    this.arena.setWorld(this.world);
    if (drill) {
      this.arena.opts.doorOpen = false;
      this.arena.setRoom(this.world.drill.dungeon, this.world.drill.layout, rng.seed() % 997);
    } else {
      this.arena.setArena(this.trainArena());
    }
    this.arena.reset(true);
    if (!this.trainer.running) this.arena.draw();
    this.updateTag();
  }

  trainArena() {
    const a = this.s.training.arena;
    return this.app.unlocked('arena', a) ? a : 'grove';
  }

  updateTag() {
    const s = this.s;
    const f = this.world?.fighters[0];
    const card = f?.cmd === -1 ? USUAL_CARD.name : s.cards[f?.cmd]?.name;
    const rounds = s.mind.rounds;
    $('#bout-tag').replaceChildren(
      el('b', { text: s.vessel.name }),
      `${this.teamN > 1 ? ` and ${this.teamN - 1} copies` : ''} vs ${this.partnerName} · ${rounds ? `${fmt(rounds)} ${rounds === 1 ? 'round' : 'rounds'} trained` : 'Fresh mind'}`,
      card ? `, playing ${card}` : '',
    );
  }

  tickBout(dt) {
    const w = this.world;
    if (!w) return;
    if (this.endT > 0) {
      this.endT -= dt;
      if (this.endT <= 0) this.startBout();
      return;
    }
    if (this.freeze > 0) { this.freeze -= dt; return; }
    this.acc += Math.min(0.1, dt) * this.speed;
    // Always use the latest weights (they change in place as training runs).
    this.me.brain.params = this.s.mind.params;
    let cmdChanged = false;
    while (this.acc >= DT) {
      this.acc -= DT;
      const f = w.fighters[0];
      if (w.tick % DECIDE_EVERY === 0) {
        const was = f.cmd;
        this.follow(w, 0);
        if (this.followP) this.followP(w, 1);
        if (f.cmd !== was) cmdChanged = true;
        this.acts[0] = this.me.think(w, 0);
        if (this.partners) for (let i = 1; i < this.acts.length; i++) {
          const p = this.partners[i];
          if (!p) continue;
          if (w.fighters[i].team === 0) p.brain.params = this.s.mind.params;
          this.acts[i] = p.think(w, i);
        }
      }
      const events = step(w, this.acts);
      this.arena.onEvents(events, { sound: this.app.active === 'train' && this.speed <= 1 });
      if (w.stop > 0 && this.speed <= 1) { this.freeze = w.stop; this.acc = 0; break; }
      // A drill ends when the vessel falls or the room is cleared.
      const roomDone = w.drill && w.time > 1 && (f.st === 'dead' || !w.fighters.some((x) => x.mon && x.st !== 'dead'));
      if (w.over || roomDone || w.time >= this.duration) { this.endT = w.over || roomDone ? 1.6 : 0.6; break; }
    }
    if (cmdChanged) this.updateTag();
  }

  // ---------------------------------------------------------------- screen hooks

  enter() {
    this.active = true;
    if (this.lastCharacter !== this.s) {
      this.lastCharacter = this.s;
      this.praiseTab = 0;
      this.boutIndex = 0;
      this.curveHover = null;
      this.mindHover = null;
      this.adviceSkip.clear();
      this.buildShape();
    }
    this.arena.resize();
    this.startBout();
    $$('[data-pace]').forEach((b) => b.classList.toggle('on', b.dataset.pace === this.s.training.pace));
    this.buildPartners();
    this.buildPlaybook();
    this.buildPraise();
    this.buildLearn();
    this.refreshTrainingViews();
    if (this.pausedFor === this.s) this.trainer.start();
  }

  refreshTrainingViews() {
    if (this.tab === 'cards') this.renderObey();
    if (this.tab === 'reflex') this.buildReflex();
    this.renderProgress();
    this.renderVersion();
    this.renderAdvice();
    $('#sandbox-hint').hidden = this.s.mind.rounds > 0 || this.trainer.running;
  }

  captureActivity() {
    return { slot: this.s.vessel.id, running: this.trainer.running || !!this.resumeOnShow || this.pausedFor === this.s, tab: this.tab, speed: this.speed };
  }

  restoreActivity(saved) {
    $$('.tabs [role=tab]').find((button) => button.dataset.tab === saved.tab)?.click();
    $$('[data-speed]').find((button) => +button.dataset.speed === saved.speed)?.click();
    if (!saved.running || saved.slot !== this.s.vessel.id) return;
    if (document.hidden) this.resumeOnShow = true;
    else this.trainer.start();
  }

  leave() {
    this.active = false;
    const dialog = $('#card-delete');
    if (dialog.open) dialog.close('cancel');
  }

  // Stops training for now. It picks up again when this vessel is back on this screen.
  pause() {
    if (!this.trainer.running && !this.resumeOnShow) return;
    this.resumeOnShow = false;
    this.pausedFor = this.s;
    this.trainer.stop();
    toast(`${this.s.vessel.name}'s training is paused. It carries on when you open Train with ${this.s.vessel.name}.`, 5000);
  }

  resizeCanvases() {
    this.arena.resize();
    if (this.world) this.arena.draw();
    this.drawCurve();
    this.drawExperiments();
  }

  resize() { this.resizeCanvases(); }

  // Full frame rate only while the sandbox has something to show.
  get fps() { return this.trainer.running ? 60 : 20; }

  frame(dt) {
    if (this.trainer.running) {
      this.tickBout(dt);
      this.arena.frame(dt);
    }
    this.mindT += dt;
    if (this.tab === 'mind' && this.mindT > 0.06) { this.mindT = 0; this.drawMind(); }
    this.reflexT += dt;
    if (this.tab === 'reflex' && this.reflexT > 1 && this.trainer.running && this.reflexCells) {
      this.reflexT = 0;
      const p = this.s.mind.params;
      for (const { cell, idx } of this.reflexCells) this.paintCell(cell, p[idx]);
    }
    if (this.trainer.running) $('#stat-rate').textContent = this.trainer.rate ? this.trainer.rate.toFixed(1) : '…';
  }
}
