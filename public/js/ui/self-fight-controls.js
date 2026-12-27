import { SPELLS, WEAPONS, CLOAKS } from '../sim/constants.js';
import { $, $$, el } from './widgets.js';
import { TouchStick, usesTouch } from './touch-stick.js';

const ACTIONS = [
  ['Move up', ['KeyW', 'ArrowUp']],
  ['Move left', ['KeyA', 'ArrowLeft']],
  ['Move down', ['KeyS', 'ArrowDown']],
  ['Move right', ['KeyD', 'ArrowRight']],
  ['Attack', ['Mouse0']],
  ['Spell modifier', ['Shift']],
];
const DEFAULT_BINDINGS = ACTIONS.flatMap(([, codes]) => codes);
const AIM_HEIGHT = 36; // Aim at the body of a vessel above its ground position.
const [UP, LEFT, DOWN, RIGHT, ATTACK, SPELL] = ACTIONS.map(([, codes], i) => (
  ACTIONS.slice(0, i).reduce((n, [, keys]) => n + keys.length, 0)
));
const KEYBOARD_CODE = /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Numpad[0-9]|Space)$/;
const valid = (code, i) => typeof code === 'string' && (
  KEYBOARD_CODE.test(code) || (i === ATTACK && code === 'Mouse0') || (i === SPELL && code === 'Shift')
);
const label = (code) => code === 'Mouse0' ? 'Left click' : code.startsWith('Arrow') ? `${code.slice(5)} arrow`
  : code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Numpad ');

