// The Friends window: requests, each friend's progress, and their latest replays.
// It opens from the header on any screen, for players who are signed in.

import { DUNGEONS } from '../sim/bestiary.js';
import { portrait } from '../render/art.js';
import { tierOf } from './fight.js';
import { watchReplay } from './today.js';
import { $, el, fmt, toast } from './widgets.js';

const CHECK_MS = 60_000;
const GEAR = { weapon: 'sword', spell: 'blast', cloak: 'moth' };
const MODES = { duel: 'duel', team: 'pair fight', ffa: 'free-for-all', squad: '3v3 squad fight', squad4: '4v4 squad fight', squad5: '5v5 squad fight', challenge: 'hall challenge', defense: 'hall defense' };
const DOING = { fight: 'In a fight', delve: 'In a delve', quest: 'On a quest', online: 'Online' };

const times = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
const button = (text, onclick, cls = 'btn btn-quiet') => el('button', { type: 'button', class: cls, text, onclick });
const face = (look, size = 38) => (look ? portrait(look, GEAR, size, size, { scale: size / 72, feet: -4, weapon: false }) : el('span', { class: 'friend-blank' }));
const heading = (title, note = '') => el('div', { class: 'panel-head' }, el('h3', { text: title }), el('span', { text: note }));

export function ago(at, now = Date.now()) {
  const m = Math.floor((now - at) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  return `${times(Math.floor(m / 1440), 'day')} ago`;
}

const whereabouts = (f) => (f.doing ? DOING[f.doing] : f.seen ? `Seen ${ago(f.seen)}` : 'Not on right now');

export class Friends {
  constructor(app) {
    this.app = app;
    this.data = null;
    this.open = null; // the friend whose page is showing
    this.shown = '';
    this.dialog = $('#friends-dialog');
    this.body = $('#friends-body');
    const chip = $('#friends-open');
    chip.hidden = false;
    chip.addEventListener('click', () => this.show());
    $('#friends-form').addEventListener('submit', (event) => { event.preventDefault(); void this.add(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.load(); });
    setInterval(() => { if (!document.hidden) void this.load(); }, CHECK_MS);
    void this.load();
  }

  // ---------------------------------------------------------------- the server

  async call(path = '', change = null) {
    const headers = { 'X-Skirry-Account': this.app.accountId };
    if (change) headers['Content-Type'] = 'application/json';
    const response = await fetch(`/api/friends${path}`, { method: change ? 'POST' : 'GET', headers, body: change ? JSON.stringify(change) : undefined, signal: AbortSignal.timeout(8000) });
    if (response.status === 401 || response.status === 412) return { ok: false, text: 'Reload the page to check your sign-in.' };
    const body = await response.json().catch(() => ({}));
    return { ok: response.ok, gone: response.status === 404, ...body };
  }

  async load() {
    // An answer that a change has overtaken would put the old list back.
    const turn = this.turn = (this.turn || 0) + 1;
    try {
      const data = await this.call();
      if (turn !== this.turn) return;
      if (data.ok) this.take(data);
      else if (!this.data) this.say(data.text || 'Skirry could not load your friends. Try again soon.', true);
    } catch {
      if (turn === this.turn && !this.data) this.say('Skirry could not load your friends. Try again soon.', true);
    }
  }

  async change(change) {
    this.turn = (this.turn || 0) + 1;
    try {
      const data = await this.call('', change);
      if (data.friends) this.take(data, true);
      this.say(data.text || (data.ok ? '' : 'That did not work. Please try again.'), !data.ok);
      return data.ok;
    } catch {
      this.say('Skirry could not reach the server. Please try again.', true);
      return false;
    }
  }

  // Keeps a fresh list, and says what is new in it unless the player just caused it.
  take(data, mine = false) {
    const before = this.data;
    this.data = data;
    if (before && !mine && !this.dialog.open) {
      const fresh = data.requests.find((r) => !before.requests.some((o) => o.id === r.id));
      const accepted = data.friends.find((f) => before.asked.some((o) => o.id === f.id));
      if (fresh) toast(`${fresh.name} wants to be friends. Open Friends at the top to answer.`, 6000);
      else if (accepted) toast(`${accepted.name} is now your friend.`, 5000);
    }
    const chip = $('#friends-open'), n = data.requests.length;
    $('#friends-badge').textContent = n || '';
    $('#friends-badge').hidden = !n;
    chip.title = n ? `Friends, ${times(n, 'request')} waiting` : 'Friends';
    chip.setAttribute('aria-label', chip.title);
    if (this.dialog.open && !this.open) this.render();
  }

  // ---------------------------------------------------------------- the window

  show() {
    this.open = null;
    this.say('');
    $('#friends-me').textContent = this.app.username;
    this.render(true);
    this.dialog.showModal();
    void this.load();
  }

  say(text, bad = false) {
    const line = $('#friends-status');
    line.textContent = text;
    line.hidden = !text;
    line.classList.toggle('err', bad);
  }

  async add() {
    const input = $('#friends-name'), save = $('#friends-add');
    if (save.disabled) return;
    save.disabled = true;
    if (await this.change({ act: 'add', name: input.value })) input.value = '';
    save.disabled = false;
  }

  render(force = false) {
    const d = this.data, shown = JSON.stringify(d);
    $('#friends-form').hidden = false;
    $('#friends-title').textContent = 'Friends';
    // A check that found nothing new must not move the player's focus.
    if (!force && shown === this.shown) return;
    this.shown = shown;
    if (!d) { this.body.replaceChildren(el('p', { class: 'fine', text: 'Loading…' })); return; }
    const answer = (act, r) => () => void this.change({ act, id: r.id });
    this.body.replaceChildren(...[
      d.requests.length ? el('section', {}, heading('Requests'), el('ul', { class: 'friend-list' }, ...d.requests.map((r) => el('li', { class: 'friend-row' },
        face(r.look), el('span', { class: 'friend-who' }, el('b', { text: r.name }), el('small', { text: 'Wants to be friends' })),
        el('span', { class: 'friend-acts' }, button('Accept', answer('accept', r), 'btn btn-primary'), button('Decline', answer('decline', r))))))) : null,
      el('section', {}, heading('Your friends', d.friends.length ? `${d.friends.filter((f) => f.doing).length} of ${d.friends.length} online` : ''),
        d.friends.length ? el('ul', { class: 'friend-list' }, ...d.friends.map((f) => el('li', {}, el('button', { type: 'button', class: 'friend-row', 'aria-label': `See ${f.name}'s progress`, onclick: () => void this.visit(f) },
          face(f.look), el('span', { class: 'friend-who' }, el('b', { text: f.name }), el('small', { class: f.doing ? 'on' : '', text: whereabouts(f) })),
          el('span', { class: 'friend-rank' }, el('b', { text: f.fights ? String(f.rating) : '–' }), el('small', { text: [f.fights ? tierOf(f.rating).name : 'Unranked', f.level ? `level ${f.level}` : ''].filter(Boolean).join(', ') }))))))
          : el('p', { class: 'fine', text: 'Nobody yet. Add a friend by their username. Once they accept, you can see each other\'s progress and watch each other\'s fights.' })),
      d.asked.length ? el('section', {}, heading('Waiting for an answer'), el('ul', { class: 'friend-list' }, ...d.asked.map((r) => el('li', { class: 'friend-row' },
        face(r.look), el('span', { class: 'friend-who' }, el('b', { text: r.name })), el('span', { class: 'friend-acts' }, button('Cancel', answer('cancel', r))))))) : null,
      d.friends.length ? el('section', {}, heading('Latest fights', 'Kept for 7 days'),
        d.feed.length ? el('ol', { class: 'recent news' }, ...d.feed.map((h) => this.fight(h, h.by))) : el('p', { class: 'fine', text: 'Your friends have no rated fights from this week.' })) : null,
    ].filter(Boolean));
  }

  // One fight that can be watched, told from the friend's side.
  fight(h, name) {
    const result = h.score === 1 ? 'w' : h.score === 0 ? 'l' : 'd';
    const foes = h.vs.join(' and ');
    const text = h.mode === 'defense'
      ? `${name}'s bot ${h.bot} ${{ w: 'held off', l: 'fell to', d: 'drew with' }[result]} ${foes}`
      : `${name} ${{ w: 'beat', l: 'lost to', d: 'drew with' }[result]} ${foes}`;
    return el('li', { class: result }, el('b', { text: result.toUpperCase() }),
      el('span', { text }), el('small', { text: `${h.delta >= 0 ? '+' : '−'}${Math.abs(h.delta)}` }),
      el('div', { class: 'news-actions' }, el('button', { type: 'button', class: 'link', text: 'Watch', 'aria-label': `Watch: ${text}`, onclick: () => watchReplay(h.replay) }), el('span', { class: 'fine', text: `${MODES[h.mode] || 'fight'}, ${ago(h.at)}` })));
  }

  // ---------------------------------------------------------------- one friend

  async visit(friend) {
    this.open = friend.id;
    this.say('');
    $('#friends-form').hidden = true;
    $('#friends-title').textContent = friend.name;
    const back = button('All friends', () => this.back(), 'link friend-back');
    this.body.replaceChildren(back, el('p', { class: 'fine', text: 'Loading…' }));
    back.focus();
    let f;
    try { f = await this.call(`/${friend.id}`); } catch { f = { ok: false }; }
    if (this.open !== friend.id) return;
    if (!f.ok) {
      this.back();
      this.say(f.text || 'Skirry could not load that friend. Please try again.', true);
      if (f.gone) void this.load();
      return;
    }
    back.nextSibling.replaceWith(...this.page(f));
    this.dialog.scrollTop = 0;
  }

  back() {
    this.open = null;
    this.render(true);
    $('#friends-name').focus();
  }

  page(f) {
    const p = f.progress;
    const stat = (name, value) => (value ? [el('dt', { text: name }), el('dd', { text: value })] : []);
    const beaten = p ? DUNGEONS.filter((D) => p.delve.beaten.includes(D.id)) : [];
    const reached = p && DUNGEONS[p.delve.open];
    const remove = button('Remove friend', () => {
      if (!remove.classList.contains('btn-danger')) {
        remove.classList.replace('btn-quiet', 'btn-danger');
        remove.textContent = `Really remove ${f.name}?`;
        return;
      }
      void this.change({ act: 'remove', id: f.id }).then((ok) => { if (ok && this.open === f.id) this.back(); });
    });
    return [
      el('div', { class: 'friend-top' }, face(f.look, 84),
        el('div', {}, el('p', { class: `friend-state${f.doing ? ' on' : ''}`, text: whereabouts(f) }),
          el('p', { class: 'friend-rating' }, el('b', { text: f.fights ? String(f.rating) : 'Unranked' }), f.fights ? ` ${tierOf(f.rating).name}, ranked ${f.rank}` : ''))),
      el('dl', { class: 'lobby-stats' },
        ...stat('Level', p && String(p.level)),
        ...stat('Record', f.fights ? `${f.wins} won, ${f.losses} lost, ${f.draws} drawn` : 'No rated fights yet'),
        ...stat('Best rating', f.fights ? String(f.best) : ''),
        ...stat('Knockouts', f.fights ? fmt(f.kos) : ''),
        ...stat('Streak', f.streak > 1 ? `${f.streak} won in a row` : ''),
        ...stat('You two', f.met ? `You won ${f.met.wins}, ${f.name} won ${f.met.losses}${f.met.draws ? `, ${f.met.draws} drawn` : ''}` : ''),
        ...stat('Flame', f.flame ? `${times(f.flame, 'day')} burning, best ${f.flameBest}` : 'Out'),
        ...stat('Vessels', p && `${times(p.vessels, 'vessel')}, ${times(p.rounds, 'training round')}`),
        ...stat('Delve', p && `${beaten.length} of ${DUNGEONS.length} dungeons beaten, reached ${reached.name}`),
        ...stat('Quest', `${f.quest.camps} of ${f.quest.allCamps} camps, ${f.quest.stones} of ${f.quest.allStones} tidestones`)),
      f.daily ? el('p', { class: 'friend-daily' }, `Today's challenge: ${f.daily.won ? 'won' : 'lost'} with ${fmt(f.daily.best)} points. `, f.daily.replay ? button('Watch', () => watchReplay(f.daily.replay), 'link') : '') : '',
      f.bots.length ? el('section', {}, heading('Bots', 'Their own ratings'), el('ul', { class: 'friend-list' }, ...f.bots.map((b) => el('li', { class: 'friend-row' },
        portrait(b.look, b.loadout, 38, 38, { scale: 0.53, feet: -4, weapon: false }), el('span', { class: 'friend-who' }, el('b', { text: b.name }), b.title ? el('small', { class: 'title', text: b.title }) : null),
        el('span', { class: 'friend-rank' }, el('b', { text: String(b.rating) }), el('small', { text: `${b.wins}–${b.losses}` })))))) : '',
      el('section', {}, heading('Recent fights', 'Kept for 7 days'),
        f.recent.length ? el('ol', { class: 'recent news' }, ...f.recent.map((h) => this.fight(h, f.name))) : el('p', { class: 'fine', text: 'No rated fights from this week.' })),
      el('p', {}, remove),
    ].filter(Boolean);
  }
}
