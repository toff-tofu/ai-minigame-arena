// Shared game rules. Plain data only, so the browser, the training workers
// and the server all agree on every number.

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const DECIDE_EVERY = 3; // a mind thinks at 20 Hz and holds its choice between thoughts

export const ARENA_R = 520; // radius of the clearing; the closing ring starts here
export const EDGE_R = ARENA_R + 34; // trees stop anyone from leaving
export const BODY_R = 20;
export const MAX_HP = 160;
export const HEARTS = 5; // 160 health shown as five hearts of 32
export const MOVE_SPEED = 235;
export const ACCEL = 2600;
export const KNOCK_DECAY = 9; // per second
export const TURN_RATE = 8.5; // radians per second at full turn
export const SPIRIT_MAX = 100;
export const SPIRIT_START = 50;
export const SPIRIT_REGEN = 5; // per second
export const SPIRIT_PER_DMG = 0.55; // landing melee hits refills spirit

export const ROLL = { dur: 0.3, speed: 560, iframes: 0.24, cd: 0.5 };

// Each combo step: windup (telegraph), active (hitbox), recover (punishable).
export const WEAPONS = {
  sword: {
    name: 'Sword',
    blurb: 'Three quick cuts. The third one shoves.',
    reach: 74, arc: 1.95, moveMul: 1, slowDuring: 0.3,
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [
      { windup: 0.11, active: 0.07, recover: 0.19, dmg: 8, kb: 150, lunge: 170, stun: 0.16 },
      { windup: 0.10, active: 0.07, recover: 0.19, dmg: 8, kb: 150, lunge: 170, stun: 0.16 },
      { windup: 0.16, active: 0.09, recover: 0.30, dmg: 14, kb: 360, lunge: 230, stun: 0.28 },
    ],
  },
  hammer: {
    name: 'Hammer',
    blurb: 'Two slow, wide swings. The second cracks the ground.',
    reach: 96, arc: 2.6, moveMul: 0.92, slowDuring: 0.15,
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [
      { windup: 0.30, active: 0.10, recover: 0.36, dmg: 18, kb: 300, lunge: 110, stun: 0.30 },
      { windup: 0.36, active: 0.12, recover: 0.46, dmg: 26, kb: 480, lunge: 90, stun: 0.40, quake: 112 },
    ],
  },
  dagger: {
    name: 'Dagger',
    blurb: 'Four darting stabs that carry it forward.',
    reach: 54, arc: 1.25, moveMul: 1.08, slowDuring: 0.5,
    stats: { damage: 1, speed: 3, reach: 1 },
    combo: [
      { windup: 0.05, active: 0.05, recover: 0.11, dmg: 5, kb: 70, lunge: 210, stun: 0.12 },
      { windup: 0.05, active: 0.05, recover: 0.11, dmg: 5, kb: 70, lunge: 210, stun: 0.12 },
      { windup: 0.05, active: 0.05, recover: 0.11, dmg: 5, kb: 70, lunge: 210, stun: 0.12 },
      { windup: 0.08, active: 0.06, recover: 0.22, dmg: 9, kb: 240, lunge: 260, stun: 0.22 },
    ],
  },
};

export const SPELLS = {
  blast: {
    name: 'Blast', blurb: 'Charges, then fires a long beam straight ahead.',
    cost: 45, windup: 0.38, recover: 0.22, cd: 0.6, dmg: 22, kb: 320, length: 720, width: 26,
  },
  bloom: {
    name: 'Bloom', blurb: 'Marks the ground ahead. Thorns erupt a moment later.',
    cost: 45, windup: 0.18, recover: 0.2, cd: 0.6, dmg: 24, kb: 380, range: 160, radius: 82, delay: 0.6,
  },
  wall: {
    name: 'Wall', blurb: 'Raises a stone wall ahead that blocks steps, cuts and beams.',
    cost: 35, windup: 0.14, recover: 0.16, cd: 0.8, dmg: 10, kb: 300, range: 96, length: 176, thick: 24, life: 4.2, max: 2,
  },
  dash: {
    name: 'Dash', blurb: 'Bursts forward, untouchable, and rams whoever is in the way.',
    cost: 30, windup: 0.06, recover: 0.14, cd: 1.0, dmg: 16, kb: 300, speed: 1500, dur: 0.17,
  },
};

export const CLOAKS = {
  moth: { name: 'Moth cloak', blurb: 'Rolls travel farther and come back sooner.', rollDist: 1.3, rollCd: 0.75 },
  thorn: { name: 'Thorn cloak', blurb: 'Anyone who cuts it gets cut back.', thorns: 4 },
  ember: { name: 'Ember cloak', blurb: 'Spirit refills faster, so spells come more often.', spiritRegen: 1.7 },
  bell: { name: 'Bell cloak', blurb: 'Hard to shove or stagger, but a little slower.', kbMul: 0.55, stunMul: 0.65, speedMul: 0.94 },
  none: { name: 'No cloak', blurb: '', hidden: true },
};

