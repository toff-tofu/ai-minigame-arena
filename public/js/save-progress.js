import { cappedXp, levelXp, START_LEVEL } from './sim/constants.js';

export const saveSlots = (save) => Array.isArray(save.slots) ? save.slots : [save];

export function normalizeSaveXp(save) {
  if (!save?.progress) return save;
  const xp = cappedXp(save.progress.xp);
  if (xp === save.progress.xp) return save;
  return { ...save, progress: { ...save.progress, xp } };
}

function hasProgress(save, allowLegacyStarter = false) {
  const xp = Number(save.progress?.xp);
  // A starter from another device may predate the level 1 default or have received the level 40 grant.
  if (xp > levelXp(START_LEVEL) && xp !== levelXp(40) && !(allowLegacyStarter && xp === levelXp(25))) return true;
  const slots = saveSlots(save);
  return slots.length > 1 || save.echoes?.length > 0 || save.sparring?.length > 0
    || save.progress?.localBattleReceipts?.length > 0
    || ['wins', 'losses', 'draws'].some((result) => Number(save.record?.[result]) > 0)
    || slots.some((slot) => [slot?.mind?.rounds, slot?.mind?.combat, slot?.mind?.boutsTried, slot?.mind?.opt?.t, slot?.history?.length]
      .some((count) => Number(count) > 0));
}

export function wouldLoseProgress(incoming, saved) {
  if (!incoming || !saved) return false;
  const incomingXp = cappedXp(incoming.progress?.xp);
  const savedXp = cappedXp(saved.progress?.xp);
  // A save with less XP and a smaller roster is an older or separate copy.
  // Regular slot deletion preserves XP, including when the game caps levels.
  if (incomingXp < savedXp && saveSlots(incoming).length < saveSlots(saved).length) return true;
  return starterWouldReplaceProgress(incoming, saved, incomingXp < savedXp);
}

function starterWouldReplaceProgress(starter, saved, lessXp) {
  if (!hasProgress(saved)) return false;
  if (starter.pristine) return true;
  if (hasProgress(starter, true)) return false;
  if (lessXp) return true;
  // Resetting a mind or deleting a slot can leave a single untrained vessel.
  const savedSlots = saveSlots(saved);
  return !saveSlots(starter).some((slot) => {
    const id = slot?.vessel?.id;
    return id && savedSlots.some((savedSlot) => savedSlot?.vessel?.id === id);
  });
}
