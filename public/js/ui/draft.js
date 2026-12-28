// Draft: choose weapon, spell and cloak as tarot cards, and dress the vessel.
// The vessel stands on a candle-lit plinth and shows off each choice.

import { dyeSeason } from '../sim/today.js';
import { WEAPONS, SPELLS, CLOAKS, LOOK, MAX_HP, KIND_NAMES, UNLOCKS, MAX_LEVEL, levelXp, randomLook, unlockLevel } from '../sim/constants.js';
import { HORN_NAMES, unlockName } from './names.js';
import { drawVessel, idlePose, drawWeaponIcon, drawSpellIcon, portrait, INK, BONE, CANDLE, WISP, BLOOD, TILT, alpha } from '../render/art.js';
import { DUNGEON_BY_ID, ALL } from '../sim/bestiary.js';
import { $, $$, el, tarotButton, heartsHTML, toast, fmt } from './widgets.js';
import { play } from '../audio.js';
import { MAX_VESSELS } from '../store.js';

const pips = (n) => '●'.repeat(n) + '○'.repeat(3 - n);
const LOOK_LABEL = {
  ...HORN_NAMES,
  floppy: 'Floppy', perky: 'Perky', tuft: 'Tufts',
  round: 'Round', sleepy: 'Sleepy', bright: 'Bright', glow: 'Hollow glow',
  moon: 'Moon', eye: 'Third eye', runes: 'Runes', spots: 'Spots',
  ...KIND_NAMES,
};
const LOCK_KIND = { cloak: 'cloakDye' };

export class DraftScreen {
  constructor(app) {
    this.app = app;
    this.canvas = $('#pedestal');
    this.ctx = this.canvas.getContext('2d');
    this.t = 0;
    this.demo = null;
    this.motes = [];
    $('#slot-new').addEventListener('click', () => this.app.createSlot());
    $('#slot-delete').addEventListener('click', () => {
      if (confirm(`Delete ${this.s.vessel.name}'s slot? Its appearance, loadout and training will be lost.`)) this.app.deleteSlot();
    });
    const name = $('#vessel-name');
    name.addEventListener('input', () => {
      this.s.vessel.name = name.value.trim().slice(0, 18) || 'Vessel';
      this.changed(false);
    });
    name.addEventListener('change', () => {
      name.value = this.s.vessel.name;
      this.app.save();
    });
    $('#look-random').addEventListener('click', () => {
      Object.assign(this.s.vessel.look, randomLook((kind, id) => this.app.unlocked(kind, id)));
      this.buildLook();
      this.playDemo('twirl');
      this.changed();
    });
    // Training carries on while this screen is open, so the round count keeps up.
    app.trainer.on((type) => {
      if (app.active === 'draft' && (type === 'round' || type === 'state')) this.refreshMind(this.s);
    });
    this.buildSlots();
    this.build();
    new ResizeObserver(() => this.resize()).observe(this.canvas.parentElement);
    this.canvas.addEventListener('click', () => this.playDemo(['swing', 'cast'][Math.floor(Math.random() * 2)]));
  }

  get s() { return this.app.character; }

  buildSlots() {
    const { slots, activeSlot } = this.app.state;
    const host = $('#slot-list');
    const buttons = slots.map((slot, index) => el('button', {
      type: 'button', class: 'vessel-slot', 'aria-pressed': String(index === activeSlot),
      onclick: () => { if (index !== activeSlot) this.app.selectSlot(index); },
    }, el('span', { class: 'slot-portrait', 'aria-hidden': 'true' }),
    el('span', { class: 'slot-label' }, el('b'), el('small'))));
    host.replaceChildren(...buttons);
    buttons.forEach((button, index) => this.paintSlot(button, slots[index]));
    const add = $('#slot-new');
    add.disabled = slots.length >= MAX_VESSELS;
    add.textContent = add.disabled ? 'Slots full' : '+ New vessel';
    $('#slot-delete').hidden = slots.length <= 1;
  }