export const LOOK = {
  horns: ['curl', 'spike', 'antler', 'moth', 'halo', 'nub', 'none'],
  ears: ['floppy', 'perky', 'tuft'],
  eyes: ['round', 'sleepy', 'bright', 'glow'],
  mark: ['moon', 'eye', 'runes', 'spots', 'none'],
  wool: ['#efe4d0', '#d8bd92', '#9a8c86', '#433746', '#c7875f', '#b5c6bb'],
  cloak: ['#a8243a', '#3d5c8c', '#4a6b39', '#6a3d7c', '#c08a2b', '#2f2934'],
};

export const DEFAULT_LOOK = { horns: 'curl', ears: 'floppy', eyes: 'round', mark: 'moon', wool: LOOK.wool[0], cloak: LOOK.cloak[0] };
export const DEFAULT_LOADOUT = { weapon: 'sword', spell: 'blast', cloak: 'moth' };

// What the player can praise or scold during training. `unit` is the reward
// scale used by the episode runner; sliders multiply it.
export const PRAISE = [
  { key: 'hit', label: 'Land hits', hint: 'Praise for every bit of damage it deals.' },
  { key: 'hurt', label: 'Avoid hits', hint: 'Scold for every bit of damage it takes.' },
  { key: 'face', label: 'Face the foe', hint: 'Praise for pointing its aim at the foe.' },
  { key: 'close', label: 'Close in', hint: 'Praise for staying near striking distance.' },
  { key: 'far', label: 'Keep distance', hint: 'Praise for staying at spell range, not too close.' },
  { key: 'dodge', label: 'Dodge in time', hint: 'Praise for rolling or dashing through an attack.' },
  { key: 'spell', label: 'Spell hits', hint: 'Extra praise when the spell does the damage.' },
  { key: 'inside', label: 'Stay inside the ring', hint: 'Scold for standing in the closing dark.' },
  { key: 'center', label: 'Hold the center', hint: 'Praise for standing near the middle.' },
  { key: 'mark', label: 'Hold the marked spot', hint: 'Praise for staying near the marker you plant. Only matters for cards that need a place.' },
  { key: 'herd', label: 'Drive the foe to the spot', hint: 'Praise when the foe is near the marker. Only matters for cards that need a place.' },
  { key: 'win', label: 'Win the bout', hint: 'A big reward for knocking the foe out.' },
  { key: 'care', label: 'Careful swings', hint: 'Scold for swinging at empty air.' },
];

export const PRAISE_MAX = 3;

export const DEFAULT_PRAISE = { hit: 2, hurt: 1.5, face: 1, close: 1, far: 0, dodge: 1, spell: 1, inside: 1.5, center: 0, mark: 0, herd: 0, win: 2, care: 0.5 };

// Strategy cards the player can give during a fight. Each card is its own praise
// profile; the mind learns to change its behavior when a card is active.
// Cards with `place: true` need a spot chosen on the ground when called.
export const CARD_SIGILS = ['fang', 'eye', 'star', 'moon', 'pin', 'flame', 'knot'];
const P = (o) => ({ hit: 1, hurt: 1, face: 1, close: 0, far: 0, dodge: 1, spell: 1, inside: 1.5, center: 0, mark: 0, herd: 0, win: 1, care: 0.5, ...o });
export const CARD_TEMPLATES = [
  { name: 'Press', sigil: 'fang', place: false, praise: P({ hit: 3, hurt: 0.5, close: 3, dodge: 0.5, spell: 0.5, inside: 1, win: 2, care: 0 }) },
  { name: 'Guard', sigil: 'eye', place: false, praise: P({ hit: 0.5, hurt: 3, far: 3, dodge: 2.5, win: 0.5 }) },
  { name: 'Hold here', sigil: 'pin', place: true, praise: P({ hit: 1.5, hurt: 1.5, close: 0.5, mark: 3 }) },
  { name: 'Drive there', sigil: 'flame', place: true, praise: P({ hit: 1.5, hurt: 0.5, close: 1.5, dodge: 0.5, herd: 3, win: 1.5, care: 0 }) },
  { name: 'Cast', sigil: 'star', place: false, praise: P({ hit: 0.5, face: 1.5, far: 2, spell: 3, care: 1.5 }) },
  { name: 'Hold center', sigil: 'moon', place: false, praise: P({ close: 0.5, spell: 0.5, inside: 2, center: 3 }) },
];
export const MAX_CARDS = 4;

// Online and practice fights: one life each, a closing ring, a time limit.
export const FIGHT = {
  intro: 3.2, // countdown before minds take control
  limit: 90, // seconds of fighting before time runs out
  ringStart: 20,
  ringEnd: 75,
  ringTo: 150,
  suddenDur: 9, // ring collapses to nothing after a tie
  burnDps: 12,
};
