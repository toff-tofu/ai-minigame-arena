// Tells the server what happened, so the game's owner can see where new players
// stop and what gets played. It sends names and numbers only. What this browser
// has already reported stays in this browser.

const KEY = 'skirry.counts';
const SEND_AFTER = 2000;
const today = () => new Date().toISOString().slice(0, 10);

let muted = false, timer = 0, queue = [];

function read() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* unreadable: start again */ }
  return { since: saved?.since ?? null, days: saved?.days ?? {}, once: Array.isArray(saved?.once) ? saved.once : [] };
}
function write(book) {
  try { localStorage.setItem(KEY, JSON.stringify(book)); return true; } catch { return false; }
}

function send() {
  clearTimeout(timer);
  timer = 0;
  while (queue.length) {
    const events = queue.splice(0, 40);
    fetch('/api/counts', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ events }) }).catch(() => {});
  }
}

export function count(name, n = 1, day) {
  if (muted || typeof window === 'undefined' || !(n > 0)) return;
  queue.push(day ? [name, n, day] : [name, n]);
  timer ||= setTimeout(send, SEND_AFTER);
}

// Without storage to remember it by, something that counts once would count
// every time, so it is left out.
function countOnce(name, day) {
  const book = read();
  if (muted || book.once.includes(name)) return;
  book.once.push(name);
  if (write(book)) count(name, 1, day);
}

function countToday(name) {
  const book = read(), day = today();
  if (muted || book.days[name] === day) return;
  book.days[name] = day;
  if (write(book)) count(name);
}

// The owner's own play stays out of the counts.
export function muteCounts() { muted = true; queue = []; }

// ---------------------------------------------------------------- new players

export function newcomerArrived() {
  const book = read();
  book.since ??= today();
  write(book);
  step('arrive');
}

// How far a new player got. Does nothing for everybody else.
export function step(name) {
  const { since } = read();
  if (since) countOnce(`new.${name}`, since);
}

// Somebody with an account, on a browser that had not seen them before.
export function notNew() {
  step('known');
  write({ ...read(), since: null });
  send();
}

// ---------------------------------------------------------------- playing

export function visited() {
  countToday('visit');
  const { since } = read();
  if (since && since < today()) step('back');
}

export function played(mode, kind) {
  countToday(`mode.${mode}`);
  if (kind) count(`play.${mode}.${kind}`);
  step(mode === 'train' ? 'train' : 'play');
}

export function delveStarted(dungeon) {
  count(`dungeon.${dungeon}.start`);
  countOnce(`dungeon.${dungeon}.tried`);
}

export function delveEnded(dungeon, { won, rooms }) {
  count(`dungeon.${dungeon}.${won ? 'win' : 'lose'}`);
  if (won) countOnce(`dungeon.${dungeon}.beat`);
  else count(`dungeon.${dungeon}.rooms`, rooms);
}

// Wins from before there were counts, sent once as each player returns.
export function alreadyBeaten(dungeons) {
  for (const id of dungeons) {
    countOnce(`dungeon.${id}.tried`);
    countOnce(`dungeon.${id}.beat`);
  }
}

if (typeof window !== 'undefined') window.addEventListener?.('pagehide', send);
