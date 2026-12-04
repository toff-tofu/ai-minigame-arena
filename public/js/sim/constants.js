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
  scythe: {
    name: 'Scythe',
    blurb: 'Two wide reaps. The second spins all the way around.',
    reach: 88, arc: 2.9, moveMul: 0.96, slowDuring: 0.25,
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.18, active: 0.10, recover: 0.26, dmg: 12, kb: 200, lunge: 120, stun: 0.2 },
      { windup: 0.24, active: 0.16, recover: 0.40, dmg: 17, kb: 340, lunge: 40, stun: 0.3, spin: true },
    ],
  },
  spear: {
    name: 'Spear',
    blurb: 'Three long, narrow thrusts. Strikes from far away, but only straight ahead.',
    reach: 122, arc: 0.62, moveMul: 1, slowDuring: 0.35,
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.13, active: 0.07, recover: 0.2, dmg: 9, kb: 170, lunge: 60, stun: 0.14 },
      { windup: 0.13, active: 0.07, recover: 0.2, dmg: 9, kb: 170, lunge: 60, stun: 0.14 },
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
      { windup: 0.2, active: 0.1, recover: 0.26, dmg: 10, kb: 200, lunge: 60, stun: 0.18 },
      { windup: 0.2, active: 0.1, recover: 0.26, dmg: 10, kb: 200, lunge: 60, stun: 0.18 },
      { windup: 0.28, active: 0.13, recover: 0.4, dmg: 15, kb: 380, lunge: 40, stun: 0.24, spin: true },
    ],
  },
  sickles: {
    name: 'Sickles',
    blurb: 'Twin hooked blades. Every cut opens a bleeding wound; the fourth cut tears three or more wounds open at once.',
    reach: 58, arc: 1.7, moveMul: 1.06, slowDuring: 0.5, special: 'bleed', bleed: { max: 5, dps: 2.2, dur: 3.6, rupture: 14, per: 5, need: 3 },
    stats: { damage: 2, speed: 3, reach: 1 },
    combo: [
      { windup: 0.06, active: 0.05, recover: 0.12, dmg: 4, kb: 60, lunge: 190, stun: 0.12 },
      { windup: 0.06, active: 0.05, recover: 0.12, dmg: 4, kb: 60, lunge: 190, stun: 0.12 },
      { windup: 0.06, active: 0.05, recover: 0.12, dmg: 4, kb: 60, lunge: 190, stun: 0.12 },
      { windup: 0.12, active: 0.06, recover: 0.26, dmg: 6, kb: 260, lunge: 240, stun: 0.24, rupture: true },
    ],
  },
  whip: {
    name: 'Whip',
    blurb: 'A long cracking lash that steals spirit with every hit. The second crack wraps the foe and yanks them to your feet.',
    reach: 150, arc: 0.95, moveMul: 1, slowDuring: 0.4, special: 'whip', steal: 12,
    stats: { damage: 1, speed: 2, reach: 3 },
    combo: [
      { windup: 0.16, active: 0.07, recover: 0.22, dmg: 8, kb: 120, lunge: 20, stun: 0.16 },
      { windup: 0.24, active: 0.08, recover: 0.34, dmg: 9, kb: 0, lunge: 0, stun: 0.4, yank: true },
    ],
  },
  bow: {
    name: 'Longbow',
    blurb: 'Looses arrows instead of swinging. Arrows hit harder the farther they fly, and stone walls stop them.',
    reach: 430, arc: 0.24, moveMul: 0.97, slowDuring: 0.2, special: 'bow', ranged: true, arrow: { speed: 900, range: 640, grow: 1 / 380, maxMul: 2.1 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.24, active: 0.05, recover: 0.2, dmg: 6, kb: 120, lunge: -50, stun: 0.12 },
      { windup: 0.52, active: 0.05, recover: 0.36, dmg: 9, kb: 260, lunge: -110, stun: 0.24, heavy: true },
    ],
  },
  chakram: {
    name: 'Chakram',
    blurb: 'Throws a ring blade that cuts on the way out and again on the way back. Until you catch it you have nothing to swing.',
    reach: 300, arc: 0.3, moveMul: 1.04, slowDuring: 0.3, special: 'chakram', ranged: true, chakram: { out: 300, speed: 720, back: 860, catchSpirit: 10, backMul: 1.3 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.16, active: 0.05, recover: 0.18, dmg: 9, kb: 160, lunge: 30, stun: 0.16 },
    ],
  },
  lantern: {
    name: 'Lantern',
    blurb: 'A swinging grave-lantern. Every swing spills witchfire where it lands, and foes who stand in it burn.',
    reach: 82, arc: 2.2, moveMul: 0.98, slowDuring: 0.3, special: 'lantern', flame: { r: 46, life: 3.2, dps: 11, max: 3 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [
      { windup: 0.18, active: 0.09, recover: 0.26, dmg: 9, kb: 180, lunge: 110, stun: 0.18 },
      { windup: 0.24, active: 0.1, recover: 0.34, dmg: 12, kb: 300, lunge: 90, stun: 0.24 },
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
    reach: 100, arc: 2.0, moveMul: 0.88, slowDuring: 0.12, special: 'anchor', tether: { len: 96, life: 3, root: 0.5 },
    stats: { damage: 3, speed: 1, reach: 2 },
    combo: [
      { windup: 0.3, active: 0.1, recover: 0.36, dmg: 16, kb: 260, lunge: 100, stun: 0.28 },
      { windup: 0.4, active: 0.12, recover: 0.5, dmg: 20, kb: 120, lunge: 80, stun: 0.3, tether: true },
    ],
  },
  mirror: {
    name: 'Mirror blade',
    blurb: 'Every cut leaves its reflection hanging in the air. Half a heartbeat later the reflection cuts again, right where you swung.',
    reach: 80, arc: 2.0, moveMul: 1, slowDuring: 0.35, special: 'mirror', echo: { delay: 0.48, mul: 0.75 },
    stats: { damage: 2, speed: 2, reach: 2 },
    combo: [
      { windup: 0.12, active: 0.07, recover: 0.2, dmg: 7, kb: 130, lunge: 150, stun: 0.15 },
      { windup: 0.12, active: 0.07, recover: 0.2, dmg: 7, kb: 130, lunge: 150, stun: 0.15 },
      { windup: 0.18, active: 0.09, recover: 0.32, dmg: 11, kb: 320, lunge: 190, stun: 0.26 },
    ],
  },
  maul: {
    name: 'Eclipse maul',
    blurb: 'A maul of black star-iron. Its second blow tears a small void into the ground that drags everyone near into it, then implodes.',
    reach: 96, arc: 2.4, moveMul: 0.9, slowDuring: 0.15, special: 'void', void: { r: 150, pull: 250, life: 1.05, dmg: 18, core: 80 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [
      { windup: 0.3, active: 0.1, recover: 0.36, dmg: 17, kb: 300, lunge: 110, stun: 0.3 },
      { windup: 0.38, active: 0.12, recover: 0.5, dmg: 21, kb: 120, lunge: 80, stun: 0.34, void: true },
    ],
  },
  // ---- Deep weapons (levels 52 to 88).
  cleaver: {
    name: 'Cleaver',
    blurb: 'A butcher\'s cleaver as long as an arm. It cuts every foe in its arc, and each extra body it bites through makes the blow land harder.',
    reach: 84, arc: 2.5, moveMul: 0.96, slowDuring: 0.24, special: 'cleave', cleave: { per: 0.35 },
    stats: { damage: 3, speed: 2, reach: 2 },
    combo: [
      { windup: 0.2, active: 0.09, recover: 0.28, dmg: 13, kb: 220, lunge: 120, stun: 0.22 },
      { windup: 0.26, active: 0.1, recover: 0.38, dmg: 17, kb: 340, lunge: 130, stun: 0.3 },
    ],
  },
  harpoon: {
    name: 'Harpoon',
    blurb: 'Throws a barbed harpoon down a line. If it sticks, the next swing reels the foe in on the rope and stabs them as they arrive.',
    reach: 360, arc: 0.3, moveMul: 0.98, slowDuring: 0.3, special: 'harpoon', ranged: true, harpoon: { speed: 980, range: 380, hold: 3.2, reelDmg: 14 },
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
    blurb: 'Whirls and lobs a stone over everything in the way. It lands on the red mark a moment later and staggers whoever stands there.',
    reach: 380, arc: 0.4, moveMul: 1.02, slowDuring: 0.35, special: 'sling', ranged: true, sling: { min: 120, max: 380, flight: 0.55, r: 46 },
    stats: { damage: 3, speed: 1, reach: 3 },
    combo: [
      { windup: 0.3, active: 0.05, recover: 0.26, dmg: 16, kb: 260, lunge: -20, stun: 0.34 },
    ],
  },
  gong: {
    name: 'Temple gong',
    blurb: 'A bronze gong on a pole. Every strike throws the foe a long way, and a foe slammed into a pillar, wall or the trees takes a second crash.',
    reach: 90, arc: 2.2, moveMul: 0.9, slowDuring: 0.14, special: 'gong', crash: { dmg: 16, stun: 0.6, window: 0.5 },
    stats: { damage: 2, speed: 1, reach: 2 },
    combo: [
      { windup: 0.28, active: 0.1, recover: 0.36, dmg: 11, kb: 640, lunge: 90, stun: 0.24 },
      { windup: 0.36, active: 0.12, recover: 0.48, dmg: 14, kb: 900, lunge: 80, stun: 0.3 },
    ],
  },
  stormlance: {
    name: 'Storm lance',
    blurb: 'A lance that holds a thunderhead. Each hit arcs lightning to two more foes nearby; with no one else to jump to, every third hit strikes twice.',
    reach: 112, arc: 0.7, moveMul: 1, slowDuring: 0.35, special: 'chain', chain: { jumps: 2, range: 230, mul: 0.6, charge: 3 },
    stats: { damage: 2, speed: 2, reach: 3 },
    combo: [
      { windup: 0.13, active: 0.07, recover: 0.2, dmg: 9, kb: 160, lunge: 120, stun: 0.15 },
      { windup: 0.13, active: 0.07, recover: 0.2, dmg: 9, kb: 160, lunge: 120, stun: 0.15 },
      { windup: 0.2, active: 0.09, recover: 0.32, dmg: 13, kb: 320, lunge: 170, stun: 0.26 },
    ],
  },
  fangs: {
    name: 'Venom fangs',
    blurb: 'A pair of snake fangs worn on the knuckles. Each bite leaves venom that slows the foe and makes every hit on them land harder.',
    reach: 56, arc: 1.5, moveMul: 1.07, slowDuring: 0.5, special: 'venom', venom: { max: 5, slow: 0.06, amp: 0.07, dur: 4 },
    stats: { damage: 1, speed: 3, reach: 1 },
    combo: [
      { windup: 0.06, active: 0.05, recover: 0.12, dmg: 5, kb: 70, lunge: 200, stun: 0.12 },
      { windup: 0.06, active: 0.05, recover: 0.12, dmg: 5, kb: 70, lunge: 200, stun: 0.12 },
      { windup: 0.1, active: 0.06, recover: 0.22, dmg: 8, kb: 220, lunge: 240, stun: 0.2 },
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
      { windup: 0.16, active: 0.08, recover: 0.24, dmg: 10, kb: 260, lunge: 140, stun: 0.2 },
      { windup: 0.24, active: 0.1, recover: 0.36, dmg: 13, kb: 420, lunge: 150, stun: 0.55 },
    ],
  },
  kusari: {
    name: 'Kusarigama',
    blurb: 'A sickle on a weighted chain. Two quick cuts, then it whirls the chain around itself, cutting everything close again and again while it walks.',
    reach: 96, arc: 1.8, moveMul: 1.02, slowDuring: 0.45, special: 'whirl', whirl: { dur: 0.95, every: 0.19, dmg: 6, r: 104 },
    stats: { damage: 2, speed: 3, reach: 2 },
    combo: [
      { windup: 0.1, active: 0.06, recover: 0.16, dmg: 7, kb: 120, lunge: 150, stun: 0.14 },
      { windup: 0.1, active: 0.06, recover: 0.16, dmg: 7, kb: 120, lunge: 150, stun: 0.14 },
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
    cost: 32, windup: 0.14, recover: 0.16, cd: 0.8, dmg: 15, kb: 340, range: 96, length: 186, thick: 24, life: 4.6, max: 2,
  },
  dash: {
    name: 'Dash', blurb: 'Bursts forward, untouchable, and rams whoever is in the way.',
    cost: 28, windup: 0.06, recover: 0.14, cd: 0.9, dmg: 19, kb: 330, speed: 1500, dur: 0.18,
  },
  seeker: {
    name: 'Seekers', blurb: 'Looses three slow wisps that curve after the foe.',
    cost: 38, windup: 0.22, recover: 0.2, cd: 0.7, dmg: 8, kb: 150, count: 3, spread: 0.42, speed: 340, turn: 2.6, life: 2.4, radius: 9,
  },
  grasp: {
    name: 'Grasp', blurb: 'A tendril lashes ahead and drags whoever it catches to your feet.',
    cost: 34, windup: 0.2, recover: 0.26, cd: 0.8, dmg: 11, length: 340, width: 30, stun: 0.45,
  },
  mend: {
    name: 'Mend', blurb: 'Kneels for a long moment, then knits its own wounds closed and heals every ally close by. A hit cancels it.',
    cost: 50, windup: 0.55, recover: 0.2, cd: 2.4, heal: 78, allyHeal: 58, r: 240,
  },
  // ---- Higher-level spells. Most of them leave something in the world (see arcana.js).
  frost: {
    name: 'Rime', blurb: 'A cone of frost that slows. Anyone already slowed is frozen solid instead.',
    cost: 34, windup: 0.2, recover: 0.2, cd: 0.7, dmg: 7, kb: 90, range: 230, half: 0.55, slow: 0.5, slowFor: 2.6, freezeDmg: 14, freeze: 1.1,
  },
  swap: {
    name: 'Swap', blurb: 'Trades places with the first foe along a long line ahead. Good for throwing them into the dark.',
    cost: 30, windup: 0.16, recover: 0.2, cd: 0.9, length: 540, width: 34, daze: 0.4,
  },
  totem: {
    name: 'Totem', blurb: 'Plants a bone totem just behind it that shoots at the nearest foe for seven seconds. A foe who walks into it knocks it over.',
    cost: 40, windup: 0.24, recover: 0.2, cd: 1, range: -48, life: 7, every: 0.9, sight: 400, dmg: 6, kb: 120, speed: 430, r: 26,
  },
  hush: {
    name: 'Hush', blurb: 'A slow moth of silence. Whoever it touches cannot cast for a while and loses spirit to you.',
    cost: 30, windup: 0.18, recover: 0.2, cd: 0.8, dmg: 5, speed: 380, life: 1.7, radius: 14, silence: 3.5, steal: 25,
  },
  well: {
    name: 'Gravity well', blurb: 'Opens a well ahead that drags foes toward its heart, then collapses on whoever is still inside.',
    cost: 42, windup: 0.22, recover: 0.2, cd: 0.8, range: 220, r: 165, pull: 175, life: 1.8, dmg: 20, kb: 320, core: 72,
  },
  rewind: {
    name: 'Rewind', blurb: 'Leaves an hourglass where it stands. Three seconds later it snaps back there and gets back half the health it lost meanwhile.',
    cost: 38, windup: 0.12, recover: 0.12, cd: 1.6, delay: 3, back: 0.5,
  },
  ricochet: {
    name: 'Ricochet', blurb: 'A spark that bounces off walls and the edge of the ring, hitting harder after every bounce.',
    cost: 36, windup: 0.2, recover: 0.2, cd: 0.7, dmg: 8, per: 5, bounces: 4, speed: 640, life: 3, radius: 11, kb: 200,
  },
  leech: {
    name: 'Leech', blurb: 'Hooks a blood tether into a foe ahead and drinks from them while you stay close. Walls and distance snap it.',
    cost: 40, windup: 0.2, recover: 0.2, cd: 1, range: 360, half: 0.5, life: 3.6, dps: 8, slow: 0.82, snap: 440,
  },
  cage: {
    name: 'Thorn cage', blurb: 'Raises a ring of thorns around the foe. Crossing it, in or out, cuts and throws you back.',
    cost: 44, windup: 0.26, recover: 0.2, cd: 1.2, range: 300, half: 0.75, r: 115, life: 3.6, dmg: 11, ahead: 200,
  },
  pact: {
    name: 'Blood pact', blurb: 'Pays a heart of its own health. Its next four weapon hits strike much harder and drink back half the damage.',
    cost: 10, windup: 0.3, recover: 0.16, cd: 2, price: 30, hits: 4, mul: 1.6, drink: 0.5, last: 9,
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
    name: 'Soul link', blurb: 'Binds its soul to the foe ahead. For five seconds, half of every hurt it takes is also dealt to the linked foe.',
    cost: 36, windup: 0.18, recover: 0.2, cd: 1.4, range: 380, half: 0.6, life: 5, share: 0.5, snap: 520,
  },
  ward: {
    name: 'Ward', blurb: 'Draws a warding circle around itself. Allies inside take less hurt, and foes inside are slowed and singed.',
    cost: 42, windup: 0.24, recover: 0.2, cd: 1.4, r: 150, life: 4.5, guard: 0.6, slow: 0.7, dps: 5,
  },
  gale: {
    name: 'Gale', blurb: 'A howling gust in a wide cone. It hurls foes away and turns their arrows, bolts and wisps around to fly back at them.',
    cost: 38, windup: 0.22, recover: 0.2, cd: 1, range: 300, half: 0.7, dmg: 8, kb: 760, stun: 0.3,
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

// ---- The abyss kit (levels 91 to 200). Each item is drawn from an older one
// (its `base`: the same art and the same machinery) but carries its own name,
// numbers and, for cloaks, its own mix of rules.
function variant(table, base, over, dmg = 1, speed = 1) {
  const b = table[base];
  const v = { ...JSON.parse(JSON.stringify(b)), ...over, base: b.base || base };
  if (v.combo) v.combo = v.combo.map((s) => ({ ...s, dmg: Math.round(s.dmg * dmg), windup: +(s.windup * speed).toFixed(3), recover: +(s.recover * speed).toFixed(3) }));
  if (v.dmg) v.dmg = Math.round(v.dmg * dmg);
  return v;
}
const W = (base, name, blurb, over, dmg, speed) => variant(WEAPONS, base, { name, blurb, ...over }, dmg, speed);
Object.assign(WEAPONS, {
  bonesaw: W('cleaver', 'Bonesaw', 'A toothed saw that chews through crowds. Every extra body in its arc makes the bite much worse.', { cleave: { per: 0.55 }, stats: { damage: 3, speed: 2, reach: 2 } }, 1.1),
  gaff: W('harpoon', 'Whalebone gaff', 'A hook carved from a whale\'s rib. Flies farther and holds longer, and the reel stabs deep.', { harpoon: { speed: 1100, range: 460, hold: 4.5, reelDmg: 20 }, reach: 440 }, 1.15),
  thurible: W('censer', 'Ember thurible', 'Swings hot coals instead of incense. Its clouds are wider and last longer, and allies inside mend faster.', { incense: { r: 92, life: 4.6, slow: 0.55, heal: 9, max: 4 } }, 1.2),
  starsling: W('sling', 'Star sling', 'Hurls a falling star instead of a stone. It lands faster, wider and harder.', { sling: { min: 120, max: 440, flight: 0.42, r: 62 }, reach: 440 }, 1.25),
  wardrum: W('gong', 'War drum', 'A drum on a pole, beaten like a ram. Throws foes even farther and the crash into walls is brutal.', { crash: { dmg: 24, stun: 0.8, window: 0.6 } }, 1.15, 0.92),
  trident: W('stormlance', 'Thunder trident', 'Three prongs, three storms. Lightning jumps to three more foes and every second hit strikes twice alone.', { chain: { jumps: 3, range: 260, mul: 0.65, charge: 2 } }, 1.1),
  scorpion: W('fangs', 'Scorpion tail', 'A barbed tail strapped to the arm. Its venom stacks deeper and bites harder for longer.', { venom: { max: 7, slow: 0.07, amp: 0.08, dur: 5.5 }, reach: 64 }, 1.15),
  sunglaive: W('crescent', 'Sun glaive', 'A glaive of beaten gold. Its crescent flies fast and wide, burning through everyone in its path.', { wave: { speed: 720, range: 560, w0: 44, w1: 150, mul: 0.75 } }, 1.15),
  tombdoor: W('coffin', 'Tomb door', 'A slab of a crypt door. Almost nothing gets through its face, and the second bash flattens.', { guard: { mul: 0.25, arc: 1.35 }, moveMul: 0.88 }, 1.25, 1.08),
  moonchain: W('kusari', 'Moon chain', 'A silver crescent on a long chain. It whirls longer and wider, cutting all the while.', { whirl: { dur: 1.3, every: 0.17, dmg: 7, r: 124 } }, 1.1),
  nightmaul: W('maul', 'Night maul', 'Forged from the dark between stars. Its void is wider, pulls harder and implodes with a roar.', { void: { r: 190, pull: 320, life: 1.2, dmg: 26, core: 96 } }, 1.15),
  hexlantern: W('lantern', 'Hex lantern', 'Burns a sickly green witchfire that lingers longer and bites harder.', {}, 1.35),
  bonebow: W('bow', 'Bone longbow', 'Strung with sinew. Arrows fly farther and hit cruelly hard at the end of their flight.', {}, 1.3, 0.95),
  twinmoon: W('chakram', 'Twin moon', 'A ring of two pale moons. It cuts harder on the way out and harder still on the way back.', {}, 1.35),
  graveanchor: W('anchor', 'Grave anchor', 'Hauled up from a drowned churchyard. It roots foes where they stand and hits like a falling bell.', {}, 1.35, 1.05),
  estoc: W('rapier', 'Duelist\'s estoc', 'A needle-thin blade for a patient hand. Each clean hit builds a flourish that pays off far harder.', {}, 1.3, 0.94),
  widow: W('sickles', 'Widow sickles', 'Black-hooked sickles. Their wounds bleed deeper, and the fourth cut rips them wide.', {}, 1.3, 0.95),
  briar: W('whip', 'Briar whip', 'A whip of living bramble. It yanks foes in and tears spirit from them with every crack.', {}, 1.3),
  morningstar: W('flail', 'Morningstar', 'A spiked iron ball on a long chain. Only the head hurts, and it hurts a great deal.', {}, 1.35, 1.04),
  prism: W('mirror', 'Prism blade', 'A blade of cut crystal. Its reflections strike again, brighter and harder.', {}, 1.3),
});

const S = (base, name, blurb, over, dmg) => variant(SPELLS, base, { name, blurb, ...over }, dmg);
Object.assign(SPELLS, {
  sunbeam: S('blast', 'Sunspear', 'A spear of noon light. Slower to charge, but it reaches the far edge and burns hard.', { length: 900, width: 32, windup: 0.46 }, 1.5),
  rootburst: S('bloom', 'Rootburst', 'Old roots heave up under the mark, wider and harder than any bloom.', { radius: 110, delay: 0.6 }, 1.4),
  bastion: S('wall', 'Bastion', 'Raises a long rampart of black stone that stands far longer.', { length: 260, thick: 30, life: 7, max: 3 }, 1.3),
  comet: S('dash', 'Comet', 'Becomes a streak of light and slams through everything ahead.', { speed: 1800, dur: 0.22 }, 1.6),
  swarm: S('seeker', 'Moth swarm', 'Looses five moths that hunt the foe down.', { count: 5, spread: 0.6, turn: 3.2 }, 1.2),
  chainsnare: S('grasp', 'Chain snare', 'A chain of iron hooks lashes much farther and drags the foe in.', { length: 460, stun: 0.6 }, 1.5),
  sanctuary: S('mend', 'Sanctuary', 'A long hymn that heals itself and every ally nearby almost to full. A hit still breaks it.', { heal: 120, allyHeal: 90, r: 300, windup: 0.75 }),
  glacier: S('frost', 'Glacier', 'A wide cone of deep cold. Slows longer and freezes harder.', { range: 280, half: 0.7, slowFor: 3.4, freeze: 1.5 }, 1.5),
  shadowswap: S('swap', 'Shadow step', 'Trades places with a foe far down the line and leaves them reeling.', { length: 700, daze: 0.8 }),
  idol: S('totem', 'Idol', 'Plants a stone idol that fires faster and longer at the nearest foe.', { life: 10, every: 0.65, sight: 480 }, 1.5),
  silence: S('hush', 'Dead silence', 'A grey moth that silences for longer and steals more spirit.', { silence: 5, steal: 40, speed: 440 }, 1.6),
  blackhole: S('well', 'Black hole', 'A wider, hungrier well that collapses with crushing force.', { r: 210, pull: 240, life: 2.1 }, 1.6),
  timeloop: S('rewind', 'Time loop', 'Snaps back after three seconds and recovers nearly all the health it lost.', { back: 0.85 }),
  starburst: S('ricochet', 'Starburst', 'A star that bounces six times, hitting harder after each bounce.', { bounces: 6, per: 6 }, 1.25),
  bloodtie: S('leech', 'Blood tie', 'A thick tether that drinks deep and stretches far before it snaps.', { range: 420, life: 5, dps: 12, snap: 560 }),
  bramble: S('cage', 'Bramble ring', 'A wider, thicker ring of thorns that lasts and cuts deeper.', { r: 140, life: 5 }, 1.6),
  oath: S('pact', 'Black oath', 'Pays a heart for six weapon hits that strike far harder and drink deep.', { hits: 6, mul: 1.9, drink: 0.6 }),
  phase: S('blink', 'Phase', 'Steps far through the air and leaves an afterimage that bursts wide.', { range: 320, r: 110 }, 1.6),
  starfall: S('meteor', 'Starfall', 'Pulls a whole star down on a spot ahead. Wider, harder, and it burns longer.', { r: 130, burn: { r: 96, life: 3.6, dps: 12 } }, 1.5),
  tempest: S('gale', 'Tempest', 'A storm in a cone. It flings foes clear across the clearing and turns every shot around.', { range: 380, half: 0.85, kb: 1000, stun: 0.5 }, 1.6),
});

const C = (art, name, blurb, rules) => ({ name, blurb, art, fx: art, ...rules });
Object.assign(CLOAKS, {
  aurora: C('wisp', 'Aurora cloak', 'Ribbons of sky-light. Two wisps\' worth of light zap foes, and the cold of it chills whoever strikes.', { wisp: { r: 200, every: 0.75, dmg: 6 }, hoarfrost: { slow: 0.7, dur: 1.2 } }),
  lich: C('void', 'Lich shroud', 'Spells cost health, not spirit, but it drinks back from every hurt it deals.', { bloodCast: 0.35, lifesteal: 0.1 }),
  bloodmoon: C('wolf', 'Blood moon cloak', 'Wilder as it bleeds, and it drinks from every wound it opens.', { fury: { dmg: 0.4, speed: 0.12 }, lifesteal: 0.08 }),
  tempestc: C('storm', 'Tempest cloak', 'Lightning every third hit, and it walks faster in the wind.', { storm: { every: 3, dmg: 16 }, speedMul: 1.06 }),
  crypt: C('plague', 'Crypt cloak', 'Grave-damp and rotten. Foes close by sicken, and it shrugs off the closing dark.', { plague: { r: 110, dps: 3.6 }, burnMul: 0.5 }),
  sphinx: C('hourglass', 'Sphinx cloak', 'Time thickens around it when it is hurt, and spells come back twice as fast.', { hourglass: { r: 300, slow: 0.5, dur: 3, cd: 11 }, spellCd: 0.5 }),
  tortoise: C('shell', 'Tortoise cloak', 'A great shell. Standing still nearly stops all harm, and it is hard to shove.', { shell: { after: 0.6, mul: 0.4 }, kbMul: 0.6, speedMul: 0.93 }),
  seraph: C('phoenix', 'Seraph cloak', 'Rises once when knocked out, and its allies nearby hit harder.', { phoenix: { hp: 75, r: 150, dmg: 22 }, banner: { r: 240, dmg: 0.12, spirit: 1.2 } }),
  shard: C('mirror', 'Shard cloak', 'Turns a blow back every four seconds, and cuts anyone who cuts it.', { mirror: { cd: 4 }, thorns: 6 }),
  magnet: C('lodestone', 'Magnet cloak', 'Drags foes in hard, and lightning strikes every fifth hit.', { lodestone: { r: 340, pull: 60 }, storm: { every: 5, dmg: 12 } }),
  wraith: C('ghost', 'Wraith cloak', 'Passes through bodies and walls, moves fast, and drinks a little from every hit.', { ghost: true, speedMul: 1.08, lifesteal: 0.06 }),
  gilded: C('dice', 'Gilded cloak', 'Lined with loaded dice: rolls high more often than low, and every hit gives back spirit.', { dice: { high: 2.5, low: 0.75 }, spiritOnHit: 1.6 }),
  ironbark: C('oak', 'Ironbark cloak', 'Nothing staggers it, and standing still hardens its bark.', { oak: true, stunMul: 0.2, speedMul: 0.95, shell: { after: 0.9, mul: 0.6 } }),
  beacon: C('candle', 'Beacon cloak', 'Burns brighter as the fight wears on, and refills spirit fast.', { candle: { per: 0.015, every: 1, max: 0.55 }, spiritRegen: 1.5 }),
  saint: C('martyr', 'Saint\'s cloak', 'Mends whenever unhurt, and bursts like a sun when it falls.', { martyr: { r: 180, dmg: 52 }, regen: 3, regenAfter: 2.5 }),
  rimeglass: C('glass', 'Rimeglass cloak', 'Hits much harder, breaks a little easier, and chills whoever strikes it.', { dealMul: 1.4, dmgMul: 1.25, hoarfrost: { slow: 0.6, dur: 1.4 } }),
  echoveil: C('echo', 'Echo veil', 'Spells charge fast, cost less and come back in half the time.', { spellCd: 0.5, castMul: 0.7, spellCost: 0.8 }),
  warlord: C('banner', 'Warlord\'s banner', 'Allies nearby hit much harder, and so does it as it bleeds.', { banner: { r: 320, dmg: 0.24, spirit: 1.5 }, fury: { dmg: 0.3, speed: 0.08 } }),
  nocturne: C('vampire', 'Nocturne cloak', 'Drinks a fifth of every hurt it deals, but walks a little slower in the light.', { lifesteal: 0.2, speedMul: 0.96 }),
  eclipse: C('void', 'Eclipse cloak', 'Spells cost health, cost a third less, return fast, and a wisp zaps foes.', { bloodCast: 0.4, spellCost: 0.67, spellCd: 0.6, wisp: { r: 170, every: 1.1, dmg: 6 } }),
});
// `none` must stay the last, hidden cloak.
{ const none = CLOAKS.none; delete CLOAKS.none; CLOAKS.none = none; }
export const spellKind = (id) => SPELLS[id]?.base || id;
export const weaponArt = (id) => WEAPONS[id]?.base || id;
export const cloakArt = (id) => CLOAKS[id]?.art || id;

export const LOOK = {
  kind: ['lamb', 'fox', 'cat', 'hare', 'owl', 'frog', 'bat'],
  horns: ['curl', 'spike', 'antler', 'moth', 'halo', 'nub', 'none'],
  ears: ['floppy', 'perky', 'tuft'],
  eyes: ['round', 'sleepy', 'bright', 'glow'],
  mark: ['moon', 'eye', 'runes', 'spots', 'none'],
  wool: ['#efe4d0', '#d8bd92', '#9a8c86', '#433746', '#c7875f', '#b5c6bb', '#e08a4a', '#7a8a5c', '#5b6f8c', '#2a2430'],
  cloak: ['#a8243a', '#3d5c8c', '#4a6b39', '#6a3d7c', '#c08a2b', '#2f2934', '#1f6b6b', '#8c4a2b', '#d0c8b8', '#5a1830'],
};
export const KIND_NAMES = { lamb: 'Lamb', fox: 'Fox', cat: 'Cat', hare: 'Hare', owl: 'Owl', frog: 'Frog', bat: 'Bat' };

export const DEFAULT_LOOK = { kind: 'lamb', horns: 'curl', ears: 'floppy', eyes: 'round', mark: 'moon', wool: LOOK.wool[0], cloak: LOOK.cloak[0] };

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
// Every XP gain is multiplied by this before it is added.
export const XP_MULT = 1.3;
// Levels stop at MAX_LEVEL. A save found above it is set back to RESET_LEVEL.
export const MAX_LEVEL = 200;
export const RESET_LEVEL = 65;
// A brand-new save starts at this level.
export const START_LEVEL = 25;
export const levelXp = (l) => 50 * (l - 1) * l; // total XP needed to reach level l
export const levelFor = (xp) => { let l = 1; while (l < MAX_LEVEL && xp >= levelXp(l + 1)) l++; return l; };
// The XP a save may hold: never below the start of START_LEVEL, above the cap
// it drops back to RESET_LEVEL, and it never climbs past the start of MAX_LEVEL.
export function cappedXp(xp) {
  xp = Math.max(levelXp(START_LEVEL), Number(xp) || 0);
  if (xp > levelXp(MAX_LEVEL + 1) - 1) return levelXp(RESET_LEVEL);
  return Math.min(xp, levelXp(MAX_LEVEL));
}
export const STARTER = {
  weapon: ['sword', 'dagger'], spell: ['blast', 'dash'], cloak: ['moth', 'bell'],
  kind: ['lamb', 'fox'], horns: ['curl', 'nub', 'none'], ears: ['floppy', 'perky', 'tuft'], eyes: ['round', 'sleepy'], mark: ['moon', 'none'],
  wool: LOOK.wool.slice(0, 4), cloakDye: LOOK.cloak.slice(0, 3), arena: ['grove'],
};
export const UNLOCKS = [
  { level: 2, items: [['weapon', 'hammer'], ['kind', 'cat'], ['horns', 'spike'], ['cloakDye', LOOK.cloak[3]], ['wool', LOOK.wool[4]]] },
  { level: 3, items: [['spell', 'bloom'], ['cloak', 'thorn'], ['kind', 'hare'], ['eyes', 'bright'], ['arena', 'crypt']] },
  { level: 4, items: [['spell', 'wall'], ['cloak', 'ember'], ['mark', 'eye'], ['horns', 'antler'], ['cloakDye', LOOK.cloak[4]]] },
  { level: 5, items: [['weapon', 'scythe'], ['kind', 'owl'], ['cloak', 'raven'], ['arena', 'frost'], ['wool', LOOK.wool[5]]] },
  { level: 6, items: [['spell', 'seeker'], ['cloak', 'tide'], ['eyes', 'glow'], ['horns', 'moth'], ['cloakDye', LOOK.cloak[5]]] },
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
  // ---- The abyss kit (levels 92 to 200).
  { level: 92, items: [['weapon', 'bonesaw']] },
  { level: 94, items: [['cloak', 'aurora']] },
  { level: 96, items: [['spell', 'sunbeam']] },
  { level: 97, items: [['weapon', 'gaff']] },
  { level: 99, items: [['cloak', 'lich']] },
  { level: 101, items: [['spell', 'rootburst']] },
  { level: 103, items: [['weapon', 'thurible']] },
  { level: 105, items: [['cloak', 'bloodmoon']] },
  { level: 107, items: [['spell', 'bastion']] },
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
  { level: 200, items: [['spell', 'tempest']] },
];
// The level an item unlocks at (1 for starter items).
export function unlockLevel(kind, id) {
  if (STARTER[kind]?.includes(id)) return 1;
  for (const u of UNLOCKS) if (u.items.some(([k, v]) => k === kind && v === id)) return u.level;
  return 1;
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
