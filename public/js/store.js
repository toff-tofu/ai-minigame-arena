// Saves the vessel slots and the progress shared by all of them.

import { DEFAULT_LOOK, DEFAULT_LOADOUT, DEFAULT_PRAISE, CARD_TEMPLATES, MAX_CARDS, LOOK, WEAPONS, SPELLS, CLOAKS, ARENAS, STARTER, cappedXp, cardTarget, cleanRules, randomLook, levelFor, unlockLevel } from './sim/constants.js';
import { createMind, encodeParams, decodeParams, growMoments, copyHead, encodeHalf, decodeHalf, archOf, isLegacyLength, DEFAULT_SHAPE, DEFAULT_SIZE } from './sim/brain.js';
import { DEFAULT_SETTINGS, makeOptimizer } from './sim/es.js';
import { PARTNER_ORDER } from './sim/partners.js';
import { DRILL_ORDER } from './sim/drills.js';
import { readDelveProgress } from './sim/delve-unlocks.js';
import { makeRng } from './sim/rng.js';
import { headRules } from './sim/rules.js';
import { applyCombatLessons } from './sim/combat-experience.js';

export const SAVE_KEY = 'skirry.save.v1';
const pristineSaves = new WeakMap();
const loadedAccountSaves = new WeakMap();
const OLD_KEY = 'relay.save.v1'; // saves from before the game was renamed
export const MAX_VESSELS = 12;
export const MAX_SPARRING = 8;
// None of these is a house rival's name.
const NAMES = ['Mossy', 'Teasel', 'Wick', 'Thimble', 'Burdock', 'Quill', 'Juniper', 'Yarrow', 'Clove', 'Ember', 'Fennel', 'Tansy'];

export function cardFrom(c) {
  return { name: c.name, sigil: c.sigil, target: cardTarget(c), praise: { ...DEFAULT_PRAISE, ...c.praise }, rules: cleanRules(c.rules), practice: c.practice !== false };
}

function freshCards() {
  return CARD_TEMPLATES.slice(0, 3).map(cardFrom);
}

function freshMind(params = null, shape = DEFAULT_SHAPE, size = DEFAULT_SIZE) {
  params ||= createMind(makeRng((Math.random() * 2 ** 31) | 0), shape, size);
  return { params, opt: makeOptimizer(params.length), rounds: 0, combat: 0, boutsTried: 0, born: Date.now(), trainedWith: {}, spare: null, report: null, goals: null, edited: false };
}

// ---------------------------------------------------------------- versions

// Each mind keeps one other version of itself, the `spare`, so training can
// always be undone. Its role says why it was kept:
//   best    the strongest version its test fights have found so far
//   before  the mind as it was before training that made it stronger
//   newer   later training that was set aside
export function versionOf(mind, role) {
  return { params: mind.params.slice(), rounds: mind.rounds, combat: mind.combat, role };
}

// Weights change in place, because fights and charts hold on to the array. The
// optimizer's averages belong to the weights that were replaced.
export function useWeights(mind, params) {
  mind.params.set(params);
  mind.opt = makeOptimizer(params.length);
}

export function swapVersion(mind) {
  const { spare } = mind;
  if (!spare) return false;
  const role = spare.role === 'newer' ? 'before' : 'newer';
  mind.spare = versionOf(mind, role);
  useWeights(mind, spare.params);
  return true;
}

