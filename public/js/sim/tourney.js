// The weekend tournament's rules: when it starts, how the bracket is drawn and
// what it pays. Pure functions with no DOM, shared by the page and the server.

const DAY_MS = 24 * 3600 * 1000;
export const TOURNEY_MAX = 32; // players' bots in one bracket
export const TOURNEY_MIN_SIZE = 8; // house rivals fill the seats up to here, or to the next full bracket
export const ROUND_MS = 3600 * 1000; // one round an hour
export const WINS_NEEDED = 2; // best of three
export const MAX_BOUTS = 5; // draws are fought again, up to this many bouts
const START = 'T20:00:00Z'; // Saturday noon on the US west coast in winter, 1 PM in summer

// A tournament goes by the date of its Saturday.
export const tourneyStart = (id) => Date.parse(id + START);
export const roundStart = (id, round) => tourneyStart(id) + round * ROUND_MS;

// The next tournament to start. Its entries open as soon as the last one starts.
export function nextTourney(at = Date.now()) {
  const d = new Date(at);
  const saturday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (6 - d.getUTCDay()));
  const id = (ms) => new Date(ms).toISOString().slice(0, 10);
  return tourneyStart(id(saturday)) > at ? id(saturday) : id(saturday + 7 * DAY_MS);
}

export const bracketSize = (players) => {
  let size = TOURNEY_MIN_SIZE;
  while (size < players) size *= 2;
  return size;
};

// Seeds in bracket order, so the best two can only meet in the final.
function seedOrder(size) {
  let order = [0];
  while (order.length < size) order = order.flatMap((s) => [s, order.length * 2 - 1 - s]);
  return order;
}

// The first round for `count` seats, best seed first. A missing foe is a bye.
export function firstRound(count) {
  const order = seedOrder(bracketSize(count)).map((s) => (s < count ? s : null));
  return Array.from({ length: order.length / 2 }, (_, i) => newMatch(order[i * 2], order[i * 2 + 1]));
}

function newMatch(a, b) {
  const m = { a, b, bouts: [] };
  if (a === null || b === null) m.win = a ?? b;
  return m;
}

export const nextRound = (round) => Array.from({ length: round.length / 2 }, (_, i) => newMatch(round[i * 2].win, round[i * 2 + 1].win));

export const winsOf = (match, seat) => match.bouts.filter((b) => b.win === seat).length;

// The seat that has won the match, or null while bouts are left to fight.
// If five bouts settle nothing, the better seed goes through.
export function matchWinner({ a, b, bouts }) {
  const count = (seat) => bouts.filter((x) => x.win === seat).length;
  const wa = count(a), wb = count(b);
  if (Math.max(wa, wb) < WINS_NEEDED && bouts.length < MAX_BOUTS) return null;
  return wa === wb ? Math.min(a, b) : wa > wb ? a : b;
}

// `matches`: how many matches the round has.
export function roundName(matches) {
  return { 1: 'Final', 2: 'Semifinals', 4: 'Quarterfinals' }[matches] || `Round of ${matches * 2}`;
}

// How far a seat got: matches fought and won, and the size of the round it fell in (0 for the champion).
export function runOf(rounds, seat) {
  let wins = 0, fell = 0;
  for (const round of rounds) {
    const m = round.find((x) => x.a === seat || x.b === seat);
    if (!m) break;
    if (m.win !== seat) { fell = round.length; break; }
    if (m.bouts.length) wins++;
  }
  return { wins, fell };
}

export const ENTRY_XP = 100, MATCH_XP = 150, FINALIST_XP = 400, CHAMPION_XP = 1000;
export const tourneyXp = ({ wins, fell }) => ENTRY_XP + wins * MATCH_XP + (fell === 0 ? CHAMPION_XP : fell === 1 ? FINALIST_XP : 0);
