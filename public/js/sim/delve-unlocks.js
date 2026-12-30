// Which dungeons a player has opened. They open one at a time: beating a
// dungeon opens the next one. Players keep this with their other progress as
// { open, beaten }, where `open` counts how many dungeons past the first are
// open and `beaten` lists the ones they have beaten, even as a guest. Beating a
// dungeon also opens its strange side, which is listed in `beaten` once won.

import { DUNGEONS, DUNGEON_BY_ID } from './bestiary.js';

const depthOf = (id) => DUNGEONS.findIndex((D) => D.id === id);

// Older saves never recorded what a player had beaten, only the dungeon they
// last chose. That one stays open, along with every dungeon before it.
export function readDelveProgress(raw, lastChosen) {
  const open = Number.isInteger(raw?.open) ? raw.open : depthOf(lastChosen);
  const beaten = Array.isArray(raw?.beaten) ? raw.beaten : [];
  return {
    open: Math.max(0, Math.min(DUNGEONS.length - 1, open)),
    beaten: Object.keys(DUNGEON_BY_ID).filter((id) => beaten.includes(id)),
  };
}

export function dungeonOpen(delve, id) {
  const { of } = DUNGEON_BY_ID[id];
  return of ? dungeonFinished(delve, of) : depthOf(id) <= delve.open;
}

// Beaten, and not only as a guest: a guest's win does not count until they
// have opened what comes after it.
export function dungeonFinished(delve, id) {
  if (!delve.beaten.includes(id)) return false;
  const depth = depthOf(id);
  return depth < 0 || delve.open >= Math.min(depth + 1, DUNGEONS.length - 1);
}

// The dungeon to beat before this one opens.
export const dungeonBefore = (id) => DUNGEON_BY_ID[DUNGEON_BY_ID[id].of] || DUNGEONS[depthOf(id) - 1] || null;

export const strangeSideOf = (id) => DUNGEON_BY_ID[`strange-${id}`] || null;

export const deepestOpen = (delve) => DUNGEONS[delve.open];

// Marks a win. Returns the id of the dungeon it opened, or null. A guest in a
// friend's party can win somewhere they have not opened themselves. That win
// pays XP but opens nothing, so nobody is carried past a dungeon.
export function beatDungeon(delve, id) {
  if (!delve.beaten.includes(id)) delve.beaten.push(id);
  const depth = depthOf(id);
  if (depth !== delve.open || depth === DUNGEONS.length - 1) return null;
  delve.open += 1;
  return DUNGEONS[delve.open].id;
}

// The first win over a boss earns its hat, even as a guest. Returns the boss's
// id when the hat is new.
export function earnHat(progress, boss) {
  const hats = progress.hats ||= [];
  if (hats.includes(boss)) return null;
  hats.push(boss);
  return boss;
}
