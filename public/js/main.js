// App shell: loads the save, routes between Draft, Train and Fight, and
// drives the shared animation loop.

import { loadState, saveState } from './store.js';
import { initAudio, setSound } from './audio.js';
import { portrait } from './render/art.js';
import { Trainer } from './train/trainer.js';
import { headRules } from './sim/rules.js';
import { XP, UNLOCKS, levelFor, levelXp, unlockLevel } from './sim/constants.js';
import { unlockName } from './ui/names.js';

import { DraftScreen } from './ui/draft.js';
import { TrainScreen } from './ui/train.js';
import { FightScreen } from './ui/fight.js';
import { $, $$, toast, fmt } from './ui/widgets.js';

const state = loadState();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const app = {
  state,
  active: null,
  toast,
  save(soon = false) { saveState(state, soon); },
  // Freezes a copy of the current mind as an echo.
  saveEcho(source = 'echo') {
    const s = state;
    const id = Math.random().toString(36).slice(2, 8);
    const name = `${s.vessel.name} at ${fmt(s.mind.rounds)}`;
    const sk = app.trainer.lastSkills;
    s.echoes.push({
      id, name, source, at: Date.now(), rounds: s.mind.rounds,
      params: s.mind.params.slice(), loadout: { ...s.vessel.loadout }, look: { ...s.vessel.look },
      rules: headRules(s.rules, s.cards),
      skills: sk ? { koRate: sk.koRate, ratio: sk.ratio, aim: sk.aim, accuracy: sk.accuracy, dodge: sk.dodge } : null,
      curve: s.history.slice(-48).map((p) => p.fit),
    });
    app.save();
    return s.echoes[s.echoes.length - 1];
  },
  get level() { return levelFor(state.progress.xp); },
  unlocked(kind, id) { return unlockLevel(kind, id) <= levelFor(state.progress.xp); },
  // Adds XP and announces anything a new level unlocks.
  gainXp(amount, source) {
    const p = state.progress;
    const cap = { train: XP.roundCap, practice: XP.practiceCap }[source];
    if (cap) {
      const day = new Date().toDateString();
      if (p.day !== day) { p.day = day; p.dayXp = 0; p.dayPractice = 0; }
      const key = source === 'train' ? 'dayXp' : 'dayPractice';
      amount = Math.max(0, Math.min(amount, cap - (p[key] || 0)));
      p[key] = (p[key] || 0) + amount;
    }
    if (!amount) return 0;
    const before = levelFor(p.xp);
    p.xp += amount;
    const after = levelFor(p.xp);
    if (after > before) {
      const items = UNLOCKS.filter((u) => u.level > before && u.level <= after).flatMap((u) => u.items.map(([k, v]) => unlockName(k, v)));
      toast(`Level ${after}! Unlocked: ${[...new Set(items)].join(', ')}.`, 6500);
      screens.draft?.build?.();
      screens.fight?.renderLobby?.();
    }
    app.refreshChip();
    app.save(true);
    return amount;
  },
  refreshChip() {
    const host = $('#chip-portrait');
    host.innerHTML = '';
    host.append(portrait(state.vessel.look, state.vessel.loadout, 42, 42, { scale: 0.62, feet: -6, weapon: false }));
    $('#chip-name').textContent = state.vessel.name;
    $('#chip-mind').textContent = state.mind.rounds ? `Mind: ${fmt(state.mind.rounds)} rounds` : 'A fresh mind';
    const xp = state.progress.xp, lv = levelFor(xp);
    const k = (xp - levelXp(lv)) / Math.max(1, levelXp(lv + 1) - levelXp(lv));
    $('#chip-lv').textContent = lv;
    $('#chip-xp').style.width = `${Math.round(k * 100)}%`;
    $('#chip-level').title = `Level ${lv}: ${fmt(xp - levelXp(lv))} of ${fmt(levelXp(lv + 1) - levelXp(lv))} XP to level ${lv + 1}`;
  },
};

app.trainer = new Trainer(app);
const screens = {
  draft: new DraftScreen(app),
  train: new TrainScreen(app),
  fight: new FightScreen(app),
};
for (const s of Object.values(screens)) {
  if (s.arena && reduceMotion) s.arena.opts.shake = 0.25;
}

function route() {
  const name = (location.hash || '#draft').slice(1);
  const next = screens[name] ? name : 'draft';
  if (app.active === next) return;
  screens[app.active]?.leave?.();
  app.active = next;
  for (const sec of $$('.screen')) sec.hidden = sec.dataset.screen !== next;
  for (const a of $$('.path a')) {
    if (a.dataset.screen === next) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  screens[next].enter?.();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
window.addEventListener('resize', () => screens[app.active]?.resize?.());

// Sound starts on the first interaction, as browsers require.
const unlock = () => { initAudio(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);
setSound(state.settings.sound);
const soundBtn = $('#sound-toggle');
const paintSound = () => {
  soundBtn.setAttribute('aria-pressed', String(state.settings.sound));
  soundBtn.title = state.settings.sound ? 'Sound on' : 'Sound off';
};
paintSound();
soundBtn.addEventListener('click', () => {
  state.settings.sound = !state.settings.sound;
  setSound(state.settings.sound);
  paintSound();
  app.save(true);
});

window.addEventListener('beforeunload', () => saveState(state));
// Training keeps going in a hidden tab; only save so nothing is lost if it closes.
document.addEventListener('visibilitychange', () => { if (document.hidden) saveState(state); });

// Show that training is still going while you are on another screen or tab.
const trainLink = $('.path a[data-screen="train"]');
app.trainer.on((type) => {
  if (type === 'state') trainLink.classList.toggle('training', app.trainer.running);
  if (type === 'state' || type === 'round') {
    document.title = app.trainer.running ? `Relay, training: ${fmt(state.mind.rounds)} rounds` : 'Relay';
  }
});

app.refreshChip();
route();
// Handy for poking at the game from the browser console.
globalThis.relay = { app, screens };

// Each screen says how often it needs drawing; frames in between are skipped.
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const screen = screens[app.active];
  const fps = screen?.fps ?? 30;
  if (now - last < 1000 / fps - 2) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  try {
    screen?.frame?.(dt);
  } catch (err) {
    console.error(err);
  }
}
requestAnimationFrame(loop);

if (!state.seenIntro) {
  state.seenIntro = true;
  app.save(true);
  setTimeout(() => toast('Draft your vessel, then teach its mind in Train. It starts out knowing nothing, not even how to walk.', 6000), 600);
}
