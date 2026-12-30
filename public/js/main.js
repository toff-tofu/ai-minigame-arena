// App shell: loads the save, routes between phases, and
// drives the shared animation loop.

import { initAccount, initUsernameForm } from './account.js';
import { battleReceipt, freshVessel, learnFromCombat, loadState, MAX_VESSELS, saveState } from './store.js';
import { loadActivity, openActivityStore, saveActivity } from './activity-checkpoint.js';
import { initAudio, setSound } from './audio.js';
import { alreadyBeaten, muteCounts, step, visited } from './counts.js';
import { portrait } from './render/art.js';
import './render/hats.js';
import { Trainer } from './train/trainer.js';
import { startScreenLoop } from './screen-loop.js';
import { XP, XP_MULT, UNLOCKS, MAX_LEVEL, levelFor, levelXp, randomLook, unlockLevel } from './sim/constants.js';
import { SEASON_DYES } from './sim/today.js';
import { unlockName } from './ui/names.js';

import { DraftScreen } from './ui/draft.js';
import { TrainScreen } from './ui/train.js';
import { FightScreen } from './ui/fight.js';
import { DelveScreen } from './ui/delve.js';
import { QuestScreen } from './ui/quest.js';
import { Friends } from './ui/friends.js';
import { bindAutoCards } from './ui/auto-cards.js';
import { $, $$, toast, fmt, initFolios } from './ui/widgets.js';

