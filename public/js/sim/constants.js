// Shared game rules. Plain data only, so the browser, the training workers
// and the server all agree on every number.

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const DECIDE_EVERY = 3; // a mind thinks at 20 Hz and holds its choice between thoughts

export const ARENA_R = 520; // radius of the clearing; the closing ring starts here
export const EDGE_R = ARENA_R + 34; // trees stop anyone from leaving
export const BODY_R = 20;
export const MAX_HP = 240;
export const HEARTS = 8; // 240 health shown as eight hearts of 30
// Training bouts are short, so vessels spar with less health there; the mind
// only ever sees health as a share of its maximum, so it carries over.
export const TRAIN_HP = 160;
export const MOVE_SPEED = 235;
export const ACCEL = 2600;
export const KNOCK_DECAY = 9; // per second
export const TURN_RATE = 8.5; // radians per second at full turn
export const SPIRIT_MAX = 100;
export const SPIRIT_START = 50;
export const SPIRIT_REGEN = 5; // per second
export const SPIRIT_PER_DMG = 0.55; // landing melee hits refills spirit


// Hits from thrown weapons on vessels farther away than this shove and stagger less.
export const THROWN = { from: 130, shove: 0.35, stagger: 0.35 };

// Each combo step: windup (telegraph), active (hitbox), recover (punishable).
export const WEAPONS = {
  sword: {
    name: 'Sword',
    blurb: 'Three quick cuts. The third one shoves.',
    reach: 74, arc: 1.95, moveMul: 1, slowDuring: 0.3,
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [
      { windup: 0.11, active: 0.07, recover: 0.17, dmg: 10, kb: 150, lunge: 170, stun: 0.16 },
      { windup: 0.10, active: 0.07, recover: 0.17, dmg: 10, kb: 150, lunge: 170, stun: 0.16 },
      { windup: 0.16, active: 0.09, recover: 0.28, dmg: 17, kb: 360, lunge: 230, stun: 0.28 },
    ],
  },
  hammer: {
    name: 'Hammer',
    blurb: 'Two slow, wide swings. The second cracks the ground.',
    reach: 96, arc: 2.6, moveMul: 0.92, slowDuring: 0.15,
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [
      { windup: 0.30, active: 0.10, recover: 0.36, dmg: 20, kb: 300, lunge: 110, stun: 0.30 },
      { windup: 0.36, active: 0.12, recover: 0.46, dmg: 29, kb: 480, lunge: 90, stun: 0.40, quake: 112 },
    ],
  },
  dagger: {
    name: 'Dagger',
    blurb: 'Four darting stabs that carry it forward.',
    reach: 54, arc: 1.25, moveMul: 1.05, slowDuring: 0.5,
    stats: { damage: 1, speed: 3, reach: 1 },
    combo: [
      { windup: 0.05, active: 0.05, recover: 0.15, dmg: 5, kb: 70, lunge: 210, stun: 0.12 },
      { windup: 0.05, active: 0.05, recover: 0.15, dmg: 5, kb: 70, lunge: 210, stun: 0.12 },
      { windup: 0.05, active: 0.05, recover: 0.15, dmg: 5, kb: 70, lunge: 210, stun: 0.12 },
      { windup: 0.08, active: 0.06, recover: 0.3, dmg: 7, kb: 240, lunge: 260, stun: 0.22 },
    ],
  },
  scythe: {
    name: 'Scythe',
    blurb: 'Two wide reaps. The second spins all the way around.',
    reach: 88, arc: 2.9, moveMul: 0.96, slowDuring: 0.25,
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.16, active: 0.10, recover: 0.26, dmg: 17, kb: 200, lunge: 120, stun: 0.2 },
      { windup: 0.21, active: 0.16, recover: 0.40, dmg: 24, kb: 340, lunge: 40, stun: 0.3, spin: true },
    ],
  },
  spear: {
    name: 'Spear',
    blurb: 'Three long, narrow thrusts. Strikes from far away, but only straight ahead.',
    reach: 122, arc: 0.62, moveMul: 1, slowDuring: 0.35,
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.13, active: 0.07, recover: 0.2, dmg: 10, kb: 170, lunge: 60, stun: 0.14 },
      { windup: 0.13, active: 0.07, recover: 0.2, dmg: 10, kb: 170, lunge: 60, stun: 0.14 },
      { windup: 0.2, active: 0.09, recover: 0.32, dmg: 15, kb: 380, lunge: 150, stun: 0.26 },
    ],
  },
  // ---- Higher-level weapons. Each one carries a `special` that sim.js and
  // arcana.js read to give it a mechanic of its own.
  flail: {
    name: 'Flail',
    blurb: 'A spiked ball on a chain. Only the ball bites: hits at the far end crush and stagger, hits up close barely sting.',
    reach: 108, arc: 2.3, moveMul: 0.95, slowDuring: 0.3, special: 'tipper', tip: { from: 0.58, mul: 1.8, low: 0.55, stun: 0.5 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [
      { windup: 0.2, active: 0.1, recover: 0.26, dmg: 11, kb: 200, lunge: 60, stun: 0.18 },
      { windup: 0.2, active: 0.1, recover: 0.26, dmg: 11, kb: 200, lunge: 60, stun: 0.18 },
      { windup: 0.28, active: 0.13, recover: 0.4, dmg: 16, kb: 380, lunge: 40, stun: 0.24, spin: true },
    ],
  },
  sickles: {
    name: 'Sickles',
    blurb: 'Twin hooked blades. Every cut opens a bleeding wound; the fourth cut tears three or more wounds open at once.',
    reach: 58, arc: 1.7, moveMul: 1.06, slowDuring: 0.5, special: 'bleed', bleed: { max: 5, dps: 1.6, dur: 3.6, rupture: 6, per: 3, need: 3 },
    stats: { damage: 2, speed: 3, reach: 1 },
    combo: [
      { windup: 0.06, active: 0.05, recover: 0.16, dmg: 3.5, kb: 60, lunge: 190, stun: 0.12 },
      { windup: 0.06, active: 0.05, recover: 0.16, dmg: 3.5, kb: 60, lunge: 190, stun: 0.12 },
      { windup: 0.06, active: 0.05, recover: 0.16, dmg: 3.5, kb: 60, lunge: 190, stun: 0.12 },
      { windup: 0.12, active: 0.06, recover: 0.32, dmg: 4.5, kb: 260, lunge: 240, stun: 0.24, rupture: true },
    ],
  },
  whip: {
    name: 'Whip',
    blurb: 'A long cracking lash that steals spirit with every hit. The second crack wraps the foe and yanks them to your feet.',
    reach: 150, arc: 0.95, moveMul: 1, slowDuring: 0.4, special: 'whip', steal: 12,
    stats: { damage: 1, speed: 2, reach: 3 },
    combo: [
      { windup: 0.16, active: 0.07, recover: 0.22, dmg: 10, kb: 120, lunge: 20, stun: 0.16 },
      { windup: 0.24, active: 0.08, recover: 0.34, dmg: 13, kb: 0, lunge: 0, stun: 0.4, yank: true },
    ],
  },
  bow: {
    name: 'Longbow',
    blurb: 'Looses arrows instead of swinging. Arrows hit harder the farther they fly, and stone walls stop them.',
    reach: 430, arc: 0.24, moveMul: 0.92, slowDuring: 0.2, special: 'bow', ranged: true, arrow: { speed: 900, range: 640, grow: 1 / 380, maxMul: 2.1 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.24, active: 0.05, recover: 0.2, dmg: 6, kb: 120, lunge: -50, stun: 0.12 },
      { windup: 0.52, active: 0.05, recover: 0.36, dmg: 9, kb: 260, lunge: -110, stun: 0.24, heavy: true },
    ],
  },
  chakram: {
    name: 'Chakram',
    blurb: 'Throws a ring blade that cuts on the way out and again on the way back. Until you catch it you have nothing to swing.',
    reach: 300, arc: 0.3, moveMul: 0.95, slowDuring: 0.3, special: 'chakram', ranged: true, chakram: { out: 300, speed: 720, back: 860, catchSpirit: 10, backMul: 1.1 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.16, active: 0.05, recover: 0.3, dmg: 6.5, kb: 160, lunge: 30, stun: 0.16 },
    ],
  },
  lantern: {
    name: 'Lantern',
    blurb: 'A swinging grave-lantern. Every swing spills witchfire where it lands, and foes who stand in it burn.',
    reach: 82, arc: 2.2, moveMul: 0.98, slowDuring: 0.3, special: 'lantern', flame: { r: 46, life: 3.2, dps: 11, max: 3 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [
      { windup: 0.18, active: 0.09, recover: 0.26, dmg: 10, kb: 180, lunge: 110, stun: 0.18 },
      { windup: 0.24, active: 0.1, recover: 0.34, dmg: 13, kb: 300, lunge: 90, stun: 0.24 },
    ],
  },
  rapier: {
    name: 'Rapier',
    blurb: 'Fast, narrow lunges. Each hit in a row sharpens the next; take any hurt or stab the air and the flourish breaks.',
    reach: 96, arc: 0.75, moveMul: 1.05, slowDuring: 0.55, special: 'flourish', flourish: { max: 6, per: 0.17, whiffLoss: 2, keep: 4 },
    stats: { damage: 1, speed: 3, reach: 2 },
    combo: [
      { windup: 0.09, active: 0.05, recover: 0.15, dmg: 6, kb: 90, lunge: 230, stun: 0.14 },
      { windup: 0.09, active: 0.05, recover: 0.15, dmg: 6, kb: 90, lunge: 230, stun: 0.14 },
      { windup: 0.14, active: 0.06, recover: 0.28, dmg: 9, kb: 260, lunge: 280, stun: 0.22 },
    ],
  },
  anchor: {
    name: 'Anchor',
    blurb: 'A ship\'s anchor on a rusted chain. The second blow chains the foe to the ground where they stand: they cannot stray far for three seconds.',
    reach: 100, arc: 2.0, moveMul: 0.92, slowDuring: 0.12, special: 'anchor', tether: { len: 96, life: 3, root: 0.5 },
    stats: { damage: 3, speed: 1, reach: 2 },
    combo: [
      { windup: 0.23, active: 0.1, recover: 0.32, dmg: 21, kb: 260, lunge: 100, stun: 0.28 },
      { windup: 0.31, active: 0.12, recover: 0.44, dmg: 28, kb: 120, lunge: 80, stun: 0.3, tether: true },
    ],
  },
  mirror: {
    name: 'Mirror blade',
    blurb: 'Every cut leaves its reflection hanging in the air. Half a heartbeat later the reflection cuts again, right where you swung.',
    reach: 80, arc: 2.0, moveMul: 1, slowDuring: 0.35, special: 'mirror', echo: { delay: 0.48, mul: 0.8 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [
      { windup: 0.12, active: 0.07, recover: 0.2, dmg: 9, kb: 130, lunge: 150, stun: 0.15 },
      { windup: 0.12, active: 0.07, recover: 0.2, dmg: 9, kb: 130, lunge: 150, stun: 0.15 },
      { windup: 0.18, active: 0.09, recover: 0.32, dmg: 15, kb: 320, lunge: 190, stun: 0.26 },
    ],
  },
  maul: {
    name: 'Eclipse maul',
    blurb: 'A maul of black star-iron. Its second blow tears a small void into the ground that drags everyone near into it, then implodes.',
    reach: 96, arc: 2.4, moveMul: 0.9, slowDuring: 0.15, special: 'void', void: { r: 150, pull: 250, life: 1.05, dmg: 18, core: 80 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [
      { windup: 0.27, active: 0.1, recover: 0.36, dmg: 20, kb: 300, lunge: 110, stun: 0.3 },
      { windup: 0.34, active: 0.12, recover: 0.5, dmg: 27, kb: 120, lunge: 80, stun: 0.34, void: true },
    ],
  },
  // ---- Deep weapons (levels 52 to 88).
  cleaver: {
    name: 'Cleaver',
    blurb: 'A butcher\'s cleaver as long as an arm. It cuts every foe in its arc, and each extra body it bites through makes the blow land harder.',
    reach: 84, arc: 2.5, moveMul: 0.96, slowDuring: 0.24, special: 'cleave', cleave: { per: 0.35 },
    stats: { damage: 3, speed: 2, reach: 2 },
    combo: [
      { windup: 0.17, active: 0.09, recover: 0.28, dmg: 18, kb: 220, lunge: 120, stun: 0.22 },
      { windup: 0.23, active: 0.1, recover: 0.38, dmg: 24, kb: 340, lunge: 130, stun: 0.3 },
    ],
  },
  harpoon: {
    name: 'Harpoon',
    blurb: 'Throws a barbed harpoon down a line. If it sticks, the next swing reels the foe in on the rope and stabs them as they arrive.',
    reach: 360, arc: 0.3, moveMul: 0.95, slowDuring: 0.3, special: 'harpoon', ranged: true, harpoon: { speed: 980, range: 380, hold: 3.2, reelDmg: 14 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.2, active: 0.06, recover: 0.24, dmg: 10, kb: 60, lunge: 20, stun: 0.2 },
    ],
  },
  censer: {
    name: 'Censer',
    blurb: 'A swinging thurible on a chain. Every swing leaves a cloud of incense that slows foes and slowly mends allies standing in it.',
    reach: 92, arc: 2.3, moveMul: 1, slowDuring: 0.3, special: 'censer', incense: { r: 70, life: 3.4, slow: 0.62, heal: 6, max: 3 },
    stats: { damage: 1, speed: 2, reach: 2 },
    combo: [
      { windup: 0.16, active: 0.09, recover: 0.24, dmg: 8, kb: 150, lunge: 90, stun: 0.16 },
      { windup: 0.22, active: 0.11, recover: 0.32, dmg: 10, kb: 240, lunge: 60, stun: 0.22, spin: true },
    ],
  },
  sling: {
    name: 'Sling',
    blurb: 'Whirls and lobs a stone over everything in the way. It lands on the marked spot a moment later and staggers whoever stands there.',
    reach: 380, arc: 0.4, moveMul: 0.94, slowDuring: 0.35, special: 'sling', ranged: true, sling: { min: 120, max: 380, flight: 0.55, r: 46 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [
      { windup: 0.3, active: 0.05, recover: 0.26, dmg: 16, kb: 260, lunge: -20, stun: 0.34 },
    ],
  },
  gong: {
    name: 'Temple gong',
    blurb: 'A bronze gong on a pole. Every strike throws the foe a long way, and a foe slammed into a pillar, wall or the trees takes a second crash.',
    reach: 90, arc: 2.2, moveMul: 0.93, slowDuring: 0.14, special: 'gong', crash: { dmg: 18, stun: 0.6, window: 0.5 },
    stats: { damage: 2, speed: 1, reach: 2 },
    combo: [
      { windup: 0.2, active: 0.1, recover: 0.36, dmg: 19, kb: 640, lunge: 90, stun: 0.24 },
      { windup: 0.27, active: 0.12, recover: 0.48, dmg: 25, kb: 900, lunge: 80, stun: 0.3 },
    ],
  },
  stormlance: {
    name: 'Storm lance',
    blurb: 'A lance that holds a thunderhead. Each hit arcs lightning to two more foes nearby; with no one else to jump to, every third hit strikes twice.',
    reach: 112, arc: 0.7, moveMul: 1, slowDuring: 0.35, special: 'chain', chain: { jumps: 2, range: 230, mul: 0.6, charge: 3 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.13, active: 0.07, recover: 0.2, dmg: 10, kb: 160, lunge: 120, stun: 0.15 },
      { windup: 0.13, active: 0.07, recover: 0.2, dmg: 10, kb: 160, lunge: 120, stun: 0.15 },
      { windup: 0.2, active: 0.09, recover: 0.32, dmg: 14, kb: 320, lunge: 170, stun: 0.26 },
    ],
  },
  fangs: {
    name: 'Venom fangs',
    blurb: 'A pair of snake fangs worn on the knuckles. Each bite leaves venom that slows the foe and makes every hit on them land harder.',
    reach: 56, arc: 1.5, moveMul: 1.07, slowDuring: 0.5, special: 'venom', venom: { max: 5, slow: 0.06, amp: 0.05, dur: 4 },
    stats: { damage: 1, speed: 3, reach: 1 },
    combo: [
      { windup: 0.06, active: 0.05, recover: 0.15, dmg: 5, kb: 70, lunge: 200, stun: 0.12 },
      { windup: 0.06, active: 0.05, recover: 0.15, dmg: 5, kb: 70, lunge: 200, stun: 0.12 },
      { windup: 0.1, active: 0.06, recover: 0.26, dmg: 8, kb: 220, lunge: 240, stun: 0.2 },
    ],
  },
  crescent: {
    name: 'Crescent glaive',
    blurb: 'A moon-bladed glaive. Its sweeps send a pale crescent sailing ahead that widens as it flies and cuts everyone it passes through.',
    reach: 90, arc: 2.1, moveMul: 0.98, slowDuring: 0.3, special: 'crescent', wave: { speed: 560, range: 460, w0: 36, w1: 110, mul: 0.6 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.16, active: 0.08, recover: 0.24, dmg: 10, kb: 180, lunge: 110, stun: 0.18 },
      { windup: 0.22, active: 0.1, recover: 0.36, dmg: 13, kb: 300, lunge: 100, stun: 0.26, wave: true },
    ],
  },
  coffin: {
    name: 'Coffin lid',
    blurb: 'A coffin lid carried like a shield. While it swings, blows from the front lose most of their bite, and the second bash knocks the foe flat.',
    reach: 70, arc: 1.9, moveMul: 0.92, slowDuring: 0.22, special: 'bulwark', guard: { mul: 0.4, arc: 1.2 },
    stats: { damage: 2, speed: 2, reach: 1 },
    combo: [
      { windup: 0.16, active: 0.08, recover: 0.24, dmg: 12, kb: 260, lunge: 140, stun: 0.2 },
      { windup: 0.24, active: 0.1, recover: 0.36, dmg: 16, kb: 420, lunge: 150, stun: 0.55 },
    ],
  },
  kusari: {
    name: 'Kusarigama',
    blurb: 'A sickle on a weighted chain. Two quick cuts, then it whirls the chain around itself, cutting everything close again and again while it walks.',
    reach: 96, arc: 1.8, moveMul: 1.02, slowDuring: 0.45, special: 'whirl', whirl: { dur: 0.95, every: 0.19, dmg: 6, r: 104 },
    stats: { damage: 2, speed: 3, reach: 2 },
    combo: [
      { windup: 0.1, active: 0.06, recover: 0.16, dmg: 8, kb: 120, lunge: 150, stun: 0.14 },
      { windup: 0.1, active: 0.06, recover: 0.16, dmg: 8, kb: 120, lunge: 150, stun: 0.14 },
      { windup: 0.16, active: 0.06, recover: 0.4, dmg: 8, kb: 180, lunge: 40, stun: 0.16, spin: true, whirl: true },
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
    cost: 42, windup: 0.18, recover: 0.2, cd: 0.6, dmg: 28, kb: 400, range: 170, radius: 88, delay: 0.55,
  },
  wall: {
    name: 'Wall', blurb: 'Raises a stone wall ahead that blocks steps, cuts and beams.',
    cost: 32, windup: 0.14, recover: 0.16, cd: 1.2, dmg: 9, kb: 340, range: 96, length: 186, thick: 24, life: 4.6, max: 2,
  },
  dash: {
    name: 'Dash', blurb: 'Bursts forward, untouchable, and rams whoever is in the way.',
    cost: 36, windup: 0.06, recover: 0.14, cd: 1.4, dmg: 15, kb: 330, speed: 1500, dur: 0.18,
  },
  seeker: {
    name: 'Seekers', blurb: 'Looses three slow wisps that curve after the foe.',
    cost: 44, windup: 0.26, recover: 0.26, cd: 1.8, dmg: 6, kb: 80, count: 3, spread: 0.42, speed: 320, turn: 1.7, life: 2.1, radius: 9,
  },
  grasp: {
    name: 'Grasp', blurb: 'A tendril lashes ahead and drags whoever it catches to your feet.',
    cost: 36, windup: 0.2, recover: 0.26, cd: 1.4, dmg: 8, length: 340, width: 30, stun: 0.38,
  },
  mend: {
    name: 'Mend', blurb: 'Kneels for a long moment, then knits its own wounds closed and heals every ally close by. A hit cancels it.',
    cost: 46, windup: 0.55, recover: 0.2, cd: 2.4, heal: 78, allyHeal: 58, r: 240,
  },
  // ---- Higher-level spells. Most of them leave something in the world (see arcana.js).
  frost: {
    name: 'Rime', blurb: 'A cone of frost that slows. Anyone already slowed is frozen solid instead.',
    cost: 34, windup: 0.2, recover: 0.2, cd: 0.7, dmg: 9, kb: 90, range: 230, half: 0.55, slow: 0.5, slowFor: 3, freezeDmg: 18, freeze: 1.1,
  },
  swap: {
    name: 'Swap', blurb: 'Trades places with the first foe along a long line ahead. Good for throwing them into the dark.',
    cost: 28, windup: 0.16, recover: 0.2, cd: 0.9, length: 540, width: 34, daze: 0.5,
  },
  totem: {
    name: 'Totem', blurb: 'Plants a bone totem just behind it that shoots at the nearest foe for seven seconds. A foe who walks into it knocks it over.',
    cost: 46, windup: 0.24, recover: 0.2, cd: 1, range: -48, life: 6, every: 1.1, sight: 400, dmg: 5, kb: 120, speed: 430, r: 26,
  },
  hush: {
    name: 'Hush', blurb: 'A slow moth of silence. Whoever it touches cannot cast for a while and loses spirit to you.',
    cost: 30, windup: 0.18, recover: 0.2, cd: 0.8, dmg: 5, speed: 380, life: 1.7, radius: 14, silence: 3.5, steal: 25,
  },
  well: {
    name: 'Gravity well', blurb: 'Opens a well ahead that drags foes toward its heart, then collapses on whoever is still inside.',
    cost: 44, windup: 0.22, recover: 0.2, cd: 1.2, range: 220, r: 165, pull: 175, life: 1.8, dmg: 17, kb: 320, core: 72,
  },
  rewind: {
    name: 'Rewind', blurb: 'Leaves an hourglass where it stands. Three seconds later it snaps back there and gets back half the health it lost meanwhile.',
    cost: 30, windup: 0.12, recover: 0.12, cd: 1.6, delay: 3, back: 0.5,
  },
  ricochet: {
    name: 'Ricochet', blurb: 'A spark that bounces off walls and the edge of the ring, hitting harder after every bounce.',
    cost: 36, windup: 0.2, recover: 0.2, cd: 0.7, dmg: 10, per: 5, bounces: 4, speed: 640, life: 3, radius: 11, kb: 200,
  },
  leech: {
    name: 'Leech', blurb: 'Hooks a blood tether into a foe ahead and drinks from them while you stay close. Walls and distance snap it.',
    cost: 44, windup: 0.2, recover: 0.2, cd: 1.8, range: 360, half: 0.5, life: 3, dps: 5, slow: 0.82, snap: 440,
  },
  cage: {
    name: 'Thorn cage', blurb: 'Raises a ring of thorns around the foe. Crossing it, in or out, cuts and throws you back.',
    cost: 36, windup: 0.26, recover: 0.2, cd: 1.2, range: 300, half: 0.75, r: 115, life: 4, dmg: 18, ahead: 200,
  },
  pact: {
    name: 'Blood pact', blurb: 'Pays a heart of its own health. Its next four weapon hits strike much harder and drink back half the damage.',
    cost: 10, windup: 0.3, recover: 0.16, cd: 2, price: 30, hits: 4, mul: 1.75, drink: 0.5, last: 9,
  },
  // ---- Deep spells (levels 54 to 86).
  blink: {
    name: 'Blink', blurb: 'Steps through a fold in the air to a spot ahead. The afterimage it leaves behind bursts a moment later.',
    cost: 30, windup: 0.12, recover: 0.12, cd: 1, range: 230, delay: 0.6, r: 80, dmg: 16, kb: 260,
  },
  meteor: {
    name: 'Meteor', blurb: 'Calls a burning stone down on a spot ahead. It lands hard after a long red warning and leaves the ground on fire.',
    cost: 48, windup: 0.3, recover: 0.2, cd: 1.2, range: 300, delay: 1.1, r: 96, dmg: 34, kb: 420, burn: { r: 70, life: 2.6, dps: 9 },
  },
  link: {
    name: 'Soul link', blurb: 'Binds its soul to the foe ahead. For four seconds, half of every hurt it takes is also dealt to the linked foe.',
    cost: 40, windup: 0.18, recover: 0.2, cd: 2, range: 380, half: 0.6, life: 4, share: 0.5, snap: 520,
  },
  ward: {
    name: 'Ward', blurb: 'Draws a warding circle around itself. Allies inside take less hurt, and foes inside are slowed and singed.',
    cost: 42, windup: 0.24, recover: 0.2, cd: 1.4, r: 150, life: 4, guard: 0.7, slow: 0.7, dps: 3.5,
  },
  gale: {
    name: 'Gale', blurb: 'A howling gust in a wide cone. It hurls foes away and turns their arrows, bolts and wisps around to fly back at them.',
    cost: 34, windup: 0.22, recover: 0.2, cd: 1, range: 300, half: 0.7, dmg: 13, kb: 760, stun: 0.3,
  },
};

export const CLOAKS = {
  moth: { name: 'Moth cloak', blurb: 'Light as dust: it walks a little faster.', speedMul: 1.08 },
  thorn: { name: 'Thorn cloak', blurb: 'Anyone who cuts it gets cut back.', thorns: 4 },
  ember: { name: 'Ember cloak', blurb: 'Spirit refills faster, so spells come more often.', spiritRegen: 1.7 },
  bell: { name: 'Bell cloak', blurb: 'Hard to shove or stagger, but a little slower.', kbMul: 0.55, stunMul: 0.65, speedMul: 0.94 },
  raven: { name: 'Raven cloak', blurb: 'Every hit it lands gives back twice the spirit.', spiritOnHit: 2 },
  bone: { name: 'Bone cloak', blurb: 'Hits lose some of their bite, but it walks a little slower.', dmgMul: 0.86, speedMul: 0.95 },
  tide: { name: 'Tide cloak', blurb: 'Slowly mends whenever it has gone a few seconds unhurt.', regen: 2.2, regenAfter: 3 },
  star: { name: 'Star cloak', blurb: 'Spells cost a fifth less spirit.', spellCost: 0.8 },
  ash: { name: 'Ash cloak', blurb: 'Shrugs off most of the closing dark.', burnMul: 0.4 },
  // ---- Deep cloaks (levels 51 to 90). Each one bends a rule of the fight.
  mirror: { name: 'Mirror cloak', blurb: 'Sewn with shards of looking glass. Once every six seconds it turns a blow aside completely and sends the hurt back to whoever struck.', fx: 'mirror', mirror: { cd: 6 } },
  hourglass: { name: 'Hourglass cloak', blurb: 'When it drops below half health, time thickens around it: every foe close by crawls at half speed for a few seconds.', fx: 'hourglass', hourglass: { r: 280, slow: 0.5, dur: 2.8, cd: 12 } },
  wisp: { name: 'Wisp cloak', blurb: 'A will-o\'-wisp circles it and zaps the nearest foe within reach every second or so.', fx: 'wisp', wisp: { r: 170, every: 1.15, dmg: 5 } },
  plague: { name: 'Plague cloak', blurb: 'Rotten herbs and a beaked hood. Foes who stand close breathe its miasma and sicken.', fx: 'plague', plague: { r: 96, dps: 3.2 } },
  glass: { name: 'Glass cloak', blurb: 'Thin as a soap bubble. It hits a third harder, and breaks a quarter easier.', fx: 'glass', dealMul: 1.32, dmgMul: 1.25 },
  phoenix: { name: 'Phoenix cloak', blurb: 'Once a fight, a blow that would knock it out instead burns it back to its feet with two hearts, scorching everyone close.', fx: 'phoenix', phoenix: { hp: 60, r: 130, dmg: 18 } },
  vampire: { name: 'Vampire cloak', blurb: 'High-collared and blood-lined. It drinks back an eighth of every hurt it deals.', fx: 'vampire', lifesteal: 0.125 },
  wolf: { name: 'Wolf pelt', blurb: 'The more it bleeds, the wilder it gets: at its last heart it hits half again as hard and runs faster.', fx: 'wolf', fury: { dmg: 0.5, speed: 0.14 } },
  shell: { name: 'Snail shell', blurb: 'A coiled shell on its back. Standing still for a moment hardens it, halving every hurt until it moves.', fx: 'shell', shell: { after: 0.7, mul: 0.5 }, speedMul: 0.96 },
  dice: { name: 'Gambler\'s cloak', blurb: 'Lined with knucklebone dice. Every hit it lands is a roll: sometimes triple, sometimes half.', fx: 'dice', dice: { high: 3, low: 0.5 } },
  storm: { name: 'Storm cloak', blurb: 'Crackles like the air before rain. Every fourth hit it lands calls lightning down on the foe.', fx: 'storm', storm: { every: 4, dmg: 14 } },
  ghost: { name: 'Ghost cloak', blurb: 'Half there. It drifts through other bodies and stone walls as if they were mist, and moves a little faster.', fx: 'ghost', ghost: true, speedMul: 1.05 },
  echo: { name: 'Echo cloak', blurb: 'Whispers its spells back to it. Spells charge faster and come back from cooldown in half the time.', fx: 'echo', spellCd: 0.5, castMul: 0.75 },
  lodestone: { name: 'Lodestone cloak', blurb: 'Iron-weighted and humming. Foes nearby are dragged slowly toward it, whether they like it or not.', fx: 'lodestone', lodestone: { r: 300, pull: 46 } },
  hoarfrost: { name: 'Hoarfrost cloak', blurb: 'Rimed with frost. Anyone who strikes it with a weapon is chilled and slowed for a moment.', fx: 'hoarfrost', hoarfrost: { slow: 0.62, dur: 1.6 } },
  banner: { name: 'Herald\'s banner', blurb: 'A war banner on its back. Allies close by hit harder and refill spirit faster. Worth little alone.', fx: 'banner', banner: { r: 280, dmg: 0.18, spirit: 1.4 } },
  oak: { name: 'Oak cloak', blurb: 'Bark and roots. Nothing slows, roots, chains or staggers it for long, but it walks a little heavier.', fx: 'oak', oak: true, stunMul: 0.25, speedMul: 0.95 },
  candle: { name: 'Candle cloak', blurb: 'Dripping with lit wax. It burns brighter as the fight wears on, hitting harder every few seconds.', fx: 'candle', candle: { per: 0.012, every: 1, max: 0.45 } },
  martyr: { name: 'Martyr cloak', blurb: 'Stitched with prayers. When it is knocked out it bursts, tearing into every foe close by.', fx: 'martyr', martyr: { r: 160, dmg: 46 } },
  void: { name: 'Void cloak', blurb: 'Stars swim in its folds. Spells cost no spirit at all, but every cast takes a bite of its health instead.', fx: 'void', bloodCast: 0.45 },
  none: { name: 'No cloak', blurb: '', hidden: true },
};

// ---- The abyss kit (levels 92 to 199). Every item here has a mechanic of its
// own (see abyss.js): none of them is a retuned older item. Three of the
// weapons are throwers that lob over everything in the way.
const TAU_C = Math.PI * 2;
const step = (windup, active, recover, dmg, kb, lunge, stun, more = {}) => ({ windup, active, recover, dmg, kb, lunge, stun, ...more });
Object.assign(WEAPONS, {
  bonesaw: {
    name: 'Bonesaw', blurb: 'A toothed saw that revs while it bites. Hold it on a foe and every tooth bites harder than the last. Touch stone and it jams, kicking you back.',
    reach: 72, arc: 1.3, moveMul: 0.97, slowDuring: 0.45, special: 'saw', saw: { every: 0.11, base: 2, per: 1, max: 7, cone: 0.62 },
    stats: { damage: 3, speed: 2, reach: 1 },
    combo: [step(0.14, 0.56, 0.3, 4, 30, 60, 0.1, { saw: true })],
  },
  gaff: {
    name: 'Whalebone gaff', blurb: 'Throws a hook on a line. It hauls YOU to whatever it bites: a foe, a pillar, a wall or the trees. Arrive at a foe and you kick them away.',
    reach: 340, arc: 0.3, moveMul: 0.96, slowDuring: 0.3, special: 'grapple', ranged: true, hook: { speed: 1150, range: 340, kick: 8, kickKb: 460 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [step(0.22, 0.05, 0.5, 4.5, 0, 0, 0.2)],
  },
  thurible: {
    name: 'Ember thurible', blurb: 'Every hit leaves a live coal on the foe that smolders. Coals leap to other foes who stand close. The second swing on three coals makes them flare.',
    reach: 86, arc: 2.2, moveMul: 1, slowDuring: 0.3, special: 'ember', ember: { max: 5, dur: 5, dps: 1.4, spread: 110, flare: 7, need: 3 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [step(0.14, 0.08, 0.24, 11, 150, 80, 0.16), step(0.19, 0.1, 0.32, 15, 260, 60, 0.22, { flare: true })],
  },
  starsling: {
    name: 'Star sling', blurb: 'Lobs a star over everything. Where it lands it breaks into four shards that skate out along the ground in a cross. Each throw turns the cross.',
    reach: 420, arc: 0.4, moveMul: 0.93, slowDuring: 0.35, special: 'starsling', ranged: true, lob: { min: 110, max: 420, flight: 0.48, r: 40, shard: { speed: 540, life: 0.3, dmg: 6 } },
    stats: { damage: 2, speed: 1, reach: 3 },
    combo: [step(0.3, 0.05, 0.3, 11, 200, -20, 0.25)],
  },
  wardrum: {
    name: 'War drum', blurb: 'Beat it in time. A blow on the beat sends a shockwave rolling out from you, and every beat in a row makes the wave wider and harder. Off the beat it barely thumps.',
    reach: 64, arc: 1.8, moveMul: 0.96, slowDuring: 0.4, special: 'drum', drum: { period: 0.55, window: 0.17, max: 4, r0: 110, rPer: 34, dmg: 7, dmgPer: 3 },
    stats: { damage: 2, speed: 2, reach: 1 },
    combo: [step(0.1, 0.06, 0.2, 6, 120, 40, 0.12), step(0.1, 0.06, 0.2, 6, 120, 40, 0.12)],
  },
  trident: {
    name: 'Thunder trident', blurb: 'Hurl it and it sticks in the ground as a lightning rod that zaps foes nearby. Attack again to call a bolt down on the rod; the trident comes home with the thunder.',
    reach: 300, arc: 0.3, moveMul: 0.93, slowDuring: 0.3, special: 'rod', ranged: true, rod: { speed: 900, range: 300, life: 7, every: 1.0, zap: 3, zapR: 170, strike: 9, strikeR: 92 },
    stats: { damage: 3, speed: 2, reach: 3 },
    combo: [step(0.2, 0.05, 0.32, 7, 160, 0, 0.2)],
  },
  scorpion: {
    name: 'Scorpion tail', blurb: 'The tail arcs over everything and stings a red mark ahead. The sting is a fuse: three seconds later it bursts for more the more the foe was hurt meanwhile.',
    reach: 120, arc: 0.5, moveMul: 1.04, slowDuring: 0.4, special: 'sting', sting: { at: 104, delay: 0.24, r: 30, fuse: 3, base: 15, share: 0.6, cap: 42 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [step(0.26, 0.05, 0.3, 17, 60, 0, 0.15)],
  },
  sunglaive: {
    name: 'Sun glaive', blurb: 'Hurls the glaive to a spot, where it hangs and circles like a small sun for two seconds, cutting anyone near its ring. The very middle is safe.',
    reach: 260, arc: 0.3, moveMul: 0.95, slowDuring: 0.3, special: 'sun', ranged: true, sun: { speed: 820, range: 260, park: 2.2, orbit: 58, spin: 12, cut: 4.5, every: 0.25 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [step(0.2, 0.05, 0.4, 6, 80, 0, 0.12)],
  },
  tombdoor: {
    name: 'Tomb door', blurb: 'The first blow plants the door upright as a wall. The next blow kicks the door: it slides away, carrying foes with it and crushing them on anything it hits.',
    reach: 80, arc: 1.6, moveMul: 0.9, slowDuring: 0.22, special: 'door', door: { len: 92, thick: 16, life: 5, kickR: 150, speed: 780, slide: 0.46, hit: 16, crush: 22 },
    stats: { damage: 3, speed: 1, reach: 1 },
    combo: [step(0.2, 0.08, 0.3, 14, 260, 100, 0.2), step(0.3, 0.1, 0.4, 14, 300, 60, 0.3, { door: true })],
  },
  moonchain: {
    name: 'Moon chain', blurb: 'The second blow binds you and the foe on one chain. Stray too far and the chain hauls you together. Every hit after that shortens it.',
    reach: 110, arc: 1.4, moveMul: 1, slowDuring: 0.4, special: 'moon', moon: { len: 170, min: 70, shorten: 26, life: 3.6, bonus: 4 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [step(0.12, 0.06, 0.2, 10, 100, 90, 0.14), step(0.18, 0.08, 0.34, 13, 0, 50, 0.2, { bind: true })],
  },
  nightmaul: {
    name: 'Night maul', blurb: 'One swing, then a leap: the second blow throws you through the air onto a marked spot ahead, and you land in a crater that hurls everyone out.',
    reach: 96, arc: 2.4, moveMul: 0.9, slowDuring: 0.15, special: 'leap', leap: { range: 190, time: 0.42, r: 96, dmg: 25 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [step(0.3, 0.1, 0.36, 20, 280, 110, 0.3), step(0.25, 0.05, 0.45, 0, 0, 0, 0.45, { leap: true })],
  },
  hexlantern: {
    name: 'Hex lantern', blurb: 'Casts a cone of green light where you face. Foes who stand in it gather hexes; at three the hex closes on them, silencing and slowing. The second swing flares the light far.',
    reach: 78, arc: 2.0, moveMul: 1, slowDuring: 0.35, special: 'hex', hex: { len: 210, far: 360, flareT: 0.7, half: 0.42, per: 0.9, decay: 2, silence: 1.8, dmg: 14, cd: 4 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [step(0.16, 0.08, 0.24, 12, 150, 90, 0.16), step(0.2, 0.08, 0.3, 14, 200, 70, 0.2, { flare: true })],
  },
  bonebow: {
    name: 'Bone longbow', blurb: 'Hold the attack to draw. A quick release looses a fan of three arrows; a full draw looses one bone arrow that passes through everyone and pins the last.',
    reach: 460, arc: 0.24, moveMul: 0.91, slowDuring: 0.2, special: 'draw', ranged: true, draw: { fan: 3, spread: 0.15, fanDmg: 4.5, fanSpeed: 850, fanRange: 380, pierceSpeed: 1300, pierceRange: 640, pierceDmg: 9, pierceAdd: 12, pin: 0.55 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [step(0.2, 0.05, 0.25, 7, 140, -40, 0.14, { hold: 0.6 })],
  },
  twinmoon: {
    name: 'Twin moon', blurb: 'Throws two blades that swing out wide and cross on the mark. A foe caught by both at once is eclipsed and takes a heavy extra blow.',
    reach: 300, arc: 0.3, moveMul: 0.93, slowDuring: 0.3, special: 'twin', ranged: true, twin: { range: 300, time: 0.46, bow: 0.36, eclipse: 7, window: 0.35 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [step(0.2, 0.05, 0.56, 5, 140, 0, 0.14)],
  },
  graveanchor: {
    name: 'Grave anchor', blurb: 'The anchor drags behind you on its chain and batters whoever it scrapes past, harder the faster it moves. Attack to heave it all the way around you.',
    reach: 112, arc: TAU_C, moveMul: 0.92, slowDuring: 0.25, special: 'drag', drag: { len: 82, minSpeed: 120, per: 0.02, base: 4, cap: 18, every: 0.5, heaveR: 100 },
    stats: { damage: 3, speed: 1, reach: 2 },
    combo: [step(0.22, 0.3, 0.3, 18, 380, 0, 0.3, { heave: true })],
  },
  estoc: {
    name: 'Duelist\'s estoc', blurb: 'The first motion is a guard. A blow that lands while you guard loses most of its bite, and you answer at once with a riposte that lunges in. Then a thrust.',
    reach: 100, arc: 0.7, moveMul: 1.05, slowDuring: 0.5, special: 'parry', parry: { keep: 0.3, riposte: 13, reach: 170, stun: 0.4 },
    stats: { damage: 2, speed: 3, reach: 2 },
    combo: [step(0.04, 0.34, 0.1, 0, 0, 0, 0, { guard: true }), step(0.08, 0.05, 0.27, 10, 200, 240, 0.2)],
  },
  widow: {
    name: 'Widow sickles', blurb: 'Every cut that misses spins a web where it fell. A foe who steps on a web is stuck fast, and your next cut on a stuck foe strikes nearly twice as hard.',
    reach: 60, arc: 1.6, moveMul: 1.06, slowDuring: 0.5, special: 'web', web: { r: 34, life: 7, max: 4, root: 0.8, stuck: 1.4, crit: 1.8 },
    stats: { damage: 2, speed: 3, reach: 1 },
    combo: [step(0.06, 0.05, 0.14, 5, 60, 180, 0.12), step(0.06, 0.05, 0.14, 5, 60, 180, 0.12), step(0.1, 0.06, 0.27, 8, 220, 220, 0.2)],
  },
  briar: {
    name: 'Briar whip', blurb: 'Every crack plants a seed where the tip lands. Seeds grow into thorn bushes; crack the whip through a grown bush and it bursts into a spray of thorns.',
    reach: 150, arc: 0.9, moveMul: 1, slowDuring: 0.4, special: 'seed', seed: { grow: 1.2, life: 8, max: 4, thorns: 5, spread: 0.5, speed: 700, flight: 0.32, dmg: 6 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [step(0.16, 0.07, 0.22, 7, 110, 20, 0.15), step(0.22, 0.08, 0.3, 8, 140, 20, 0.18)],
  },
  morningstar: {
    name: 'Morningstar', blurb: 'Keep it swinging and it gathers momentum, hitting harder each time. With enough momentum the last swing lets go: the ball rolls off and bounces around the clearing.',
    reach: 112, arc: 2.3, moveMul: 0.95, slowDuring: 0.3, special: 'momentum', momentum: { max: 5, per: 0.1, keep: 1.3, need: 4, roll: 620, life: 2.2, dmg: 14, every: 0.5 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [step(0.2, 0.1, 0.26, 13, 200, 60, 0.18), step(0.2, 0.1, 0.26, 13, 200, 60, 0.18), step(0.28, 0.12, 0.4, 18, 380, 40, 0.26, { spin: true, fling: true })],
  },
  prism: {
    name: 'Prism blade', blurb: 'The last cut throws a ray of light ahead. The ray bounces off stone, walls and trees, and splits in two at every bounce.',
    reach: 82, arc: 1.9, moveMul: 1, slowDuring: 0.35, special: 'refract', ray: { len: 460, dmg: 9, split: 0.34, depth: 2, width: 14 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [step(0.12, 0.07, 0.2, 9, 130, 140, 0.15), step(0.12, 0.07, 0.2, 9, 130, 140, 0.15), step(0.18, 0.08, 0.32, 12, 280, 160, 0.24, { ray: true })],
  },
  // ---- Abyss throwers.
  frogjar: {
    name: 'Thunder frogs', blurb: 'Lobs a storm frog. It lands with a crackle, then hops on toward the nearest foe twice more, zapping wherever it lands.',
    reach: 380, arc: 0.4, moveMul: 0.93, slowDuring: 0.35, special: 'frog', ranged: true, lob: { min: 100, max: 380, flight: 0.44, r: 46, hops: 2, hop: 120, hopFlight: 0.32, zap: 2, zapR: 130 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [step(0.26, 0.05, 0.36, 5, 120, -10, 0.14)],
  },
  tarpot: {
    name: 'Tar pot', blurb: 'Lobs a sticky pot of tar. It sticks to the first foe it lands on, or to the ground, and bursts a moment later, leaving a pool that glues feet.',
    reach: 360, arc: 0.4, moveMul: 0.93, slowDuring: 0.35, special: 'tar', ranged: true, lob: { min: 100, max: 360, flight: 0.5, r: 34, fuse: 1.1, burst: 70, extra: 6, pool: 64, poolLife: 3, slow: 0.45 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [step(0.3, 0.05, 0.3, 13, 220, -10, 0.2)],
  },
  antnest: {
    name: 'Ant nest', blurb: 'Lobs a nest of soldier ants. Ants pour out of it and march on the nearest foe, nipping and slowing whoever they reach.',
    reach: 340, arc: 0.4, moveMul: 0.93, slowDuring: 0.35, special: 'ants', ranged: true, lob: { min: 90, max: 340, flight: 0.46, r: 34, nest: 3.4, every: 0.4, ants: 3, nests: 2, speed: 215, sight: 330, life: 2.6, bite: 2.5 },
    stats: { damage: 1, speed: 3, reach: 3 },
    combo: [step(0.28, 0.05, 0.36, 5, 40, -10, 0.06)],
  },
});

Object.assign(SPELLS, {
  sunbeam: {
    name: 'Sunbeam', blurb: 'Plants its feet and pours out a beam of noon light for a second and a half. The beam turns slowly to follow your aim and burns whatever it crosses.',
    cost: 46, windup: 0.3, recover: 1.5, cd: 1.2, length: 560, width: 22, turn: 1.4, every: 0.1, dmg: 2.7,
  },
  rootburst: {
    name: 'Rootburst', blurb: 'A root burrows under the ground toward the nearest foe, cracking the earth as it goes. Walls cannot stop it. Under the foe it bursts up and throws them off their feet.',
    cost: 42, windup: 0.2, recover: 0.2, cd: 0.9, speed: 330, turn: 2.2, life: 2.3, dmg: 14, stun: 0.5, r: 30,
  },
  comet: {
    name: 'Comet', blurb: 'A comet circles you twice, cutting anyone it brushes, then flies off the way you face.',
    cost: 38, windup: 0.16, recover: 0.16, cd: 1, orbit: 62, spin: 9, circle: 1.3, speed: 900, fly: 0.55, dmg: 5, hit: 12,
  },
  swarm: {
    name: 'Moth swarm', blurb: 'Releases a cloud of moths that follows your aim for three seconds, chewing and slowing anyone inside.',
    cost: 42, windup: 0.22, recover: 0.2, cd: 1.2, life: 3.2, r: 58, speed: 210, leash: 240, dps: 8,
  },
  chainsnare: {
    name: 'Chain snare', blurb: 'Lays a chain across the ground ahead. The first foe to cross it is snared and dragged to the chain\'s iron post.',
    cost: 30, windup: 0.18, recover: 0.2, cd: 1, ahead: 130, len: 230, life: 6, dmg: 16, root: 0.6,
  },
  sanctuary: {
    name: 'Sanctuary', blurb: 'Draws a small ring of hush around itself for three seconds. Hurt taken by allies inside is held back, and half of it comes due after. Whoever was sheltered must go without for six seconds.',
    cost: 36, windup: 0.3, recover: 0.2, cd: 5, r: 130, life: 3, hold: 1, keep: 0.5, over: 2, rest: 6,
  },
  glacier: {
    name: 'Glacier', blurb: 'Freezes a long strip of ground ahead into glare ice. Anyone on it, you too, slides and can hardly steer.',
    cost: 32, windup: 0.2, recover: 0.2, cd: 1, len: 360, width: 110, life: 4.5, dmg: 9, shove: 180, grip: 0.12,
  },
  shadowswap: {
    name: 'Shadow step', blurb: 'Your shadow peels away and walks off the way you face. Two seconds later you and your shadow trade places, and the arrival bursts.',
    cost: 28, windup: 0.14, recover: 0.14, cd: 1.4, speed: 300, life: 2.1, r: 100, dmg: 28,
  },
  idol: {
    name: 'Watchful idol', blurb: 'Plants an idol that watches. Any foe near it who swings or casts is shot at once by its stare. Foes who walk into it knock it over.',
    cost: 44, windup: 0.24, recover: 0.2, cd: 1.4, ahead: 70, life: 5, sight: 260, cd2: 0.9, speed: 900, dmg: 7,
  },
  silence: {
    name: 'Dead silence', blurb: 'A dome of dead air: nobody inside can cast, you included. Inside it you move faster, and your weapon hits on foes steal spirit and bite harder.',
    cost: 28, windup: 0.3, recover: 0.2, cd: 2, r: 200, life: 3.6, steal: 10, mul: 1.5, speed: 1.12,
  },
  blackhole: {
    name: 'Black hole', blurb: 'Opens a hole that swallows every arrow, bolt and wisp that flies near, growing with each. When it closes it spits them all back out as shards.',
    cost: 40, windup: 0.22, recover: 0.2, cd: 1.4, ahead: 150, r: 64, grow: 9, life: 3, shards: 3, dmg: 8, pull: 90,
  },
  timeloop: {
    name: 'Time loop', blurb: 'Remembers your next two seconds. Then a ghost of you walks them again, exactly, and every swing it repeats cuts for real.',
    cost: 40, windup: 0.1, recover: 0.1, cd: 2.6, rec: 2.2, mul: 0.6,
  },
  starburst: {
    name: 'Constellation', blurb: 'Pins three stars around a spot ahead. Once all three shine they lock together: whoever is inside is caught, and crossing a line between stars cuts.',
    cost: 42, windup: 0.3, recover: 0.2, cd: 1.4, ahead: 210, r: 110, seal: 0.8, life: 2.4, dmg: 10, caught: 20,
  },
  bloodtie: {
    name: 'Blood tie', blurb: 'Ties its blood to the foe ahead for five seconds. Whenever it is the more hurt of the two, health flows from the foe to it until they are even.',
    cost: 34, windup: 0.2, recover: 0.2, cd: 2, range: 400, half: 0.6, life: 5, rate: 13, snap: 520,
  },
  bramble: {
    name: 'Bramble trail', blurb: 'For three seconds it leaves a hedge of thorns wherever it walks. Foes who touch the hedge are cut and slowed.',
    cost: 32, windup: 0.14, recover: 0.1, cd: 1.6, trail: 3.2, gap: 26, life: 4.5, r: 22, dmg: 8, slow: 0.55,
  },
  oath: {
    name: 'Black oath', blurb: 'Swears an oath on the nearest foe: land five weapon hits on them within seven seconds. Keep it and they burn while you mend. Break it and you pay.',
    cost: 20, windup: 0.3, recover: 0.16, cd: 3, life: 7, need: 5, dmg: 30, heal: 30, price: 30, silence: 2,
  },
  phase: {
    name: 'Phase', blurb: 'Slips half out of the world: for a moment it walks through bodies, stone and walls. Then the path it walked snaps shut and cuts everyone on it.',
    cost: 30, windup: 0.12, recover: 0.12, cd: 1.8, dur: 1.6, speed: 1.25, gap: 36, dmg: 26,
  },
  starfall: {
    name: 'Starfall', blurb: 'Stars fall in a marching line from your feet toward your aim, one after another, each on its own red mark.',
    cost: 42, windup: 0.3, recover: 0.2, cd: 1.4, count: 9, start: 70, gap: 46, lead: 0.45, every: 0.14, r: 44, dmg: 15,
  },
  tempest: {
    name: 'Tempest', blurb: 'Looses a whirlwind that wanders the way you face. Foes it catches are spun around inside it, then flung far out.',
    cost: 48, windup: 0.3, recover: 0.2, cd: 1.6, speed: 160, life: 3.2, r: 80, spin: 0.9, fling: 700, dmg: 18,
  },
});

const C = (id, name, blurb, rules = {}) => ({ name, blurb, fx: id, [id]: true, ...rules });
Object.assign(CLOAKS, {
  aurora: C('aurora', 'Aurora cloak', 'Walking draws a ribbon of sky-light behind it. Allies on the ribbon run faster; foes on it are slowed.', { aurora: { gap: 24, life: 2.6, r: 26, haste: 1.18, slow: 0.8 } }),
  lich: C('lich', 'Lich shroud', 'Its spirit is a shield: up to half of every hurt is paid in spirit instead of health, two spirit for each point.', { lich: { share: 0.5, rate: 2 }, spiritRegen: 1.2 }),
  bloodmoon: C('bloodmoon', 'Blood moon cloak', 'Every eighteen seconds a blood moon rises for five. Under it everyone, friend and foe, hits harder and drinks what they deal. It drinks twice as much.', { bloodmoon: { every: 18, first: 10, dur: 5, mul: 1.35, drink: 0.15, own: 0.3 } }),
  tempestc: C('tempestc', 'Tempest cloak', 'Walking builds static, up to three charges. A foe who strikes it up close or bumps into it is thrown back by all of it at once.', { tempestc: { per: 160, max: 3, dmg: 7, kb: 380, near: 130 } }),
  crypt: C('crypt', 'Crypt cloak', 'The first time it falls below two hearts it raises a gravestone. While the stone stands it cannot be knocked out; foes must stand on the stone to break it.', { crypt: { at: 0.25, life: 8, need: 0.6, r: 34 } }),
  sphinx: C('sphinx', 'Sphinx cloak', 'It sees blows coming. Whenever a foe nearby winds up toward it, it springs aside much faster for a moment.', { sphinx: { r: 320, dur: 0.45, speed: 1.45 } }),
  tortoise: C('tortoise', 'Tortoise cloak', 'A heavy shell on its back. Blows from behind barely hurt or shove it, but its front is soft and it walks a little slower.', { tortoise: { back: 0.35, front: 1.1, kb: 0.3, arc: 2.0 }, speedMul: 0.95 }),
  seraph: C('seraph', 'Seraph cloak', 'Spirit it gains while already full turns into a golden shield that soaks up hurt and fades slowly.', { seraph: { regen: 0.6, hit: 0.3, max: 45, fade: 2 } }),
  shard: C('shard', 'Shard cloak', 'Every blow it takes sheds a glass shard at its feet. Foes who step on a shard are cut and slowed. It walks on them freely.', { shard: { max: 6, life: 8, dmg: 6, slow: 0.6, r: 16 } }),
  magnet: C('magnet', 'Magnet cloak', 'Its polarity flips every few seconds. Charged one way it shoves foes off and bends their shots aside; the other way it drags them in.', { magnet: { every: 3.5, r: 240, push: 130, pull: 90, bend: 160 } }),
  wraith: C('wraith', 'Wraith cloak', 'Left calm for a moment it fades. Foes lose track of it and see where it was, not where it is. Its first hit out of the fade lands far harder.', { wraith: { after: 1.8, mul: 1.6 } }),
  gilded: C('gilded', 'Gilded cloak', 'Every hit it lands spills a coin. Walk over your coins to pocket them: each one makes it hit harder and run faster. A heavy blow knocks half of them loose.', { gilded: { max: 10, life: 5, dmg: 0.04, speed: 0.02, heavy: 12, cap: 8 } }),
  ironbark: C('ironbark', 'Ironbark cloak', 'Grows a layer of bark every few seconds, up to four. Each blow it takes strips a layer and loses half its bite.', { ironbark: { every: 3.5, max: 4, mul: 0.45 }, speedMul: 0.96 }),
  beacon: C('beacon', 'Beacon cloak', 'Whoever hurts it is lit by a flare for four seconds. Its own hits on a flared foe strike harder and give back spirit.', { beacon: { dur: 4, mul: 1.25, spirit: 6 } }),
  saint: C('saint', 'Saint\'s cloak', 'A miracle waits in it. The next big blow it takes heals it instead of hurting. The miracle returns after fourteen seconds.', { saint: { min: 16, cd: 14 } }),
  rimeglass: C('rimeglass', 'Rimeglass cloak', 'It wears a shell of ice that soaks up hurt. When the ice breaks it bursts, freezing foes nearby. Left unhurt a while, the ice grows back.', { rimeglass: { hp: 36, r: 130, root: 0.9, dmg: 10, regrow: 9 } }),
  echoveil: C('echoveil', 'Echo veil', 'Every spell it casts is cast again a second later, from the same spot and the same aim, at half strength.', { echoveil: { delay: 1, mul: 0.5 } }),
  warlord: C('warlord', 'Warlord\'s banner', 'Land five weapon hits within four seconds and it lets out a war cry. Foes close by are terrified and run from it for a moment.', { warlord: { need: 5, window: 4, r: 220, fear: 1.1, cd: 8 } }),
  nocturne: C('nocturne', 'Nocturne cloak', 'It belongs to the night. The closing dark mends it instead of burning it, and while in the dark it runs faster and hits harder.', { nocturne: { heal: 1, mul: 1.3, speed: 1.1 } }),
  eclipse: C('eclipse', 'Eclipse cloak', 'Once a fight, when it falls below two hearts, the eclipse passes: every point of spirit it holds turns into health.', { eclipse: { at: 60, rate: 1.8 } }),
});
// `none` must stay the last, hidden cloak.
{ const none = CLOAKS.none; delete CLOAKS.none; CLOAKS.none = none; }
export const spellKind = (id) => SPELLS[id]?.base || id;
export const weaponArt = (id) => WEAPONS[id]?.base || id;
export const cloakArt = (id) => CLOAKS[id]?.art || id;

// Beating a boss in Delve earns a tiny one to wear.
export const HATS = ['none', 'sporemother', 'bramblehorn', 'bonechoir', 'gravekeeper', 'matriarch', 'colossus', 'bishop', 'salamander', 'siltmother', 'heronwitch'];

export const LOOK = {
  kind: ['lamb', 'fox', 'cat', 'hare', 'owl', 'frog', 'bat'],
  horns: ['curl', 'spike', 'antler', 'moth', 'halo', 'nub', 'none'],
  ears: ['floppy', 'perky', 'tuft'],
  eyes: ['round', 'sleepy', 'bright', 'glow'],
  mark: ['moon', 'eye', 'runes', 'spots', 'none'],
  hat: HATS,
  wool: ['#efe4d0', '#d8bd92', '#9a8c86', '#433746', '#c7875f', '#b5c6bb', '#e08a4a', '#7a8a5c', '#5b6f8c', '#2a2430'],
  cloak: ['#a8243a', '#3d5c8c', '#4a6b39', '#6a3d7c', '#c08a2b', '#2f2934', '#1f6b6b', '#8c4a2b', '#d0c8b8', '#5a1830',
    // One for each month's season, earned on the ladder instead of by level. See today.js.
    '#a9dcec', '#e8b7c8', '#7fb8a4', '#6f8fd0', '#c9d86a', '#f2d16b', '#ff7a45', '#5f5bd6', '#d9822b', '#8f3fae', '#73808c', '#16224a'],
};
export const KIND_NAMES = { lamb: 'Lamb', fox: 'Fox', cat: 'Cat', hare: 'Hare', owl: 'Owl', frog: 'Frog', bat: 'Bat' };

export const DEFAULT_LOOK = { kind: 'lamb', horns: 'curl', ears: 'floppy', eyes: 'round', mark: 'moon', hat: 'none', wool: LOOK.wool[0], cloak: LOOK.cloak[0] };

export function cleanText(s, max, fallback) {
  const t = String(s ?? '').replace(/[^\p{L}\p{N} '’\-.!?]/gu, '').trim().slice(0, max);
  return t || fallback;
}

// Clearings to fight in. They only change how the ground looks.
export const ARENAS = [
  { id: 'grove', name: 'Moss grove', line: 'Candles and old stones under the trees.' },
  { id: 'crypt', name: 'Bone crypt', line: 'Flagstones, skulls and a cold draft.' },
  { id: 'frost', name: 'Frost hollow', line: 'Snow, pale crystals and bare trees.' },
  { id: 'ember', name: 'Ember shrine', line: 'Cracked ash glowing from below.' },
  { id: 'bog', name: 'Witch bog', line: 'Murky water, reeds and toadstools.' },
];

// Progression. Everything not in STARTER is earned by reaching a level.
// XP comes from training rounds, fights, and winning fights.
// Rated (ranked) fights pay far more than practice, more again for a win, and a
// win streak adds a bonus for each win in a row (up to five).
export const XP = { round: 1, practice: 25, practiceWin: 25, online: 50, onlineWin: 50, ranked: 90, rankedWin: 160, rankedStreak: 30, rankedStreakMax: 5 };
// Training pays XP.round once every this many rounds. XP is whole numbers, so a
// smaller reward each round would round down to nothing.
export const ROUNDS_PER_XP = 3;
// Every XP gain is multiplied by this before it is added.
export const XP_MULT = 1.3;
export const MAX_LEVEL = 199;
export const RESET_LEVEL = 115;
// A brand-new save starts at this level.
export const START_LEVEL = 1;
export const levelXp = (l) => 50 * (l - 1) * l; // total XP needed to reach level l
export const levelFor = (xp) => { let l = 1; while (l < MAX_LEVEL && xp >= levelXp(l + 1)) l++; return l; };
// Level 200 was awarded by older builds. Those saves start again at level 115.
export const hasLegacyMaxXp = (xp) => Number(xp) >= levelXp(200);
export function cappedXp(xp) {
  xp = Number(xp) || 0;
  if (hasLegacyMaxXp(xp)) return levelXp(RESET_LEVEL);
  return Math.max(levelXp(START_LEVEL), Math.min(xp, levelXp(MAX_LEVEL)));
}
export const STARTER = {
  weapon: ['sword', 'dagger'], spell: ['blast', 'dash'], cloak: ['moth', 'bell'],
  kind: ['lamb', 'fox'], horns: ['curl', 'nub', 'none'], ears: ['floppy', 'perky', 'tuft'], eyes: ['round', 'sleepy'], mark: ['moon', 'none'], hat: ['none'],
  wool: LOOK.wool.slice(0, 4), cloakDye: LOOK.cloak.slice(0, 3), arena: ['grove'],
};
export const UNLOCKS = [
  { level: 2, items: [['weapon', 'hammer'], ['kind', 'cat'], ['horns', 'spike'], ['cloakDye', LOOK.cloak[3]], ['wool', LOOK.wool[4]]] },
  { level: 3, items: [['spell', 'bloom'], ['cloak', 'thorn'], ['kind', 'hare'], ['eyes', 'bright'], ['arena', 'crypt']] },
  { level: 4, items: [['spell', 'wall'], ['cloak', 'ember'], ['mark', 'eye'], ['horns', 'antler'], ['cloakDye', LOOK.cloak[4]]] },
  { level: 5, items: [['weapon', 'scythe'], ['kind', 'owl'], ['cloak', 'raven'], ['arena', 'frost'], ['wool', LOOK.wool[5]]] },
  { level: 6, items: [['cloak', 'tide'], ['eyes', 'glow'], ['horns', 'moth'], ['cloakDye', LOOK.cloak[5]]] },
  { level: 7, items: [['weapon', 'spear'], ['kind', 'frog'], ['cloak', 'star'], ['arena', 'ember'], ['wool', LOOK.wool[6]]] },
  { level: 8, items: [['spell', 'grasp'], ['cloak', 'bone'], ['horns', 'halo'], ['mark', 'runes'], ['cloakDye', LOOK.cloak[6]]] },
  { level: 9, items: [['spell', 'mend'], ['kind', 'bat'], ['cloak', 'ash'], ['arena', 'bog'], ['wool', LOOK.wool[7]]] },
  { level: 10, items: [['mark', 'spots'], ['cloakDye', LOOK.cloak[7]], ['cloakDye', LOOK.cloak[8]], ['wool', LOOK.wool[8]]] },
  { level: 12, items: [['cloakDye', LOOK.cloak[9]], ['wool', LOOK.wool[9]]] },
  { level: 13, items: [['weapon', 'flail']] },
  { level: 15, items: [['spell', 'frost']] },
  { level: 17, items: [['weapon', 'sickles']] },
  { level: 19, items: [['spell', 'swap']] },
  { level: 21, items: [['weapon', 'whip']] },
  { level: 23, items: [['spell', 'totem']] },
  { level: 24, items: [['spell', 'seeker']] },
  { level: 25, items: [['weapon', 'bow']] },
  { level: 27, items: [['spell', 'hush']] },
  { level: 29, items: [['weapon', 'chakram']] },
  { level: 31, items: [['spell', 'well']] },
  { level: 33, items: [['weapon', 'lantern']] },
  { level: 35, items: [['spell', 'rewind']] },
  { level: 37, items: [['weapon', 'rapier']] },
  { level: 39, items: [['spell', 'ricochet']] },
  { level: 41, items: [['weapon', 'anchor']] },
  { level: 43, items: [['spell', 'leech']] },
  { level: 45, items: [['weapon', 'mirror']] },
  { level: 47, items: [['spell', 'cage']] },
  { level: 49, items: [['weapon', 'maul']] },
  { level: 50, items: [['spell', 'pact']] },
  { level: 51, items: [['cloak', 'mirror']] },
  { level: 52, items: [['weapon', 'cleaver']] },
  { level: 53, items: [['cloak', 'hourglass']] },
  { level: 54, items: [['spell', 'blink']] },
  { level: 55, items: [['cloak', 'wisp']] },
  { level: 56, items: [['weapon', 'harpoon']] },
  { level: 57, items: [['cloak', 'plague']] },
  { level: 58, items: [['cloak', 'glass']] },
  { level: 59, items: [['cloak', 'phoenix']] },
  { level: 60, items: [['weapon', 'censer']] },
  { level: 61, items: [['cloak', 'vampire']] },
  { level: 62, items: [['spell', 'meteor']] },
  { level: 63, items: [['cloak', 'wolf']] },
  { level: 64, items: [['weapon', 'sling']] },
  { level: 65, items: [['cloak', 'shell']] },
  { level: 66, items: [['cloak', 'dice']] },
  { level: 67, items: [['cloak', 'storm']] },
  { level: 68, items: [['weapon', 'gong']] },
  { level: 69, items: [['cloak', 'ghost']] },
  { level: 70, items: [['spell', 'link']] },
  { level: 71, items: [['cloak', 'echo']] },
  { level: 72, items: [['weapon', 'stormlance']] },
  { level: 73, items: [['cloak', 'lodestone']] },
  { level: 74, items: [['cloak', 'hoarfrost']] },
  { level: 75, items: [['cloak', 'banner']] },
  { level: 76, items: [['weapon', 'fangs']] },
  { level: 77, items: [['cloak', 'oak']] },
  { level: 78, items: [['spell', 'ward']] },
  { level: 80, items: [['weapon', 'crescent']] },
  { level: 81, items: [['cloak', 'candle']] },
  { level: 84, items: [['weapon', 'coffin']] },
  { level: 85, items: [['cloak', 'martyr']] },
  { level: 86, items: [['spell', 'gale']] },
  { level: 88, items: [['weapon', 'kusari']] },
  { level: 90, items: [['cloak', 'void']] },
  // ---- The abyss kit (levels 92 to 199), with three abyss throwers.
  { level: 92, items: [['weapon', 'bonesaw']] },
  { level: 94, items: [['cloak', 'aurora']] },
  { level: 96, items: [['spell', 'sunbeam']] },
  { level: 97, items: [['weapon', 'gaff']] },
  { level: 99, items: [['cloak', 'lich']] },
  { level: 100, items: [['weapon', 'frogjar']] },
  { level: 101, items: [['spell', 'rootburst']] },
  { level: 103, items: [['weapon', 'thurible']] },
  { level: 105, items: [['cloak', 'bloodmoon']] },
  { level: 108, items: [['weapon', 'starsling']] },
  { level: 110, items: [['cloak', 'tempestc']] },
  { level: 112, items: [['spell', 'comet']] },
  { level: 114, items: [['weapon', 'wardrum']] },
  { level: 116, items: [['cloak', 'crypt']] },
  { level: 118, items: [['spell', 'swarm']] },
  { level: 119, items: [['weapon', 'trident']] },
  { level: 121, items: [['cloak', 'sphinx']] },
  { level: 123, items: [['spell', 'chainsnare']] },
  { level: 125, items: [['weapon', 'scorpion']] },
  { level: 127, items: [['cloak', 'tortoise']] },
  { level: 129, items: [['spell', 'sanctuary']] },
  { level: 130, items: [['weapon', 'sunglaive']] },
  { level: 132, items: [['cloak', 'seraph']] },
  { level: 133, items: [['weapon', 'tarpot']] },
  { level: 134, items: [['spell', 'glacier']] },
  { level: 136, items: [['weapon', 'tombdoor']] },
  { level: 138, items: [['cloak', 'shard']] },
  { level: 140, items: [['spell', 'shadowswap']] },
  { level: 141, items: [['weapon', 'moonchain']] },
  { level: 143, items: [['cloak', 'magnet']] },
  { level: 145, items: [['spell', 'idol']] },
  { level: 147, items: [['weapon', 'nightmaul']] },
  { level: 149, items: [['cloak', 'wraith']] },
  { level: 151, items: [['spell', 'silence']] },
  { level: 152, items: [['weapon', 'hexlantern']] },
  { level: 154, items: [['cloak', 'gilded']] },
  { level: 156, items: [['spell', 'blackhole']] },
  { level: 158, items: [['weapon', 'bonebow']] },
  { level: 160, items: [['cloak', 'ironbark']] },
  { level: 162, items: [['spell', 'timeloop']] },
  { level: 163, items: [['weapon', 'twinmoon']] },
  { level: 165, items: [['cloak', 'beacon']] },
  { level: 166, items: [['weapon', 'antnest']] },
  { level: 167, items: [['spell', 'starburst']] },
  { level: 169, items: [['weapon', 'graveanchor']] },
  { level: 171, items: [['cloak', 'saint']] },
  { level: 173, items: [['spell', 'bloodtie']] },
  { level: 174, items: [['weapon', 'estoc']] },
  { level: 176, items: [['cloak', 'rimeglass']] },
  { level: 178, items: [['spell', 'bramble']] },
  { level: 180, items: [['weapon', 'widow']] },
  { level: 182, items: [['cloak', 'echoveil']] },
  { level: 184, items: [['spell', 'oath']] },
  { level: 185, items: [['weapon', 'briar']] },
  { level: 187, items: [['cloak', 'warlord']] },
  { level: 189, items: [['spell', 'phase']] },
  { level: 191, items: [['weapon', 'morningstar']] },
  { level: 193, items: [['cloak', 'nocturne']] },
  { level: 195, items: [['spell', 'starfall']] },
  { level: 196, items: [['weapon', 'prism']] },
  { level: 198, items: [['cloak', 'eclipse']] },
  { level: MAX_LEVEL, items: [['spell', 'tempest']] },
];
// The level an item unlocks at (1 for starter items).
export function unlockLevel(kind, id) {
  if (STARTER[kind]?.includes(id)) return 1;
  for (const u of UNLOCKS) if (u.items.some(([k, v]) => k === kind && v === id)) return u.level;
  return 1;
}
// A look rolled from what `open(kind, id)` allows.
export function randomLook(open) {
  const look = {};
  for (const [part, options] of Object.entries(LOOK)) {
    const kind = part === 'cloak' ? 'cloakDye' : part;
    const choices = options.filter((id) => open(kind, id));
    look[part] = choices[Math.floor(Math.random() * choices.length)];
  }
  return look;
}
export const DEFAULT_LOADOUT = { weapon: 'sword', spell: 'blast', cloak: 'moth' };

// What the player can praise or scold during training. The episode runner
// turns each into a reward scale; sliders multiply it.
export const PRAISE_GROUPS = [
  { key: 'fight', label: 'Fighting' },
  { key: 'safe', label: 'Staying safe' },
  { key: 'where', label: 'Where to stand' },
  { key: 'marker', label: 'The marker' },
];
export const PRAISE = [
  { key: 'hit', group: 'fight', label: 'Weapon hits', hint: 'Praise for damage dealt with its weapon. Set to 0 to stop rewarding swings.' },
  { key: 'spell', group: 'fight', label: 'Spell hits', hint: 'Praise for damage dealt with its spell. Set to 0 to stop rewarding casts.' },
  { key: 'win', group: 'fight', label: 'Win the bout', hint: 'A big reward for knocking the foe out.' },
  { key: 'care', group: 'fight', label: 'Careful swings', hint: 'Scold for swinging at empty air.' },
  { key: 'hurt', group: 'safe', label: 'Avoid hits', hint: 'Scold for every bit of damage it takes.' },
  { key: 'inside', group: 'safe', label: 'Stay inside the ring', hint: 'Scold for standing in the closing dark.' },
  { key: 'clear', group: 'safe', label: 'Keep out of red marks', hint: 'Scold for standing where a shot or a marked strike is about to land. Teaches reading shots and telegraphs.' },
  { key: 'face', group: 'where', label: 'Face the foe', hint: 'Praise for pointing its aim at the foe.' },
  { key: 'close', group: 'where', label: 'Close in', hint: 'Praise for staying near striking distance.' },
  { key: 'far', group: 'where', label: 'Keep spell range', hint: 'Praise for hanging a few steps beyond striking distance.' },
  { key: 'run', group: 'where', label: 'Run away', hint: 'Praise for every step of distance between it and the foe.' },
  { key: 'center', group: 'where', label: 'Hold the center', hint: 'Praise for standing near the middle.' },
  { key: 'mark', group: 'marker', label: 'Hold the marked spot', hint: 'Praise for staying near the marker you plant.' },
  { key: 'herd', group: 'marker', label: 'Drive the foe to the spot', hint: 'Praise when the foe is near the marker.' },
];

export const PRAISE_MAX = 3;
const ZERO = Object.fromEntries(PRAISE.map((p) => [p.key, 0]));

export const DEFAULT_PRAISE = { ...ZERO, hit: 2, spell: 2, win: 2, care: 0.5, hurt: 1.5, inside: 1.5, clear: 1, face: 1, close: 1 };

// Strict rules: hard limits on what the mind may do while a card (or no card)
// is active. They are applied after the mind decides, in training and in
// fights alike, so the mind learns to play within them.
export const RULES = [
  { key: 'swing', label: 'Weapon', options: [['free', 'Free'], ['never', 'Never swing'], ['reach', 'Only in reach']] },
  { key: 'cast', label: 'Spell', options: [['free', 'Free'], ['never', 'Never cast'], ['aimed', 'Only on target']] },
  { key: 'aim', label: 'Aim', options: [['free', 'Free'], ['foe', 'Lock on the foe']] },
  { key: 'step', label: 'Footwork', options: [['free', 'Free'], ['advance', 'Never back off'], ['retreat', 'Never close in'], ['mark', 'Stay by the marker']] },
  { key: 'ring', label: 'Ring', options: [['free', 'Free'], ['inside', 'Never enter the dark']] },
];
export const DEFAULT_RULES = Object.fromEntries(RULES.map((r) => [r.key, 'free']));
export function cleanRules(r) {
  const out = { ...DEFAULT_RULES };
  if (r && typeof r === 'object') for (const rule of RULES) if (rule.options.some(([v]) => v === r[rule.key])) out[rule.key] = r[rule.key];
  return out;
}
export const hasRules = (r) => !!r && RULES.some((x) => r[x.key] && r[x.key] !== 'free');

// Strategy cards the player can give during a fight. Each card is its own praise
// profile; the mind learns to change its behavior when a card is active.
// Cards with a target get a marker (see CARD_TARGETS) while they are active.
// Where a card's marker goes. Only 'spot' asks the player to click the ground;
// the rest are worked out from the fight itself, every moment.
export const CARD_TARGETS = [
  { id: 'none', name: 'No marker', line: 'The card needs no place.' },
  { id: 'spot', name: 'A spot you pick', line: 'You click the ground when you call it.' },
  { id: 'here', name: 'Where it stands', line: 'Marks the spot your vessel is on when you call it.' },
  { id: 'center', name: 'The center', line: 'The middle of the clearing.' },
  { id: 'flank', name: 'Behind the foe', line: 'A spot just past the foe, on the far side from your vessel. It moves with them.' },
  { id: 'edge', name: 'The dark behind the foe', line: 'The closing dark on the foe\'s side of the clearing. Good for driving them into it.' },
];
export const TARGET_IDS = CARD_TARGETS.map((t) => t.id);
export const cardTarget = (c) => (c && TARGET_IDS.includes(c.target) ? c.target : c?.place ? 'spot' : 'none');

export const USUAL_CARD = { name: 'Usual', sigil: 'usual', target: 'none' };
export const CARD_SIGILS = ['fang', 'eye', 'star', 'moon', 'pin', 'flame', 'knot'];
const P = (o) => ({ ...ZERO, hit: 1, spell: 1, hurt: 1, face: 1, inside: 1.5, clear: 1, win: 1, care: 0.5, ...o });
export const CARD_TEMPLATES = [
  { name: 'Press', sigil: 'fang', target: 'none', praise: P({ hit: 3, spell: 1, hurt: 0.5, close: 3, inside: 1, win: 2, care: 0 }) },
  { name: 'Guard', sigil: 'eye', target: 'none', praise: P({ hit: 0.5, spell: 0.5, hurt: 3, far: 3, win: 0.5 }) },
  { name: 'Hold here', sigil: 'pin', target: 'spot', praise: P({ hit: 1.5, spell: 1.5, hurt: 1.5, close: 0.5, mark: 3 }), rules: { step: 'mark' } },
  { name: 'Drive there', sigil: 'flame', target: 'edge', praise: P({ hit: 1.5, spell: 1, hurt: 0.5, close: 1.5, herd: 3, win: 1.5, care: 0 }) },
  { name: 'Cast', sigil: 'star', target: 'none', praise: P({ hit: 0, spell: 3, face: 1.5, far: 2, care: 1.5 }), rules: { cast: 'aimed' } },
  { name: 'Flee', sigil: 'moon', target: 'none', praise: P({ hit: 0, spell: 0, win: 0, face: 0, run: 3, hurt: 3, inside: 2.5, care: 0 }), rules: { swing: 'never', step: 'retreat' } },
  { name: 'Hold center', sigil: 'knot', target: 'none', praise: P({ close: 0.5, spell: 0.5, inside: 2, center: 3 }) },
];
export const MAX_CARDS = 4;
export const FFA_MIN = 3;
export const FFA_MAX = 6;

// Online and practice fights: one life each, a closing ring, a time limit.
export const FIGHT = {
  intro: 3.2, // countdown before minds take control
  limit: 120, // seconds of fighting before time runs out
  ringStart: 30,
  ringEnd: 100,
  ringTo: 150,
  suddenDur: 9, // ring collapses to nothing after a tie
  burnDps: 14,
};