// What the mind is asked to do. Test fights can only judge a session fairly
// if this has stayed the same.
export function goalsOf(s) {
  const text = JSON.stringify([s.praise, s.rules, s.cards.map((c) => [c.praise, c.rules, c.target]), s.training.selectedCards]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

const ROLES = ['best', 'before', 'newer'];
function readSpare(raw, n) {
  const params = readHalf(raw?.params);
  if (!params || params.length !== n || !ROLES.includes(raw.role)) return null;
  return { params, rounds: raw.rounds || 0, combat: raw.combat || 0, role: raw.role };
}

// Every vessel slot has a stable id, so the server can keep a rating per bot.
export const newBotId = () => Array.from({ length: 16 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
const BOT_ID = /^[a-f0-9]{16}$/;

const startingLook = () => randomLook((kind, id) => STARTER[kind].includes(id));

export function freshVessel(slots = [], look = startingLook()) {
  const taken = new Set(slots.map((slot) => slot.vessel.name));
  const names = NAMES.filter((name) => !taken.has(name));
  return {
    vessel: { id: newBotId(), name: names[Math.floor(Math.random() * names.length)] || 'Vessel', look, loadout: { ...DEFAULT_LOADOUT } },
    mind: freshMind(),
    praise: { ...DEFAULT_PRAISE },
    rules: cleanRules(null),
    cards: freshCards(),
    training: { partners: ['straw'], selectedCards: [], settings: { ...DEFAULT_SETTINGS }, pace: 'steady', arena: 'grove' },
    history: [],
  };
}

// The optimizer's running averages are saved at half precision: big minds
// would otherwise triple the size of every save.
function encodeOpt(o) {
  return { m: encodeHalf(o.m), v: encodeHalf(o.v), t: o.t, half: 1 };
}
function readHalf(value) {
  if (typeof value !== 'string') return null;
  try { return decodeHalf(value); } catch { return null; }
}
function decodeOpt(o, n) {
  let m = o?.half ? readHalf(o.m) : readParams(o?.m, false);
  let v = o?.half ? readHalf(o.v) : readParams(o?.v, false);
  if (!m || !v || m.length !== v.length) return makeOptimizer(n);
  // Optimizer state from an older mind format grows with the mind it belongs to.
  if (m.length !== n && isLegacyLength(m.length)) {
    const typical = Float32Array.from(v).sort()[v.length >> 1];
    m = growMoments(m, 0); v = growMoments(v, typical);
  }
  if (!m || m.length !== n) return makeOptimizer(n);
  return { m, v, t: o.t || 0 };
}

function readParams(value, grow = true) {
  if (typeof value !== 'string') return null;
  try { return decodeParams(value, grow); } catch { return null; }
}

function readVessel(raw, legacyArena) {
  const slot = freshVessel([], { ...DEFAULT_LOOK });
  const name = raw.vessel?.name;
  if (typeof name === 'string' && name.trim()) slot.vessel.name = name.trim().slice(0, 18);
  if (BOT_ID.test(raw.vessel?.id)) slot.vessel.id = raw.vessel.id;
  for (const key of Object.keys(LOOK)) {
    const value = raw.vessel?.look?.[key];
    if (LOOK[key].includes(value)) slot.vessel.look[key] = value;
  }
  const loadout = raw.vessel?.loadout || {};
  if (Object.hasOwn(WEAPONS, loadout.weapon)) slot.vessel.loadout.weapon = loadout.weapon;
  if (Object.hasOwn(SPELLS, loadout.spell)) slot.vessel.loadout.spell = loadout.spell;
  if (Object.hasOwn(CLOAKS, loadout.cloak) && !CLOAKS[loadout.cloak].hidden) slot.vessel.loadout.cloak = loadout.cloak;

  const params = readParams(raw.mind?.params);
  if (params) {
    const { opt, rounds, combat, boutsTried, born, trainedWith, spare, report, goals, edited } = raw.mind;
    slot.mind = {
      ...freshMind(params), opt: decodeOpt(opt, params.length), rounds: rounds || 0,
      combat: Number.isSafeInteger(combat) && combat > 0 ? combat : 0,
      boutsTried: boutsTried || 0, born: born || Date.now(), trainedWith: trainedWith || {},
      spare: readSpare(spare, params.length), report: report && typeof report === 'object' ? report : null,
      goals: typeof goals === 'string' ? goals : null, edited: !!edited,
    };
    if (Array.isArray(raw.history)) slot.history = raw.history;
  }
  slot.praise = { ...DEFAULT_PRAISE, ...raw.praise };
  slot.rules = cleanRules(raw.rules);
  if (Array.isArray(raw.cards)) slot.cards = raw.cards.filter(Boolean).slice(0, MAX_CARDS).map(cardFrom);

  const training = raw.training;
  const arena = training?.arena ?? legacyArena;
  if (ARENAS.some((entry) => entry.id === arena)) slot.training.arena = arena;
  Object.assign(slot.training.settings, training?.settings);
  if (![1, 3, 4, 5].includes(slot.training.settings.team)) slot.training.settings.team = 1;
  if (['watch', 'steady', 'full'].includes(training?.pace)) slot.training.pace = training.pace;
  if (Array.isArray(training?.selectedCards)) {
    slot.training.selectedCards = [...new Set(training.selectedCards.filter((i) => Number.isInteger(i) && i >= -1 && i < slot.cards.length))];
  }
  let partners = Array.isArray(training?.partners) ? training.partners : [];
  if (training?.coach) {
    const stages = [['straw'], ['straw', 'wander'], ['wander', 'brawler'], ['wander', 'brawler', 'hexer'], ['brawler', 'hexer', 'mirror']];
    partners = stages[Math.min(stages.length - 1, training.coachStage || 0)] || partners;
  }
  partners = partners.filter((partner) => PARTNER_ORDER.includes(partner) || DRILL_ORDER.includes(partner) || /^rival:[a-z0-9]+$/.test(partner));
  if (partners.length) slot.training.partners = partners;
  return slot;
}

// A personal echo captured the mind and equipment, with rules by card head.
function readLegacyEcho(echo, arena) {
  const rules = Array.isArray(echo.rules) ? echo.rules : [];
  const slot = readVessel({
    vessel: echo,
    mind: { params: echo.params, rounds: echo.rounds, born: echo.at },
    rules: rules[0],
    cards: CARD_TEMPLATES.slice(0, Math.max(3, rules.length - 1)).map((card, index) => ({ ...card, rules: rules[index + 1] })),
  }, arena);
  slot.mind.trainedWith = { weapon: slot.vessel.loadout.weapon, spell: slot.vessel.loadout.spell };
  return slot;
}

// A foe kept from a fight, to spar with in training. Shared by every vessel.
function readSparring(raw) {
  const params = readParams(raw?.params);
  if (!params || typeof raw.id !== 'string' || !/^[a-z0-9]+$/.test(raw.id)) return null;
  const loadout = raw.loadout || {};
  if (!Object.hasOwn(WEAPONS, loadout.weapon) || !Object.hasOwn(SPELLS, loadout.spell) || !Object.hasOwn(CLOAKS, loadout.cloak)) return null;
  const rules = Array.isArray(raw.rules) ? raw.rules.slice(0, MAX_CARDS + 1).map((r) => (r ? cleanRules(r) : null)) : null;
  return {
    id: raw.id, name: String(raw.name || 'Rival').slice(0, 18), rounds: raw.rounds || 0, params,
    look: { ...DEFAULT_LOOK, ...raw.look }, loadout: { ...loadout }, rules, at: raw.at || Date.now(),
  };
}

export function addSparring(state, foe) {
  const params = foe.params instanceof Float32Array ? foe.params : readParams(foe.params);
  if (!params) return null;
  const rival = {
    id: Math.random().toString(36).slice(2, 8), name: foe.name, rounds: foe.rounds || 0, params: params.slice(),
    look: { ...foe.look }, loadout: { ...foe.loadout }, rules: headRules(foe.rules, foe.cards || []), at: Date.now(),
  };
  if (state.sparring.length >= MAX_SPARRING) removeSparring(state, state.sparring[0].id);
  state.sparring.push(rival);
  return rival;
}

export function removeSparring(state, id) {
  state.sparring = state.sparring.filter((r) => r.id !== id);
  for (const slot of state.slots) {
    const list = slot.training.partners.filter((p) => p !== `rival:${id}`);
    slot.training.partners = list.length ? list : ['straw'];
  }
}

export function readSave() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) || localStorage.getItem(OLD_KEY) || 'null');
  } catch { return null; }
}

