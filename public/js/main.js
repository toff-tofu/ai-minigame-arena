// App shell: loads the save, routes between phases, and
// drives the shared animation loop.

import { initAccount, initUsernameForm } from './account.js';
import { battleReceipt, freshVessel, learnFromCombat, loadState, MAX_VESSELS, newBotId, saveState } from './store.js';
import { loadActivity, openActivityStore, saveActivity } from './activity-checkpoint.js';
import { initAudio, setSound } from './audio.js';
import { portrait } from './render/art.js';
import { Trainer } from './train/trainer.js';
import { startScreenLoop } from './screen-loop.js';
import { XP, XP_MULT, UNLOCKS, MAX_LEVEL, levelFor, levelXp, unlockLevel, cappedXp } from './sim/constants.js';
import { unlockName } from './ui/names.js';

import { DraftScreen } from './ui/draft.js';
import { TrainScreen } from './ui/train.js';
import { FightScreen } from './ui/fight.js';
import { DelveScreen } from './ui/delve.js';
import { QuestScreen } from './ui/quest.js';
import { bindAutoCards } from './ui/auto-cards.js';
import { $, $$, toast, fmt, initFolios } from './ui/widgets.js';

const { session: account, progress } = await initAccount();
const state = loadState(progress?.save);
function applyLevel40() {
  const minimum = levelXp(40);
  if (state.progress.xp >= minimum) return false;
  state.progress.xp = minimum;
  saveState(state);
  return true;
}
if (progress?.level40GrantAvailable) applyLevel40();
// A maxed account always sits at the highest level, which opens every unlock.
if (account?.maxed && state.progress.xp < levelXp(MAX_LEVEL)) {
  state.progress.xp = levelXp(MAX_LEVEL);
  saveState(state);
}
// Normalize saved XP to the supported range.
{
  const xp = cappedXp(state.progress.xp);
  if (xp !== state.progress.xp) {
    const wasOver = state.progress.xp >= levelXp(MAX_LEVEL + 1);
    state.progress.xp = xp;
    saveState(state);
    if (wasOver) setTimeout(() => toast(`Levels stop at ${MAX_LEVEL} for now, so your level was set to ${levelFor(xp)}.`, 7000), 900);
  }
}
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const combatModes = ['quest', 'fight', 'delve'];
const activities = await openActivityStore(account?.account ?? null, account ? combatModes : ['quest']);
const modeName = (mode) => mode[0].toUpperCase() + mode.slice(1);
let awardingBattle = false;

