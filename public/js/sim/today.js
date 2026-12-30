// The things that change from day to day and month to month: the daily
// challenge, quests, the flame (a streak), titles and scars, and seasons.
// Pure functions with no DOM, shared by the page and the server.

import { cleanRules, MAX_HP } from './constants.js';
import { DUNGEONS } from './bestiary.js';
import { hashString, makeRng } from './rng.js';

const DAY_MS = 24 * 3600 * 1000;
export const dayKey = (at = Date.now()) => new Date(at).toISOString().slice(0, 10); // a day starts at midnight UTC
const dayNumber = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
export const nextDay = (day) => (dayNumber(day) + 1) * DAY_MS;

// ---------------------------------------------------------------- daily challenge

export const DAILY_TRIES = 3;
const FIRST_DAY = dayNumber('2026-12-24');

// Each twist bends a fight through the vessels alone: gear, strict rules or health.
export const TWISTS = [
  { id: 'silence', name: 'Vow of silence', line: 'Nobody can cast. Only weapons count.', rules: { cast: 'never' } },
  { id: 'unarmed', name: 'Spells only', line: 'Nobody can swing. Only spells count.', rules: { swing: 'never' } },
  { id: 'hammers', name: 'Hammer day', line: 'Both sides fight with hammers.', loadout: { weapon: 'hammer' } },
  { id: 'spears', name: 'Spear day', line: 'Both sides fight with spears.', loadout: { weapon: 'spear' } },
  { id: 'daggers', name: 'Dagger day', line: 'Both sides fight with daggers.', loadout: { weapon: 'dagger' } },
  { id: 'thorns', name: 'Thorn garden', line: 'Both sides cast Bloom and wear thorn cloaks.', loadout: { spell: 'bloom', cloak: 'thorn' } },
  { id: 'giant', name: 'The giant', line: 'Your foe has twice the health.', foeHealth: 2 },
  { id: 'pair', name: 'Outnumbered', line: 'Two foes against your one.', foes: 2 },
];

// The same foe, twist, arena and seed for everyone on a given day.
export function dailyFor(day, rivals, arenas) {
  const rng = makeRng(hashString(`daily ${day}`));
  // Walk through the twists in order, so none repeats within eight days.
  const n = dayNumber(day) - FIRST_DAY;
  const twist = TWISTS[((n % TWISTS.length) + TWISTS.length) % TWISTS.length];
  const pool = [...rivals];
  const foes = Array.from({ length: Math.min(twist.foes || 1, pool.length) }, () => pool.splice(rng.int(pool.length), 1)[0]);
  return { day, number: n + 1, twist, foes, arena: rng.pick(arenas), seed: rng.int(2 ** 31) };
}

export function applyTwist(vessel, twist, foe = false) {
  const rules = (r) => (twist.rules ? { ...cleanRules(r), ...twist.rules } : r);
  return {
    ...vessel,
    loadout: { ...vessel.loadout, ...twist.loadout },
    rules: rules(vessel.rules),
    cards: (vessel.cards || []).map((c) => ({ ...c, rules: rules(c.rules) })),
    ...(foe && twist.foeHealth && { hp: MAX_HP * twist.foeHealth, maxHp: MAX_HP * twist.foeHealth }),
  };
}

// A win always beats a loss. Among wins, health and speed count; among losses, damage dealt.
export function dailyScore({ won, hp, time, dealt, foeHp }) {
  if (won) return 1000 + Math.round(Math.max(0, Math.min(1, hp / MAX_HP)) * 500) + Math.max(0, 120 - Math.round(time)) * 5;
  return Math.round(Math.max(0, Math.min(1, dealt / foeHp)) * 600);
}

// ---------------------------------------------------------------- daily delve

export const DELVE_TRIES = 3;
// Whatever the day's dungeon, it is as hard and pays as much as this one, so
// the board is fair to everyone and nobody needs to have opened it.
export const DAILY_DELVE_TIER = 'crypt';

