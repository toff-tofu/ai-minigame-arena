import { WEAPONS, SPELLS, CLOAKS, ARENAS, KIND_NAMES } from '../sim/constants.js';

export const HORN_NAMES = {
  curl: 'Curled horns', spike: 'Goat horns', antler: 'Antlers',
  moth: 'Moth feelers', halo: 'Thorn halo', nub: 'Nubs', none: 'Bare',
};

// Plain names for unlock toasts and the path panel.
export function unlockName(kind, id) {
  if (kind === 'weapon') return WEAPONS[id]?.name;
  if (kind === 'spell') return `${SPELLS[id]?.name} spell`;
  if (kind === 'cloak') return CLOAKS[id]?.name;
  if (kind === 'kind') return `${KIND_NAMES[id]} vessels`;
  if (kind === 'arena') return ARENAS.find((a) => a.id === id)?.name;
  if (kind === 'horns') return HORN_NAMES[id] || 'Horns';
  if (kind === 'eyes') return `${id === 'glow' ? 'Hollow glow' : id[0].toUpperCase() + id.slice(1)} eyes`;
  if (kind === 'mark') return { eye: 'Third eye mark', runes: 'Rune mark', spots: 'Spots' }[id] || 'A mark';
  if (kind === 'wool') return 'A fur color';
  if (kind === 'cloakDye') return 'A cloak dye';
  return id;
}
