// Small UI building blocks shared by the three screens.

import { tarotCanvas, BONE } from '../render/art.js';
import { HEARTS, MAX_HP } from '../sim/constants.js';
import { play } from '../audio.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined) e.append(kid);
  return e;
}

const HEART = 'M12 20.5 C 5 15, 1.5 11.2, 1.5 7 C 1.5 3.9, 3.9 1.6, 6.8 1.6 C 9 1.6, 10.8 2.9, 12 4.8 C 13.2 2.9, 15 1.6, 17.2 1.6 C 20.1 1.6, 22.5 3.9, 22.5 7 C 22.5 11.2, 19 15, 12 20.5 Z';
let heartId = 0;

// Five hearts; each heart fills in quarters.
export function heartsHTML(hp, max = MAX_HP, color = '#c4263d') {
  const per = max / HEARTS;
  let out = '';
  for (let i = 0; i < HEARTS; i++) {
    const fill = Math.max(0, Math.min(1, (hp - i * per) / per));
    const q = Math.ceil(fill * 4) / 4;
    const id = `h${heartId++}`;
    out += `<svg viewBox="0 0 24 22" aria-hidden="true" data-fill="${q}"><defs><clipPath id="${id}"><rect x="0" y="0" width="${24 * q}" height="22"/></clipPath></defs>` +
      `<path d="${HEART}" fill="#3a2433" stroke="#241628" stroke-width="2.2"/>` +
      `<path d="${HEART}" fill="${color}" clip-path="url(#${id})"/>` +
      `<path d="M6 5.2 C 4.6 5.6, 4 6.8, 4.2 8" stroke="rgba(255,240,220,0.75)" stroke-width="1.6" fill="none" stroke-linecap="round" clip-path="url(#${id})"/>` +
      `<path d="${HEART}" fill="none" stroke="#241628" stroke-width="2.2"/></svg>`;
  }
  return out;
}

export function slider({ label, min, max, step, value, format = (v) => v, onInput, hint }) {
  const id = `s${Math.random().toString(36).slice(2, 8)}`;
  const input = el('input', { type: 'range', id, min, max, step, value });
  const out = el('output', { for: id, text: format(+value) });
  const paint = () => input.style.setProperty('--fill', `${((input.value - min) / (max - min)) * 100}%`);
  paint();
  input.addEventListener('input', () => {
    out.textContent = format(+input.value);
    paint();
    onInput(+input.value);
  });
  const row = el('div', { class: 'slider', title: hint || '' }, el('label', { for: id, text: label }), input, out);
  row.set = (v) => { input.value = v; out.textContent = format(+v); paint(); };
  return row;
}

// A tarot card button. `art(ctx, size)` draws the illustration.
export function tarotButton({ w = 84, h = 118, accent = BONE, label, art, selected = false, role = 'radio', onClick, title, tag }) {
  const btn = el('button', { type: 'button', class: 'tcard', role, 'aria-checked': String(!!selected), title });
  let canvas = tarotCanvas(w, h, accent, selected, art);
  btn.append(canvas, el('span', { text: label }));
  if (tag) btn.append(el('i', { class: 'tag', text: tag }));
  btn.setSelected = (on) => {
    btn.setAttribute('aria-checked', String(!!on));
    const next = tarotCanvas(w, h, accent, on, art);
    canvas.replaceWith(next);
    canvas = next;
  };
  btn.redraw = (newArt) => {
    if (newArt) art = newArt;
    const next = tarotCanvas(w, h, accent, btn.getAttribute('aria-checked') === 'true', art);
    canvas.replaceWith(next);
    canvas = next;
  };
  btn.addEventListener('click', () => { play('card'); onClick?.(); });
  return btn;
}

let toastTimer = 0;
export function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export function fmt(n) {
  return Math.round(n).toLocaleString('en-US');
}
