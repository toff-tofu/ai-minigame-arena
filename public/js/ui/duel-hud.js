// Names, hearts and the clock over a fight on a page without the full Fight screen.

import { portrait } from '../render/art.js';
import { MAX_HP, USUAL_CARD } from '../sim/constants.js';
import { $, el, heartsHTML } from './widgets.js';

// Fills the .hud inside `root` and returns a function that repaints it.
export function buildHud(root, vessels) {
  const teamOf = (i) => vessels[i].team ?? i;
  const hosts = [$('.hud-me', root), $('.hud-foe', root)];
  for (const h of hosts) h.replaceChildren();
  const units = vessels.map((v, i) => {
    const unit = el('div', { class: 'hud-unit' },
      el('div', { class: 'hud-portrait' }, portrait(v.look, v.loadout, 64, 64, { scale: 0.95, feet: -8, weapon: false })),
      el('div', { class: 'hud-name', text: v.name }, v.owner ? el('span', { class: 'owner hud-owner', text: v.owner }) : null, v.title ? el('span', { class: 'owner hud-owner title', text: v.title }) : null),
      el('div', { class: 'hearts' }), el('div', { class: 'spirit' }, el('i')), el('div', { class: 'hud-card' }));
    hosts[teamOf(i) === teamOf(0) ? 0 : 1].append(unit);
    return unit;
  });
  hosts.forEach((h) => { h.classList.toggle('pair', h.children.length === 2); h.classList.toggle('crowd', h.children.length > 2); });
  const last = [];
  return (fighters, timeLeft) => {
    fighters.forEach((f, i) => {
      const hp = Math.max(0, Math.round(f.hp)), max = vessels[i].maxHp || MAX_HP;
      if (hp !== last[i]) {
        last[i] = hp;
        $('.hearts', units[i]).innerHTML = heartsHTML(hp, max, teamOf(i) === teamOf(0) ? '#e0a22e' : '#c4263d');
        units[i].classList.toggle('down', hp <= 0);
      }
      $('.spirit i', units[i]).style.width = `${Math.max(0, Math.min(100, f.spirit))}%`;
      if (vessels[i].cards?.length) $('.hud-card', units[i]).textContent = vessels[i].cards[f.cmd]?.name ?? USUAL_CARD.name;
    });
    $('.clock', root).textContent = Math.ceil(timeLeft);
  };
}