  paintSlot(button, { vessel, mind }, redrawPortrait = true) {
    const title = $('b', button);
    title.textContent = vessel.name;
    button.title = vessel.name;
    $('small', button).textContent = mind.rounds ? `${fmt(mind.rounds)} ${mind.rounds === 1 ? 'round' : 'rounds'}`
      : mind.combat ? `${fmt(mind.combat)} ${mind.combat === 1 ? 'lesson' : 'lessons'}` : 'Fresh mind';
    if (redrawPortrait) {
      $('.slot-portrait', button).replaceChildren(portrait(vessel.look, vessel.loadout, 38, 38, { scale: 0.56, feet: -5, weapon: false }));
    }
  }

  refreshMind(slot) {
    const button = $$('.vessel-slot')[this.app.state.slots.indexOf(slot)];
    if (button) this.paintSlot(button, slot, false);
    if (slot === this.s) this.caption();
  }

  characterChanged() {
    this.demo = null;
    this.motes = [];
    this.buildSlots();
    this.build();
    const selected = $('.vessel-slot[aria-pressed="true"]');
    selected.focus({ preventScroll: true });
    selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  build() {
    const s = this.s;
    const lo = s.vessel.loadout;
    const wrap = (host, entries, key, art, accent) => {
      host.innerHTML = '';
      const buttons = entries.map(([id, def]) => {
        const lv = unlockLevel(key, id);
        const open = this.app.unlocked(key, id);
        const b = tarotButton({
          w: 60, h: 84,
          label: def.name.replace(' cloak', ''), accent, selected: lo[key] === id,
          title: open ? def.blurb : `${def.blurb} Unlocks at level ${lv}.`,
          tag: open ? undefined : `Lv ${lv}`,
          art: (ctx, size) => { if (!open) ctx.globalAlpha = 0.32; art(ctx, id, size); },
          onClick: () => {
            if (!open) { toast(`${def.name} unlocks at level ${lv}. Train and fight to earn XP.`); return; }
            lo[key] = id;
            buttons.forEach((x) => x.setSelected(x === b));
            this.notes();
            this.playDemo(key === 'weapon' ? 'swing' : key === 'spell' ? 'cast' : 'twirl');
            this.changed();
          },
        });
        if (!open) b.classList.add('locked');
        return b;
      });
      host.append(...buttons);
    };
    wrap($('#pick-weapon'), Object.entries(WEAPONS), 'weapon', (ctx, id, size) => drawWeaponIcon(ctx, id, size), CANDLE);
    wrap($('#pick-spell'), Object.entries(SPELLS), 'spell', (ctx, id, size) => drawSpellIcon(ctx, id, size), WISP);
    wrap($('#pick-cloak'), Object.entries(CLOAKS).filter(([, c]) => !c.hidden), 'cloak', (ctx, id, size) => {
      const p = idlePose(this.s.vessel.look, { ...this.s.vessel.loadout, cloak: id }, 0.5, 1);
      p.showWeapon = false;
      p.blink = false;
      const k = size / 74;
      ctx.translate(0, size * 0.52);
      ctx.scale(k, k);
      drawVessel(ctx, p, 1.7);
    }, BLOOD);
    this.cloakButtons = [...$('#pick-cloak').children];
    $('#vessel-name').value = s.vessel.name;
    this.buildLook();
    $('#stage-hearts').innerHTML = heartsHTML(MAX_HP);
    this.notes();
    this.buildPath();
  }

  // The road of levels and what each one unlocks.
  buildPath() {
    const host = $('#path-panel');
    const xp = this.app.state.progress.xp, lv = this.app.level;
    const next = levelXp(lv + 1), cur = levelXp(lv);
    const capped = lv >= MAX_LEVEL;
    host.innerHTML = '';
    $('#tab-path').textContent = `Level ${lv}`;
    host.append(
      el('div', { class: 'path-head' }, el('h2', { text: `Level ${lv}` }), el('span', { text: capped ? `The highest level for now` : `${fmt(xp - cur)} of ${fmt(next - cur)} XP to level ${lv + 1}` })),
      el('div', { class: 'path-bar' }, el('i', { style: `width:${capped ? 100 : Math.round(((xp - cur) / (next - cur)) * 100)}%` })),
      capped ? null : el('p', { class: 'fine', text: 'Earn XP by training, fighting, and winning fights. Online fights are worth double.' }),
    );
    const list = el('ol', { class: 'path-steps' });
    for (const u of UNLOCKS) {
      const done = u.level <= lv;
      list.append(el('li', { class: done ? 'done' : u.level === UNLOCKS.find((x) => x.level > lv)?.level ? 'next' : '' },
        el('b', { text: String(u.level) }),
        el('span', { text: [...new Set(u.items.map(([k, v]) => unlockName(k, v)))].join(', ') })));
    }
    host.append(list);
  }

  buildLook() {
    const s = this.s;
    for (const key of ['kind', 'horns', 'ears', 'eyes', 'mark']) {
      const host = $(`#opt-${key}`);
      host.innerHTML = '';
      const buttons = LOOK[key].map((v) => {
        const look = { ...s.vessel.look, hat: 'none', [key]: v };
        const open = this.app.unlocked(key, v);
        const label = `${LOOK_LABEL[v] || v}${open ? '' : `, unlocks at level ${unlockLevel(key, v)}`}`;
        const wide = key === 'horns' || key === 'kind';
        const b = el('button', { type: 'button', role: 'radio', class: open ? '' : 'locked', 'aria-checked': String(s.vessel.look[key] === v), title: label, 'aria-label': label },
          portrait(look, { ...s.vessel.loadout }, 44, 44, { scale: wide ? 0.7 : 1.1, feet: wide ? -10 : -18, weapon: false }));
        b.addEventListener('click', () => {
          if (!open) { toast(`${LOOK_LABEL[v] || v} unlocks at level ${unlockLevel(key, v)}.`); return; }
          s.vessel.look[key] = v;
          play('pick');
          this.buildLook();
          this.changed();
        });
        return b;
      });
      host.append(...buttons);
    }
    this.buildHats();
    for (const key of ['wool', 'cloak']) {
      const host = $(`#opt-${key}`);
      host.innerHTML = '';
      for (const c of LOOK[key]) {
        const lk = LOCK_KIND[key] || key;
        const open = this.app.unlocked(lk, c);
        const season = dyeSeason(c);
        if (season && !open) continue; // season dyes appear once earned
        const b = el('button', { type: 'button', role: 'radio', class: open ? '' : 'locked', 'aria-checked': String(s.vessel.look[key] === c), style: `background:${c}`, 'aria-label': `${key === 'wool' ? 'Fur' : 'Cloak'} color ${c}${open ? '' : `, unlocks at level ${unlockLevel(lk, c)}`}`, title: season ? `Earned in ${season}` : open ? '' : `Unlocks at level ${unlockLevel(lk, c)}` });
        b.addEventListener('click', () => {
          if (!open) { toast(`This color unlocks at level ${unlockLevel(lk, c)}.`); return; }
          s.vessel.look[key] = c;
          play('pick');
          this.buildLook();
          this.changed();
        });
        host.append(b);
      }
    }
    // Cloak cards show the vessel wearing them, so redraw with the new look.
    this.cloakButtons?.forEach((b) => b.redraw());
  }

  // Hats come from beating bosses in Delve, never from levels.
  buildHats() {
    const { look, loadout } = this.s.vessel;
    const host = $('#opt-hat');
    host.replaceChildren(...LOOK.hat.map((id) => {
      const boss = ALL[id];
      const open = this.app.unlocked('hat', id);
      const how = boss && `Beat ${boss.name.replace(/^The /, 'the ')} in ${DUNGEON_BY_ID[boss.biome].name.replace(/^The /, 'the ')} to earn this hat.`;
      const label = !boss ? 'No hat' : open ? boss.name : how;
      const b = el('button', { type: 'button', role: 'radio', class: open ? '' : 'locked', 'aria-checked': String((look.hat || 'none') === id), title: label, 'aria-label': label },
        portrait({ ...look, hat: id }, loadout, 44, 44, { scale: 0.72, feet: -20, weapon: false }));
      b.addEventListener('click', () => {
        if (!open) { toast(how); return; }
        look.hat = id;
        play('pick');
        this.buildLook();
        this.changed();
      });
      return b;
    }));
    const owned = LOOK.hat.filter((id) => ALL[id] && this.app.unlocked('hat', id)).length;
    $('#hat-help').textContent = `${owned} of ${LOOK.hat.length - 1} earned. Beat a boss in Delve to wear a tiny one on your head.`;
  }

  notes() {
    const lo = this.s.vessel.loadout;
    const w = WEAPONS[lo.weapon], sp = SPELLS[lo.spell], c = CLOAKS[lo.cloak];
    $('#note-weapon').innerHTML = `<b>${w.name}.</b> ${w.blurb} Damage ${pips(w.stats.damage)} Speed ${pips(w.stats.speed)} Reach ${pips(w.stats.reach)}`;
    $('#note-spell').innerHTML = `<b>${sp.name}.</b> ${sp.blurb} Costs ${sp.cost} spirit. Spirit refills over time and when hits land.`;
    $('#note-cloak').innerHTML = `<b>${c.name}.</b> ${c.blurb}`;
    $('#tab-weapon').textContent = w.name;
    $('#tab-spell').textContent = sp.name;
    $('#tab-cloak').textContent = c.name.replace(/ cloak$/, '');
    this.caption();
  }

  caption() {
    const s = this.s;
    const lo = s.vessel.loadout;
    $('#stage-name').textContent = s.vessel.name;
    $('#stage-line').textContent = `${WEAPONS[lo.weapon].name}, ${SPELLS[lo.spell].name.toLowerCase()} spell, ${CLOAKS[lo.cloak].name.toLowerCase()}. Every vessel has eight hearts.`;
    const tw = s.mind.trainedWith || {};
    const { rounds, combat } = s.mind;
    const experience = [];
    if (rounds) experience.push(`${fmt(rounds)} training ${rounds === 1 ? 'round' : 'rounds'}`);
    if (combat) experience.push(`${fmt(combat)} combat ${combat === 1 ? 'lesson' : 'lessons'}`);
    const training = this.app.trainer.running ? 'Training now. ' : '';
    let mind = experience.length ? `Its mind has learned through ${experience.join(' and ')}.` : 'Its mind is fresh. It can learn in training and combat.';
    // A save can name an item that has since been removed from the game.
    const changedWeapon = WEAPONS[tw.weapon] && tw.weapon !== lo.weapon;
    const changedSpell = SPELLS[tw.spell] && tw.spell !== lo.spell;
    if (experience.length && (changedWeapon || changedSpell)) {
      const what = [changedWeapon && `the ${WEAPONS[tw.weapon].name.toLowerCase()}`, changedSpell && `${SPELLS[tw.spell].name.toLowerCase()}`].filter(Boolean).join(' and ');
      mind += ` It learned with ${what}, so it will need practice with the new choice.`;
    }
    $('#stage-mind').textContent = training + mind;
  }

  changed(redrawPortrait = true) {
    this.caption();
    this.paintSlot($('.vessel-slot[aria-pressed="true"]'), this.s, redrawPortrait);
    this.app.refreshChip();
    this.app.save(true);
  }

  playDemo(kind) {
    this.demo = { kind, t: 0 };
    if (kind === 'swing') play('swing', { weapon: this.s.vessel.loadout.weapon });
    if (kind === 'cast') play('cast');
    if (kind === 'roll' || kind === 'twirl') play('roll');
  }

  enter() {
    this.resize();
    this.notes();
    const selected = $('.vessel-slot[aria-pressed="true"]');
    this.paintSlot(selected, this.s, false);
    selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('#vessel-name').value = this.s.vessel.name;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.dpr = dpr;
    this.W = r.width;
    this.H = r.height;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
  }

  get fps() { return 30; }

  frame(dt) {
    if (!this.W || !this.H) return;
    this.t += dt;
    const { ctx, W, H, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createRadialGradient(W / 2, H * 0.35, 20, W / 2, H * 0.45, Math.max(W, H) * 0.75);
    bg.addColorStop(0, '#2a2133');
    bg.addColorStop(1, '#16101b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const s = Math.min(W / 295, H / 175, 2.1);
    const cx = W / 2, cy = Math.min(H * 0.68, H - 55 * s - 10);
    // Floor circle with a turning rune ring.
    ctx.save();
    ctx.translate(cx, cy + 30 * s);
    ctx.scale(1, TILT * 0.55);
    const fg = ctx.createRadialGradient(0, 0, 10, 0, 0, 200 * s);
    fg.addColorStop(0, '#3b5246');
    fg.addColorStop(1, 'rgba(26,20,32,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(0, 0, 200 * s, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(this.t * 0.15);
    ctx.strokeStyle = alpha(WISP, 0.35);
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.arc(0, 0, 150 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = alpha(BONE, 0.12);
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 7; i++) {
      const a = (i * Math.PI * 2 * 3) / 7;
      const x = Math.cos(a) * 140 * s, y = Math.sin(a) * 140 * s;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Candles around the plinth, back row first.
    const candles = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      candles.push({ x: cx + Math.cos(a) * 118 * s, y: cy + 30 * s + Math.sin(a) * 118 * s * TILT * 0.55, h: (10 + (i % 3) * 3) * s * 0.55 });
    }
    candles.sort((a, b) => a.y - b.y);
    const candle = (c) => {
      const w = 3.4 * s * 0.55 * 2, h = c.h * 1.8;
      ctx.fillStyle = BONE; ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(c.x - w / 2, c.y - h, w, h, 2); ctx.fill(); ctx.stroke();
      const fl = Math.sin(this.t * 10 + c.x) * 1.5;
      const gr = ctx.createRadialGradient(c.x, c.y - h - 6, 0, c.x, c.y - h - 6, 30 * s * 0.5);
      gr.addColorStop(0, alpha(CANDLE, 0.5)); gr.addColorStop(1, alpha(CANDLE, 0));
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(c.x, c.y - h - 6, 30 * s * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = CANDLE;
      ctx.beginPath(); ctx.moveTo(c.x, c.y - h - 12 + fl); ctx.quadraticCurveTo(c.x + 4, c.y - h - 3, c.x, c.y - h - 1); ctx.quadraticCurveTo(c.x - 4, c.y - h - 3, c.x, c.y - h - 12 + fl); ctx.fill();
    };
    candles.filter((c) => c.y < cy + 30 * s).forEach(candle);

    // Stone plinth.
    const rx = 62 * s, ry = rx * TILT * 0.5, ph = 22 * s;
    ctx.fillStyle = '#4a4356'; ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + ph, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(cx - rx, cy);
    ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3a3445';
    ctx.beginPath(); ctx.ellipse(cx, cy + ph, rx, ry, 0, 0, Math.PI * 0.45); ctx.lineTo(cx + rx * 0.4, cy); ctx.lineTo(cx + rx, cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6d6579';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = alpha(WISP, 0.55 + 0.25 * Math.sin(this.t * 2));
    ctx.lineWidth = 1.6;
    for (let i = -2; i <= 2; i++) {
      const x = cx + i * rx * 0.36, y = cy + ph * 0.55 + Math.abs(i) * 2;
      ctx.beginPath(); ctx.moveTo(x - 4, y - 5); ctx.lineTo(x, y + 4); ctx.lineTo(x + 4, y - 5); ctx.moveTo(x, y - 7); ctx.lineTo(x, y); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(14,8,18,0.4)';
    ctx.beginPath(); ctx.ellipse(cx, cy, 24 * s * 0.9, 9 * s * 0.6, 0, 0, Math.PI * 2); ctx.fill();

    // The vessel.
    const pose = idlePose(this.s.vessel.look, this.s.vessel.loadout, this.t, 1);
    pose.blink = (this.t % 4.1) < 0.12;
    pose.lookX = 0.5 + Math.sin(this.t * 0.6) * 0.3;
    this.applyDemo(pose, dt);
    ctx.save();
    ctx.translate(cx, cy + 2);
    ctx.scale(s * 1.45, s * 1.45);
    if (this.demo?.kind === 'swing' && this.demo.t > 0.14 && this.demo.t < 0.34) this.drawSlash(ctx, (this.demo.t - 0.14) / 0.2);
    drawVessel(ctx, pose, 1.5);
    ctx.restore();
    candles.filter((c) => c.y >= cy + 30 * s).forEach(candle);

    // Rising motes.
    if (Math.random() < dt * 3) this.motes.push({ x: cx + (Math.random() - 0.5) * 220 * s, y: cy + 20 * s, t: 0, life: 3 + Math.random() * 2 });
    ctx.globalCompositeOperation = 'lighter';
    this.motes = this.motes.filter((m) => (m.t += dt) < m.life);
    for (const m of this.motes) {
      const k = m.t / m.life;
      const x = m.x + Math.sin(m.t * 2 + m.x) * 8, y = m.y - m.t * 40;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 6);
      g.addColorStop(0, alpha(WISP, 0.7 * Math.sin(k * Math.PI))); g.addColorStop(1, alpha(WISP, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawSlash(ctx, k) {
    const wpn = WEAPONS[this.s.vessel.loadout.weapon];
    const R = wpn.reach * 0.75, a0 = -1.3, a1 = a0 + 2.2 * Math.min(1, k * 2);
    ctx.save();
    ctx.translate(6, -24);
    ctx.scale(1, 0.7);
    ctx.globalAlpha = 1 - k * 0.8;
    ctx.fillStyle = '#fff8ec';
    ctx.beginPath(); ctx.arc(0, 0, R, a0, a1); ctx.arc(0, 0, R * 0.62, a1, a0, true); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = CANDLE; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, R, a0, a1); ctx.stroke();
    ctx.restore();
  }

  applyDemo(pose, dt) {
    const d = this.demo;
    if (!d) return;
    d.t += dt;
    if (d.kind === 'swing') {
      const t = d.t;
      if (t < 0.14) pose.weaponAngle = -0.5 - 1.4 * (t / 0.14);
      else if (t < 0.3) { pose.weaponAngle = -1.9 + 2.9 * ((t - 0.14) / 0.16); pose.mouth = 1; pose.tilt = 0.12; }
      else pose.weaponAngle = 1.0 - 1.5 * Math.min(1, (t - 0.3) / 0.35);
      if (t > 0.7) this.demo = null;
    } else if (d.kind === 'cast') {
      pose.cast = d.t < 0.9;
      pose.castColor = WISP;
      pose.weaponAngle = 0.9;
      pose.glow = true;
      if (d.t > 1.1) this.demo = null;
    } else if (d.kind === 'roll') {
      pose.roll = Math.min(1, d.t / 0.35) * Math.PI * 2;
      pose.showWeapon = d.t > 0.35;
      if (d.t > 0.5) this.demo = null;
    } else if (d.kind === 'twirl') {
      const k = Math.min(1, d.t / 0.5);
      pose.sx = 1 + Math.sin(k * Math.PI * 3) * 0.12 * (1 - k);
      pose.sy = 1 - Math.sin(k * Math.PI * 3) * 0.12 * (1 - k);
      pose.hop = Math.sin(k * Math.PI) * 10;
      if (d.t > 0.6) this.demo = null;
    }
  }
}