const app = {
  state,
  active: null,
  toast,
  combatBlock(mode, announce = false) {
    const active = combatModes.find((name) => name !== mode && screens[name]?.combatActive);
    const text = active ? `Leave ${modeName(active)} before starting ${modeName(mode)}.` : '';
    if (text && announce) toast(text);
    return text;
  },
  refreshCombat() {
    const active = combatModes.find((name) => screens[name]?.combatActive);
    const banner = $('#activity-banner');
    banner.hidden = !active || active === app.active;
    if (!banner.hidden) {
      $('#activity-banner-text').textContent = `${modeName(active)} in progress.`;
      const link = $('#activity-banner-link');
      link.href = `#${active}`;
      link.textContent = `Return to ${modeName(active)}`;
    }
    if (app.active === 'quest' && !screens.quest.alive) screens.quest.paintLobby();
    if (app.active === 'fight' && !screens.fight.match) screens.fight.paintGate();
    if (app.active === 'delve' && !screens.delve.run) screens.delve.renderCoven();
  },
  save(soon = false) { if (!awardingBattle) saveState(state, soon); },
  checkpoint(name = app.active, clear = false) {
    const screen = screens[name];
    if (!screen?.captureActivity) return;
    try {
      const data = screen.captureActivity();
      if (name === 'train') saveActivity(account?.account ?? null, name, data);
      else if (data || clear) activities.save(name, data);
    }
    catch (err) { console.warn('Could not capture the current activity.', err); }
  },
  settleBattle(id, award) {
    awardingBattle = true;
    try { return battleReceipt(state, id, award); }
    finally { awardingBattle = false; app.save(); }
  },
  get character() { return state.slots[state.activeSlot]; },
  get username() { return account?.username; },
  get accountId() { return account?.account ?? null; },
  selectSlot(index) {
    if (!state.slots[index]) return;
    app.trainer.stop();
    state.activeSlot = index;
    app.save();
    app.refreshChip();
    screens.draft.characterChanged();
    screens.fight?.characterChanged();
    screens.delve?.characterChanged();
    screens.quest?.characterChanged();
  },
  createSlot() {
    if (state.slots.length >= MAX_VESSELS) return;
    state.slots.push(freshVessel(state.slots));
    app.selectSlot(state.slots.length - 1);
  },
  // Copies the active vessel (look, loadout, mind, cards, training) into a new
  // slot. It gets its own bot id so the server rates the copy separately.
  duplicateSlot() {
    if (state.slots.length >= MAX_VESSELS) return;
    app.trainer.stop();
    const copy = structuredClone(app.character);
    copy.vessel.id = newBotId();
    const base = copy.vessel.name.replace(/ \d+$/, '').slice(0, 15);
    const taken = new Set(state.slots.map((slot) => slot.vessel.name));
    let n = 2;
    while (taken.has(`${base} ${n}`)) n++;
    copy.vessel.name = `${base} ${n}`;
    state.slots.splice(state.activeSlot + 1, 0, copy);
    app.selectSlot(state.activeSlot + 1);
  },
  deleteSlot() {
    if (state.slots.length <= 1) return;
    app.trainer.stop();
    state.slots.splice(state.activeSlot, 1);
    app.selectSlot(Math.min(state.activeSlot, state.slots.length - 1));
  },
  get level() { return levelFor(state.progress.xp); },
  unlocked(kind, id) { return unlockLevel(kind, id) <= levelFor(state.progress.xp); },
  learnCombat(context, lessons) {
    if (!learnFromCombat(state, context, lessons)) return false;
    app.refreshChip();
    screens.draft.refreshMind(context.slot);
    app.save();
    if (context.slot === app.character) {
      screens.fight?.characterChanged();
      screens.delve?.characterChanged();
    }
    return true;
  },
  // Adds XP and announces anything a new level unlocks.
  gainXp(amount, source) {
    const p = state.progress;
    if (!amount) return 0;
    amount = Math.round(amount * XP_MULT * (account?.xpBoost > 1 ? account.xpBoost : 1));
    const before = levelFor(p.xp);
    const room = Math.max(0, levelXp(MAX_LEVEL) - p.xp);
    amount = Math.min(amount, room);
    if (!amount) return 0;
    p.xp += amount;
    const after = levelFor(p.xp);
    if (after > before) {
      const items = UNLOCKS.filter((u) => u.level > before && u.level <= after).flatMap((u) => u.items.map(([k, v]) => unlockName(k, v)));
      const unlocked = items.length ? ` You unlocked ${[...new Set(items)].join(', ')}.` : '';
      toast(`Level ${after}!${unlocked}`, 6500);
      screens.draft?.build?.();
      screens.fight?.renderLobby?.();
    }
    app.refreshChip();
    app.save(true);
    return amount;
  },
  refreshChip() {
    const { vessel, mind } = app.character;
    const host = $('#chip-portrait');
    host.innerHTML = '';
    host.append(portrait(vessel.look, vessel.loadout, 42, 42, { scale: 0.62, feet: -6, weapon: false }));
    const social = app.active === 'fight' || app.active === 'delve';
    $('#chip-name').textContent = social ? app.username : vessel.name;
    const experience = [];
    if (mind.rounds) experience.push(`${fmt(mind.rounds)} ${mind.rounds === 1 ? 'round' : 'rounds'}`);
    if (mind.combat) experience.push(`${fmt(mind.combat)} ${mind.combat === 1 ? 'lesson' : 'lessons'}`);
    const mindChip = $('#chip-mind');
    mindChip.textContent = experience.length ? experience.join(' · ') : 'A fresh mind';
    mindChip.title = experience.join(' · ');
    const xp = state.progress.xp, lv = levelFor(xp);
    const k = (xp - levelXp(lv)) / Math.max(1, levelXp(lv + 1) - levelXp(lv));
    $('#chip-lv').textContent = lv;
    $('#chip-xp').style.width = `${lv >= MAX_LEVEL ? 100 : Math.round(k * 100)}%`;
    $('#chip-level').title = lv >= MAX_LEVEL ? `Level ${lv}, the highest level for now` : `Level ${lv}: ${fmt(xp - levelXp(lv))} of ${fmt(levelXp(lv + 1) - levelXp(lv))} XP to level ${lv + 1}`;
  },
};

