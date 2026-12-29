import { WEAPONS, SPELLS, CLOAKS, ARENAS, KIND_NAMES } from '../sim/constants.js';

export const HORN_NAMES = {
  curl: 'Curled horns', spike: 'Goat horns', antler: 'Antlers',
  moth: 'Moth feelers', halo: 'Thorn halo', nub: 'Nubs', none: 'Bare',
};

// Every fur color and cloak dye in LOOK, for tooltips and screen readers.
export const COLOR_NAMES = {
  '#efe4d0': 'Cream', '#d8bd92': 'Sand', '#9a8c86': 'Stone gray', '#433746': 'Dusk purple', '#c7875f': 'Copper',
  '#b5c6bb': 'Pale sage', '#e08a4a': 'Fox orange', '#7a8a5c': 'Moss green', '#5b6f8c': 'Slate blue', '#2a2430': 'Soot black',
  '#a8243a': 'Crimson', '#3d5c8c': 'River blue', '#4a6b39': 'Forest green', '#6a3d7c': 'Plum purple', '#c08a2b': 'Old gold',
  '#2f2934': 'Charcoal', '#1f6b6b': 'Deep teal', '#8c4a2b': 'Rust brown', '#d0c8b8': 'Linen white', '#5a1830': 'Dark wine',
  '#a9dcec': 'Ice blue', '#e8b7c8': 'Blossom pink', '#7fb8a4': 'Meltwater green', '#6f8fd0': 'Rain blue', '#c9d86a': 'Moth green', '#f2d16b': 'Sun yellow',
  '#ff7a45': 'Ember orange', '#5f5bd6': 'Storm violet', '#d9822b': 'Harvest orange', '#8f3fae': 'Hollow purple', '#73808c': 'Ash gray', '#16224a': 'Midnight navy',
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
