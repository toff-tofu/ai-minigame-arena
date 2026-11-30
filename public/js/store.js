// Saves the vessel, its mind, the training setup and echoes in this browser.

import { DEFAULT_LOOK, DEFAULT_LOADOUT, DEFAULT_PRAISE, CARD_TEMPLATES, MAX_CARDS, LOOK, WEAPONS, SPELLS, CLOAKS, cardTarget, cleanRules } from './sim/constants.js';
import { createMind, encodeParams, decodeParams, growMoments, PARAM_COUNT, copyHead } from './sim/brain.js';
import { DEFAULT_SETTINGS, makeOptimizer } from './sim/es.js';
import { makeRng } from './sim/rng.js';

const KEY = 'skirry.save.v1';
const OLD_KEY = 'relay.save.v1'; // saves from before the game was renamed
const NAMES = ['Mossy', 'Bramble', 'Wick', 'Thimble', 'Sorrel', 'Pip', 'Juniper', 'Nettle', 'Clove', 'Ember', 'Fennel', 'Tansy'];

export function cardFrom(c) {
  return { name: c.name, sigil: c.sigil, target: cardTarget(c), praise: { ...DEFAULT_PRAISE, ...c.praise }, rules: cleanRules(c.rules), practice: c.practice !== false };
}

function freshCards() {
  return CARD_TEMPLATES.slice(0, 3).map(cardFrom);
}

export function freshMind(seed = (Math.random() * 2 ** 31) | 0) {
  const params = createMind(makeRng(seed));
  return { params, opt: makeOptimizer(PARAM_COUNT), rounds: 0, born: Date.now(), trainedWith: {} };
}

function freshState() {
  return {
    vessel: { name: NAMES[Math.floor(Math.random() * NAMES.length)], look: { ...DEFAULT_LOOK }, loadout: { ...DEFAULT_LOADOUT } },
    mind: freshMind(),
    praise: { ...DEFAULT_PRAISE },
    rules: cleanRules(null),
    cards: freshCards(),
    training: { partners: ['straw'], settings: { ...DEFAULT_SETTINGS }, pace: 'steady', autoEcho: true },
    history: [],
    echoes: [],
    record: { wins: 0, losses: 0, draws: 0 },
    progress: { xp: 0 },
    settings: { sound: true, shake: 1, autoPlay: true, queueMode: 'duel', arena: 'grove' },
    seenIntro: false,
  };
}

function encodeOpt(o) {
  return { m: encodeParams(o.m), v: encodeParams(o.v), t: o.t };
}
function decodeOpt(o) {
  let m = o && decodeParams(o.m, false), v = o && decodeParams(o.v, false);
  if (!m || !v || m.length !== v.length) return makeOptimizer(PARAM_COUNT);
  // Optimizer state from an older mind format grows with the mind it belongs to.
  if (m.length !== PARAM_COUNT) {
    const typical = Float32Array.from(v).sort()[v.length >> 1];
    m = growMoments(m, 0); v = growMoments(v, typical);
  }
  return { m, v, t: o.t || 0 };
}

