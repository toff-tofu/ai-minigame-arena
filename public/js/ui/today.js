// The Today tab, the "While you were away" report, awards, replays and links.

import { XP_MULT, ARENAS } from '../sim/constants.js';
import { portrait } from '../render/art.js';
import { play } from '../audio.js';
import { addSparring } from '../store.js';
import { runText, Tourney } from './tourney.js';
import { $, el, fmt, toast } from './widgets.js';

const GEAR = { weapon: 'sword', spell: 'blast', cloak: 'moth' };
const face = (look, loadout = GEAR) => portrait(look, loadout, 30, 30, { scale: 0.42, feet: -4, weapon: false });
const times = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const signed = (n) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;
const button = (text, onclick, cls = 'btn btn-quiet') => el('button', { type: 'button', class: cls, text, onclick });
const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 6 6.5 6 12a6 6 0 0 1-12 0c0-3 1.6-4.4 2.6-6.4.9 1 1.3 2 1.4 3C11.600 8.600 12.400 5.500 12 2z" fill="currentColor"/></svg>';

export function until(at) {
  const m = Math.max(0, Math.ceil((at - Date.now()) / 60_000));
  if (m >= 2880) return `${Math.floor(m / 1440)} days`;
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

export const replayLink = (id) => `${location.origin}/play.html?watch=${id}`;

export function watchReplay(id) {
  const dialog = $('#replay-dialog');
  const frame = el('iframe', { src: `play.html?watch=${encodeURIComponent(id)}&embed=1`, title: 'Replay', allow: 'clipboard-write' });
  $('#replay-frame').replaceChildren(frame);
  dialog.showModal();
}

// Copying needs a fresh click in some browsers, so links are shown with a button.
export function shareText({ title, note, text }) {
  $('#share-title').textContent = title;
  $('#share-note').textContent = note;
  $('#share-text').value = text;
  $('#share-copy').textContent = 'Copy';
  $('#share-dialog').showModal();
  $('#share-text').select();
}

export class Today {
  constructor(app, fight) {
    this.app = app;
    this.fight = fight;
    this.data = null;
    this.away = null;
    this.awards = [];
    this.rooms = []; // solo delve rooms the server has not heard about yet
    this.tourney = new Tourney(app, fight, watchReplay);
    const chip = $('#today-chip');
    chip.addEventListener('click', () => { location.hash = '#fight'; $('#lobby-tab-today').click(); });
    $('#replay-dialog').addEventListener('close', () => $('#replay-frame').replaceChildren());
    $('#replay-share').addEventListener('click', () => {
      const id = new URL($('#replay-frame iframe').src).searchParams.get('watch');
      shareText({ title: 'Share this replay', note: 'Anyone can watch it for 7 days, without an account.', text: replayLink(id) });
    });
    $('#share-copy').addEventListener('click', async () => {
      const field = $('#share-text');
      try { await navigator.clipboard.writeText(field.value); }
      catch { field.select(); document.execCommand('copy'); }
      $('#share-copy').textContent = 'Copied';
    });
    $('#away-dialog').addEventListener('close', () => { fight.send({ t: 'awaySeen' }); });
    // The report waits for a quiet moment, and the countdowns keep time.
    setInterval(() => { this.showAway(); if (app.active === 'fight' && !fight.match) this.renderClock(); }, 1500);
  }

  // Returns true when the message was for this module.
  onNet(m) {
    if (this.tourney.onNet(m)) { this.render(); return true; }
    switch (m.t) {
      case 'today': {
        this.data = m;
        this.sendRooms();
        const owned = this.app.state.progress.dyes || [];
        const dyes = [...new Set([...owned, ...m.dyes])];
        if (dyes.length !== owned.length) {
          this.app.state.progress.dyes = dyes;
          this.app.save();
          this.app.rebuildDraft();
        }
        this.render();
        return true;
      }
      case 'away': this.away = m.items; this.showAway(); return true;
      case 'award': this.take(m); return true;
      case 'link':
        shareText({ title: `Challenge friends to beat ${m.name}`, note: `Anyone with this link can fight a copy of ${m.name}, without an account. Make the link again after more training to update the copy.`, text: `${location.origin}/play.html?duel=${m.code}` });
        return true;
      case 'spar': {
        const rival = addSparring(this.app.state, m.vessel);
        if (!rival) { toast('That bot could not be kept.'); return true; }
        const { partners } = this.app.character.training;
        partners.push(`rival:${rival.id}`);
        this.app.save();
        toast(`${m.vessel.name} joined ${this.app.character.vessel.name}'s sparring partners in Train.`);
        return true;
      }
    }
    return false;
  }

  // Solo delves run in this page, so the server only learns of their rooms from here.
  soloRoom(id) {
    this.rooms.push(id);
    this.sendRooms();
  }

  sendRooms() {
    if (!this.data || this.fight.ws?.readyState !== 1) return;
    for (const room of this.rooms.splice(0)) this.fight.send({ t: 'soloRoom', room });
  }

  // The receipt keeps an award from counting twice if the page closes before the server hears back.
  take({ id, xp, text }) {
    const got = this.app.settleBattle(`award:${id}`, () => ({ xp: this.app.gainXp(xp) }));
    this.fight.send({ t: 'awardGot', id });
    if (this.awards.includes(id)) return;
    this.awards.push(id);
    const line = el('li', {}, el('span', { text }), got.xp ? el('b', { text: `+${fmt(got.xp)} XP` }) : null);
    $('#award-feed').append(line);
    setTimeout(() => line.remove(), 6500);
  }

  // ---------------------------------------------------------------- while you were away

  describe(i) {
    const foe = i.byBot ? (i.by ? `${i.byBot} (${i.by})` : i.byBot) : i.by;
    if (i.kind === 'link') return `${times(i.n, 'visit')} to your challenge link for ${i.bot}`;
    if (i.kind === 'season') return `You finished ${i.season} in place ${i.place} of ${i.of}${i.dye ? ' and earned its cloak dye' : ''}${i.crown ? ', and your bots can wear a champion\'s title' : ''}`;
    if (i.kind === 'tourney') return runText(i);
    if (i.ally) return `${i.bot} fought beside ${foe}`;
    if (i.kind === 'away') return `${i.bot} ${i.score === 1 ? 'beat' : i.score === 0 ? 'lost to' : 'drew with'} ${foe} in a practice bout`;
    return `${i.bot} ${i.score === 1 ? 'held off' : i.score === 0 ? 'fell to' : 'drew with'} ${foe}`;
  }

  row(i, close = () => {}) {
    const fought = i.score !== undefined;
    return el('li', { class: !fought ? 'd' : i.score === 1 ? 'w' : i.score === 0 ? 'l' : 'd' },
      el('b', { text: !fought ? '•' : i.score === 1 ? 'W' : i.score === 0 ? 'L' : 'D' }),
      el('span', { text: this.describe(i) }),
      el('small', { text: i.delta ? signed(i.delta) : '' }),
      el('div', { class: 'news-actions' },
        i.replay ? button('Watch', () => watchReplay(i.replay), 'link') : null,
        i.revenge ? button('Take revenge', () => { close(); this.fight.challenge(i.id); }, 'link') : null,
        i.spar ? button('Train against it', () => this.fight.withServer(() => this.fight.send({ t: 'spar', item: i.id })), 'link') : null));
  }

  showAway() {
    if (!this.away || document.querySelector('dialog[open]')) return;
    if (['fight', 'delve', 'quest'].some((name) => !this.app.screenIdle(name))) return;
    const items = this.away, dialog = $('#away-dialog');
    this.away = null;
    const fights = items.filter((i) => i.score !== undefined);
    const bots = [...new Set(fights.map((i) => i.bot))];
    $('#away-summary').textContent = bots.map((name) => {
      const mine = fights.filter((i) => i.bot === name), won = mine.filter((i) => i.score === 1).length;
      return `${name} fought ${mine.length === 1 ? 'once' : times(mine.length, 'time')} and won ${won === mine.length && won > 1 ? 'every one' : won}.`;
    }).join(' ') || 'There is news from the ring.';
    const close = () => dialog.close();
    $('#away-list').replaceChildren(...items.map((i) => this.row(i, close)));
    dialog.showModal();
    play('begin');
  }

  // ---------------------------------------------------------------- the Today tab

  renderClock() {
    const d = this.data;
    if (!d) return;
    if (Date.now() > d.ends) { this.data = null; this.fight.send({ t: 'today' }); return; }
    const node = $('#today-ends');
    if (node) node.textContent = `New in ${until(d.ends)}`;
  }

  render() {
    const d = this.data, host = $('#today'), chip = $('#today-chip');
    chip.hidden = !d;
    if (!d) return;
    const { flame, daily, season } = d;
    const left = d.quests.filter((q) => !q.done).length;
    chip.classList.toggle('lit', flame.fed);
    chip.innerHTML = `${FLAME}<b>${flame.n}</b>`;
    chip.title = `${flame.n ? `Your flame has burned for ${times(flame.n, 'day')}.` : 'Your flame is out.'} ${flame.fed ? '' : 'Finish a fight or a Delve room today to feed it. '}${left ? `${times(left, 'quest')} left today.` : 'All quests done today.'}`;
    chip.setAttribute('aria-label', `Today. ${chip.title}`);
    $('#tab-today').textContent = left ? `${left} left` : 'Done';

    const tries = daily.max - daily.tries;
    const go = button(tries ? `Take the challenge (${tries} left)` : 'No tries left today', () => this.startDaily(), 'btn btn-primary');
    go.disabled = !tries || (!!this.fight.match && !this.fight.match.result);
    const share = daily.best === null ? null : button('Share', () => this.shareDaily());
    const arena = ARENAS.find((a) => a.id === daily.arena)?.name;
    const board = daily.top.length ? el('ol', { class: 'ladder-list daily-list' }, ...daily.top.map((r) => el('li', { class: r.me ? 'me' : '' },
      el('span', { class: 'rk', text: String(r.rank) }), r.look ? face(r.look) : el('span'), el('span', { class: 'nm', text: r.name }),
      r.replay ? button('Watch', () => watchReplay(r.replay), 'link') : el('span'), el('b', { text: String(r.best) }))))
      : el('p', { class: 'fine', text: 'Nobody has a score yet today. Be the first.' });

    host.replaceChildren(
      el('section', { class: 'today-flame' }, el('span', { class: `flame${flame.fed ? ' lit' : ''}`, html: FLAME }),
        el('div', {}, el('h3', { text: flame.n ? `${times(flame.n, 'day')} burning` : 'Light your flame' }),
          el('p', { class: 'fine', text: flame.fed ? `Fed for today. Best: ${times(flame.best, 'day')}.` : 'Finish a fight or clear a Delve room today to feed it. Missing one day costs nothing.' }))),
      el('section', {},
        el('div', { class: 'panel-head' }, el('h3', { text: `Daily challenge ${daily.number > 0 ? daily.number : ''}` }), el('span', { id: 'today-ends' })),
        el('div', { class: 'daily-card' },
          el('div', { class: 'daily-foes' }, ...daily.foes.map((f) => portrait(f.look, f.loadout, 64, 64, { scale: 0.95, feet: -6 }))),
          el('div', {}, el('h4', { text: daily.twist.name }), el('p', { text: daily.twist.line }),
            el('p', { class: 'fine', text: `Against ${daily.foes.map((f) => f.name).join(' and ')} in the ${arena}. The same fight for everyone.` }),
            daily.best === null ? null : el('p', { html: `Your best: <b>${daily.best}</b>, ranked ${daily.rank} of ${daily.players}` }))),
        el('div', { class: 'row' }, go, share), board),
      this.tourney.section(until),
      el('section', {},
        el('div', { class: 'panel-head' }, el('h3', { text: 'Quests' }), el('span', { text: `All three: +${Math.round(d.allXp * XP_MULT)} XP` })),
        el('ul', { class: 'quest-list' }, ...d.quests.map((q) => el('li', { class: q.done ? 'done' : '' },
          el('span', { text: q.text }), el('small', { text: q.done ? 'Done' : `+${Math.round(q.xp * XP_MULT)} XP` }),
          el('span', { class: 'meter', role: 'img', 'aria-label': `${q.n} of ${q.goal}` }, el('i', { style: `width:${100 * q.n / q.goal}%` })), el('small', { text: `${q.n}/${q.goal}` }))))),
      el('section', {},
        el('div', { class: 'panel-head' }, el('h3', { text: season.number ? `Season ${season.number}: ${season.name}` : 'Preseason' }), el('span', { text: `${season.number ? 'Ends' : 'Season 1'} in ${until(season.ends)}` })),
        season.number
          ? el('p', { class: 'season-line' }, el('i', { class: 'dye', style: `background:${season.dye}` }),
            el('span', { text: season.fights >= season.need ? 'You have earned this season\'s cloak dye. It arrives when the season ends.' : `Finish ${season.need} rated fights to earn this cloak dye (${season.fights}/${season.need}). The top three also earn a champion's title.` }))
          : el('p', { class: 'fine', text: 'Each month is a season with its own cloak dye. When one ends, ratings move halfway back to 1000.' })),
      d.recent.length ? el('section', {}, el('div', { class: 'panel-head' }, el('h3', { text: 'Your bots\' news' })), el('ol', { class: 'recent news' }, ...d.recent.map((i) => this.row(i)))) : '',
    );
    this.renderClock();
    this.fight.renderRivalry(d.rivals);
  }

  startDaily() {
    const f = this.fight;
    if (this.app.combatBlock('fight', true) || (f.match && !f.match.result)) return;
    if (f.net.state === 'searching' || f.roomCode || f.net.ffa) f.cancel();
    f.withServer(() => { f.hello(); f.send({ t: 'daily' }); play('pick'); });
  }

  shareDaily() {
    const { daily } = this.data;
    shareText({ title: 'Share your result', note: 'Paste it anywhere.', text: `Skirry daily ${daily.number}: ${daily.twist.name}\n${daily.won ? 'Won' : 'Lost'} with ${daily.best} points, ranked ${daily.rank} of ${daily.players}\n${daily.tries}/${daily.max} tries\n${location.origin}` });
  }
}
