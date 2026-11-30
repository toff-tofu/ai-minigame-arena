// Train: the live sandbox, the controls that shape learning, and the views
// that show what the mind is doing and how it is changing.

import {
  DT, DECIDE_EVERY, ARENA_R, PRAISE, PRAISE_GROUPS, PRAISE_MAX, GOALS, RULES, CARD_TARGETS, CARD_TEMPLATES, CARD_SIGILS,
  MAX_CARDS, DEFAULT_PRAISE, TRAIN_HP, WEAPONS, SPELLS, hasRules,
} from '../sim/constants.js';
import { createWorld, step } from '../sim/sim.js';
import { mindController, SENSES, ACTIONS, LAYOUT, LAYERS, N_IN, N_OUT, reflexIndex, HEADS } from '../sim/brain.js';
import { spawnPair, partnerSpec, makePartner, makeSchedule, readSkills, scheduleFollower } from '../sim/episode.js';
import { headRules } from '../sim/rules.js';
import { DEFAULT_SETTINGS } from '../sim/es.js';
import { COACH } from '../train/trainer.js';
import { PARTNERS, PARTNER_ORDER } from '../sim/partners.js';
import { makeRng } from '../sim/rng.js';
import { Arena } from '../render/arena.js';
import { drawVessel, idlePose, drawSigil, iconCanvas, portrait, INK, BONE, BLOOD, CANDLE, WISP, alpha, mix } from '../render/art.js';
import { $, $$, el, slider, tarotButton, toast, fmt } from './widgets.js';
import { resetMind, seedCardHead, removeCard, cardFrom } from '../store.js';
import { play } from '../audio.js';

const SKILLS = [
  { key: 'aim', label: 'Aim', hint: 'Share of time its aim points at the foe', pct: true },
  { key: 'footwork', label: 'Footwork', hint: 'Share of time within striking distance', pct: true },
  { key: 'accuracy', label: 'Accuracy', hint: 'Swings that land', pct: true },
  { key: 'dodge', label: 'Dodging', hint: 'Attacks it rolled or dashed through', pct: true },
  { key: 'spell', label: 'Spells', hint: 'Casts that hit', pct: true },
  { key: 'ratio', label: 'Trades', hint: 'Its share of all damage dealt in the bout', pct: true },
  { key: 'ring', label: 'Ring sense', hint: 'Time spent inside the closing ring', pct: true },
  { key: 'koRate', label: 'Knockouts', hint: 'Bouts it wins by knockout', pct: true },
];

// Which behavior proves each kind of praise is being followed.
const OBEY_METRIC = {
  hit: { key: 'dealtPerMin', dir: 1, text: 'Damage dealt a minute' },
  hurt: { key: 'takenPerMin', dir: -1, text: 'Damage taken a minute' },
  close: { key: 'avgDist', dir: -1, text: 'Distance to the foe' },
  far: { key: 'avgDist', dir: 1, text: 'Distance to the foe' },
  dodge: { key: 'dodgesPerMin', dir: 1, text: 'Dodges a minute' },
  spell: { key: 'spellPerMin', dir: 1, text: 'Spell damage a minute' },
  center: { key: 'avgCenter', dir: -1, text: 'Distance from the center' },
  inside: { key: 'outside', dir: -1, text: 'Time outside the ring', pct: true },
  care: { key: 'whiffRate', dir: -1, text: 'Swings that miss', pct: true },
  face: { key: 'aim', dir: 1, text: 'Time aimed at the foe', pct: true },
  mark: { key: 'markDist', dir: -1, text: 'Distance to the marker' },
  herd: { key: 'herdDist', dir: -1, text: "Foe's distance to the marker" },
};
const PLACE_KEYS = new Set(['mark', 'herd']);
const GROUP_COLOR = { fight: CANDLE, safe: WISP, where: '#b99be0', marker: '#e98a5a' };
const trim = (v) => v.toFixed(2).replace(/\.?0+$/, '') || '0';
const hasTarget = (c) => !!c && c.target && c.target !== 'none';
const SENSE_GROUPS = [['all', 'All'], ['foe', 'The foe'], ['self', 'Itself'], ['world', 'The world'], ['ally', 'Allies'], ['mark', 'The marker'], ['card', 'Cards']];
const ruleText = (r) => RULES.flatMap((x) => (r?.[x.key] && r[x.key] !== 'free' ? [x.options.find(([v]) => v === r[x.key])?.[1]] : [])).filter(Boolean);

