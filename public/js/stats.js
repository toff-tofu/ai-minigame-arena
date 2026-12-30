// The owner's page: how many people play, how far new players get, what they
// play and which dungeons they beat. The server sends this to the owner only.

import { DUNGEONS, DUNGEON_BY_ID } from './sim/bestiary.js';
import { el, fmt } from './ui/widgets.js';

const host = document.getElementById('stats');
const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const DAY_MS = 24 * 3600_000;
const MODES = { train: 'Train', quest: 'Quest', fight: 'Fight', delve: 'Delve' };
const KINDS = {
  'quest.run': 'Quest: runs', 'delve.solo': 'Delve: alone', 'delve.party': 'Delve: online party', 'delve.daily': 'Delve: daily delve', 'delve.boss': 'Delve: a friend as the boss',
  'fight.practice': 'Fight: practice', 'fight.self': 'Fight: against your own vessel', 'fight.duel': 'Fight: duel', 'fight.team': 'Fight: pairs', 'fight.ffa': 'Fight: free-for-all',
  'fight.squad': 'Fight: squad of 3', 'fight.squad4': 'Fight: squad of 4', 'fight.squad5': 'Fight: squad of 5', 'fight.friendly': 'Fight: friendly', 'fight.challenge': 'Fight: hall of bots', 'fight.daily': 'Fight: daily challenge',
};
const STEPS = [
  ['watch', 'Watched the first fight'], ['praise', 'Taught the first lesson'], ['win', 'Won the rematch'], ['game', 'Reached the game'],
  ['train', 'Trained a vessel'], ['play', 'Played Quest, Fight or Delve'], ['signin', 'Signed in'],
];

const percent = (n, of) => (of ? `${Math.round(n / of * 100)}%` : '–');
const plural = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;
const nice = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const sum = (list) => list.reduce((a, b) => a + b, 0);

let data = null, range = 30;

const tile = (label, value) => el('div', {}, el('dt', { text: label }), el('dd', { text: fmt(value) }));
const section = (title, note, ...nodes) => el('section', {}, el('h2', { text: title }), el('p', { class: 'fine', text: note }), ...nodes);
const nothing = (text) => el('p', { text });

function bars(rows) {
  const most = Math.max(1, ...rows.map((r) => r.of ?? r.n));
  return el('ul', { class: 'stats-bars' }, ...rows.map((r) => el('li', {},
    el('span', { text: r.name }), el('span', {}, el('i', { style: `width:${r.n / most * 100}%` })),
    el('b', {}, fmt(r.n), r.of === undefined ? null : el('small', { text: ` ${percent(r.n, r.of)}` })))));
}

// One column for each day. Pointing at a day, or moving to it with Tab, reads it out.
function columns(days, value, one, many) {
  const most = Math.max(1, ...days.map(value));
  const line = (day) => `${nice(day)}: ${plural(value(day), one, many)}`;
  const best = days.reduce((a, b) => (value(b) > value(a) ? b : a));
  const rest = value(best) ? `Most in a day: ${fmt(value(best))}, on ${nice(best)}` : 'None in this time';
  const read = el('p', { class: 'fine stats-read', text: rest });
  const say = (text) => () => { read.textContent = text; };
  const chart = el('div', { class: 'stats-days', role: 'list' }, ...days.map((day) => el('span', {
    role: 'listitem', tabindex: '0', 'aria-label': line(day), onpointerenter: say(line(day)), onfocus: say(line(day)), onblur: say(rest),
  }, el('i', { style: `height:${value(day) ? Math.max(2, value(day) / most * 100) : 0}%` }))));
  chart.addEventListener('pointerleave', say(rest));
  return el('div', {}, read, chart, el('div', { class: 'stats-axis', 'aria-hidden': 'true' }, el('span', { text: nice(days[0]) }), el('span', { text: 'Today' })));
}

function newPlayers(days, total) {
  const known = total('new.known'), came = Math.max(0, total('new.arrive') - known);
  const note = 'People who opened Skirry in a browser that had never played, by the day they arrived. A player on a second device counts again.';
  if (!came) return section('How far new players get', note, nothing('No new players in this time yet.'));
  const rows = [{ name: 'Opened the game', n: came, of: came }, ...STEPS.map(([key, name]) => ({ name, n: total(`new.${key}`), of: came }))];
  // Somebody who arrived today has not had another day to come back on.
  const earlier = days.filter((day) => day < data.today);
  const could = Math.max(0, total('new.arrive', earlier) - total('new.known', earlier));
  const gone = Math.max(0, came - total('new.game'));
  return section('How far new players get', note, bars(rows),
    el('p', { class: 'fine', style: 'margin-top:16px', text: [
      `${plural(gone, 'new player')} left before reaching the game, and ${fmt(total('new.skip'))} skipped the intro.`,
      could ? `${fmt(total('new.back', earlier))} of the ${fmt(could)} who arrived before today came back on another day (${percent(total('new.back', earlier), could)}).` : '',
    ].join(' ') }));
}