const { session: account, progress } = await initAccount();
const state = loadState(progress.save);
document.body.classList.remove('booting');
if (account?.owner) { muteCounts(); $('#stats-link').hidden = false; }
visited();
step('game');
if (account) step('signin');
alreadyBeaten(state.progress.delve.beaten);
function applyLevel40() {
  const minimum = levelXp(40);
  if (state.progress.xp >= minimum) return false;
  state.progress.xp = minimum;
  saveState(state);
  return true;
}
if (progress.level40GrantAvailable) applyLevel40();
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
  screenIdle(name) { return !screens[name]?.combatActive; },
  rebuildDraft() { screens.draft.build(); },
  soloRoom(id) { screens.fight?.today.soloRoom(id); },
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
    screens.train.pause();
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
    state.slots.push(freshVessel(state.slots, randomLook((kind, id) => app.unlocked(kind, id))));
    app.selectSlot(state.slots.length - 1);
  },
  deleteSlot() {
    if (state.slots.length <= 1) return;
    app.trainer.stop();
    state.slots.splice(state.activeSlot, 1);
    app.selectSlot(Math.min(state.activeSlot, state.slots.length - 1));
  },
  get level() { return levelFor(state.progress.xp); },
  unlocked(kind, id) {
    if (SEASON_DYES.includes(id)) return !!state.progress.dyes?.includes(id);
    if (kind === 'hat') return id === 'none' || !!state.progress.hats?.includes(id);
    if (kind === 'spell' && state.progress.kept?.includes(id)) return true;
    return unlockLevel(kind, id) <= levelFor(state.progress.xp);
  },
  learnCombat(context, lessons) {
    if (!learnFromCombat(state, context, lessons)) return false;
    app.mindChanged(context.slot);
    return true;
  },
  // Saves a mind whose weights changed outside a training round, and hands it to the arenas.
  mindChanged(slot) {
    app.refreshChip();
    screens.draft.refreshMind(slot);
    app.save();
    if (slot === app.character) {
      screens.fight?.characterChanged();
      screens.delve?.characterChanged();
    }
  },
  // A look changed outside Draft.
  lookChanged() {
    app.refreshChip();
    screens.draft.buildSlots();
    screens.draft.build();
    screens.fight?.characterChanged();
    screens.delve?.characterChanged();
    app.save(true);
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
let saveUsername = null;
if (account) {
  screens.fight = new FightScreen(app);
  screens.delve = new DelveScreen(app);
  bindAutoCards(app, screens.fight, screens.delve);
  app.friends = new Friends(app);
  progress.connect(() => app.save(), () => app.active === 'draft' && !app.trainer.running && !screens.quest.combatActive && !screens.delve.run && !screens.fight.match, () => {
    if (!applyLevel40()) return;
    app.refreshChip();
    screens.draft.build();
  });
  saveUsername = initUsernameForm(account, () => {
    app.refreshChip();
    if (app.active === 'fight') {
      screens.fight.renderLobby();
      screens.fight.send({ t: 'ladder' });
    }
    if (app.active === 'delve' && !screens.delve.run) screens.delve.renderLobby();
  });
}
for (const link of phaseLinks) {
  if (link.getAttribute('aria-disabled') !== 'true') continue;
  link.href = `#${link.dataset.screen}`;
  link.removeAttribute('aria-disabled');
  if (account) continue;
  // Guests can see these tabs, and learn why they are shut.
  link.classList.add('needs-account');
  link.title = 'Sign in to play';
  link.addEventListener('click', (event) => {
    event.preventDefault();
    askToSignIn(link.dataset.screen);
  });
}

function askToSignIn(mode) {
  const signIn = $('#google-signin'), open = signIn.hasAttribute('href');
  $('#signin-prompt-title').textContent = `Sign in to ${mode === 'fight' ? 'fight' : 'delve'}`;
  $('#signin-prompt-help').textContent = `${mode === 'fight' ? 'Fight pits your vessels against other players’.' : 'Delve sends your vessels into dungeons, alone or with other players.'} ${open
    ? 'It needs a free account. The vessels you made here come with you.'
    : 'It needs an account, and signing in is not available right now.'}`;
  $('#signin-prompt-go').hidden = !open;
  $('#signin-prompt').showModal();
}
$('#signin-prompt').addEventListener('close', (event) => {
  const { returnValue } = event.target;
  event.target.returnValue = '';
  if (returnValue === 'signin') $('#google-signin').click();
});
for (const s of Object.values(screens)) {
  if (s.arena && reduceMotion) s.arena.opts.shake = 0.25;
}
initFolios();

let openedTraining = false;
function route() {
  const name = (location.hash || '#draft').slice(1);
  const next = Object.hasOwn(screens, name) ? name : 'draft';
  if (phaseLinks.some((link) => link.dataset.screen === name && link.classList.contains('needs-account'))) {
    history.replaceState(history.state, '', '#draft');
    askToSignIn(name);
  }
  if (app.active === next) return;
  // Training carries on behind Draft. The other screens need the processor.
  if (next !== 'train' && next !== 'draft') screens.train.pause();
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
  void progress.refresh();
  if (next === 'fight' || next === 'delve') setTimeout(askForName, 700);
}

// Other players see a stand-in name until the player picks one. Asks once per
// account on this device, the first time they reach a screen where it shows.
function askForName() {
  const key = `skirry.asked-name.${account.account}`;
  let asked = true;
  try { asked = !!localStorage.getItem(key); } catch { /* storage unavailable: never nag */ }
  if (asked || account.usernameSet || !['fight', 'delve'].includes(app.active)) return;
  if (document.querySelector('dialog[open]') || screens.fight.net.state === 'searching' || combatModes.some((name) => screens[name]?.combatActive)) return;
  try { localStorage.setItem(key, '1'); } catch { return; }
  $('#name-prompt-now').textContent = account.username;
  $('#name-prompt').showModal();
}
$('#name-prompt-later').addEventListener('click', () => $('#name-prompt').close());
$('#name-prompt-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const save = $('#name-prompt-save'), status = $('#name-prompt-status');
  if (save.disabled) return;
  save.disabled = true;
  status.hidden = true;
  const problem = await saveUsername($('#name-prompt-input').value);
  save.disabled = false;
  if (!problem) { $('#name-prompt').close(); toast(`Other players will see you as ${account.username}.`); return; }
  status.textContent = problem;
  status.hidden = false;
});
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
  soundBtn.setAttribute('aria-label', 'Sound');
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
  setTimeout(() => { if (app.active === 'draft') toast('Make a vessel in Draft, then teach its mind in Train. Each vessel has its own save slot.', 6000); }, 600);
}