// Seekers used to unlock at level 6. Saves from then that had reached it keep
// the spell. `kept` is written with every save, so newer saves never qualify.
const OLD_UNLOCKS = [['seeker', 6]];
function keptUnlocks(progress) {
  if (!progress) return [];
  if (Array.isArray(progress.kept)) return progress.kept.filter((id) => typeof id === 'string').slice(0, 20);
  const level = levelFor(cappedXp(progress.xp));
  return OLD_UNLOCKS.filter(([id, was]) => level >= was && level < unlockLevel('spell', id)).map(([id]) => id);
}

export function loadState(raw = readSave()) {
  const { arena, ...settings } = raw?.settings || {};
  let activeSlot = 0;
  const slots = [];
  if (Array.isArray(raw?.slots)) {
    for (const [index, slot] of raw.slots.slice(0, MAX_VESSELS).entries()) {
      if (!slot?.vessel) continue;
      if (index === raw.activeSlot) activeSlot = slots.length;
      slots.push(readVessel(slot));
    }
  } else if (raw?.vessel) {
    slots.push(readVessel(raw, arena));
    const echoes = Array.isArray(raw.echoes) ? raw.echoes : [];
    for (const echo of echoes) {
      if (slots.length >= MAX_VESSELS) break;
      if (echo && echo.source !== 'rival' && readParams(echo.params)) slots.push(readLegacyEcho(echo, arena));
    }
  }
  // A copied slot must not share its rating with the original.
  const seen = new Set();
  for (const slot of slots) {
    if (seen.has(slot.vessel.id)) slot.vessel.id = newBotId();
    seen.add(slot.vessel.id);
  }
  const state = {
    slots: slots.length ? slots : [freshVessel()],
    activeSlot,
    record: { wins: 0, losses: 0, draws: 0, ...raw?.record },
    progress: { ...raw?.progress, xp: cappedXp(raw?.progress?.xp), kept: keptUnlocks(raw?.progress), delve: readDelveProgress(raw?.progress?.delve, settings.delve?.dungeon) },
    settings: { sound: true, shake: 1, autoPlay: true, queueMode: 'duel', ...settings },
    seenIntro: !!raw?.seenIntro,
    sparring: (Array.isArray(raw?.sparring) ? raw.sparring : []).map(readSparring).filter(Boolean).slice(-MAX_SPARRING),
  };
  if (!slots.length || raw?.pristine) pristineSaves.set(state, JSON.stringify(encodeState(state)));
  else if (accountSave) loadedAccountSaves.set(state, JSON.stringify(encodeState(state)));
  return state;
}

