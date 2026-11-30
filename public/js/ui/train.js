// Train: the live sandbox, the controls that shape learning, and the views
// that show what the mind is doing and how it is changing.

import { DT, DECIDE_EVERY, ARENA_R, PRAISE, PRAISE_MAX, CARD_TEMPLATES, CARD_SIGILS, MAX_CARDS, DEFAULT_PRAISE } from '../sim/constants.js';
import { createWorld, step } from '../sim/sim.js';
import { mindController, SENSES, ACTIONS, LAYOUT, LAYERS, N_IN, N_OUT, reflexIndex, HEADS } from '../sim/brain.js';
import { spawnPair, partnerSpec, makePartner, makeSchedule, readSkills } from '../sim/episode.js';
import { PARTNERS, PARTNER_ORDER } from '../sim/partners.js';
import { makeRng } from '../sim/rng.js';
import { Arena } from '../render/arena.js';
import { drawVessel, idlePose, drawSigil, iconCanvas, INK, BONE, BLOOD, CANDLE, WISP, alpha, mix } from '../render/art.js';
import { $, $$, el, slider, tarotButton, toast, fmt } from './widgets.js';
import { resetMind, seedCardHead, removeCard } from '../store.js';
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
    $('#echo-save').addEventListener('click', () => this.saveEcho());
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
    const mv = $('#mindview');
    mv.addEventListener('pointermove', (e) => { const r = mv.getBoundingClientRect(); this.mindHover = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    mv.addEventListener('pointerleave', () => { this.mindHover = null; });
  }

  buildPartners() {
    const s = this.s;
    const host = $('#partners');
    host.innerHTML = '';
    const items = PARTNER_ORDER.map((k) => ({ id: k, name: PARTNERS[k].name, title: PARTNERS[k].blurb, art: partnerArt(k, s) }));
    for (const e of s.echoes) {
      items.push({
        id: `echo:${e.id}`, name: e.name, title: `${e.source === 'rival' ? 'A rival' : 'An echo'} trained for ${fmt(e.rounds)} rounds.`,
        art: (ctx, size) => { const pose = idlePose(e.look, e.loadout, 0.6, -1); pose.blink = false; const k = size / 78; ctx.translate(0, size * 0.5); ctx.scale(k, k); drawVessel(ctx, pose, 1.7); },
      });
    }
    for (const it of items) {
      const b = tarotButton({
        w: 62, h: 88, label: it.name, title: it.title, role: 'checkbox', accent: it.id.startsWith('echo:') ? WISP : BLOOD,
        selected: s.training.partners.includes(it.id), art: it.art,
        onClick: () => {
          const list = s.training.partners;
          const i = list.indexOf(it.id);
          if (i >= 0) { if (list.length > 1) list.splice(i, 1); else { toast('Keep at least one partner.'); return; } }
          else list.push(it.id);
          b.setSelected(list.includes(it.id));
          this.app.save(true);
        },
      });
      host.append(b);
    }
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
    $('#praise-note').textContent = !card
      ? 'Usual praise applies when no card is active. Raise what you want more of. Rewards are relative: only the balance between sliders matters.'
      : card.place
        ? `While ${card.name} is active, the mind is judged by these instead. In training a marker is planted at random spots so it learns to use whatever place you choose in a fight.`
        : `While ${card.name} is active, the mind is judged by these instead.`;
    const host = $('#praise-sliders');
    host.innerHTML = '';
    for (const p of PRAISE) {
      if (PLACE_KEYS.has(p.key) && !card?.place) continue;
      host.append(slider({
        label: p.label, hint: p.hint, min: 0, max: PRAISE_MAX, step: 0.25, value: profile[p.key] ?? 0,
        format: (v) => v.toFixed(2).replace(/\.?0+$/, '') || '0',
        onInput: (v) => { profile[p.key] = v; this.app.save(true); },
      }));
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
      const place = el('input', { type: 'checkbox', checked: c.place ? true : undefined });
      place.addEventListener('change', () => {
        c.place = place.checked;
        if (c.place && !c.praise.mark && !c.praise.herd) c.praise.mark = 2;
        this.buildPraise(); this.app.save(true);
      });
      const remove = el('button', { type: 'button', class: 'remove', text: 'Remove' });
      remove.addEventListener('click', () => {
        if (!confirm(`Remove ${c.name}? Whatever the mind learned for it is lost.`)) return;
        removeCard(s, i);
        this.praiseTab = 0;
        this.buildPlaybook(); this.buildPraise(); this.app.save();
      });
      host.append(el('div', { class: 'pcard' },
        sig, name, el('span', { class: 'key', text: `Key ${i + 1}` }),
        el('div', { class: 'pcard-meta' }, el('label', {}, practice, 'Practice'), el('label', { title: 'You choose a spot on the ground when you call it' }, place, 'Needs a place'), remove),
      ));
    });
    $('#card-add').disabled = s.cards.length >= MAX_CARDS;
  }

  addCard() {
    const s = this.s;
    if (s.cards.length >= MAX_CARDS) return;
    const used = new Set(s.cards.map((c) => c.name));
    const t = CARD_TEMPLATES.find((x) => !used.has(x.name)) || { name: `Card ${s.cards.length + 1}`, sigil: CARD_SIGILS[s.cards.length], praise: { ...DEFAULT_PRAISE } };
    s.cards.push({ name: t.name, sigil: t.sigil, place: !!t.place, praise: { ...DEFAULT_PRAISE, ...t.praise }, practice: true });
    seedCardHead(s, s.cards.length - 1);
    this.praiseTab = s.cards.length;
    this.buildPlaybook();
    this.buildPraise();
    this.app.save();
    toast(`${t.name} starts out acting like your vessel usually does. Train with it to make it different.`);
  }

  buildLearn() {
    const st = this.s.training.settings;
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
    const ring = $('#opt-ring');
    ring.checked = st.ring;
    ring.onchange = () => { st.ring = ring.checked; save(); };
  }

  buildEchoes() {
    const s = this.s;
    const host = $('#echoes');
    host.innerHTML = '';
    if (!s.echoes.length) host.append(el('p', { class: 'fine', text: 'No echoes yet.' }));
    for (const e of s.echoes) {
      const restore = el('button', { type: 'button', text: 'Bring back' });
      restore.addEventListener('click', () => {
        if (!confirm(`Replace your vessel's current mind with ${e.name}? Save an echo of the current one first if you want to keep it.`)) return;
        s.mind.params.set(e.params);
        s.mind.rounds = e.rounds;
        this.app.save();
        this.app.refreshChip();
        toast(`${e.name} is back in charge.`);
      });
      const del = el('button', { type: 'button', text: 'Delete' });
      del.addEventListener('click', () => {
        if (!confirm(`Delete ${e.name}? This cannot be undone.`)) return;
        s.echoes.splice(s.echoes.indexOf(e), 1);
        s.training.partners = s.training.partners.filter((p) => p !== `echo:${e.id}`);
        if (!s.training.partners.length) s.training.partners = ['straw'];
        this.buildEchoes(); this.buildPartners(); this.app.save();
      });
      const canRestore = e.source !== 'rival';
      host.append(el('div', { class: 'echo' },
        el('div', {}, e.name, el('small', { text: `${e.source === 'rival' ? 'Rival' : 'Echo'}, ${fmt(e.rounds)} rounds, ${e.loadout.weapon}` })),
        canRestore ? restore : el('span'), del));
    }
  }

  saveEcho() {
    const s = this.s;
    if (s.echoes.length >= 8) { toast('You can keep eight echoes. Delete one first.'); return; }
    const id = Math.random().toString(36).slice(2, 8);
    const name = `${s.vessel.name} at ${fmt(s.mind.rounds)}`;
    s.echoes.push({ id, name, rounds: s.mind.rounds, params: s.mind.params.slice(), loadout: { ...s.vessel.loadout }, look: { ...s.vessel.look }, source: 'echo', at: Date.now() });
    this.buildEchoes();
    this.buildPartners();
    this.app.save();
    toast(`Saved ${name}. Pick it under sparring partners to fight your past self.`);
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
    } else if (type === 'round') {
      this.lastRound = data;
      this.app.refreshChip();
      if (this.world) this.updateTag();
      if (this.active) this.renderProgress();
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
    const usual = ob.results.find((r) => r.hold === -1 && !r.ghost);
    const ghost = ob.results.find((r) => r.ghost);
    for (const r of ob.results) {
      if (r.hold < 0) continue;
      const card = s.cards[r.hold];
      if (!card) continue;
      // Place cards are compared with where the usual mind wanders relative to the same hidden markers.
      const base = readSkills((card.place && ghost ? ghost : usual).stats);
      const sk = readSkills(r.stats);
      const lines = [];
      let ok = 0, total = 0;
      const seen = new Set();
      for (const p of PRAISE) {
        // Judge only what the card asks for more of than usual.
        const diff = (card.praise[p.key] ?? 0) - (s.praise[p.key] ?? 0);
        const m = OBEY_METRIC[p.key];
        if (PLACE_KEYS.has(p.key) && !card.place) continue;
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
    const pad = { l: 6, r: 8, t: 8, b: 18 };
    const xs = (i) => pad.l + (i / (h.length - 1)) * (W - pad.l - pad.r);
    const line = (vals, color, width, smooth) => {
      let lo = Math.min(...vals), hi = Math.max(...vals);
      if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
      const ys = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
      const k = smooth ? Math.max(1, Math.round(vals.length / 30)) : 0;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      vals.forEach((_, i) => {
        let v = vals[i];
        if (k) { let sum = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(vals.length - 1, i + k); j++) { sum += vals[j]; n++; } v = sum / n; }
        if (i) ctx.lineTo(xs(i), ys(v)); else ctx.moveTo(xs(i), ys(v));
      });
      ctx.stroke();
    };
    const all = (h.map((p) => p.dealt)).concat(h.map((p) => p.taken));
    const lo = Math.min(...all), hi = Math.max(...all, 1);
    const ys2 = (v) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (H - pad.t - pad.b);
    for (const [key, color] of [['dealt', CANDLE], ['taken', BLOOD]]) {
      ctx.strokeStyle = alpha(color, 0.75);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      h.forEach((p, i) => { if (i) ctx.lineTo(xs(i), ys2(p[key])); else ctx.moveTo(xs(i), ys2(p[key])); });
      ctx.stroke();
    }
    line(h.map((p) => p.fit), alpha(WISP, 0.25), 1, false);
    line(h.map((p) => p.fit), WISP, 2.4, true);
    ctx.fillStyle = '#9d8fa6';
    ctx.textAlign = 'left';
    ctx.fillText(`round ${fmt(h[0].r)}`, pad.l, H - 4);
    ctx.textAlign = 'right';
    ctx.fillText(`round ${fmt(h[h.length - 1].r)}`, W - pad.r, H - 4);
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
    const groupOrder = ['foe', 'self', 'world', 'mark', 'card'];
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
    const gName = { self: 'itself', foe: 'the foe', world: 'the world', mark: 'the marker', card: 'cards' };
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
    const host = $('#reflex-grid');
    host.innerHTML = '';
    host.style.gridTemplateColumns = `minmax(150px, max-content) repeat(${N_OUT}, minmax(56px, 1fr))`;
    host.append(el('span'));
    for (const a of ACTIONS) host.append(el('span', { class: 'ch', text: a.label }));
    this.reflexCells = [];
    const p = this.s.mind.params;
    SENSES.forEach((sn, i) => {
      host.append(el('span', { class: 'rh', text: sn.label }));
      for (let j = 0; j < N_OUT; j++) {
        const idx = reflexIndex(i, j);
        const cell = el('div', { class: 'cell', title: `${sn.label} → ${ACTIONS[j].label}`, tabindex: '-1' });
        let startY = 0, startV = 0, dragging = false;
        cell.addEventListener('pointerdown', (e) => { dragging = true; startY = e.clientY; startV = this.s.mind.params[idx]; cell.setPointerCapture(e.pointerId); });
        cell.addEventListener('pointermove', (e) => {
          if (!dragging) return;
          const v = Math.max(-4, Math.min(4, startV + (startY - e.clientY) * 0.03));
          this.s.mind.params[idx] = v;
          this.paintCell(cell, v);
        });
        cell.addEventListener('pointerup', () => { dragging = false; this.app.save(true); });
        cell.addEventListener('pointercancel', () => { dragging = false; this.app.save(true); });
        cell.addEventListener('dblclick', () => { this.s.mind.params[idx] = 0; this.paintCell(cell, 0); this.app.save(true); });
        this.paintCell(cell, p[idx]);
        this.reflexCells.push({ cell, idx });
        host.append(cell);
      }
    });
  }

  paintCell(cell, v) {
    const m = Math.min(1, Math.abs(v) / 2);
    cell.style.background = mix('#2a2033', v >= 0 ? WISP : BLOOD, m);
    cell.dataset.v = v.toFixed(2);
    cell.title = `${cell.title.split(':')[0]}: ${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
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
        { name: s.vessel.name, look: s.vessel.look, loadout: s.vessel.loadout, ...spawn[0] },
        { ...partnerSpec(pk, s.vessel, echo), ...spawn[1] },
      ],
      seed: rng.seed(), ring, hitstop: true,
    });
    if (pk === 'straw' || pk === 'wander') this.world.fighters[1].hp = this.world.fighters[1].maxHp = 100;
    this.me = mindController(s.mind.params);
    this.partner = makePartner(pk, makeRng(rng.seed()), s.mind.params, echo);
    const rotation = s.cards.map((c, i) => (c.practice ? i : -1)).filter((i) => i >= 0);
    const places = s.cards.map((c) => !!c.place);
    this.schedule = makeSchedule(rng, rotation, dur, undefined, places);
    this.pSchedule = pk === 'mirror' ? makeSchedule(rng, rotation, dur, undefined, places) : null;
    this.duration = dur;
    this.acc = 0;
    this.freeze = 0;
    this.endT = 0;
    this.acts = [{}, {}];
    this.partnerName = isEcho ? echo.name : PARTNERS[kind]?.name || 'Partner';
    this.arena.opts.cardNames = [s.cards.map((c) => c.name), pk === 'mirror' ? s.cards.map((c) => c.name) : []];
    this.arena.opts.cardSigils = [s.cards.map((c) => c.sigil), pk === 'mirror' ? s.cards.map((c) => c.sigil) : []];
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
      const seg = this.schedule.find((x) => w.time < x.until) || this.schedule[this.schedule.length - 1];
      if (f.cmd !== seg.cmd) { f.cmd = seg.cmd; cmdChanged = true; }
      f.mark = seg.mark || null;
      if (this.pSchedule) {
        const ps = this.pSchedule.find((x) => w.time < x.until) || this.pSchedule[this.pSchedule.length - 1];
        w.fighters[1].cmd = ps.cmd;
        w.fighters[1].mark = ps.mark || null;
      }
      if (w.tick % DECIDE_EVERY === 0) {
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
    this.buildEchoes();
    this.renderProgress();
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
