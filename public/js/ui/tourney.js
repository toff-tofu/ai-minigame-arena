// The weekend tournament: entering a bot from the Today tab, and the bracket with its replays.

import { XP_MULT } from '../sim/constants.js';
import { roundName, winsOf } from '../sim/tourney.js';
import { portrait } from '../render/art.js';
import { play } from '../audio.js';
import { $, el, fmt } from './widgets.js';

const GEAR = { weapon: 'sword', spell: 'blast', cloak: 'moth' };
const face = (s, size = 30) => portrait(s.look, s.loadout || GEAR, size, size, { scale: size * 0.014, feet: -4, weapon: false });
const button = (text, onclick, cls = 'btn btn-quiet') => el('button', { type: 'button', class: cls, text, onclick });
const clock = (at) => new Date(at).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' });
const xp = (n) => fmt(Math.round(n * XP_MULT));

// How a finished run reads in a player's news.
export function runText({ bot, wins, fell }) {
  if (fell === 0) return `${bot} won the weekend tournament`;
  if (fell === 1) return `${bot} was runner-up in the weekend tournament`;
  return `${bot} fell in the tournament's ${roundName(fell).toLowerCase()} after ${wins} ${wins === 1 ? 'win' : 'wins'}`;
}

export class Tourney {
  constructor(app, fight, watch) {
    this.app = app;
    this.fight = fight;
    this.watch = watch;
    this.data = null;
    this.pick = null; // the vessel chosen to enter, until another one is
  }

  onNet(m) {
    if (m.t !== 'tourney') return false;
    this.data = m;
    if ($('#tourney-dialog').open) this.renderBracket();
    return true;
  }

  // Bots with a rating of their own first, best first.
  get chosen() {
    const { slots } = this.app.state;
    const rating = (s) => this.fight.botRecord(s)?.rating ?? 0;
    return slots.find((s) => s.vessel.id === this.pick) || slots.find((s) => s.vessel.id === this.data.next.mine?.botId)
      || [...slots].sort((a, b) => rating(b) - rating(a) || (b.mind.rounds || 0) - (a.mind.rounds || 0))[0];
  }

  enter(slot) {
    const f = this.fight;
    f.withServer(() => { f.hello(); f.send({ t: 'tourneyEnter', vessel: { ...f.combatRoster.prepare(slot), name: slot.vessel.name } }); play('pick'); });
  }

  // The part of the Today tab about the tournament.
  section(until) {
    const d = this.data;
    if (!d) return '';
    const { next, bracket: b } = d, slot = this.chosen, { mine } = next;
    const pick = el('select', { 'aria-label': 'Bot to enter' }, ...this.app.state.slots.map((s) => el('option', { value: s.vessel.id, selected: s === slot, text: `${s.vessel.name} · ${this.fight.botNote(s)}` })));
    const same = mine?.botId === slot.vessel.id, newer = same && (slot.mind.rounds || 0) > mine.rounds;
    const act = button(!mine ? `Enter ${slot.vessel.name}` : same ? 'Update entry' : `Enter ${slot.vessel.name} instead`, () => this.enter(slot), `btn ${mine ? 'btn-quiet' : 'btn-primary'}`);
    pick.addEventListener('change', () => { this.pick = pick.value; this.fight.today.render(); });
    const live = b && !b.done, waits = live && b.roundAt > Date.now(), champion = b?.done ? b.seats[b.rounds.at(-1)[0].win] : null;
    return el('section', { class: 'tourney' },
      el('div', { class: 'panel-head' }, el('h3', { text: 'Weekend tournament' }), el('span', { text: `Starts in ${until(next.start)}` })),
      b ? el('div', { class: `tourney-last${live ? ' live' : ''}` },
        champion ? face(champion, 44) : el('span', { class: 'tourney-dot', 'aria-hidden': 'true' }),
        el('p', {}, el('b', { text: live ? waits ? `${roundName(b.rounds.at(-1).length)} at ${clock(b.roundAt)}` : `${roundName(b.rounds.at(-1).length)} under way` : `${champion.name} won the last one` }),
          el('small', { text: live ? 'A round is fought each hour.' : champion.owner ? `Trained by ${champion.owner}` : 'A house rival. Take the title back.' })),
        button('Bracket', () => this.open())) : null,
      el('p', { class: 'fine', text: mine
        ? `${mine.name} is entered${newer ? ', but has trained since. Update the entry to send its newest mind' : `. It fights on its own from ${clock(next.start)}, so you do not need to be here`}. ${next.entered} of ${next.max} seats taken.`
        : `Send a copy of your best bot. It fights on its own from ${clock(next.start)}, one round an hour, best of three. ${next.entered} of ${next.max} seats taken.` }),
      el('div', { class: 'tourney-enter' }, pick, act, mine ? button('Withdraw', () => this.fight.send({ t: 'tourneyLeave' }), 'link') : null),
      el('p', { class: 'fine', text: `+${xp(d.xp.entry)} XP for taking part, +${xp(d.xp.match)} for each match won, +${xp(d.xp.champion)} and a title for the champion.` }));
  }