export class SelfFightControls {
  constructor(app, arena, isLive, onBack) {
    this.app = app;
    this.arena = arena;
    this.isLive = isLive;
    this.onBack = onBack;
    this.dialog = $('#self-controls');
    this.keys = new Set();
    const saved = app.state.settings.selfFightBindings;
    this.bindings = Array.isArray(saved) && saved.length === DEFAULT_BINDINGS.length
      && saved.every(valid) && new Set(saved).size === saved.length ? saved.slice() : DEFAULT_BINDINGS.slice();
    this.buttons = [];
    let i = 0;
    for (const [action, codes] of ACTIONS) {
      const group = el('div', { class: 'self-binding' }, el('span', { text: action }));
      codes.forEach((_, n) => {
        const index = i++;
        const description = codes.length === 1 ? action : `${action} (${n === 0 ? 'first' : 'second'} key)`;
        const button = el('button', { type: 'button', class: 'btn btn-quiet self-key' });
        button.addEventListener('click', () => this.edit(index));
        this.buttons.push({ button, description });
        group.append(button);
      });
      $('#self-bindings').append(group);
    }
    this.mouse = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Use left click', hidden: '' });
    this.mouse.addEventListener('click', () => this.bind('Mouse0'));
    $('#self-bind-message').after(this.mouse);
    $('#self-controls-open').addEventListener('click', () => this.open(false));
    $('#self-controls-play').addEventListener('click', () => this.close());
    $('#self-controls-back').addEventListener('click', onBack);
    $('#self-controls-reset').addEventListener('click', () => {
      this.bindings = DEFAULT_BINDINGS.slice();
      this.save();
      this.edit(null, 'Default bindings restored.');
    });
    this.dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (this.editing != null) this.edit(null);
      else if (this.preFight) onBack();
      else this.close();
    });
    window.addEventListener('keydown', (e) => this.keydown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.clearInput());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clearInput(); });
    const canvas = arena.canvas;
    canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && this.active && !this.dialog.open) this.pointer = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerleave', () => { this.pointer = null; });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || this.dialog.open || e.button !== 0) return;
      this.setTouch(e.pointerType === 'touch');
      if (this.touch) return;
      this.pointer = { x: e.clientX, y: e.clientY };
      if (this.isLive() && this.bindings[ATTACK] === 'Mouse0') this.queueAttack(e);
    });
    this.steer = { x: 0, y: 0 };
    this.stick = new TouchStick(canvas, () => this.active && !this.dialog.open, (x, y) => { this.steer = { x, y }; });
    for (const button of $$('#self-touch [data-touch]')) {
      button.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        this.held = button.dataset.touch;
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(type, () => { if (this.held === button.dataset.touch) this.held = null; });
      }
      button.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.setTouch(usesTouch());
  }

  setTouch(on) {
    this.touch = on;
    this.dialog.classList.toggle('touch', on);
    $('#self-touch').hidden = !on;
  }

  start(loadout, dialog = true) {
    this.active = true;
    $('#self-loadout').textContent = [WEAPONS[loadout.weapon], SPELLS[loadout.spell], CLOAKS[loadout.cloak]].map((item) => item.name).join(' · ');
    if (dialog !== null) this.open(dialog);
  }

  open(preFight) {
    if (!this.active || this.dialog.open) return;
    this.preFight = preFight;
    this.clearInput();
    this.edit(null);
    $('#self-controls-title').textContent = preFight ? 'Fight your bot' : 'Fight controls';
    $('#self-controls-play').textContent = preFight ? 'Begin fight' : 'Resume fight';
    this.dialog.showModal();
    $('#self-controls-play').focus();
  }

  close() {
    this.clearInput();
    this.edit(null);
    if (this.dialog.open) this.dialog.close();
    if (this.active) this.arena.canvas.focus({ preventScroll: true });
  }

  stop() {
    this.active = false;
    this.close();
  }

  clearInput() {
    this.keys.clear();
    this.pointer = null;
    this.pending = null;
    this.held = null;
    this.stick?.release();
  }

  edit(index, message) {
    this.editing = index;
    this.buttons.forEach(({ button, description }, i) => {
      button.textContent = i === index ? 'Press a key' : label(this.bindings[i]);
      button.setAttribute('aria-label', `${description}, ${button.textContent}`);
      button.classList.toggle('on', i === index);
    });
    this.mouse.hidden = index !== ATTACK;
    $('#self-bind-message').textContent = message ?? (index == null ? '' : 'Press a key to assign it, or Esc to cancel.');
  }

  bind(code) {
    const index = this.editing;
    if (index == null) return;
    if (!valid(code, index)) { this.edit(index, 'Choose a letter, number, arrow key or Space.'); return; }
    const used = this.bindings.indexOf(code);
    if (used >= 0 && used !== index) {
      this.edit(index, `${label(code)} is already assigned to ${this.buttons[used].description.toLowerCase()}.`);
      return;
    }
    this.bindings[index] = code;
    this.save();
    this.edit(null);
    this.buttons[index].button.focus();
  }

  save() {
    this.app.state.settings.selfFightBindings = this.bindings.slice();
    this.app.save(true);
  }

  keydown(e) {
    if (!this.active) return;
    if (this.dialog.open) {
      if (this.editing == null || e.repeat || e.key === 'Tab' || e.key === 'Escape') return;
      e.preventDefault();
      this.bind(e.key === 'Shift' ? 'Shift' : e.code);
      return;
    }
    if (!this.isLive() || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input, select, textarea, [contenteditable]')) return;
    if (e.code === 'Space' && e.target.closest?.('button, a')) return;
    const code = e.key === 'Shift' ? 'Shift' : e.code;
    if (!this.bindings.includes(code)) return;
    e.preventDefault();
    this.keys.add(e.code);
    if (!e.repeat && this.bindings[ATTACK] === code) this.queueAttack(e);
  }

  queueAttack(e) {
    const modifier = this.bindings[SPELL];
    const cast = modifier === 'Shift' ? e.shiftKey : this.keys.has(modifier);
    this.pending = { cast, expires: this.arena.world.time + 0.2 };
  }

  action(fighter, time) {
    const held = (i) => Number(this.keys.has(this.bindings[i]) || this.keys.has(this.bindings[i + 1]));
    const act = { mx: held(RIGHT) - held(LEFT) || this.steer.x, my: held(DOWN) - held(UP) || this.steer.y };
    if (this.touch) {
      const foe = this.arena.world.fighters.find((other) => other !== fighter);
      act.aimAt = Math.atan2(foe.y - fighter.y, foe.x - fighter.x);
      // Holding a button keeps repeating it. A quick tap still counts once.
      if (this.held) this.pending = { cast: this.held === 'cast', expires: time + 0.2 };
    } else if (this.pointer) {
      const rect = this.arena.canvas.getBoundingClientRect();
      const at = this.arena.unproject(this.pointer.x - rect.left, this.pointer.y - rect.top, AIM_HEIGHT);
      act.aimAt = Math.atan2(at.y - fighter.y, at.x - fighter.x);
    }
    if (this.pending?.expires < time) this.pending = null;
    if (this.pending && (fighter.st === 'free' || (!this.pending.cast && fighter.st === 'attack' && fighter.atk.phase === 2))) {
      act[this.pending.cast ? 'cast' : 'attack'] = true;
      this.pending = null;
    }
    return act;
  }
}
