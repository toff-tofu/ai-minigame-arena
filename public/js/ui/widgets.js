// Small UI building blocks shared by the three screens.

import { portrait, drawSigil, tarotCanvas, BONE, CANDLE } from '../render/art.js';
import { CARD_TARGETS, HEARTS, MAX_CARDS, MAX_HP, USUAL_CARD, cardTarget } from '../sim/constants.js';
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

export function lobbyCard({ note, ...options }) {
  const button = tarotButton({ ...options, w: 56, h: 78 });
  if (note) $('span', button).append(el('small', { text: note }));
  return button;
}

export function modeAccent(node) {
  return getComputedStyle(node).getPropertyValue('--mode-accent').trim() || CANDLE;
}

export function drawSealTicks(host) {
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    const inner = i % 4 ? 86 : 80;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', 100 + Math.cos(angle) * inner);
    line.setAttribute('y1', 100 + Math.sin(angle) * inner);
    line.setAttribute('x2', 100 + Math.cos(angle) * 94);
    line.setAttribute('y2', 100 + Math.sin(angle) * 94);
    host.append(line);
  }
}

export function partySlot(member, status) {
  if (!member) {
    return el('div', { class: 'party-slot empty' },
      el('span', { class: 'plus', 'aria-hidden': 'true' }),
      el('b', { text: 'Open seat' }), el('small', { text: status }));
  }
  return el('div', { class: `party-slot${member.you ? ' you' : ''}${member.ready ? ' ready' : ''}` },
    portrait(member.look, member.loadout, 64, 64, { scale: 0.95, feet: -6 }),
    el('b', { text: member.name }, member.owner ? el('span', { class: 'owner', text: member.owner }) : null),
    el('small', { text: status }));
}

export function partyInviteControls({ code, onCreate, onJoin, onLeave }) {
  if (code) return [el('button', { type: 'button', class: 'btn btn-quiet', text: 'Leave the party', onclick: onLeave })];
  const input = el('input', { placeholder: 'Code', maxlength: 4, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Party code' });
  const form = el('form', { class: 'row join', onsubmit: (event) => {
    event.preventDefault();
    if (input.value.trim()) onJoin(input.value);
  } }, input, el('button', { type: 'submit', class: 'btn btn-quiet', text: 'Join' }));
  return [el('button', { type: 'button', class: 'btn btn-quiet', text: 'Invite friends', onclick: onCreate }), form];
}

const TARGET_BADGE = { spot: 'Choose a place', here: 'Marks where it stands', center: 'Marks the center', flank: 'Marks behind the foe', edge: 'Marks the dark' };

export function renderCommandCards(host, cards, onPick) {
  const accent = modeAccent(host);
  const hand = [USUAL_CARD, ...cards.slice(0, MAX_CARDS)];
  const mid = (hand.length - 1) / 2;
  host.replaceChildren(...hand.map((card, index) => {
    const target = cardTarget(card);
    const i = index - 1;
    let title = `Call ${card.name}`;
    if (i < 0) title = 'Let it fight its usual way';
    else if (target === 'spot') title += ', then choose a spot on the ground';
    else if (target !== 'none') {
      const marker = CARD_TARGETS.find((option) => option.id === target);
      title += `. Its marker goes to ${marker.name.toLowerCase()}.`;
    }
    return el('button', {
      type: 'button', class: `cmd${target === 'spot' ? ' needs-place' : ''}`, 'aria-pressed': 'false',
      title, 'data-card': i, onclick: () => onPick(i),
      style: `--tilt:${(index - mid) * 5}deg; --drop:${Math.abs(index - mid) * 7}px`,
    }, tarotCanvas(66, 92, accent, false, (ctx, size) => {
      if (card.sigil) drawSigil(ctx, card.sigil, size * 0.95, BONE);
      else {
        ctx.strokeStyle = BONE;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = BONE;
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }), el('span', { text: card.name }), el('kbd', { text: String(index) }),
    TARGET_BADGE[target] ? el('i', { class: 'place-badge', text: TARGET_BADGE[target] }) : null);
  }));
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

// ---------------------------------------------------------------- folios
// A panel with ribbon tabs that switch between pages in place, so one tall
// scrolling panel becomes a few short ones.
// Markup: <div class="folio" data-folio="id"><div class="folio-tabs" role="tablist">
// <button role="tab" data-page="a">…</button>…</div><section class="folio-page" data-page="a">…</section>…</div>
function remember(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { /* storage may be blocked */ }
  return null;
}

export function showFolioPage(folio, page, focus = false) {
  const tabs = $$(':scope > .folio-tabs [role="tab"]', folio);
  if (!tabs.some((t) => t.dataset.page === page)) page = tabs[0]?.dataset.page;
  for (const t of tabs) {
    const on = t.dataset.page === page;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  }
  for (const p of $$(':scope > .folio-page', folio)) p.hidden = p.dataset.page !== page;
  if (folio.dataset.folio) remember(`skirry.folio.${folio.dataset.folio}`, page);
  folio.dispatchEvent(new CustomEvent('folio', { detail: page }));
}

// Opens whichever folio page holds `node`.
export function revealInFolio(node) {
  const page = node?.closest?.('.folio-page');
  const folio = page?.parentElement;
  if (page && folio?.classList.contains('folio')) showFolioPage(folio, page.dataset.page);
}

export function initFolios(root = document) {
  for (const folio of $$('.folio', root)) {
    if (folio.dataset.ready) continue;
    folio.dataset.ready = '1';
    const strip = $(':scope > .folio-tabs', folio);
    const tabs = $$('[role="tab"]', strip);
    const pages = $$(':scope > .folio-page', folio);
    tabs.forEach((t) => {
      const page = pages.find((p) => p.dataset.page === t.dataset.page);
      if (page) {
        page.setAttribute('role', 'tabpanel');
        if (!page.id) page.id = `folio-${folio.dataset.folio}-${t.dataset.page}`;
        t.setAttribute('aria-controls', page.id);
      }
      t.addEventListener('click', () => { showFolioPage(folio, t.dataset.page); play('pick'); });
    });
    strip.addEventListener('keydown', (e) => {
      const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      showFolioPage(folio, tabs[(i + step + tabs.length) % tabs.length].dataset.page, true);
    });
    showFolioPage(folio, remember(`skirry.folio.${folio.dataset.folio}`) || folio.dataset.start || tabs[0]?.dataset.page);
  }
}
