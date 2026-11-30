// App shell: loads the save, routes between Draft, Train and Fight, and
// drives the shared animation loop.

import { loadState, saveState } from './store.js';
import { initAudio, setSound } from './audio.js';
import { portrait } from './render/art.js';
import { Trainer } from './train/trainer.js';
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
  refreshChip() {
    const host = $('#chip-portrait');
    host.innerHTML = '';
    host.append(portrait(state.vessel.look, state.vessel.loadout, 42, 42, { scale: 0.62, feet: -6, weapon: false }));
    $('#chip-name').textContent = state.vessel.name;
    $('#chip-mind').textContent = state.mind.rounds ? `Mind: ${fmt(state.mind.rounds)} rounds` : 'A fresh mind';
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
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  app.trainer.stop();
  saveState(state);
});

app.refreshChip();
route();
// Handy for poking at the game from the browser console.
globalThis.relay = { app, screens };

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  try {
    screens[app.active]?.frame?.(dt);
  } catch (err) {
    console.error(err);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if (!state.seenIntro) {
  state.seenIntro = true;
  app.save(true);
  setTimeout(() => toast('Draft your vessel, then teach its mind in Train. It starts out knowing nothing, not even how to walk.', 6000), 600);
}