function encodeVessel(slot) {
  const { vessel, mind, praise, rules, cards, training, history } = slot;
  return {
    vessel,
    mind: { ...mind, params: encodeParams(mind.params), opt: encodeOpt(mind.opt), spare: mind.spare && { ...mind.spare, params: encodeHalf(mind.spare.params) } },
    praise,
    rules,
    cards,
    training,
    history: history.slice(-600),
  };
}

function encodeState(s) {
  return {
    slots: s.slots.map(encodeVessel),
    activeSlot: s.activeSlot,
    record: s.record,
    progress: { ...s.progress, xp: cappedXp(s.progress.xp) },
    settings: s.settings,
    sparring: s.sparring.map((r) => ({ ...r, params: encodeParams(r.params) })),
  };
}

let saveTimer = 0;
let savesSuspended = false;

export function suspendSaves() {
  savesSuspended = true;
  clearTimeout(saveTimer);
}

let accountSave;
let guestSave;

export function setAccountSave(save) {
  accountSave = save;
}

export function setGuestSave(save) {
  guestSave = save;
}

export function saveState(s, soon = false) {
  if (savesSuspended) return;
  const write = () => {
    saveTimer = 0;
    const out = encodeState(s);
    const initial = pristineSaves.get(s);
    const pristine = initial !== undefined && initial === JSON.stringify(out);
    if (!pristine) pristineSaves.delete(s);
    // Reading an older save can fill in defaults or migrate its shape. A
    // passive tab should only upload after something in the game changes.
    const loaded = loadedAccountSaves.get(s);
    if (loaded !== undefined && loaded === JSON.stringify(out)) return;
    loadedAccountSaves.delete(s);
    const serialized = JSON.stringify({ ...out, seenIntro: s.seenIntro, ...(pristine && { pristine }), ...(!accountSave && { savedAt: Date.now() }) });
    if (accountSave) accountSave(serialized, pristine);
    else if (guestSave) void guestSave(serialized, pristine);
    else {
      try { localStorage.setItem(SAVE_KEY, serialized); } catch (err) { console.warn('Saving failed', err); }
    }
  };
  if (soon) {
    if (!saveTimer) saveTimer = setTimeout(write, 4000);
  } else {
    if (saveTimer) clearTimeout(saveTimer);
    write();
  }
}

// A fresh mind, in the same shape as the current one unless another is given.
export function resetMind(s, shape, size) {
  const A = archOf(s.mind?.params);
  s.mind = freshMind(null, shape || A?.shape || DEFAULT_SHAPE, size || A?.size || DEFAULT_SIZE);
  s.history = [];
  s.lastRound = null;
  s.lastObey = null;
  s.praiseChanged = false;
}

