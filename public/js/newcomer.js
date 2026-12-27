// Tells whether this visitor has never played before, and saves the vessel
// they taught in the opening.

import { openAccountCache } from './account-cache.js';
import { openGuestSave, readGuestSave } from './guest-save.js';
import { freshVessel, loadState, MAX_VESSELS, saveState, setGuestSave } from './store.js';
import { XP, XP_MULT } from './sim/constants.js';

const USERNAME = 'skirry.username.';

// True only when the answer is sure: nothing saved on this device, and the
// server says nobody is signed in. Everyone else goes straight to the game.
export async function isNewcomer() {
  if (new URL(location.href).searchParams.has('signin')) return false; // back from a failed sign-in
  try {
    if (Object.keys(localStorage).some((key) => key.startsWith(USERNAME))) return false;
    if (await readGuestSave(await openAccountCache())) return false;
    const response = await fetch('/api/account', { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return false;
    const { signedIn, enabled } = await response.json();
    return !signedIn && { canSignIn: enabled };
  } catch { return false; }
}

// Adds the vessel to this device's guest save. Another tab may have saved a
// game in the meantime, and then the vessel takes a slot of its own there.
export async function keepVessel({ vessel, params, rounds, bouts, sound }) {
  const guest = await openGuestSave(() => {});
  const existing = guest.save && !guest.save.pristine ? guest.save : null;
  const state = loadState(existing);
  if (existing && state.slots.length >= MAX_VESSELS) return null;
  const slot = freshVessel();
  slot.vessel = { ...slot.vessel, name: vessel.name, look: { ...vessel.look }, loadout: { ...vessel.loadout } };
  slot.mind = { ...slot.mind, params, rounds: vessel.rounds + rounds, boutsTried: bouts, trainedWith: { weapon: vessel.loadout.weapon, spell: vessel.loadout.spell } };
  if (existing) state.activeSlot = state.slots.push(slot) - 1;
  else state.slots = [slot];
  state.seenIntro = true;
  state.settings.sound = sound;
  state.progress.xp += Math.round((rounds * XP.round + 2 * XP.practice + XP.practiceWin) * XP_MULT);
  let written;
  const save = async () => {
    setGuestSave((...args) => { written = guest.write(...args); });
    saveState(state);
    setGuestSave(null);
    await written;
  };
  await save();
  return { rename(name) { slot.vessel.name = name; return save(); } };
}