app.trainer = new Trainer(app);
const screens = {
  draft: new DraftScreen(app),
  train: new TrainScreen(app),
  quest: new QuestScreen(app),
};
const phaseLinks = $$('.path a');
if (account) {
  screens.fight = new FightScreen(app);
  screens.delve = new DelveScreen(app);
  bindAutoCards(app, screens.fight, screens.delve);
  progress.connect(() => app.save(), () => app.active === 'draft' && !screens.quest.combatActive && !screens.delve.run && !screens.fight.match, () => {
    if (!applyLevel40()) return;
    app.refreshChip();
    screens.draft.build();
  });
  initUsernameForm(account, () => {
    app.refreshChip();
    if (app.active === 'fight') {
      screens.fight.renderLobby();
      screens.fight.send({ t: 'ladder' });
    }
    if (app.active === 'delve' && !screens.delve.run) screens.delve.renderLobby();
  });
  for (const link of phaseLinks) {
    if (link.getAttribute('aria-disabled') !== 'true') continue;
    link.href = `#${link.dataset.screen}`;
    link.removeAttribute('aria-disabled');
  }
}
for (const s of Object.values(screens)) {
  if (s.arena && reduceMotion) s.arena.opts.shake = 0.25;
}
initFolios();

let openedTraining = false;
function route() {
  const name = (location.hash || '#draft').slice(1);
  const next = Object.hasOwn(screens, name) ? name : 'draft';
  if (phaseLinks.some((link) => link.dataset.screen === name && link.getAttribute('aria-disabled') === 'true')) {
    history.replaceState(history.state, '', '#draft');
  }
  if (app.active === next) return;
  screens[app.active]?.leave?.();
  app.checkpoint();
  app.active = next;
  app.refreshChip();
  for (const sec of $$('.screen')) sec.hidden = sec.dataset.screen !== next;
  for (const a of phaseLinks) {
    if (a.dataset.screen === next) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  screens[next].enter?.();
  app.refreshCombat();
  if (next === 'train' && !openedTraining) {
    openedTraining = true;
    const saved = loadActivity(account?.account ?? null, 'train');
    if (saved) {
      try { screens.train.restoreActivity(saved); }
      catch (err) {
        console.warn('Could not resume training.', err);
        saveActivity(account?.account ?? null, 'train', null);
      }
    }
  }
  window.scrollTo(0, 0);
  void progress?.refresh();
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

document.getElementById('google-signin').addEventListener('click', () => app.save());
function saveBeforeLeaving() {
  app.save();
  app.checkpoint();
  for (const name of combatModes) if (name !== app.active) app.checkpoint(name);
}
window.addEventListener('pagehide', saveBeforeLeaving);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveBeforeLeaving(); });
setInterval(() => {
  app.checkpoint('fight');
  app.checkpoint('delve');
  if (app.active === 'train') app.checkpoint('train');
}, 5000);

const returning = activities.entries.find(([, saved]) => saved.data.id || saved.data.instance);
if (!location.hash && returning) history.replaceState(history.state, '', `#${returning[0]}`);
route();
for (const [name, saved] of activities.entries) {
  const { battle, dismissed } = saved.data;
  if (battle && !battle.state.result && app.combatBlock(name)) {
    // Older saves can contain two simultaneous solo runs. Resume the latest one.
    activities.save(name, dismissed ? { dismissed } : null);
    screens[name].dismissedActivity = dismissed;
    continue;
  }
  try { screens[name].restoreActivity(saved.data); }
  catch (err) {
    console.warn('Could not resume the saved activity.', err);
    activities.save(name, null);
  }
}
app.refreshCombat();
screens.quest.connect();
// Handy for poking at the game from the browser console.
globalThis.skirry = { app, screens };

startScreenLoop(() => screens[app.active], globalThis, () => [screens.fight, screens.delve]);

if (!state.seenIntro) {
  state.seenIntro = true;
  app.save(true);
  setTimeout(() => toast('Make a vessel in Draft, then teach its mind in Train. Each vessel has its own save slot.', 6000), 600);
}