// The same dungeon, rooms, doors and boss for everyone on a given day.
export function dailyDelveFor(day) {
  const n = dayNumber(day) - dayNumber('2026-12-28');
  const D = DUNGEONS[((n % DUNGEONS.length) + DUNGEONS.length) % DUNGEONS.length];
  return { day, number: n + 1, dungeon: D.id, tier: DAILY_DELVE_TIER, seed: hashString(`daily delve ${day}`) % 2 ** 31 };
}

// Every cleared room scores, a riskier one twice. Then the boss: the share of
// its health taken off, or a win with a bonus for speed.
export function delveScore({ won, rooms, risks = 0, reachedBoss, bossLeft, fightTime }) {
  const cleared = 100 * (rooms - (won ? 1 : 0) + risks);
  if (won) return cleared + 2000 + Math.max(0, 600 - Math.round(fightTime));
  return cleared + (reachedBoss ? Math.round(1000 * (1 - (bossLeft ?? 1))) : 0);
}

// ---------------------------------------------------------------- quests

// `event` names what the server counts, and `per` how much one event adds (1 when absent).
export const QUESTS = {
  daily: { text: 'Try today\'s challenge', goal: 1, xp: 300 },
  fights: { text: 'Finish 2 online fights', goal: 2, xp: 420 },
  win: { text: 'Win an online fight', goal: 1, xp: 420 },
  squad: { text: 'Finish a squad fight', goal: 1, xp: 420 },
  ko: { text: 'Score 2 knockouts in online fights', goal: 2, xp: 450 },
  damage: { text: 'Deal 500 damage in online fights', goal: 500, xp: 420 },
  hits: { text: 'Land 20 weapon hits in online fights', goal: 20, xp: 400 },
  spells: { text: 'Land 8 spells in online fights', goal: 8, xp: 400 },
  rooms: { text: 'Clear 5 rooms in Delve', goal: 5, xp: 450 },
};
export const ALL_QUESTS_XP = 800;

// Three a day: the daily challenge, plus two drawn for this player.
export function questsFor(day, player) {
  const rng = makeRng(hashString(`quests ${day} ${player}`));
  const pool = Object.keys(QUESTS).filter((id) => id !== 'daily');
  return ['daily', ...[0, 1].map(() => pool.splice(rng.int(pool.length), 1)[0])];
}

// ---------------------------------------------------------------- the flame

// Playing on a new day adds one. One missed day costs nothing. Each further
// missed day dims the flame by two, so a holiday never wipes out months.
export function flameOn(flame, day) {
  if (!flame?.last) return 0;
  const missed = dayNumber(day) - dayNumber(flame.last) - 1;
  return Math.max(0, flame.n - 2 * Math.max(0, missed - 1));
}

export function feedFlame(flame, day) {
  if (flame?.last && dayNumber(flame.last) >= dayNumber(day)) return flame;
  const n = flameOn(flame, day) + 1;
  return { n, best: Math.max(n, flame?.best || 0), last: day };
}
export const flameXp = (n) => 30 * Math.min(7, n);

// ---------------------------------------------------------------- titles and scars

export const MAX_SCARS = 3;
export const CLOSE_CALL = MAX_HP / 8; // one heart
const GIANT_GAP = 150;