// A new card starts out behaving like the vessel usually does.
export function seedCardHead(s, cardIndex) {
  copyHead(s.mind.params, 0, cardIndex + 1);
  copyHead(s.mind.opt.m, 0, cardIndex + 1);
  copyHead(s.mind.opt.v, 0, cardIndex + 1);
  if (s.mind.spare) copyHead(s.mind.spare.params, 0, cardIndex + 1);
}

// Removing a card shifts the later cards' learned heads down one slot.
export function removeCard(s, index) {
  s.cards.splice(index, 1);
  s.training.selectedCards = s.training.selectedCards.filter((i) => i !== index).map((i) => i > index ? i - 1 : i);
  for (const arr of [s.mind.params, s.mind.opt.m, s.mind.opt.v, s.mind.spare?.params]) {
    if (!arr) continue;
    for (let j = index; j < MAX_CARDS - 1; j++) copyHead(arr, j + 2, j + 1);
    copyHead(arr, 0, MAX_CARDS);
  }
}

export function vesselForFight(s, name = s.vessel.name) {
  return {
    id: s.vessel.id,
    name,
    look: s.vessel.look,
    loadout: s.vessel.loadout,
    rules: s.rules,
    cards: s.cards.map((c) => ({ name: c.name, sigil: c.sigil, target: c.target, rules: c.rules, practice: c.practice })),
    praise: { ...s.praise },
    cardPraise: s.cards.map((c) => ({ ...c.praise })),
    params: encodeParams(s.mind.params),
    rounds: s.mind.rounds,
  };
}

const headProfile = (p) => JSON.stringify([p.praise, p.rules, p.target]);

export function combatContext(slot) {
  return {
    slot, mind: slot.mind, loadout: { ...slot.vessel.loadout },
    cards: slot.cards.slice(), profiles: [slot, ...slot.cards].map(headProfile),
  };
}

export function captureCombatContext(context) {
  if (!context) return null;
  const { slot, mind, loadout, profiles } = context;
  return { id: slot.vessel.id, size: mind.params.length, loadout, profiles };
}

export function restoreCombatContext(state, saved) {
  const slot = saved && state.slots.find((item) => item.vessel.id === saved.id);
  if (!slot || slot.mind.params.length !== saved.size) return null;
  return { ...combatContext(slot), loadout: saved.loadout, profiles: saved.profiles };
}

// The server echoes the version it started with, even if another vessel was
// selected or uploaded before its start message arrived.
export class CombatRoster {
  entries = new Map();
  version = 0;

  prepare(slot) {
    const study = ++this.version;
    this.entries.set(study, combatContext(slot));
    if (this.entries.size > 32) this.entries.delete(study - 32);
    return { ...vesselForFight(slot), study };
  }

  get(study) { return this.entries.get(study); }
}

export function learnFromCombat(state, context, lessons) {
  if (!context || !Array.isArray(lessons) || !lessons.length) return false;
  const { slot, mind, loadout, cards, profiles } = context;
  if (!state.slots.includes(slot) || slot.mind !== mind ||
      Object.keys(loadout).some((key) => loadout[key] !== slot.vessel.loadout[key])) return false;
  const sameHead = (head) => head === 0 ? profiles[0] === headProfile(slot)
    : !!cards[head - 1] && cards[head - 1] === slot.cards[head - 1] && profiles[head] === headProfile(cards[head - 1]);
  const before = mind.spare ? null : versionOf(mind, 'best');
  if (!applyCombatLessons(mind.params, lessons, sameHead)) return false;
  // Lessons are small but add up, so the first one keeps the mind it started from.
  if (before) mind.spare = before;
  mind.combat += 1;
  mind.trainedWith = { weapon: loadout.weapon, spell: loadout.spell };
  return true;
}

// Keep the award and its receipt in the same progress save so restoring a
// completed battle can never count it again against that save.
export function battleReceipt(state, id, award) {
  const saved = state.progress.localBattleReceipts;
  const receipts = Array.isArray(saved) ? saved : [];
  const existing = receipts.find((receipt) => receipt?.id === id);
  if (existing) return existing;
  const receipt = { id, ...award() };
  state.progress.localBattleReceipts = [...receipts, receipt];
  return receipt;
}