function partnerArt(kind, state) {
  return (ctx, size) => {
    const p = PARTNERS[kind];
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
    this.arena = new Arena($('#sandbox'), { labels: true, aimLines: true, mine: 0, maxZoom: 2 });
    this.rng = makeRng((Math.random() * 1e9) | 0);
    this.speed = 1;
    this.boutIndex = 0;
    this.world = null;
    this.active = false;
    this.praiseTab = 0;
    this.lastRound = null;
    this.mindHover = null;
    this.mindT = 0;
    this.reflexT = 0;
    this.echoTests = {};
    this.adviceSkip = new Set();
    this.reflexFilter = 'all';
    this.build();
    this.trainer.on((type, data) => this.onTrainer(type, data));
  }

  get s() { return this.app.state; }

  // ---------------------------------------------------------------- build

  build() {
    const s = this.s;
    $('#train-toggle').addEventListener('click', () => {
      if (this.trainer.running) this.trainer.stop();
      else this.trainer.start();
    });
    $$('[data-speed]').forEach((b) => b.addEventListener('click', () => {
      this.speed = +b.dataset.speed;
      $$('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
    }));
    $$('[data-pace]').forEach((b) => {
      b.classList.toggle('on', b.dataset.pace === s.training.pace);
      b.addEventListener('click', () => {
        s.training.pace = b.dataset.pace;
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
      if (this.tab === 'echoes') this.buildEchoes();
      this.resizeCanvases();
    }));
    this.tab = 'progress';

    this.buildPartners();
    this.buildPraise();
    this.buildPlaybook();
    this.buildLearn();
    this.buildEchoes();
    this.buildSkills();
    $('#card-add').addEventListener('click', () => this.addCard());
    $('#mind-reset').addEventListener('click', () => {
      if (!confirm('Start a new mind? Your vessel forgets everything it learned. Save an echo first if you might want it back.')) return;
      this.trainer.stop();
      resetMind(s);
      this.app.save();
      this.app.refreshChip();
      this.lastRound = null;
      this.renderProgress();
      this.startBout();
      toast('A fresh mind. It can barely stand.');
    });
    $('#mind-jolt').addEventListener('click', () => {
      const p = s.mind.params, r = makeRng((Math.random() * 1e9) | 0);
      for (let i = 0; i < p.length; i++) p[i] += r.gauss() * 0.15;
      this.app.save(true);
      toast('Jolted. Every weight moved a little at random.');
    });
    $('#mind-calm').addEventListener('click', () => {
      const p = s.mind.params;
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

  buildPartners() {
    const s = this.s;
    const host = $('#partners');
    host.innerHTML = '';
    const coached = s.training.coach;
    const now = this.trainer.partners();
    $('#partners-note').textContent = coached
      ? `The coach is choosing: right now ${COACH[Math.min(COACH.length - 1, s.training.coachStage || 0)].name}. Echoes you tick still join in. Turn the coach off under How it learns to choose yourself.`
      : 'Bouts are drawn from every partner you pick. Start with the straw dummy until it can walk, aim and swing.';
    const items = PARTNER_ORDER.map((k) => ({ id: k, name: PARTNERS[k].name, title: PARTNERS[k].blurb, art: partnerArt(k, s) }));
    for (const e of s.echoes) {
      items.push({
        id: `echo:${e.id}`, name: e.name, title: `${e.source === 'rival' ? 'A rival' : 'An echo'} trained for ${fmt(e.rounds)} rounds.`,
        art: (ctx, size) => { const pose = idlePose(e.look, e.loadout, 0.6, -1); pose.blink = false; const k = size / 78; ctx.translate(0, size * 0.5); ctx.scale(k, k); drawVessel(ctx, pose, 1.7); },
      });
    }
    for (const it of items) {
      const isEcho = it.id.startsWith('echo:');
      const locked = coached && !isEcho;
      const b = tarotButton({
        w: 62, h: 88, label: it.name, title: locked ? `${it.title} The coach picks this one for now.` : it.title, role: 'checkbox', accent: isEcho ? WISP : BLOOD,
        selected: locked ? now.includes(it.id) : s.training.partners.includes(it.id), art: it.art,
        onClick: () => {
          if (locked) { toast('The coach is choosing sparring partners. Turn it off under How it learns to pick them yourself.'); return; }
          const list = s.training.partners;
          const i = list.indexOf(it.id);
          if (i >= 0) { if (list.length > 1 || coached) list.splice(i, 1); else { toast('Keep at least one partner.'); return; } }
          else list.push(it.id);
          b.setSelected(list.includes(it.id));
          this.app.save(true);
        },
      });
      if (locked) b.classList.add('coached');
      host.append(b);
    }
    this.paintCoach();
  }

  paintCoach() {
    const t = this.s.training;
    const i = Math.min(COACH.length - 1, t.coachStage || 0);
    $('#coach-line').innerHTML = t.coach
      ? `Coach: sparring with <b>${COACH[i].name}</b>, step ${i + 1} of ${COACH.length}`
      : 'You are choosing the sparring partners.';
  }


  buildPraise() {
    const s = this.s;
    const tabs = $('#praise-tabs');
    tabs.innerHTML = '';
    if (this.praiseTab > s.cards.length) this.praiseTab = 0;
    const entries = [{ name: 'Usual', sigil: null }, ...s.cards];
    entries.forEach((c, i) => {
      const b = el('button', { type: 'button', role: 'tab', 'aria-selected': String(i === this.praiseTab) });
      if (c.sigil) b.append(iconCanvas(18, 18, (ctx) => { ctx.translate(9, 9); drawSigil(ctx, c.sigil, 18, WISP); }));
      else b.append(iconCanvas(18, 18, (ctx) => { ctx.fillStyle = BONE; ctx.beginPath(); ctx.arc(9, 9, 3, 0, Math.PI * 2); ctx.fill(); }));
      b.append(c.name);
      b.addEventListener('click', () => { this.praiseTab = i; this.buildPraise(); });
      tabs.append(b);
    });
    const card = this.praiseTab === 0 ? null : s.cards[this.praiseTab - 1];
    const profile = card ? card.praise : s.praise;
    const marked = hasTarget(card);
    $('#praise-note').textContent = !card
      ? 'How it is judged when no card is active. Pick a goal to start from, then fine-tune. Only the balance between sliders matters; set one to off to stop rewarding it.'
      : marked
        ? `While ${card.name} is active it is judged by these instead. In training its marker goes to ${CARD_TARGETS.find((t) => t.id === card.target).name.toLowerCase()}, so it learns to use it in a fight.`
        : `While ${card.name} is active it is judged by these instead.`;

    const goals = $('#goals');
    goals.innerHTML = '';
    this.goalEls = GOALS.map((g) => {
      const b = el('button', { type: 'button', class: 'goal', title: g.line },
        iconCanvas(24, 24, (ctx) => { ctx.translate(12, 12); drawSigil(ctx, g.sigil, 24, BONE); }), el('span', { text: g.name }));
      b.addEventListener('click', () => {
        for (const p of PRAISE) if (p.group !== 'marker') profile[p.key] = g.praise[p.key] ?? 0;
        this.trainer.praiseChanged = true;
        this.app.save(true);
        this.buildPraise();
        play('card');
        toast(`${g.name}: ${g.line}`);
      });
      goals.append(b);
      return { b, g };
    });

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
          onInput: (v) => { profile[p.key] = v; this.trainer.praiseChanged = true; row.classList.toggle('off', !v); this.paintBalance(profile, marked); this.app.save(true); },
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
    for (const { b, g } of this.goalEls || []) {
      const on = PRAISE.every((p) => p.group === 'marker' || Math.abs((profile[p.key] ?? 0) - (g.praise[p.key] ?? 0)) < 0.01);
      b.setAttribute('aria-pressed', String(on));
    }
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
    s.cards.forEach((c, i) => {
      const sig = el('button', { type: 'button', class: 'pcard-sigil', title: 'Change the sigil', 'aria-label': `Change sigil for ${c.name}` },
        iconCanvas(40, 40, (ctx) => { ctx.fillStyle = '#2a1f33'; ctx.beginPath(); ctx.arc(20, 20, 19, 0, Math.PI * 2); ctx.fill(); ctx.translate(20, 20); drawSigil(ctx, c.sigil, 34, WISP); }));
      sig.addEventListener('click', () => {
        c.sigil = CARD_SIGILS[(CARD_SIGILS.indexOf(c.sigil) + 1) % CARD_SIGILS.length];
        this.buildPlaybook(); this.buildPraise(); this.app.save(true);
      });
      const name = el('input', { type: 'text', value: c.name, maxlength: 14, 'aria-label': `Card ${i + 1} name` });
      name.addEventListener('change', () => { c.name = name.value.trim().slice(0, 14) || `Card ${i + 1}`; this.buildPraise(); this.app.save(true); });
      const practice = el('input', { type: 'checkbox', checked: c.practice ? true : undefined });
      practice.addEventListener('change', () => { c.practice = practice.checked; this.app.save(true); });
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
      const edit = el('button', { type: 'button', class: 'link', text: 'Goals and rules' });
      edit.addEventListener('click', () => { this.praiseTab = i + 1; this.buildPraise(); $('#praise-tabs').closest('details').open = true; $('#praise-tabs').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      const remove = el('button', { type: 'button', class: 'link', text: 'Remove' });
      remove.addEventListener('click', () => {
        if (!confirm(`Remove ${c.name}? Whatever the mind learned for it is lost.`)) return;
        removeCard(s, i);
        this.praiseTab = 0;
        this.buildPlaybook(); this.buildPraise(); this.app.save();
      });
      const rules = ruleText(c.rules);
      host.append(el('div', { class: 'pcard' },
        sig, name, el('span', { class: 'key', text: `${i + 1}` }),
        el('label', { class: 'pcard-target' }, el('span', { text: 'Marker' }), target),
        el('p', { class: 'pcard-rules', text: rules.length ? `Rules: ${rules.join(', ')}` : 'No strict rules' }),
        el('div', { class: 'pcard-meta' }, el('label', {}, practice, 'Practice'), edit, remove),
      ));
    });
    $('#card-add').disabled = s.cards.length >= MAX_CARDS;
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
    bind('#opt-autoecho', () => t.autoEcho, (v) => { t.autoEcho = v; });
    bind('#opt-coach', () => t.coach, (v) => {
      t.coach = v;
      if (!v) t.partners = this.trainer.partners().filter((p) => !p.startsWith('echo:')).concat(t.partners.filter((p) => p.startsWith('echo:')));
      this.buildPartners();
    });
    $('#learn-defaults').onclick = () => { Object.assign(st, DEFAULT_SETTINGS); this.buildLearn(); save(); toast('Learning settings are back to their defaults.'); };
  }


  buildEchoes() {
    const s = this.s;
    const host = $('#echoes');
    host.innerHTML = '';
    const slot = el('button', { type: 'button', class: 'echo-slot' },
      iconCanvas(54, 54, (ctx) => {
        ctx.translate(27, 27);
        ctx.strokeStyle = alpha(WISP, 0.7); ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = WISP; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.moveTo(0, -9); ctx.lineTo(0, 9); ctx.stroke();
      }),
      el('b', { text: 'Keep this mind' }),
      el('small', { text: `${s.echoes.length} of 8 echoes kept. An echo is a frozen copy you can spar with or bring back.` }));
    slot.addEventListener('click', () => this.saveEcho());
    host.append(slot);
    for (const e of [...s.echoes].reverse()) host.append(this.echoCard(e));
  }

  echoCard(e) {
    const s = this.s;
    const pid = `echo:${e.id}`;
    const kind = e.source === 'rival' ? 'Rival' : e.source === 'auto' ? 'Kept by itself' : 'Echo';
    const name = el('input', { type: 'text', value: e.name, maxlength: 22, 'aria-label': 'Echo name' });
    name.addEventListener('change', () => { e.name = name.value.trim().slice(0, 22) || e.name; this.app.save(true); this.buildPartners(); });
    const spark = iconCanvas(120, 30, (ctx, w, h) => {
      const v = e.curve || [];
      if (v.length < 2) { ctx.fillStyle = '#7d7088'; ctx.font = '11px "Alegreya Sans", sans-serif'; ctx.fillText('No curve saved', 2, 18); return; }
      const lo = Math.min(...v), hi = Math.max(...v) || 1;
      ctx.strokeStyle = WISP; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
      ctx.beginPath();
      v.forEach((y, i) => { const x = (i / (v.length - 1)) * (w - 2) + 1, yy = h - 3 - ((y - lo) / (hi - lo || 1)) * (h - 6); if (i) ctx.lineTo(x, yy); else ctx.moveTo(x, yy); });
      ctx.stroke();
    });
    const sk = e.skills;
    const test = this.echoTests[e.id];
    const facts = el('dl', { class: 'echo-facts' },
      el('dt', { text: 'Trained' }), el('dd', { text: `${fmt(e.rounds)} rounds` }),
      el('dt', { text: 'Arms' }), el('dd', { text: `${WEAPONS[e.loadout.weapon]?.name || e.loadout.weapon}, ${SPELLS[e.loadout.spell]?.name || e.loadout.spell}` }),
      ...(sk ? [el('dt', { text: 'Then' }), el('dd', { text: `${Math.round(sk.koRate * 100)}% knockouts, ${Math.round(sk.ratio * 100)}% of the damage` })] : []),
    );
    const verdict = el('p', { class: 'echo-verdict' });
    if (test === 'running') verdict.textContent = 'Fighting twelve test bouts…';
    else if (test) {
      verdict.innerHTML = `Your mind now: <b>${test.wins} won</b>, ${test.losses} lost, ${test.draws} even`;
      verdict.classList.add(test.wins >= test.losses ? 'good' : 'bad');
    }
    const on = s.training.partners.includes(pid);
    const spar = el('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), text: on ? 'Sparring' : 'Spar' });
    spar.addEventListener('click', () => {
      const list = s.training.partners;
      if (list.includes(pid)) { if (list.length > 1 || s.training.coach) list.splice(list.indexOf(pid), 1); else { toast('Keep at least one partner.'); return; } } else list.push(pid);
      this.app.save(true); this.buildPartners(); this.buildEchoes();
    });
    const testB = el('button', { type: 'button', text: 'Test', title: 'Your current mind fights it twelve times', disabled: test === 'running' ? true : undefined });
    testB.addEventListener('click', async () => {
      this.echoTests[e.id] = 'running';
      this.buildEchoes();
      try { this.echoTests[e.id] = await this.trainer.testEcho(e); } catch (err) { this.echoTests[e.id] = null; toast(`The test could not run: ${err.message}`); }
      if (this.tab === 'echoes') this.buildEchoes();
    });
    const restore = el('button', { type: 'button', text: 'Bring back' });
    restore.addEventListener('click', () => {
      if (!confirm(`Replace your vessel's current mind with ${e.name}? Keep an echo of the current one first if you want it.`)) return;
      s.mind.params.set(e.params);
      s.mind.rounds = e.rounds;
      this.app.save();
      this.app.refreshChip();
      toast(`${e.name} is back in charge.`);
    });
    const del = el('button', { type: 'button', class: 'danger', text: 'Delete' });
    del.addEventListener('click', () => {
      if (!confirm(`Delete ${e.name}? This cannot be undone.`)) return;
      s.echoes.splice(s.echoes.indexOf(e), 1);
      s.training.partners = s.training.partners.filter((p) => p !== pid);
      if (!s.training.partners.length) s.training.partners = ['straw'];
      this.buildEchoes(); this.buildPartners(); this.app.save();
    });
    return el('article', { class: `echo-card${e.source === 'rival' ? ' rival' : ''}` },
      el('div', { class: 'echo-portrait' }, portrait(e.look, e.loadout, 70, 70, { scale: 1, feet: -2 })),
      el('div', { class: 'echo-body' }, el('small', { class: 'echo-kind', text: kind }), name, facts, spark, verdict),
      el('div', { class: 'seg echo-actions' }, spar, testB, e.source !== 'rival' ? restore : null, del),
    );
  }


  saveEcho() {
    const s = this.s;
    if (s.echoes.length >= 8) { toast('You can keep eight echoes. Delete one first.'); return; }
    const e = this.app.saveEcho('echo');
    this.buildEchoes();
    this.buildPartners();
    toast(`Kept ${e.name}. Press Spar on it to fight your past self.`);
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
      const b = $('#train-toggle');
      b.textContent = data ? 'Pause training' : 'Start training';
      b.classList.toggle('running', data);
      $('#sandbox-hint').hidden = data || this.s.mind.rounds > 0;
    } else if (type === 'error') {
      toast(`Training stopped: ${data}`);
    } else if (type === 'coach') {
      toast(`The coach thinks it is ready for ${data.name}.`, 4200);
      this.buildPartners();
    } else if (type === 'echo') {
      if (this.tab === 'echoes') this.buildEchoes();
      this.buildPartners();
    } else if (type === 'round') {
      this.lastRound = data;
      this.app.refreshChip();
      if (this.world) this.updateTag();
      if (this.active) { this.renderProgress(); this.renderAdvice(); this.paintCoach(); }
    }
  }

  // Plain suggestions from the latest skills, each with a one-click fix.
  renderAdvice() {
    const host = $('#advice');
    const s = this.s, r = this.lastRound;
    host.innerHTML = '';
    if (!r || s.mind.rounds < 25) return;
    const k = r.skills, P = s.praise, t = s.training;
    const bump = (key, by = 1) => () => { P[key] = Math.min(PRAISE_MAX, (P[key] || 0) + by); };
    const notes = [];
    const partners = this.trainer.partners();
    if (k.aim < 0.3) notes.push({ id: 'aim', text: 'It rarely points at the foe, so its swings and spells miss.', fix: 'Raise Face the foe', apply: bump('face') });
    if (k.whiffRate > 0.6 && k.hitsPerMin > 0) notes.push({ id: 'whiff', text: `Most of its swings (${Math.round(k.whiffRate * 100)}%) hit air.`, fix: 'Raise Careful swings', apply: bump('care') });
    if (k.outside > 0.06) notes.push({ id: 'ring', text: 'It spends time in the closing dark and burns.', fix: 'Raise Stay inside the ring', apply: bump('inside') });
    if (k.koRate > 0.85 && partners.every((p) => p === 'straw' || p === 'wander') && !t.coach) notes.push({ id: 'easy', text: 'It beats its partners almost every time. It needs tougher ones.', fix: 'Let the coach choose', apply: () => { t.coach = true; t.coachStage = Math.max(t.coachStage || 0, 2); } });
    if (k.ratio < 0.4 && partners.some((p) => p !== 'straw' && p !== 'wander')) notes.push({ id: 'trades', text: `It takes more damage than it deals (${Math.round(k.ratio * 100)}% of the damage is its own).`, fix: 'Raise Avoid hits and Dodge', apply: () => { bump('hurt', 0.75)(); bump('dodge', 0.75)(); } });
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
    $('#stat-bouts').textContent = fmt(this.trainer.boutsTried);
    const r = this.lastRound;
    if (r) {
      const sk = { ...r.skills, ring: 1 - r.skills.outside };
      for (const k of SKILLS) {
        const v = Math.max(0, Math.min(1, sk[k.key] || 0));
        this.skillEls[k.key].bar.style.width = `${v * 100}%`;
        this.skillEls[k.key].val.textContent = `${Math.round(v * 100)}%`;
      }
      $('#lesson').textContent = `Round ${fmt(r.round)}: ${r.lesson.text}`;
      $('#exp-count').textContent = `${r.experiments.length} tried`;
      if (r.obey && this.tab === 'cards') this.renderObey();
    }
    this.drawCurve();
    this.drawExperiments();
  }

  renderObey() {
    const host = $('#obey');
    const s = this.s;
    host.innerHTML = '';
    const ob = this.trainer.lastObey;
    const practiced = s.cards.filter((c) => c.practice);
    if (!practiced.length) { host.append(el('p', { class: 'obey-empty', text: 'No cards are being practiced. Tick "Practice in training" on a card in the playbook.' })); return; }
    if (!ob) { host.append(el('p', { class: 'obey-empty', text: 'Start training. Every dozen rounds the mind fights a few bouts holding each card, and this tab compares how it behaves against its usual self.' })); return; }
    const usual = ob.results.find((r) => r.hold === -1 && (r.ghost === undefined || r.ghost < 0));
    for (const r of ob.results) {
      if (r.hold < 0) continue;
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
    const canvas = $('#curve');
    canvas.hidden = h.length < 2;
    $('#curve-placeholder').hidden = !canvas.hidden;
    if (canvas.hidden) return;
    const { ctx, W, H } = this.sizeCanvas(canvas);
    ctx.clearRect(0, 0, W, H);
    ctx.font = '12px "Alegreya Sans", sans-serif';
    const L = 38, R = 8, gap = 14, xb = 16;
    const top = { y: 4, h: (H - xb - gap - 4) * 0.56 };
    const bot = { y: top.y + top.h + gap, h: (H - xb - gap - 4) * 0.44 };
    const xs = (i) => L + (i / (h.length - 1)) * (W - L - R);
    const smooth = (vals) => {
      const k = Math.max(1, Math.round(vals.length / 40));
      return vals.map((_, i) => { let sum = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(vals.length - 1, i + k); j++) { sum += vals[j]; n++; } return sum / n; });
    };
    const nice = (lo, hi) => { if (hi - lo < 1e-6) { hi += 1; lo -= 1; } const pad = (hi - lo) * 0.08; return [lo - pad, hi + pad]; };
    const axis = (panel, lo, hi, label, fmtV) => {
      const ys = (v) => panel.y + (1 - (v - lo) / (hi - lo)) * panel.h;
      ctx.strokeStyle = 'rgba(234,215,178,0.09)'; ctx.lineWidth = 1;
      ctx.fillStyle = '#8f829a'; ctx.textAlign = 'right';
      for (const v of [lo + (hi - lo) * 0.08, (lo + hi) / 2, hi - (hi - lo) * 0.08]) {
        const y = ys(v);
        ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke();
        ctx.fillText(fmtV(v), L - 5, y + 4);
      }
      if (lo < 0 && hi > 0) { ctx.strokeStyle = 'rgba(234,215,178,0.28)'; ctx.beginPath(); ctx.moveTo(L, ys(0)); ctx.lineTo(W - R, ys(0)); ctx.stroke(); }
      ctx.textAlign = 'left'; ctx.fillStyle = '#b9aac3';
      ctx.fillText(label, L + 6, panel.y + 13);
      return ys;
    };
    const line = (vals, ys, color, width) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
      ctx.beginPath();
      vals.forEach((v, i) => { if (i) ctx.lineTo(xs(i), ys(v)); else ctx.moveTo(xs(i), ys(v)); });
      ctx.stroke();
    };
    // Score.
    const fit = h.map((p) => p.fit), fitS = smooth(fit);
    const [flo, fhi] = nice(Math.min(...fit), Math.max(...fit));
    const ys1 = axis(top, flo, fhi, 'Score: praise earned in test bouts', (v) => v.toFixed(Math.abs(fhi - flo) < 10 ? 1 : 0));
    line(fit, ys1, alpha(WISP, 0.22), 1);
    line(fitS, ys1, WISP, 2.4);
    // Damage a minute.
    const dealt = smooth(h.map((p) => p.dealt)), taken = smooth(h.map((p) => p.taken));
    const [dlo, dhi] = nice(0, Math.max(10, ...dealt, ...taken));
    const ys2 = axis(bot, Math.max(0, dlo), dhi, '', (v) => fmt(v));
    line(dealt, ys2, CANDLE, 2);
    line(taken, ys2, BLOOD, 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = CANDLE; ctx.fillText('Damage dealt a minute', L + 6, bot.y + 13);
    ctx.fillStyle = '#ef8a99'; ctx.fillText('taken', L + 6 + ctx.measureText('Damage dealt a minute ').width, bot.y + 13);
    // Where the coach moved on or praise changed: the score jumps there because the test changed.
    ctx.font = '11px "Alegreya Sans", sans-serif';
    h.forEach((p, i) => {
      if (!p.note) return;
      const x = xs(i);
      ctx.strokeStyle = alpha(p.note === 'coach' ? CANDLE : BONE, 0.45); ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, top.y); ctx.lineTo(x, bot.y + bot.h); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = alpha(p.note === 'coach' ? CANDLE : BONE, 0.8);
      ctx.save(); ctx.translate(x + 3, bot.y + bot.h - 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'left';
      ctx.fillText(p.note === 'coach' ? 'new partners' : 'praise changed', 0, 0); ctx.restore();
    });
    // Round axis.
    ctx.fillStyle = '#9d8fa6'; ctx.font = '12px "Alegreya Sans", sans-serif';
    ctx.textAlign = 'left'; ctx.fillText(`round ${fmt(h[0].r)}`, L, H - 3);
    ctx.textAlign = 'right'; ctx.fillText(`round ${fmt(h[h.length - 1].r)}`, W - R, H - 3);
    // Hover readout.
    const read = $('#curve-read');
    if (this.curveHover != null && this.curveHover >= L) {
      const i = Math.max(0, Math.min(h.length - 1, Math.round((this.curveHover - L) / (W - L - R) * (h.length - 1))));
      const x = xs(i);
      ctx.strokeStyle = alpha(BONE, 0.5); ctx.beginPath(); ctx.moveTo(x, top.y); ctx.lineTo(x, bot.y + bot.h); ctx.stroke();
      for (const [v, ys, c] of [[fitS[i], ys1, WISP], [dealt[i], ys2, CANDLE], [taken[i], ys2, BLOOD]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, ys(v), 3.5, 0, Math.PI * 2); ctx.fill(); }
      read.textContent = `Round ${fmt(h[i].r)}: score ${h[i].fit}, deals ${fmt(h[i].dealt)} and takes ${fmt(h[i].taken)} a minute`;
    } else read.textContent = 'Same test bouts every round. Point at it to read a round.';
  }


  drawExperiments() {
    if (this.tab !== 'progress') return;
    const { ctx, W, H } = this.sizeCanvas($('#exp-bars'));
    ctx.clearRect(0, 0, W, H);
    const r = this.lastRound;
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
    if (!brain) return;
    const p = brain.params;
    const acts = brain.acts;
    const head = LAYOUT.heads[brain.head || 0];
    const cols = LAYERS.map((n, li) => ({ n, x: 80 + (li / (LAYERS.length - 1)) * (W - 190) }));
    const pos = cols.map((col) => Array.from({ length: col.n }, (_, i) => [col.x, 10 + ((i + 0.5) / col.n) * (H - 20)]));
    // Show senses grouped (foe, self, world, cards) without changing the wiring.
    const groupOrder = ['foe', 'self', 'world', 'ally', 'mark', 'card'];
    const order = SENSES.map((sn, i) => i).sort((a, b) => groupOrder.indexOf(SENSES[a].group) - groupOrder.indexOf(SENSES[b].group) || a - b);
    const slot = (i) => order.indexOf(i);
    pos[0] = SENSES.map((_, i) => [cols[0].x, 10 + ((slot(i) + 0.5) / cols[0].n) * (H - 20)]);
    // Connections: brighter and thicker for stronger weights.
    ctx.lineWidth = 1;
    const edge = (a, b, w) => {
      const m = Math.abs(w);
      if (m < 0.25) return;
      ctx.strokeStyle = alpha(w > 0 ? WISP : BLOOD, Math.min(0.55, m * 0.18));
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    };
    for (let l = 0; l < LAYERS.length - 1; l++) {
      const L = l < LAYOUT.layers.length ? LAYOUT.layers[l] : head;
      for (let j = 0; j < L.nOut; j++) for (let i = 0; i < L.nIn; i++) edge(pos[l][i], pos[l + 1][j], p[L.w + j * L.nIn + i]);
    }
    // Node dots light up with live activity.
    let hover = null;
    pos.forEach((col, l) => col.forEach(([x, y], i) => {
      const v = acts[l][i];
      const r = l === 0 || l === LAYERS.length - 1 ? 4 : 3.4;
      ctx.fillStyle = v >= 0 ? mix('#3a2a44', WISP, Math.min(1, Math.abs(v))) : mix('#3a2a44', BLOOD, Math.min(1, Math.abs(v)));
      ctx.strokeStyle = INK;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (this.mindHover && Math.hypot(this.mindHover.x - x, this.mindHover.y - y) < 7) hover = { l, i, v };
    }));
    // Labels: sense groups on the left, actions on the right.
    ctx.font = '11.5px "Alegreya Sans", sans-serif';
    ctx.textAlign = 'right';
    const groups = [];
    order.forEach((i) => {
      const sn = SENSES[i];
      const g = groups[groups.length - 1];
      if (g && g.group === sn.group) g.end = i; else groups.push({ group: sn.group, start: i, end: i });
    });
    const gName = { self: 'itself', foe: 'the foe', world: 'the world', ally: 'allies', mark: 'the marker', card: 'cards' };
    for (const g of groups) {
      const y0 = pos[0][g.start][1], y1 = pos[0][g.end][1];
      ctx.strokeStyle = alpha(BONE, 0.25);
      ctx.beginPath(); ctx.moveTo(62, y0); ctx.lineTo(62, y1); ctx.stroke();
      ctx.fillStyle = '#9d8fa6';
      ctx.fillText(gName[g.group], 56, (y0 + y1) / 2 + 4);
    }
    ctx.textAlign = 'left';
    const out = LAYERS.length - 1;
    ACTIONS.forEach((a, i) => {
      const [x, y] = pos[out][i];
      const v = acts[out][i];
      ctx.fillStyle = BONE;
      ctx.fillText(`${a.label} ${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`, x + 10, y + 4);
    });
    const hostText = $('#mind-hover');
    if (hover) {
      const what = hover.l === 0 ? `Sense: <b>${SENSES[hover.i].label}</b>` : hover.l === out ? `Action: <b>${ACTIONS[hover.i].label}</b>` : `Hidden thought ${hover.i + 1} in layer ${hover.l}`;
      hostText.innerHTML = `${what}. Right now it reads ${hover.v >= 0 ? '+' : '−'}${Math.abs(hover.v).toFixed(2)}.`;
    } else if (!this.mindHover) {
      const card = this.me && this.world ? this.world.fighters[0].cmd : -1;
      hostText.innerHTML = `Point at a node to see what it senses or does. Showing the <b>${card >= 0 ? this.s.cards[card]?.name : 'usual'}</b> head, which the active card picks.`;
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
    host.style.gridTemplateColumns = `minmax(150px, max-content) repeat(${N_OUT}, minmax(60px, 1fr))`;
    host.append(el('span', { class: 'corner' }));
    const heads = ACTIONS.map((a) => el('span', { class: 'ch', text: a.label }));
    host.append(...heads);
    this.reflexCells = [];
    const p = this.s.mind.params;
    SENSES.forEach((sn, i) => {
      if (this.reflexFilter !== 'all' && sn.group !== this.reflexFilter) return;
      const rh = el('span', { class: 'rh', text: sn.label });
      host.append(rh);
      for (let j = 0; j < N_OUT; j++) {
        const idx = reflexIndex(i, j);
        const cell = el('div', { class: 'cell', title: `${sn.label} → ${ACTIONS[j].label}`, tabindex: '0', role: 'slider', 'aria-label': `${sn.label} to ${ACTIONS[j].label}` });
        const set = (v) => { v = Math.max(-4, Math.min(4, v)); this.s.mind.params[idx] = v; this.paintCell(cell, v); };
        let startY = 0, startV = 0, dragging = false;
        cell.addEventListener('pointerdown', (e) => { dragging = true; startY = e.clientY; startV = this.s.mind.params[idx]; cell.setPointerCapture(e.pointerId); });
        cell.addEventListener('pointermove', (e) => { if (dragging) set(startV + (startY - e.clientY) * 0.03); });
        cell.addEventListener('pointerup', () => { dragging = false; this.app.save(true); });
        cell.addEventListener('pointercancel', () => { dragging = false; this.app.save(true); });
        cell.addEventListener('wheel', (e) => { e.preventDefault(); set(this.s.mind.params[idx] - Math.sign(e.deltaY) * 0.1); this.app.save(true); }, { passive: false });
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

  startBout() {
    const s = this.s;
    const partners = this.trainer.partners();
    const kind = partners[this.boutIndex++ % partners.length];
    const rng = makeRng(this.rng.seed());
    const spawn = spawnPair(rng);
    const isEcho = kind.startsWith('echo:');
    const echo = isEcho ? s.echoes.find((e) => `echo:${e.id}` === kind) : null;
    const pk = isEcho ? 'echo' : kind;
    const dur = s.training.settings.duration;
    const ring = s.training.settings.ring ? { from: ARENA_R, to: 190, start: dur * 0.25, end: dur * 0.9 } : null;
    this.world = createWorld({
      fighters: [
        { name: s.vessel.name, look: s.vessel.look, loadout: s.vessel.loadout, ...spawn[0], hp: TRAIN_HP },
        { ...partnerSpec(pk, s.vessel, echo), ...spawn[1], hp: TRAIN_HP },
      ],
      seed: rng.seed(), ring, hitstop: true,
    });
    if (pk === 'straw' || pk === 'wander') this.world.fighters[1].hp = this.world.fighters[1].maxHp = 100;
    const rules = headRules(s.rules, s.cards);
    this.me = mindController(s.mind.params, rules);
    this.partner = makePartner(pk, makeRng(rng.seed()), s.mind.params, echo, rules);
    const rotation = s.cards.map((c, i) => (c.practice ? i : -1)).filter((i) => i >= 0);
    const places = s.cards.map((c) => (hasTarget(c) ? c.target : null));
    this.follow = scheduleFollower(makeSchedule(rng, rotation, dur, undefined, places));
    this.followP = pk === 'mirror' ? scheduleFollower(makeSchedule(rng, rotation, dur, undefined, places)) : null;
    this.duration = dur;
    this.acc = 0;
    this.freeze = 0;
    this.endT = 0;
    this.acts = [{}, {}];
    this.partnerName = isEcho ? echo.name : PARTNERS[kind]?.name || 'Partner';
    this.arena.opts.cardNames = [s.cards.map((c) => c.name), pk === 'mirror' ? s.cards.map((c) => c.name) : []];
    this.arena.opts.cardSigils = [s.cards.map((c) => c.sigil), pk === 'mirror' ? s.cards.map((c) => c.sigil) : []];
    this.arena.setArena(this.app.unlocked('arena', s.settings.arena) ? s.settings.arena : 'grove');
    this.arena.setWorld(this.world);
    this.arena.reset(true);
    if (!this.trainer.running) this.arena.draw();
    this.updateTag();
  }

  updateTag() {
    const s = this.s;
    const f = this.world?.fighters[0];
    const card = f && f.cmd >= 0 ? s.cards[f.cmd]?.name : null;
    const tag = $('#bout-tag');
    const rounds = s.mind.rounds;
    tag.innerHTML = `${rounds ? `Mind after <b>${fmt(rounds)}</b> rounds` : 'A <b>fresh</b> mind'} vs ${this.partnerName}${card ? `, playing <b>${card}</b>` : ''}`;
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
        this.acts[1] = this.partner.think(w, 1);
      }
      const events = step(w, this.acts);
      this.arena.onEvents(events, { sound: this.app.active === 'train' && this.speed <= 1 });
      if (w.stop > 0 && this.speed <= 1) { this.freeze = w.stop; this.acc = 0; break; }
      if (w.over || w.time >= this.duration) { this.endT = w.over ? 1.6 : 0.6; break; }
    }
    if (cmdChanged) this.updateTag();
  }

  // ---------------------------------------------------------------- screen hooks

  enter() {
    this.active = true;
    this.arena.resize();
    if (!this.world) this.startBout();
    else this.arena.draw();
    this.buildPartners();
    this.buildPlaybook();
    this.buildPraise();
    if (this.tab === 'echoes') this.buildEchoes();
    this.buildLearn();
    this.renderProgress();
    this.renderAdvice();
    this.updateTag();
    $('#sandbox-hint').hidden = this.s.mind.rounds > 0 || this.trainer.running;
  }

  leave() {
    this.active = false;
    this.trainer.stop();
  }

  resizeCanvases() {
    this.arena.resize();
    if (this.world) this.arena.draw();
    this.drawCurve();
    this.drawExperiments();
  }

  resize() { this.resizeCanvases(); }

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
