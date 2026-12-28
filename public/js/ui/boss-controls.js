// The controls for a player who is the boss: walk with WASD, the arrow keys or
// a drag on a touch screen, aim with the pointer, and pick attacks by button or
// number. The server moves the boss, so this only sends what is pressed.

import { inReach } from '../sim/monsters.js';
import { $, el } from './widgets.js';
import { TouchStick } from './touch-stick.js';

const WALK = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const REPEAT = 500; // a held key is sent again this often, so the boss stays yours
const MOVES = {
  nova: 'Shots all around', spiral: 'Spinning shots', bolt: 'Aimed shots', lob: 'Lobbed shots', slam: 'Smash up close', bite: 'Strike up close',
  charge: 'Rush', leap: 'Leap', burrow: 'Dive under', spikes: 'Line of spikes', rain: 'Falling strikes', beam: 'Beam', wave: 'Shockwave',
  cone: 'Breath', spin: 'Whirl', lance: 'Long stab', blink: 'Vanish and strike', summon: 'Call minions',
};
export const moveName = (id) => id[0].toUpperCase() + id.slice(1);

export class BossControls {
  constructor(arena, send) {
    this.arena = arena;
    this.send = send;
    this.keys = new Set();
    this.steer = { x: 0, y: 0 };
    this.active = false;
    this.stick = new TouchStick(arena.canvas, () => this.active, (x, y) => { this.steer = { x, y }; });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  start(boss) {
    this.active = true;
    this.boss = boss;
    this.phase = -1;
    this.sent = '';
    this.sentAt = 0;
    this.target = -1;
    this.keys.clear();
    this.pointer = null;
    this.build(0);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.keys.clear();
    this.stick.release();
  }

  // One button for each attack the boss knows right now.
  build(phase) {
    this.phase = phase;
    const { attacks, phases } = this.boss;
    this.moves = attacks.map((a, slot) => ({ a, slot })).filter(({ a }) => phases[phase].attacks.includes(a.id));
    $('#dv-commands').replaceChildren(...this.moves.map(({ a }, i) => el('button', {
      type: 'button', class: 'boss-move', onclick: () => this.attack(i),
    }, el('small', { text: String(i + 1) }), el('b', { text: moveName(a.id) }), el('span', { text: MOVES[a.kind] || '' }), el('i'))));
  }

  // Returns true when the key was one of these controls.
  key(e) {
    if (WALK[e.code]) { this.keys.add(e.code); e.preventDefault(); return true; }
    const i = +e.key - 1;
    if (!this.moves[i]) return false;
    this.attack(i);
    return true;
  }

  attack(i) { this.push(this.moves[i].a.id); }

  walking() {
    let x = this.steer.x, y = this.steer.y;
    for (const code of this.keys) { x += WALK[code][0]; y += WALK[code][1]; }
    return { mx: Math.max(-1, Math.min(1, x)), my: Math.max(-1, Math.min(1, y)) };
  }

  push(attack) {
    const { mx, my } = this.walking();
    this.send({ t: 'dboss', mx, my, target: this.target, attack });
    this.sent = `${mx} ${my} ${this.target}`;
    this.sentAt = performance.now();
  }

  // Called every frame with the live view of the room.
  frame(view, side) {
    const f = view.fighters[side];
    if (!f?.mon) return;
    if (f.mon.phase !== this.phase) this.build(f.mon.phase);
    // Aim at whoever is nearest the pointer, or nearest the boss without one.
    const at = this.pointer || f;
    const live = view.fighters.filter((v) => !v.mon && v.st !== 'dead');
    const aim = live.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
    this.target = aim?.side ?? -1;
    this.arena.opts.aimSide = this.target;
    const { mx, my } = this.walking(), now = performance.now();
    if (`${mx} ${my} ${this.target}` !== this.sent || ((mx || my) && now - this.sentAt > REPEAT)) this.push();
    const buttons = $('#dv-commands').children;
    this.moves.forEach(({ a, slot }, i) => {
      const left = view.bossCd?.[slot] || 0, far = !!aim && !inReach(f, a, aim);
      buttons[i].classList.toggle('waiting', left > 0);
      buttons[i].classList.toggle('far', far);
      buttons[i].lastChild.style.width = `${Math.min(1, left / a.cd) * 100}%`;
      buttons[i].title = far ? 'Too far from the vessel you are aiming at' : '';
    });
  }
}