// Earned by a bot, best first. A bot wears the best one unless its owner picks another.
export const TITLES = [
  { id: 'tourney', name: 'Tournament champion', how: 'Win a weekend tournament', got: (b) => (b.tourneys || 0) >= 1 },
  { id: 'unbroken', name: 'the Unbroken', how: 'Win 10 rated fights in a row', got: (b) => (b.topStreak || 0) >= 10 },
  { id: 'giant', name: 'Giant-slayer', how: `Beat 5 bots rated ${GIANT_GAP} or more above it`, got: (b) => (b.giants || 0) >= 5 },
  { id: 'warden', name: 'Warden of the hall', how: 'Hold off 10 challengers while you are away', got: (b) => (b.holds || 0) >= 10 },
  { id: 'veteran', name: 'the Veteran', how: 'Finish 100 rated fights', got: (b) => (b.fights || 0) >= 100 },
  { id: 'lucky', name: 'the Unlikely', how: 'Win 3 rated fights with a heart or less left', got: (b) => (b.close || 0) >= 3 },
  { id: 'swift', name: 'the Swift', how: 'Win 5 rated fights within 15 seconds', got: (b) => (b.quick || 0) >= 5 },
  { id: 'fierce', name: 'the Fierce', how: 'Win 3 rated fights in a row', got: (b) => (b.topStreak || 0) >= 3 },
  { id: 'blooded', name: 'the Blooded', how: 'Win a rated fight', got: (b) => (b.wins || 0) >= 1 },
];
export const titlesOf = (bot, crowns = []) => [
  ...crowns.map((name) => ({ id: `crown:${name}`, name: `Champion of ${name}`, how: 'Finish a season in the top three' })),
  ...TITLES.filter((t) => t.got(bot || {})),
];
export function titleOf(bot, crowns = []) {
  const earned = titlesOf(bot, crowns);
  return (earned.find((t) => t.id === bot?.wear) || earned[0])?.name || null;
}

// Adds one finished rated fight to a bot's story. `rec` is changed in place.
export function noteFeats(rec, { score, hp, time, foeRating, rating, defending }) {
  if (score !== 1) {
    if (score === 0) rec.streak = 0;
    return rec;
  }
  rec.streak = (rec.streak || 0) + 1;
  rec.topStreak = Math.max(rec.topStreak || 0, rec.streak);
  if (foeRating - rating >= GIANT_GAP) rec.giants = (rec.giants || 0) + 1;
  if (time <= 15) rec.quick = (rec.quick || 0) + 1;
  if (defending) rec.holds = (rec.holds || 0) + 1;
  if (hp > 0 && hp <= CLOSE_CALL) {
    rec.close = (rec.close || 0) + 1;
    rec.scars = Math.min(MAX_SCARS, (rec.scars || 0) + 1);
  }
  return rec;
}

// ---------------------------------------------------------------- seasons

// One a calendar month (UTC), with a cloak dye of its own that nothing else unlocks.
const MONTHS = [
  { name: 'the Frost Moon', dye: '#a9dcec' }, { name: 'the Candle Moon', dye: '#e8b7c8' }, { name: 'the Thaw', dye: '#7fb8a4' },
  { name: 'the Rain Moon', dye: '#6f8fd0' }, { name: 'the Moth Moon', dye: '#c9d86a' }, { name: 'the Long Light', dye: '#f2d16b' },
  { name: 'the Ember Moon', dye: '#ff7a45' }, { name: 'the Storm Moon', dye: '#5f5bd6' }, { name: 'the Harvest', dye: '#d9822b' },
  { name: 'the Hollow Moon', dye: '#8f3fae' }, { name: 'the Ash Moon', dye: '#73808c' }, { name: 'the Long Night', dye: '#16224a' },
];
const FIRST_SEASON = 2027 * 12; // January 2027
export const SEASON_FIGHTS = 5; // rated fights that earn the season's dye
export const SEASON_DYES = MONTHS.map((m) => m.dye);
export const dyeSeason = (dye) => MONTHS.find((m) => m.dye === dye)?.name || null;

export function seasonOf(at = Date.now()) {
  const d = new Date(at);
  const index = d.getUTCFullYear() * 12 + d.getUTCMonth();
  const month = MONTHS[d.getUTCMonth()];
  const ends = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  if (index < FIRST_SEASON) return { id: 'pre', number: 0, name: 'Preseason', dye: null, ends: Date.UTC(2027, 0, 1) };
  return { id: d.toISOString().slice(0, 7), number: index - FIRST_SEASON + 1, name: month.name, dye: month.dye, ends };
}
export const seasonById = (id) => (/^\d{4}-\d{2}$/.test(id) ? seasonOf(Date.parse(`${id}-01T00:00:00Z`)) : null);
export const softReset = (rating) => Math.round(1000 + (rating - 1000) / 2);