export function loadState() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY) || 'null'); } catch { raw = null; }
  const s = freshState();
  if (!raw) return s;
  try {
    Object.assign(s.vessel, raw.vessel || {});
    s.vessel.look = { ...DEFAULT_LOOK };
    for (const k of Object.keys(LOOK)) if (LOOK[k].includes(raw.vessel?.look?.[k])) s.vessel.look[k] = raw.vessel.look[k];
    const lo = raw.vessel?.loadout || {};
    s.vessel.loadout = {
      weapon: WEAPONS[lo.weapon] ? lo.weapon : DEFAULT_LOADOUT.weapon,
      spell: SPELLS[lo.spell] ? lo.spell : DEFAULT_LOADOUT.spell,
      cloak: CLOAKS[lo.cloak] && !CLOAKS[lo.cloak].hidden ? lo.cloak : DEFAULT_LOADOUT.cloak,
    };
    const params = raw.mind?.params && decodeParams(raw.mind.params);
    if (params) {
      s.mind = { params, opt: decodeOpt(raw.mind.opt), rounds: raw.mind.rounds || 0, born: raw.mind.born || Date.now(), trainedWith: raw.mind.trainedWith || {} };
    }
    s.praise = { ...DEFAULT_PRAISE, ...(raw.praise || {}) };
    s.rules = cleanRules(raw.rules);
    if (Array.isArray(raw.cards)) s.cards = raw.cards.slice(0, MAX_CARDS).map(cardFrom);
    s.training = { ...s.training, ...(raw.training || {}), settings: { ...DEFAULT_SETTINGS, ...(raw.training?.settings || {}) } };
    // The coach is gone: keep the partners it had picked so training carries on the same.
    if ('coach' in s.training) {
      const stages = [['straw'], ['straw', 'wander'], ['wander', 'brawler'], ['wander', 'brawler', 'hexer'], ['brawler', 'hexer', 'mirror']];
      if (s.training.coach) {
        const picked = stages[Math.min(stages.length - 1, s.training.coachStage || 0)];
        s.training.partners = [...picked, ...s.training.partners.filter((p) => p.startsWith('echo:'))];
      }
      delete s.training.coach; delete s.training.coachStage; delete s.training.coachRounds;
    }
    // History only makes sense for the mind it was recorded with.
    s.history = params && Array.isArray(raw.history) ? raw.history : [];
    s.echoes = (raw.echoes || []).map((e) => ({ ...e, params: decodeParams(e.params) })).filter((e) => e.params);
    s.record = { ...s.record, ...(raw.record || {}) };
    s.progress = { ...s.progress, ...(raw.progress || {}) };
    s.settings = { ...s.settings, ...(raw.settings || {}) };
    s.seenIntro = !!raw.seenIntro;
  } catch (err) {
    console.warn('Could not read the saved vessel; starting fresh.', err);
    return freshState();
  }
  return s;
}

let saveTimer = 0;
export function saveState(s, soon = false) {
  const write = () => {
    saveTimer = 0;
    const out = {
      vessel: s.vessel,
      mind: { params: encodeParams(s.mind.params), opt: encodeOpt(s.mind.opt), rounds: s.mind.rounds, born: s.mind.born, trainedWith: s.mind.trainedWith },
      praise: s.praise,
      rules: s.rules,
      cards: s.cards,
      training: s.training,
      history: s.history.slice(-600),
      echoes: s.echoes.map((e) => ({ ...e, params: encodeParams(e.params) })),
      record: s.record,
      progress: s.progress,
      settings: s.settings,
      seenIntro: s.seenIntro,
    };
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (err) { console.warn('Saving failed', err); }
  };
  if (soon) {
    if (!saveTimer) saveTimer = setTimeout(write, 4000);
  } else {
    if (saveTimer) clearTimeout(saveTimer);
    write();
  }
}

export function resetMind(s) {
  s.mind = freshMind();
  s.history = [];
}

// A new card starts out behaving like the vessel usually does.
export function seedCardHead(s, cardIndex) {
  copyHead(s.mind.params, 0, cardIndex + 1);
  copyHead(s.mind.opt.m, 0, cardIndex + 1);
  copyHead(s.mind.opt.v, 0, cardIndex + 1);
}

// Removing a card shifts the later cards' learned heads down one slot.
export function removeCard(s, index) {
  s.cards.splice(index, 1);
  for (const arr of [s.mind.params, s.mind.opt.m, s.mind.opt.v]) {
    for (let j = index; j < MAX_CARDS - 1; j++) copyHead(arr, j + 2, j + 1);
    copyHead(arr, 0, MAX_CARDS);
  }
}

export function vesselForFight(s) {
  return {
    name: s.vessel.name,
    look: s.vessel.look,
    loadout: s.vessel.loadout,
    rules: s.rules,
    cards: s.cards.map((c) => ({ name: c.name, sigil: c.sigil, target: c.target, rules: c.rules })),
    params: encodeParams(s.mind.params),
    rounds: s.mind.rounds,
  };
}
