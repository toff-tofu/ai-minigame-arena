import { el } from './widgets.js';

const DEAD_ZONE = 10;
const REACH = 46;
const DIRECTIONS = 32;

export const usesTouch = () => matchMedia('(pointer: coarse)').matches;

// Drag anywhere on the canvas to steer. The stick appears under the finger.
// Directions are rounded so a wobbling finger does not flood the server.
export class TouchStick {
  constructor(canvas, enabled, onMove) {
    this.onMove = onMove;
    this.knob = el('i');
    this.base = el('div', { class: 'touch-stick', hidden: true, 'aria-hidden': 'true' }, this.knob);
    canvas.after(this.base);
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || this.pointer != null || !enabled()) return;
      this.pointer = e.pointerId;
      this.from = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => { if (e.pointerId === this.pointer) this.drag(e.clientX, e.clientY); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(type, (e) => { if (e.pointerId === this.pointer) this.release(); });
    }
  }

  drag(x, y) {
    const dx = x - this.from.x, dy = y - this.from.y, d = Math.hypot(dx, dy);
    if (d < DEAD_ZONE) {
      if (!this.base.hidden) { this.knob.style.transform = ''; this.move(0, 0); }
      return;
    }
    if (this.base.hidden) {
      this.base.hidden = false;
      const parent = this.base.offsetParent.getBoundingClientRect();
      this.base.style.left = `${this.from.x - parent.left}px`;
      this.base.style.top = `${this.from.y - parent.top}px`;
    }
    const k = Math.min(1, REACH / d);
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    const step = 2 * Math.PI / DIRECTIONS;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    this.move(Math.cos(angle), Math.sin(angle));
  }

  move(x, y) {
    if (this.x === x && this.y === y) return;
    this.x = x;
    this.y = y;
    this.onMove(x, y);
  }

  release() {
    this.pointer = null;
    this.base.hidden = true;
    this.knob.style.transform = '';
    this.move(0, 0);
  }
}