function modes(total) {
  const all = Object.keys(MODES).map((id) => ({ name: MODES[id], n: total(`mode.${id}`) })).sort((a, b) => b.n - a.n);
  const names = new Set(Object.values(data.days).flatMap((d) => Object.keys(d)).filter((key) => key.startsWith('play.')).map((key) => key.slice(5)));
  const kinds = [...names].map((id) => ({ name: KINDS[id] ?? id.replace('.', ': '), n: total(`play.${id}`) })).filter((r) => r.n).sort((a, b) => b.n - a.n);
  const any = all.some((r) => r.n);
  return el('div', { class: 'stats-pair' },
    section('Which modes they play', 'Each player counts once a day for every mode they play.', any ? bars(all) : nothing('Nothing played in this time yet.')),
    section('What they start', 'Every fight, delve and Quest run started, once for each player in it.', kinds.length ? bars(kinds) : nothing('Nothing started in this time yet.')));
}

function dungeons(total) {
  const ids = new Set(DUNGEONS.map((D) => D.id));
  for (const day of Object.values(data.days)) for (const key of Object.keys(day)) if (key.startsWith('dungeon.')) ids.add(key.split('.')[1]);
  const rows = [...ids].map((id) => {
    const n = (what) => total(`dungeon.${id}.${what}`);
    const start = n('start'), win = n('win'), lose = n('lose');
    return [DUNGEON_BY_ID[id]?.name ?? id, fmt(n('tried')), fmt(n('beat')), fmt(start), percent(win, win + lose), lose ? (n('rooms') / lose).toFixed(1) : '–', fmt(Math.max(0, start - win - lose))];
  });
  const head = ['Dungeon', 'New players in', 'First wins', 'Runs', 'Runs won', 'Rooms cleared in a loss', 'Runs not finished'];
  return section('Which dungeons they reach', 'The first two columns count each player once, the first time they enter or beat a dungeon. Runs won leaves out unfinished runs. The daily delve and playing as the boss are not included.',
    el('div', { class: 'stats-table' }, el('table', {},
      el('thead', {}, el('tr', {}, ...head.map((text) => el('th', { scope: 'col', text })))),
      el('tbody', {}, ...rows.map(([name, ...cells]) => el('tr', {}, el('th', { scope: 'row', text: name }), ...cells.map((text) => el('td', { text }))))))));
}

function paint() {
  const end = Date.parse(`${data.today}T00:00:00Z`);
  const days = Array.from({ length: range }, (_, i) => new Date(end - (range - 1 - i) * DAY_MS).toISOString().slice(0, 10));
  const total = (key, among = days) => sum(among.map((day) => data.days[day]?.[key] || 0));
  const first = Object.keys(data.days).sort()[0];
  const { accounts, live } = data;
  host.replaceChildren(
    el('div', { class: 'stats-head' }, el('h1', { text: 'Player counts' }),
      el('div', { class: 'stats-range', role: 'group', 'aria-label': 'Time shown' }, ...RANGES.map(([n, text]) =>
        el('button', { type: 'button', 'aria-pressed': String(n === range), text, onclick: () => { range = n; paint(); } })))),
    el('p', { class: 'fine', text: `${first ? `Counting began on ${nice(first)}.` : 'Nothing has been counted yet.'} Your own play is left out while you are signed in. Days change at midnight UTC.` }),
    el('dl', { class: 'stats-tiles' },
      tile('Playing now', live.players), tile('Accounts', accounts.total), tile('Accounts seen today', accounts.day),
      tile('Seen in 7 days', accounts.week), tile('Seen in 30 days', accounts.month)),
    el('div', { class: 'stats-pair' },
      section('Players a day', 'Everyone who opened the game, guests included.', columns(days, (day) => data.days[day]?.visit || 0, 'player')),
      section('New accounts a day', 'Counted from the day each account first played online.', columns(days, (day) => accounts.joined[day] || 0, 'new account'))),
    newPlayers(days, total), modes(total), dungeons(total));
}

try {
  const response = await fetch('/api/counts');
  if (response.status === 404) {
    host.replaceChildren(el('h1', { text: 'Nothing to see here' }),
      el('p', { style: 'margin:12px 0 20px', text: 'This page is for the game’s owner. If that is you, sign in with your owner account.' }),
      el('a', { class: 'btn btn-primary', href: '/auth/google', text: 'Sign in with Google' }));
  } else if (!response.ok) throw new Error(`Status ${response.status}`);
  else { data = await response.json(); paint(); }
} catch (err) {
  console.error(err);
  host.replaceChildren(el('h1', { text: 'Could not load the counts' }), el('p', { text: 'Reload the page to try again.' }));
}