  // ---------------------------------------------------------------- the bracket

  open() {
    this.renderBracket();
    $('#tourney-dialog').showModal();
  }

  match(b, m) {
    const row = (seat) => {
      if (seat === null) return el('div', { class: 'bout-side empty' }, el('span'), el('span', { class: 'nm', text: 'No foe' }), el('b'));
      const s = b.seats[seat];
      return el('div', { class: `bout-side${s.me ? ' me' : ''}${m.win === undefined ? '' : m.win === seat ? ' won' : ' lost'}` },
        face(s), el('span', { class: 'nm', text: s.name }, el('small', { text: s.house ? 'House rival' : s.owner })),
        el('b', { text: m.bouts.length ? String(winsOf(m, seat)) : '' }));
    };
    const fought = m.bouts.length, over = m.win !== undefined;
    const names = [m.a, m.b].map((n) => (n === null ? 'nobody' : b.seats[n].name)).join(' against ');
    const replays = m.bouts.map((x, i) => (x.replay ? el('button', { type: 'button', class: 'link', text: String(i + 1), 'aria-label': `Watch bout ${i + 1}, ${names}`, title: x.win === null || x.win === undefined ? 'A draw' : `${b.seats[x.win].name} won`, onclick: () => this.watch(x.replay) }) : null)).filter(Boolean);
    const note = replays.length ? [el('span', { text: 'Watch' }), ...replays] : el('span', { text: over ? (fought ? 'Replays last 7 days' : 'Straight through') : 'Waiting' });
    return el('li', { class: 'bout' }, row(m.a), row(m.b), el('div', { class: 'bout-watch' }, note));
  }

  renderBracket() {
    const { bracket: b, champions } = this.data, host = $('#tourney-bracket');
    if (!b) return;
    const last = b.rounds.at(-1), champion = b.done ? b.seats[last[0].win] : null;
    const waits = b.roundAt > Date.now();
    $('#tourney-line').textContent = champion
      ? `${champion.name}${champion.owner ? `, trained by ${champion.owner},` : ''} is the champion of ${new Date(b.start).toLocaleDateString([], { month: 'long', day: 'numeric' })}.`
      : waits ? `${roundName(last.length)} at ${clock(b.roundAt)}.` : `${roundName(last.length)} being fought now.`;
    const scroll = host.scrollLeft;
    const rounds = Array.from({ length: b.total }, (_, r) => {
      const matches = b.rounds[0].length / 2 ** r, round = b.rounds[r];
      return el('section', {}, el('h3', { text: roundName(matches) }),
        el('ol', {}, ...(round ? round.map((m) => this.match(b, m)) : Array.from({ length: matches }, () => el('li', { class: 'bout later' }, el('span', { text: b.start + r * b.roundMs > Date.now() ? clock(b.start + r * b.roundMs) : 'Next' }))))));
    });
    host.replaceChildren(...rounds);
    host.scrollLeft = scroll;
    $('#tourney-champions').textContent = champions.length > 1 ? `Past champions: ${champions.slice(1).map((c) => (c.owner ? `${c.name} (${c.owner})` : c.name)).join(', ')}` : '';
  }
}
