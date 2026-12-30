// Every creature in the dungeons, as plain data. Each monster has a body
// (health, size, speed), a way of moving, and a list of attacks built from a
// small set of shared primitives that the monster runner understands:
//
//   bite    a melee arc with a lunge          charge  a telegraphed rush
//   leap    jump to a marked landing spot     bolt    aimed projectiles
//   lob     arcing shots that burst on land   nova    rings of projectiles
//   spiral  rotating arms of projectiles      slam    a ground strike circle
//   wave    an expanding shockwave ring       spikes  lines of eruptions
//   rain    marked circles that strike later  beam    a sweeping ray
//   zone    a lingering pool or storm         summon  call more monsters
//   burrow  hide underground, erupt below     explode a self-destructing blast
//   blink   vanish and reappear behind        tongue  a lash that pulls in
//   cone    breath in front, over time        spin    a spinning flail
//   lance   a long straight line strike
//
// Monsters are meant to be weaker than vessels: their hits take a quarter to
// a half of a heart, and two or three good combos fell most of them. Bosses
// hit for a heart or more and change pattern as they weaken.

import { SIDES } from './delve-sides.js';
import { QUEST_ENCOUNTERS, questCreatureType } from './quest-encounters.js';
import { QUEST_FRONTIER_EXPANSION } from './quest-expansion.js';
import { QUEST_COAST_WILDLIFE, QUEST_WILDLIFE } from './quest-wildlife.js';

// ---------------------------------------------------------------- dungeons

// `hard` scales a dungeon's monsters: health, damage, how many come, how fast
// they act, and the boss's health on top. Small steps matter a lot, because
// they multiply together over ten rooms. These were set by simulating hundreds
// of delves with the house rivals and Auto cards on, alone and in parties.
// They clear the first dungeon about two times in three and the last about one
// time in six. `ease` evens out a boss that is harder than the dungeon's other one.
export const DUNGEONS = [
  {
    id: 'grove', hard: { hp: 1, dmg: 0.58, count: 1, pace: 1, bossHp: 0.62 }, reward: 1, name: 'The Hollow Grove', arena: 'grove',
    line: 'Rotting roots and spore-choked shrines. The first descent.',
    flame: '#9fd06a', accent: '#7fa86a',
    enemies: ['sporeling', 'thornhog', 'gloommoth', 'creeper', 'acolyte', 'beetle'],
    bosses: ['sporemother', 'bramblehorn'],
    traps: ['spikes', 'brambles', 'rune', 'blade'],
  },
  {
    id: 'crypt', hard: { hp: 1.05, dmg: 0.62, count: 1, pace: 1, bossHp: 0.62 }, reward: 1.8, name: 'The Ossuary', arena: 'crypt',
    line: 'Bone-stacked halls where a choir never stops singing.',
    flame: '#f4c56a', accent: '#b9a7d6',
    enemies: ['skitter', 'warden', 'shade', 'archer', 'priest', 'rattlesack'],
    bosses: ['bonechoir', 'gravekeeper'],
    traps: ['spikes', 'blade', 'rune', 'vent'],
  },
  {
    id: 'frost', hard: { hp: 1.1, dmg: 0.65, count: 1, pace: 1, bossHp: 0.6 }, ease: { matriarch: 0.75, colossus: 1.15 }, reward: 2.7, name: 'Rime Hollow', arena: 'frost',
    line: 'Frozen caverns hung with webs and icicles.',
    flame: '#9fe8ff', accent: '#9fc8e0',
    enemies: ['frostling', 'rimewolf', 'iciclebat', 'golem', 'snowhag', 'crystalsnail'],
    bosses: ['matriarch', 'colossus'],
    traps: ['icicles', 'spikes', 'blade', 'rune'],
  },
  {
    id: 'ember', hard: { hp: 1.15, dmg: 0.67, count: 1, pace: 1, bossHp: 0.6 }, ease: { bishop: 0.85 }, reward: 3.8, name: 'The Cinder Shrine', arena: 'ember',
    line: 'A burning temple where the faithful walk into the fire.',
    flame: '#ff8a3a', accent: '#e0794a',
    enemies: ['imp', 'zealot', 'magmaslug', 'pyrehound', 'idol', 'martyr'],
    bosses: ['bishop', 'salamander'],
    traps: ['vent', 'spikes', 'blade', 'embers'],
  },
  {
    id: 'bog', hard: { hp: 1.22, dmg: 0.71, count: 1.05, pace: 1.03, bossHp: 0.6 }, ease: { heronwitch: 0.85 }, reward: 5, name: 'The Drowned Mire', arena: 'bog',
    line: 'Black water, reeds, and things that watch from under it.',
    flame: '#c6f07a', accent: '#a6c46a',
    enemies: ['leech', 'toad', 'mireeye', 'lurker', 'witchling', 'tentacle'],
    bosses: ['siltmother', 'heronwitch'],
    traps: ['pool', 'rune', 'spikes', 'vent'],
  },
];
// The strange side of each dungeon: the same monsters, bosses and traps under
// rules of its own. `of` names the dungeon that has to be beaten first.
export const STRANGE_DUNGEONS = DUNGEONS.map((d) => ({ ...d, ...SIDES[d.id], id: `strange-${d.id}`, of: d.id }));
export const DUNGEON_BY_ID = Object.fromEntries([...DUNGEONS, ...STRANGE_DUNGEONS].map((d) => [d.id, d]));

// ---------------------------------------------------------------- shorthand

// Attack builders keep the tables readable. Times are in seconds, distances in
// world units (a vessel is 40 across), damage in health (a heart is 30).
const bite = (o) => ({ kind: 'bite', windup: 0.4, active: 0.12, recover: 0.45, cd: 1.2, range: [0, 70], dmg: 8, kb: 180, lunge: 220, reach: 46, arc: 1.8, stun: 0.18, weight: 1, ...o });
const charge = (o) => ({ kind: 'charge', windup: 0.7, active: 0.8, recover: 0.6, cd: 3.2, range: [120, 440], dmg: 11, kb: 380, speed: 520, dist: 440, stun: 0.25, weight: 1, ...o });
const leap = (o) => ({ kind: 'leap', windup: 0.5, active: 0.45, recover: 0.55, cd: 3, range: [100, 380], dmg: 11, kb: 300, r: 54, dist: 380, stun: 0.25, weight: 1, ...o });
const bolt = (o) => ({ kind: 'bolt', windup: 0.5, active: 0.05, recover: 0.4, cd: 2.2, range: [120, 520], dmg: 7, kb: 120, count: 1, spread: 0.3, speed: 300, size: 8, life: 2.6, turn: 0, burst: 1, gap: 0.18, look: 'orb', weight: 1, ...o });
const lob = (o) => ({ kind: 'lob', windup: 0.5, active: 0.1, recover: 0.5, cd: 2.6, range: [100, 480], dmg: 9, kb: 200, r: 48, flight: 0.8, count: 1, scatter: 0, look: 'orb', weight: 1, ...o });
const nova = (o) => ({ kind: 'nova', windup: 0.6, active: 0.1, recover: 0.5, cd: 3.5, range: [0, 600], dmg: 7, kb: 120, count: 10, speed: 220, size: 8, life: 3, waves: 1, gap: 0.4, twist: 0.15, look: 'orb', weight: 1, ...o });
const spiral = (o) => ({ kind: 'spiral', windup: 0.6, active: 3, recover: 0.6, cd: 6, range: [0, 700], dmg: 6, kb: 100, arms: 2, every: 0.15, spin: 2, speed: 190, size: 8, life: 3.4, look: 'orb', weight: 1, ...o });
const slam = (o) => ({ kind: 'slam', windup: 0.75, active: 0.1, recover: 0.6, cd: 2.6, range: [0, 110], dmg: 12, kb: 340, r: 70, at: 40, stun: 0.3, look: 'dust', weight: 1, ...o });
const wave = (o) => ({ kind: 'wave', windup: 0.8, active: 0.1, recover: 0.6, cd: 4.5, range: [0, 300], dmg: 8, kb: 260, speed: 300, maxR: 280, width: 26, look: 'dust', weight: 1, ...o });
const spikes = (o) => ({ kind: 'spikes', windup: 0.8, active: 0.1, recover: 0.7, cd: 3.4, range: [0, 420], dmg: 11, kb: 300, dirs: 1, fan: 0, n: 6, gap: 52, r: 30, step: 0.07, look: 'spike', stun: 0.25, weight: 1, ...o });
const rain = (o) => ({ kind: 'rain', windup: 0.7, active: 0.1, recover: 0.5, cd: 3.4, range: [0, 640], dmg: 10, kb: 220, count: 3, r: 52, scatter: 60, delay: 0.9, stagger: 0.15, look: 'thorn', stun: 0.25, weight: 1, ...o });
const beam = (o) => ({ kind: 'beam', windup: 0.9, active: 1.2, recover: 0.6, cd: 4.5, range: [0, 520], dmg: 5, kb: 90, len: 440, width: 24, sweep: 0.8, arms: 1, tick: 0.2, look: 'ray', weight: 1, ...o });
const zone = (o) => ({ kind: 'zone', windup: 0.6, active: 0.1, recover: 0.5, cd: 7, range: [0, 600], dps: 6, r: 70, life: 5, slow: 0.6, follow: 0, look: 'frost', weight: 1, ...o });
const summon = (o) => ({ kind: 'summon', windup: 0.9, active: 0.1, recover: 0.6, cd: 9, range: [0, 900], count: 2, max: 6, dist: 110, weight: 1, ...o });
const burrow = (o) => ({ kind: 'burrow', windup: 0.4, active: 1.1, recover: 0.8, cd: 4, range: [0, 640], dmg: 11, kb: 320, r: 60, speed: 260, stun: 0.3, look: 'dirt', weight: 1, ...o });
const explode = (o) => ({ kind: 'explode', windup: 1.1, active: 0.05, recover: 0.1, cd: 0, range: [0, 80], dmg: 16, kb: 420, r: 90, stun: 0.3, look: 'fire', weight: 1, ...o });
const blink = (o) => ({ kind: 'blink', windup: 0.3, active: 0.7, recover: 0.05, cd: 3.6, range: [0, 600], behind: 64, then: null, weight: 1, ...o });
const tongue = (o) => ({ kind: 'tongue', windup: 0.6, active: 0.15, recover: 0.5, cd: 3, range: [70, 300], dmg: 8, len: 300, width: 28, stun: 0.45, weight: 1, ...o });
const cone = (o) => ({ kind: 'cone', windup: 0.7, active: 1.4, recover: 0.6, cd: 5, range: [0, 300], dmg: 5, kb: 60, reach: 300, arc: 0.9, tick: 0.2, track: 1.2, look: 'fire', weight: 1, ...o });
const spin = (o) => ({ kind: 'spin', windup: 0.6, active: 1.4, recover: 0.7, cd: 3.6, range: [0, 120], dmg: 6, kb: 200, reach: 72, tick: 0.25, speed: 90, weight: 1, ...o });
const lance = (o) => ({ kind: 'lance', windup: 0.7, active: 0.1, recover: 0.5, cd: 3, range: [60, 380], dmg: 12, kb: 300, len: 380, width: 34, stun: 0.3, look: 'spike', weight: 1, ...o });

// ---------------------------------------------------------------- monsters

// move: chase | kite | orbit | still | wander | hop | swarm
// keep: preferred distance from its target. tier: 1-3, later rooms allow higher.
// cost: how much of a room's budget it uses. blood: color of what spills out.
export const MONSTERS = {
  // ---- The Hollow Grove
  sporeling: {
    name: 'Sporeling', biome: 'grove', tier: 1, cost: 1,
    line: 'A hopping toadstool with a mouthful of needle teeth.',
    hp: 28, r: 14, speed: 160, move: 'hop', keep: 40, blood: '#d8c48a',
    attacks: [bite({ id: 'nip', windup: 0.32, dmg: 6, lunge: 260, reach: 38, cd: 0.9 })],
  },
  thornhog: {
    name: 'Thornback Hog', biome: 'grove', tier: 2, cost: 2,
    line: 'A boar wearing a back of bark. It charges, and walls stop it cold.',
    hp: 58, r: 20, speed: 110, move: 'chase', keep: 180, blood: '#8c3a2a', mass: 2,
    attacks: [charge({ id: 'rush', wallStun: 1.2 }), bite({ id: 'gore', windup: 0.45, dmg: 9, reach: 50 })],
  },
  gloommoth: {
    name: 'Gloom Moth', biome: 'grove', tier: 1, cost: 1, flies: true,
    line: 'Dusty wings that shed glowing spores in threes.',
    hp: 24, r: 15, speed: 150, move: 'orbit', keep: 260, blood: '#b8a3d8',
    attacks: [bolt({ id: 'spores', count: 3, spread: 0.32, speed: 260, dmg: 6, look: 'spore', windup: 0.55, popAtRange: true })],
  },
  creeper: {
    name: 'Bramble Creeper', biome: 'grove', tier: 2, cost: 2,
    line: 'A thorny root that dives underground and bursts up beneath you.',
    hp: 40, r: 16, speed: 110, move: 'wander', keep: 200, blood: '#5d7a3a',
    attacks: [burrow({ id: 'dive', cd: 3.6, dmg: 11, look: 'thorn' }), bite({ id: 'lash', dmg: 7, reach: 56, arc: 2.2 })],
  },
  acolyte: {
    name: 'Hollow Acolyte', biome: 'grove', tier: 2, cost: 2,
    line: 'A hooded crow of the grove cult. It calls thorns up out of the ground.',
    hp: 36, r: 15, speed: 120, move: 'kite', keep: 300, blood: '#8c2a3a',
    attacks: [rain({ id: 'thorns', count: 3, r: 50, cd: 3.6, look: 'thorn' }), bolt({ id: 'mote', speed: 220, turn: 1.6, dmg: 6, cd: 2.6, look: 'spore', life: 3 })],
  },
  beetle: {
    name: 'Beetle Knight', biome: 'grove', tier: 3, cost: 3,
    line: 'A sworn beetle behind a shell shield. Hit it from the side.',
    hp: 72, r: 19, speed: 95, move: 'chase', keep: 60, blood: '#6fae6a', mass: 2.5, shield: 0.3, stunMul: 0.6,
    attacks: [bite({ id: 'sweep', windup: 0.6, arc: 2.6, reach: 70, dmg: 11, kb: 300, lunge: 120, cd: 1.6 }), slam({ id: 'stomp', r: 74, dmg: 12, cd: 4.2, range: [0, 90] })],
  },

  // ---- The Ossuary
  skitter: {
    name: 'Skitterbone', biome: 'crypt', tier: 1, cost: 0.6, pack: 3,
    line: 'Rat bones held together by spite. Never alone.',
    hp: 16, r: 12, speed: 205, move: 'swarm', keep: 30, blood: '#d9cfb8',
    attacks: [bite({ id: 'gnaw', windup: 0.26, dmg: 5, lunge: 200, reach: 34, cd: 0.8, kb: 90 })],
  },
  warden: {
    name: 'Grave Mole', biome: 'crypt', tier: 2, cost: 2,
    line: 'A blind mole that digs the graves. Its claws shake the floor.',
    hp: 60, r: 18, speed: 100, move: 'chase', keep: 70, blood: '#c8bfa8', mass: 1.8,
    attacks: [slam({ id: 'shovel', at: 50, r: 64, dmg: 12, cd: 2.2 }), wave({ id: 'tremor', cd: 4.6, dmg: 8, maxR: 260 })],
  },
  shade: {
    name: 'Wailing Shade', biome: 'crypt', tier: 2, cost: 2, flies: true, fades: true,
    line: 'The ghost of a hound. It fades from sight, then lunges from behind.',
    hp: 30, r: 15, speed: 140, move: 'orbit', keep: 220, blood: '#9fe0d8',
    attacks: [blink({ id: 'vanish', then: 'rake', cd: 3.4 }), bite({ id: 'rake', windup: 0.28, dmg: 9, reach: 52, arc: 2.2, lunge: 300, cd: 1.4, range: [0, 80] })],
  },
  archer: {
    name: 'Bone Quillback', biome: 'crypt', tier: 1, cost: 1.5,
    line: 'A porcupine of bones. It rattles, aims, and shows you where the quill will fly.',
    hp: 28, r: 14, speed: 110, move: 'kite', keep: 380, blood: '#d9cfb8',
    attacks: [bolt({ id: 'arrow', windup: 0.95, speed: 660, dmg: 10, size: 7, tell: 560, lead: true, cd: 2.6, look: 'arrow' })],
  },
  priest: {
    name: 'Candle Owl', biome: 'crypt', tier: 2, cost: 2,
    line: 'An owl with a candle melted to its crown. It hoots rings of fire outward.',
    hp: 40, r: 15, speed: 90, move: 'kite', keep: 280, blood: '#f0b23a',
    attacks: [wave({ id: 'hymn', speed: 230, maxR: 320, dmg: 8, cd: 3.2, look: 'fire' }), nova({ id: 'wicks', count: 8, speed: 200, dmg: 6, cd: 4.4, look: 'ember' })],
  },
  rattlesack: {
    name: 'Rattle Sack', biome: 'crypt', tier: 2, cost: 2,
    line: 'A burial sack stuffed with bones. Cut it open and they run out.',
    hp: 44, r: 18, speed: 115, move: 'chase', keep: 120, blood: '#7a5a4a', split: { type: 'skitter', count: 3 },
    attacks: [charge({ id: 'tumble', speed: 420, dist: 320, dmg: 9, windup: 0.6, cd: 2.8, range: [60, 340] }), bite({ id: 'thump', dmg: 8 })],
  },

  // ---- Rime Hollow
  frostling: {
    name: 'Frostling', biome: 'frost', tier: 1, cost: 1,
    line: 'An ice fox kit. It flicks packed snow from its crystal tail.',
    hp: 24, r: 13, speed: 140, move: 'kite', keep: 260, blood: '#bfe6ff',
    attacks: [lob({ id: 'snowball', flight: 0.8, r: 46, dmg: 8, cd: 2.2, look: 'snow' })],
  },
  rimewolf: {
    name: 'Rime Wolf', biome: 'frost', tier: 2, cost: 2,
    line: 'It circles, waits, and pounces where you are about to be.',
    hp: 44, r: 17, speed: 180, move: 'orbit', keep: 210, blood: '#8c2a3a',
    attacks: [leap({ id: 'pounce', lead: 0.4, dmg: 11, r: 50 }), bite({ id: 'snap', dmg: 7, windup: 0.3, cd: 1 })],
  },
  iciclebat: {
    name: 'Icicle Bat', biome: 'frost', tier: 1, cost: 1, flies: true,
    line: 'It hangs from the ceiling, then dives like a falling icicle.',
    hp: 20, r: 13, speed: 170, move: 'orbit', keep: 240, blood: '#6a4a7c',
    attacks: [charge({ id: 'dive', windup: 0.5, speed: 640, dist: 380, dmg: 8, cd: 2.4, range: [80, 380], active: 0.6 })],
  },
  golem: {
    name: 'Glacial Golem', biome: 'frost', tier: 3, cost: 3,
    line: 'A slow block of old ice whose fists send spikes racing across the floor.',
    hp: 92, r: 22, speed: 70, move: 'chase', keep: 120, blood: '#9fd4f0', mass: 4, kbMul: 0.4, stunMul: 0.3,
    attacks: [spikes({ id: 'rift', look: 'ice' }), slam({ id: 'fist', r: 76, dmg: 13, cd: 3, range: [0, 100], look: 'ice' })],
  },
  snowhag: {
    name: 'Snow Hag', biome: 'frost', tier: 2, cost: 2,
    line: 'A hunched old stoat in rags who breathes a blizzard onto your heels.',
    hp: 38, r: 15, speed: 100, move: 'kite', keep: 320, blood: '#8c8aa8',
    attacks: [zone({ id: 'blizzard', follow: 70, r: 72, life: 5, dps: 6, slow: 0.55, cd: 7.5, look: 'frost' }), bolt({ id: 'shards', count: 2, spread: 0.2, speed: 340, dmg: 6, cd: 2.4, look: 'shard' })],
  },
  crystalsnail: {
    name: 'Crystal Snail', biome: 'frost', tier: 2, cost: 2,
    line: 'Slow and slick. Strike its shell and crystals fly back at you.',
    hp: 66, r: 18, speed: 55, move: 'chase', keep: 60, blood: '#c9b4ff', mass: 2,
    trail: { look: 'ice', every: 0.5, r: 30, life: 4, slow: 0.65, dps: 0 },
    onHit: { count: 6, speed: 220, dmg: 4, cd: 2.2, look: 'shard' },
    attacks: [bite({ id: 'rasp', windup: 0.5, dmg: 8, lunge: 80 })],
  },

  // ---- The Cinder Shrine
  imp: {
    name: 'Cinder Imp', biome: 'ember', tier: 1, cost: 1,
    line: 'Throws fire and runs. Corner it and it squeals.',
    hp: 22, r: 13, speed: 175, move: 'kite', keep: 300, blood: '#ff8a3a',
    attacks: [bolt({ id: 'fireball', windup: 0.45, speed: 380, dmg: 8, size: 9, cd: 1.8, look: 'fire' })],
  },
  zealot: {
    name: 'Ash Zealot', biome: 'ember', tier: 2, cost: 2,
    line: 'A hooded rat swinging a burning censer in circles, with total faith.',
    hp: 54, r: 17, speed: 120, move: 'chase', keep: 70, blood: '#8c2a2a',
    attacks: [spin({ id: 'censer', reach: 78, dmg: 6 }), bite({ id: 'smack', dmg: 8, reach: 56 })],
  },
  magmaslug: {
    name: 'Magma Slug', biome: 'ember', tier: 2, cost: 2,
    line: 'It spits burning stone and leaves a trail you should not walk in.',
    hp: 56, r: 19, speed: 60, move: 'kite', keep: 240, blood: '#ff6a2a', mass: 2,
    trail: { look: 'fire', every: 0.5, r: 26, life: 2.6, slow: 1, dps: 3 },
    attacks: [lob({ id: 'spit', flight: 1, r: 54, dmg: 10, cd: 3, pool: { look: 'fire', r: 48, life: 2.6, dps: 5, slow: 1 }, look: 'magma' })],
  },
  pyrehound: {
    name: 'Pyre Hound', biome: 'ember', tier: 2, cost: 2,
    line: 'A dog of coals that bolts through you and leaves the floor alight.',
    hp: 42, r: 17, speed: 160, move: 'chase', keep: 240, blood: '#ff8a3a',
    attacks: [charge({ id: 'bolt', speed: 600, dist: 420, dmg: 10, fire: true, cd: 3 }), bite({ id: 'maul', dmg: 8 })],
  },
  idol: {
    name: 'Brazier Idol', biome: 'ember', tier: 3, cost: 3, flies: true,
    line: 'A floating brazier with a face. It turns slowly and sprays embers.',
    hp: 68, r: 18, speed: 0, move: 'still', keep: 0, blood: '#ffcf6a', kbMul: 0, stunMul: 0.2, mass: 8,
    attacks: [spiral({ id: 'embers', arms: 2, spin: 2.2, every: 0.15, cd: 4.6, look: 'ember' }), nova({ id: 'flare', count: 12, cd: 5, look: 'ember' })],
  },
  martyr: {
    name: 'Kindled Martyr', biome: 'ember', tier: 2, cost: 1.5,
    line: 'A sacrificial goat, already burning. It walks to you and will not stop.',
    hp: 28, r: 15, speed: 150, move: 'chase', keep: 0, blood: '#ff6a2a',
    attacks: [explode({ id: 'immolate', range: [0, 70] })],
  },

  // ---- The Drowned Mire
  leech: {
    name: 'Bog Leech', biome: 'bog', tier: 1, cost: 1,
    line: 'A ring of teeth on a slick body. It drinks what it bites.',
    hp: 28, r: 14, speed: 130, move: 'chase', keep: 50, blood: '#6a2a3a',
    attacks: [bite({ id: 'latch', windup: 0.5, lunge: 380, dmg: 8, reach: 42, drain: 8, cd: 1.6 })],
  },
  toad: {
    name: 'Toad Hermit', biome: 'bog', tier: 2, cost: 2,
    line: 'A warty hermit whose tongue drags you to where it sits.',
    hp: 46, r: 18, speed: 150, move: 'hop', keep: 200, blood: '#8aa64a',
    attacks: [tongue({ id: 'lash' }), slam({ id: 'flop', r: 70, dmg: 10, cd: 2.6, range: [0, 90] })],
  },
  mireeye: {
    name: 'Mire Eye', biome: 'bog', tier: 2, cost: 2, flies: true,
    line: 'A drifting eye on a stalk. When it stares, the stare burns.',
    hp: 32, r: 15, speed: 90, move: 'kite', keep: 300, blood: '#c6f07a',
    attacks: [beam({ id: 'stare', dmg: 5, len: 420, width: 22, sweep: 0.9 })],
  },
  lurker: {
    name: 'Reed Lurker', biome: 'bog', tier: 2, cost: 2, lurks: true,
    line: 'Hides under the water among the reeds. You will not see it first.',
    hp: 40, r: 16, speed: 150, move: 'chase', keep: 50, blood: '#4a6a3a',
    attacks: [slam({ id: 'ambush', r: 60, dmg: 11, at: 0, windup: 0.45, cd: 5, range: [0, 120] }), bite({ id: 'chomp', dmg: 8, windup: 0.35 })],
  },
  witchling: {
    name: 'Swamp Witchling', biome: 'bog', tier: 1, cost: 1.5,
    line: 'A newt in a crooked hat who throws hex bottles that leave poison behind.',
    hp: 30, r: 14, speed: 120, move: 'kite', keep: 320, blood: '#6a3d7c',
    attacks: [lob({ id: 'hex', flight: 0.9, r: 50, dmg: 7, cd: 3, pool: { look: 'poison', r: 60, life: 4, dps: 5, slow: 0.7 }, look: 'bottle' })],
  },
  tentacle: {
    name: 'Tentacle Sprout', biome: 'bog', tier: 3, cost: 2.5, rooted: true,
    line: 'A limb of something larger. It slams in a line, then sinks and moves.',
    hp: 50, r: 16, speed: 0, move: 'still', keep: 0, blood: '#3a2a4a', kbMul: 0, mass: 8,
    attacks: [spikes({ id: 'slap', n: 5, gap: 50, r: 30, step: 0.05, windup: 0.75, dmg: 10, look: 'tentacle', cd: 2.6 }), burrow({ id: 'sink', dmg: 9, r: 56, cd: 6.5, speed: 300, look: 'dirt', range: [200, 900] })],
  },
};

// ---------------------------------------------------------------- bosses

// Bosses switch to the next phase at each health threshold. A new phase
// brings its own attacks, a short roar while it is untouchable, and a wave of
// adds. `hp` is for a lone vessel; each extra vessel adds most of it again.
export const BOSSES = {
  sporemother: {
    name: 'The Spore Mother', title: 'Matron of the Hollow Grove', biome: 'grove', boss: true,
    line: 'A swollen mushroom queen. Her children hatch from her skirts.',
    hp: 620, r: 52, speed: 60, move: 'chase', keep: 220, blood: '#d8c48a', mass: 60, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['bloom', 'smother', 'brood', 'drizzle'] },
      { at: 0.62, attacks: ['bloom', 'smother', 'whorl', 'roots', 'drizzle'], adds: [['sporeling', 4], ['thornhog', 1]], pace: 1.15 },
      { at: 0.3, attacks: ['bloom', 'whorl', 'roots', 'brood', 'drizzle'], adds: [['sporeling', 3], ['gloommoth', 2]], pace: 1.3 },
    ],
    attacks: [
      nova({ id: 'bloom', count: 14, waves: 3, gap: 0.45, twist: 0.22, speed: 200, dmg: 9, cd: 3.4, look: 'spore', windup: 0.8 }),
      slam({ id: 'smother', at: 0, r: 130, dmg: 16, kb: 480, windup: 1, cd: 4, range: [0, 160], look: 'spore' }),
      summon({ id: 'brood', type: 'sporeling', count: 3, cd: 10, max: 7 }),
      rain({ id: 'drizzle', count: 6, r: 58, dmg: 12, cd: 4.2, look: 'spore', stagger: 0.12 }),
      spiral({ id: 'whorl', arms: 3, spin: 1.6, every: 0.13, active: 3.4, dmg: 8, cd: 7, look: 'spore' }),
      spikes({ id: 'roots', dirs: 3, fan: 0.45, n: 8, gap: 56, r: 34, dmg: 14, cd: 4.5, look: 'thorn', range: [0, 640] }),
    ],
  },
  bramblehorn: {
    name: 'Old Bramblehorn', title: 'The Stag That Wears the Wood', biome: 'grove', boss: true,
    line: 'A stag grown over with briars. It charges again and again.',
    hp: 660, r: 46, speed: 130, move: 'orbit', keep: 300, blood: '#8c2a2a', mass: 50, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['stampede', 'antlers', 'briarfall', 'cross'] },
      { at: 0.6, attacks: ['stampede', 'antlers', 'briarfall', 'cross', 'herd'], adds: [['thornhog', 2]], pace: 1.15 },
      { at: 0.3, attacks: ['frenzy', 'antlers', 'briarfall', 'cross'], adds: [['thornhog', 1], ['creeper', 2]], pace: 1.3 },
    ],
    attacks: [
      charge({ id: 'stampede', repeat: 3, speed: 640, dist: 560, dmg: 18, kb: 520, windup: 0.75, cd: 4.5, range: [0, 900], wallStun: 0.5 }),
      charge({ id: 'frenzy', repeat: 4, speed: 700, dist: 600, dmg: 18, kb: 520, windup: 0.55, cd: 4.5, range: [0, 900], thornPath: true, wallStun: 0.4 }),
      bite({ id: 'antlers', windup: 0.65, arc: 3, reach: 120, dmg: 16, kb: 460, lunge: 260, cd: 2.6, range: [0, 150] }),
      rain({ id: 'briarfall', count: 9, r: 56, dmg: 14, cd: 4, look: 'thorn', stagger: 0.08, scatter: 120 }),
      spikes({ id: 'cross', dirs: 4, n: 9, gap: 56, r: 32, dmg: 14, cd: 5, look: 'thorn', range: [0, 700] }),
      summon({ id: 'herd', type: 'thornhog', count: 2, cd: 14, max: 4 }),
    ],
  },
  bonechoir: {
    name: 'The Bone Choir', title: 'Three Skulls, One Hymn', biome: 'crypt', boss: true,
    line: 'A tower of ribs crowned with three singing skulls. Its hymn cuts.',
    hp: 640, r: 50, speed: 0, move: 'still', keep: 0, blood: '#d9cfb8', mass: 80, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['psalm', 'fan', 'hymn', 'rattle', 'drift'] },
      { at: 0.6, attacks: ['psalm', 'fan', 'hymn', 'canticle', 'drift'], adds: [['skitter', 5]], pace: 1.15 },
      { at: 0.3, attacks: ['requiem', 'fan', 'canticle', 'rattle', 'drift'], adds: [['archer', 2], ['skitter', 3]], pace: 1.3 },
    ],
    attacks: [
      beam({ id: 'psalm', arms: 2, sweep: 0.85, active: 3.2, len: 620, width: 30, dmg: 7, windup: 1.1, cd: 5.5, range: [0, 900] }),
      beam({ id: 'requiem', arms: 3, sweep: 1, active: 4, len: 680, width: 30, dmg: 8, windup: 1.1, cd: 6, range: [0, 900] }),
      bolt({ id: 'fan', count: 5, spread: 0.24, burst: 3, gap: 0.3, active: 0.9, speed: 320, dmg: 9, cd: 3, look: 'skull', range: [0, 900] }),
      wave({ id: 'hymn', speed: 260, maxR: 560, width: 30, dmg: 11, cd: 4.4, look: 'sound', range: [0, 900], repeat: 3, gap: 0.55 }),
      wave({ id: 'canticle', speed: 300, maxR: 600, width: 30, dmg: 12, cd: 5, look: 'sound', range: [0, 900], repeat: 4, gap: 0.45 }),
      summon({ id: 'rattle', type: 'skitter', count: 5, cd: 11, max: 9 }),
      blink({ id: 'drift', behind: -260, then: 'fan', cd: 7, range: [0, 900] }),
    ],
  },
  gravekeeper: {
    name: 'The Gravekeeper', title: 'It Buries What It Kills', biome: 'crypt', boss: true,
    line: 'A hunched giant with a lantern and a scythe as long as a cart.',
    hp: 700, r: 44, speed: 105, move: 'chase', keep: 100, blood: '#c8bfa8', mass: 50, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['reap', 'lantern', 'hands', 'diggers'] },
      { at: 0.6, attacks: ['reap', 'lantern', 'hands', 'step', 'diggers'], adds: [['warden', 2]], pace: 1.15 },
      { at: 0.3, attacks: ['reap', 'harvest', 'hands', 'step'], adds: [['warden', 1], ['shade', 2]], pace: 1.3 },
    ],
    attacks: [
      bite({ id: 'reap', windup: 0.7, arc: 3.4, reach: 140, dmg: 18, kb: 480, lunge: 220, cd: 2.4, range: [0, 170], combo: 2 }),
      spin({ id: 'harvest', windup: 0.8, active: 2.2, reach: 150, dmg: 9, tick: 0.3, speed: 120, cd: 5, range: [0, 400] }),
      slam({ id: 'lantern', at: 60, r: 120, dmg: 16, kb: 460, windup: 0.9, cd: 4, range: [0, 200], look: 'fire', ring: { speed: 280, maxR: 380, width: 26, dmg: 9 } }),
      rain({ id: 'hands', count: 7, r: 56, dmg: 13, cd: 4.5, look: 'hand', stagger: 0.1, scatter: 90 }),
      blink({ id: 'step', behind: 90, then: 'reap', cd: 6 }),
      summon({ id: 'diggers', type: 'warden', count: 2, cd: 14, max: 3 }),
    ],
  },
  matriarch: {
    name: 'The Rime Matriarch', title: 'Queen of the Hanging Webs', biome: 'frost', boss: true,
    line: 'A spider of blue ice. She leaps, she spins webs, she sends her brood.',
    hp: 620, r: 46, speed: 150, move: 'orbit', keep: 280, blood: '#9fd4f0', mass: 50, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['drop', 'shardfan', 'webs', 'brood'] },
      { at: 0.6, attacks: ['drop', 'shardfan', 'webs', 'shatter', 'brood'], adds: [['iciclebat', 3]], pace: 1.15 },
      { at: 0.3, attacks: ['drop', 'shatter', 'webs', 'shardfan'], adds: [['iciclebat', 2], ['rimewolf', 1]], pace: 1.3 },
    ],
    attacks: [
      leap({ id: 'drop', windup: 0.6, active: 0.6, r: 110, dmg: 17, kb: 460, dist: 700, cd: 3.6, range: [0, 900], ring: { speed: 300, maxR: 320, width: 24, dmg: 8 } }),
      bolt({ id: 'shardfan', count: 7, spread: 0.18, burst: 2, gap: 0.35, active: 0.5, speed: 360, dmg: 9, cd: 3, look: 'shard', range: [0, 900] }),
      lob({ id: 'webs', count: 3, scatter: 140, flight: 0.9, r: 60, dmg: 6, cd: 6, pool: { look: 'web', r: 84, life: 6, dps: 0, slow: 0.45 }, look: 'web', range: [0, 900] }),
      nova({ id: 'shatter', count: 18, waves: 2, gap: 0.5, twist: 0.17, speed: 230, dmg: 9, cd: 4.5, look: 'shard' }),
      summon({ id: 'brood', type: 'iciclebat', count: 3, cd: 12, max: 6 }),
    ],
  },
  colossus: {
    name: 'The Hoarfrost Colossus', title: 'A Heart Frozen Mid-Beat', biome: 'frost', boss: true,
    line: 'A mountain of old ice around a heart that still glows. Slow, and crushing.',
    hp: 780, r: 56, speed: 55, move: 'chase', keep: 150, blood: '#9fd4f0', mass: 90, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['quake', 'icefall', 'fist', 'chips'] },
      { at: 0.6, attacks: ['starquake', 'icefall', 'fist', 'chips', 'breath'], adds: [['frostling', 3]], pace: 1.1 },
      { at: 0.3, attacks: ['starquake', 'icefall', 'breath', 'fist'], adds: [['golem', 1], ['frostling', 2]], pace: 1.25 },
    ],
    attacks: [
      spikes({ id: 'quake', dirs: 4, n: 9, gap: 58, r: 34, dmg: 15, windup: 1, cd: 4.4, look: 'ice', range: [0, 900] }),
      spikes({ id: 'starquake', dirs: 8, n: 8, gap: 58, r: 32, dmg: 15, windup: 1, cd: 4.8, look: 'ice', range: [0, 900] }),
      rain({ id: 'icefall', count: 10, r: 54, dmg: 14, cd: 4.6, look: 'icicle', stagger: 0.08, scatter: 160, delay: 1.1 }),
      slam({ id: 'fist', at: 70, r: 120, dmg: 20, kb: 520, windup: 1.05, cd: 3.2, range: [0, 210], look: 'ice', ring: { speed: 260, maxR: 340, width: 26, dmg: 9 } }),
      summon({ id: 'chips', type: 'frostling', count: 3, cd: 12, max: 6 }),
      cone({ id: 'breath', reach: 360, arc: 1, active: 1.8, dmg: 6, track: 0.9, cd: 6, look: 'frost', range: [0, 360] }),
    ],
  },
  bishop: {
    name: 'The Cinder Bishop', title: 'The Pyre’s Mouthpiece', biome: 'ember', boss: true,
    line: 'A tall priest in a burning mitre. He preaches in pillars of flame.',
    hp: 620, r: 42, speed: 100, move: 'kite', keep: 330, blood: '#ff8a3a', mass: 40, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['pillars', 'litany', 'sermon', 'congregation'] },
      { at: 0.6, attacks: ['pillars', 'litany', 'firewall', 'sermon', 'vanish'], adds: [['zealot', 2]], pace: 1.15 },
      { at: 0.3, attacks: ['pillars', 'firewall', 'litany', 'vanish', 'congregation'], adds: [['martyr', 3]], pace: 1.3 },
    ],
    attacks: [
      rain({ id: 'pillars', count: 2, perTarget: true, r: 64, dmg: 15, cd: 3.4, look: 'pillar', stagger: 0.25, scatter: 30, delay: 1 }),
      spiral({ id: 'litany', arms: 4, spin: 1.4, every: 0.16, active: 3.2, dmg: 8, cd: 6, look: 'ember' }),
      bolt({ id: 'sermon', count: 3, spread: 0.3, burst: 3, gap: 0.3, active: 0.9, speed: 300, turn: 1.2, dmg: 9, cd: 3.4, look: 'fire', range: [0, 900] }),
      beam({ id: 'firewall', arms: 1, len: 800, width: 46, sweep: 1.2, active: 2.2, dmg: 9, cd: 6, look: 'fire', windup: 1.1, range: [0, 900] }),
      blink({ id: 'vanish', behind: -280, then: 'sermon', cd: 6.5 }),
      summon({ id: 'congregation', type: 'zealot', count: 2, cd: 14, max: 4 }),
    ],
  },
  salamander: {
    name: 'The Kiln Salamander', title: 'A Furnace That Learned to Crawl', biome: 'ember', boss: true,
    line: 'A salamander with a brick kiln grown into its back. It swims through stone.',
    hp: 720, r: 50, speed: 120, move: 'chase', keep: 170, blood: '#ff6a2a', mass: 60, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['submerge', 'magma', 'breath', 'brood'] },
      { at: 0.6, attacks: ['submerge', 'magma', 'breath', 'lunge', 'brood'], adds: [['magmaslug', 2]], pace: 1.15 },
      { at: 0.3, attacks: ['submerge', 'magma', 'breath', 'lunge', 'flare'], adds: [['pyrehound', 2]], pace: 1.3 },
    ],
    attacks: [
      burrow({ id: 'submerge', active: 1.6, speed: 340, r: 120, dmg: 18, kb: 520, cd: 5, look: 'fire', range: [0, 900], nova: { count: 12, speed: 240, dmg: 8, look: 'ember' } }),
      lob({ id: 'magma', count: 6, scatter: 200, flight: 1.1, r: 60, dmg: 12, cd: 4.4, pool: { look: 'fire', r: 58, life: 4, dps: 8, slow: 1 }, look: 'magma', range: [0, 900] }),
      cone({ id: 'breath', reach: 340, arc: 0.95, active: 1.6, dmg: 6, track: 1.1, cd: 5, look: 'fire', range: [0, 340] }),
      charge({ id: 'lunge', speed: 560, dist: 480, dmg: 18, kb: 520, cd: 4, fire: true, range: [100, 600] }),
      nova({ id: 'flare', count: 16, waves: 3, gap: 0.4, twist: 0.2, speed: 220, dmg: 9, cd: 4.6, look: 'ember' }),
      summon({ id: 'brood', type: 'magmaslug', count: 2, cd: 14, max: 4 }),
    ],
  },
  siltmother: {
    name: 'The Silt Mother', title: 'A Lamprey the Size of a Chapel', biome: 'bog', boss: true,
    line: 'A ringed mouth on an endless body. She surfaces where you stand.',
    hp: 660, r: 50, speed: 110, move: 'chase', keep: 160, blood: '#6a2a3a', mass: 60, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['surface', 'gulp', 'bubbles', 'spawn'] },
      { at: 0.6, attacks: ['surface', 'gulp', 'bubbles', 'bile', 'spawn'], adds: [['leech', 4]], pace: 1.15 },
      { at: 0.3, attacks: ['surface', 'gulp', 'bile', 'gush'], adds: [['leech', 2], ['tentacle', 2]], pace: 1.3 },
    ],
    attacks: [
      burrow({ id: 'surface', active: 1.5, speed: 360, r: 116, dmg: 18, kb: 520, cd: 4.6, look: 'water', range: [0, 900], nova: { count: 10, speed: 220, dmg: 8, look: 'bubble' } }),
      bite({ id: 'gulp', windup: 0.7, arc: 1.6, reach: 140, dmg: 18, kb: 300, lunge: 420, drain: 20, cd: 2.6, range: [0, 220] }),
      bolt({ id: 'bubbles', count: 5, spread: 0.5, speed: 170, turn: 1.4, size: 12, life: 4, dmg: 9, cd: 3.4, look: 'bubble', range: [0, 900], popAtRange: true }),
      lob({ id: 'bile', count: 4, scatter: 160, flight: 1, r: 58, dmg: 8, cd: 5, pool: { look: 'poison', r: 70, life: 5, dps: 6, slow: 0.7 }, look: 'bottle', range: [0, 900] }),
      spiral({ id: 'gush', arms: 3, spin: -1.6, every: 0.14, active: 3, dmg: 8, cd: 6, look: 'bubble' }),
      summon({ id: 'spawn', type: 'leech', count: 3, cd: 12, max: 7 }),
    ],
  },
  heronwitch: {
    name: 'The Heron Witch', title: 'She Wades Through the Drowned', biome: 'bog', boss: true,
    line: 'A gaunt heron-crone on stilt legs. Her beak strikes like a spear.',
    hp: 640, r: 44, speed: 140, move: 'orbit', keep: 270, blood: '#6a3d7c', mass: 40, kbMul: 0, stunMul: 0,
    phases: [
      { at: 1, attacks: ['beak', 'feathers', 'wade', 'reeds'] },
      { at: 0.6, attacks: ['beak', 'feathers', 'wade', 'reedrain', 'reeds'], adds: [['lurker', 2]], pace: 1.15 },
      { at: 0.3, attacks: ['beak', 'cyclone', 'feathers', 'reedrain', 'wade'], adds: [['witchling', 2], ['mireeye', 1]], pace: 1.3 },
    ],
    attacks: [
      lance({ id: 'beak', len: 460, width: 40, dmg: 18, kb: 420, windup: 0.75, cd: 2.4, range: [0, 520], repeat: 2 }),
      bolt({ id: 'feathers', count: 9, spread: 0.13, burst: 2, gap: 0.35, active: 0.5, speed: 380, dmg: 8, cd: 3, look: 'feather', range: [0, 900] }),
      leap({ id: 'wade', windup: 0.5, active: 0.6, r: 96, dmg: 15, kb: 420, dist: 600, cd: 4, range: [0, 900] }),
      rain({ id: 'reedrain', count: 8, r: 54, dmg: 13, cd: 4.4, look: 'reed', stagger: 0.09, scatter: 140 }),
      spin({ id: 'cyclone', windup: 0.8, active: 2.6, reach: 130, dmg: 8, tick: 0.25, speed: 160, cd: 6, range: [0, 500], nova: { count: 8, speed: 240, dmg: 7, look: 'feather', every: 0.6 } }),
      summon({ id: 'reeds', type: 'lurker', count: 2, cd: 13, max: 4 }),
    ],
  },
};

// Coast creatures live in Tidelands and stay out of Delve's decks.
const COAST_CREATURES = {
  saltcrab: {
    name: 'Saltclaw', biome: 'bog', hp: 43, r: 17, speed: 142, move: 'chase',
    keep: 43, blood: '#a45f48',
    attacks: [bite({ id: 'pinch', arc: 1.9, dmg: 9, windup: 0.44, reach: 52 })],
  },
  wrackwisp: {
    name: 'Wrack Wisp', biome: 'bog', hp: 48, r: 14, speed: 115, flies: true,
    move: 'kite', keep: 195, blood: '#81ab9d',
    attacks: [bolt({ id: 'saltlight', count: 3, spread: 0.4, cd: 2.5, look: 'bubble', popAtRange: true }),
      nova({ id: 'wash', range: [0, 120], count: 7, speed: 210, look: 'bubble', popAtRange: true })],
  },
  ballastguard: {
    name: 'Ballast Guard', title: 'Keeper of the Black Buoy', biome: 'bog', boss: true,
    hp: 390, r: 30, speed: 115, move: 'chase', keep: 70, blood: '#937459', mass: 12, kbMul: 0.2, stunMul: 0.15,
    phases: [
      { at: 1, attacks: ['anchor', 'heave', 'swell'] },
      { at: 0.6, attacks: ['anchor', 'heave', 'swell'], adds: [['saltcrab', 3]], pace: 1.13 },
      { at: 0.3, attacks: ['anchor', 'heave', 'undertow'], adds: [['wrackwisp', 2]], pace: 1.28 },
    ],
    attacks: [
      slam({ id: 'anchor', r: 105, dmg: 20, windup: 0.85, cd: 2.8 }),
      charge({ id: 'heave', dmg: 16, speed: 345, dist: 280 }),
      wave({ id: 'swell', maxR: 255, dmg: 13, look: 'water' }),
      wave({ id: 'undertow', speed: 255, maxR: 390, width: 35, repeat: 2, gap: 0.5, dmg: 13, look: 'water' }),
    ],
  },
};
const QUEST_ATTACKS = { bite, charge, leap, bolt, lob, nova, spiral, slam, wave, spikes, rain, beam, zone, burrow, cone, lance, tongue, spin };
const QUEST_IMPACTS = {
  cask: 'dust', vent: 'fire', shell: 'spike', leaf: 'thorn', honey: 'spore', fern: 'thorn',
  lichen: 'sound', shale: 'spike', iron: 'dust', wool: 'sound', heather: 'rune', grain: 'dust',
  ice: 'ice', pine: 'fire', bark: 'thorn', frostwater: 'ice', eddy: 'water', rope: 'reed',
  ochre: 'dust', fruit: 'spore', straw: 'dust', lantern: 'fire', mirror: 'water', glass: 'icicle',
};
const QUEST_SHOTS = {
  cask: 'arrow', vent: 'ember', shell: 'bubble', leaf: 'feather', honey: 'ember', fern: 'spore',
  lichen: 'skull', shale: 'shard', iron: 'arrow', wool: 'orb', heather: 'feather', grain: 'arrow',
  ice: 'shard', pine: 'magma', bark: 'spore', frostwater: 'snow', eddy: 'bubble', rope: 'arrow',
  ochre: 'ember', fruit: 'spore', straw: 'arrow', lantern: 'ember', mirror: 'bubble', glass: 'shard',
};
const missiles = new Set(['bolt', 'lob', 'nova', 'spiral']);

function frontierAttacks(creature, motif, boss, lair) {
  return creature.attacks.map(([kind, name], index) => {
    const id = name.toLowerCase().replace(/[^a-z]+/g, '-');
    const look = missiles.has(kind) ? QUEST_SHOTS[motif] : QUEST_IMPACTS[motif];
    const options = { id, name, look };
    if (kind === 'charge') Object.assign(options, { range: boss ? [55, 455] : [78, 315], dist: boss ? 375 : 290, wallStun: 0.65 });
    if (kind === 'bolt') Object.assign(options, { count: index === 0 ? 3 : 2, speed: 335, range: [72, 465], tell: 380 });
    if (kind === 'lance') Object.assign(options, { range: [0, 380], len: boss ? 400 : 320 });
    if (kind === 'cone') Object.assign(options, { reach: boss ? 295 : 220, range: [0, boss ? 295 : 240] });
    if (kind === 'wave' && boss) Object.assign(options, { repeat: lair ? 2 : 1, gap: 0.58, maxR: 340 });
    if (kind === 'rain') Object.assign(options, { count: boss ? 5 : 2, scatter: boss ? 110 : 64 });
    if (kind === 'beam') Object.assign(options, { arms: name.startsWith('Twin') || name.startsWith('Crossed') ? 2 : 1, len: boss ? 490 : 290 });
    if (kind === 'spikes' && boss) Object.assign(options, { dirs: 3, fan: 0.4, n: 7 });
    if (kind === 'nova' && boss) Object.assign(options, { count: 12, waves: lair ? 2 : 1 });
    if (kind === 'lob' && boss) Object.assign(options, { count: 3, scatter: 94 });
    if (kind === 'slam' && boss) Object.assign(options, { r: 108, range: [0, 146], at: 30 });
    if (kind === 'zone') Object.assign(options, { look: motif === 'ice' || motif === 'frostwater' ? 'ice' : motif === 'vent' || motif === 'lantern' ? 'fire' : 'web',
      r: boss ? 103 : 63, life: boss ? 4.7 : 3.2 });
    if (kind === 'tongue') Object.assign(options, { range: [58, 365], len: 370, windup: 0.82 });
    if (kind === 'spin') Object.assign(options, { reach: 95, range: [0, 140], speed: 124, cd: 4.5 });
    const attack = QUEST_ATTACKS[kind](options);
    if (boss && attack.dmg) attack.dmg *= 1.4;
    if (boss && index === 2) attack.weight = 1.5;
    return attack;
  });
}

function frontierCreature(id, { motif, colors }, role, creature, title) {
  const lairBoss = role.endsWith('lair'), boss = lairBoss || role.endsWith('hold');
  const expansion = role === 'wild-lair' || role === 'watch-hold';
  const { name, shape, move } = creature;
  const ranged = move === 'kite' || move === 'orbit';
  const heavy = ['golem', 'crab', 'beetle', 'boar'].includes(shape);
  const attacks = frontierAttacks(creature, motif, boss, lairBoss);
  const def = {
    name, biome: 'bog', boss, move, r: boss ? (lairBoss ? 44 : 37) : heavy ? 19 : 15,
    hp: boss ? (lairBoss ? 595 : 450) : heavy ? 56 : 37,
    keep: expansion ? wildlifeDistance(move, attacks[0].range) : ranged ? (boss ? 220 : 185) : 58,
    speed: boss ? (heavy ? 91 : 124) : heavy ? 111 : 151,
    flies: ['bird', 'moth', 'ray', 'jelly'].includes(shape), blood: colors[1],
    line: creature.attacks.map(([, label]) => label).join(' · '),
    art: { shape, motif, colors, role: expansion ? (lairBoss ? 'lair' : 'hold') : role, ...(expansion && { expansion }) },
    attacks,
  };
  if (boss) Object.assign(def, {
    title, mass: 32, kbMul: 0.07, stunMul: 0.07,
    phases: [
      { at: 1, attacks: attacks.slice(0, 2).map(({ id }) => id) },
      { at: 0.52, attacks: attacks.map(({ id }) => id), pace: lairBoss ? 1.18 : 1.13,
        ...(lairBoss && { adds: [[questCreatureType(id, 'first'), 2], [questCreatureType(id, 'second'), 2]] }) },
    ],
  });
  return [questCreatureType(id, role), def];
}

export const FRONTIER_CREATURES = Object.fromEntries(Object.entries(QUEST_ENCOUNTERS).flatMap(([id, area]) => {
  const { enemies, lair, hold } = area;
  return [
    frontierCreature(id, area, 'first', enemies[0]), frontierCreature(id, area, 'second', enemies[1]),
    frontierCreature(id, area, 'lair', lair.creature, lair.name), frontierCreature(id, area, 'hold', hold.creature, hold.name),
  ];
}));

const EXPANSION_CREATURES = Object.fromEntries(Object.entries(QUEST_FRONTIER_EXPANSION).flatMap(([id, { lair, hold }]) => {
  const area = QUEST_ENCOUNTERS[id];
  return [
    frontierCreature(id, area, 'wild-lair', lair.creature, lair.name),
    frontierCreature(id, area, 'watch-hold', hold.creature, hold.name),
  ];
}));

// Field monsters use authored combinations of pulls, movement, delays and area denial.
// Keep each move's ID stable for snapshots and blink follow-ups.
const wildlifeMoves = {
  sidestepSnap: ['Double Snip', 'orbit', bite({ combo: 2, windup: 0.37, lunge: 135, arc: 1.25, reach: 58, dmg: 5, cd: 2.1 })],
  grapple: ['Dragline', 'orbit', tongue({ range: [65, 260], len: 272, width: 22, dmg: 5, stun: 0.3, cd: 4.2 })],
  tether: ['Tether Lash', 'kite', tongue({ range: [130, 387], len: 390, width: 18, windup: 0.9, dmg: 6, stun: 0.32, cd: 5 })],
  skip: ['Skipstone', 'hop', leap({ range: [65, 260], dist: 260, lead: 0.22, r: 37, windup: 0.42, active: 0.31, dmg: 8, cd: 2.8 })],
  ambush: ['Pounce', 'hop', leap({ range: [100, 345], dist: 345, lead: 0.5, r: 52, windup: 0.68, active: 0.26, dmg: 11 })],
  vault: ['Vault', 'orbit', leap({ range: [135, 390], r: 73, dist: 390, active: 0.55, windup: 0.56, dmg: 10, cd: 4.1 })],
  blinkCut: ['Slipside', 'orbit', blink({ behind: 43, range: [125, 390], then: 'blink-rake', windup: 0.5, active: 0.52, cd: 6 })],
  doublePulse: ['Two Pulses', 'orbit', nova({ count: 6, waves: 2, twist: 0.52, active: 0.74, gap: 0.58, speed: 235, range: [50, 320], dmg: 5, cd: 4.7 })],
  rollingChime: ['Rolling Chime', 'chase', wave({ repeat: 2, gap: 0.46, speed: 250, width: 19, maxR: 215, range: [0, 220], dmg: 6, cd: 5.2 })],
  undertow: ['Backwash', 'orbit', wave({ speed: 155, maxR: 300, width: 38, kb: 290, windup: 0.96, dmg: 7, cd: 5.4 })],
  needleWheel: ['Needle Wheel', 'orbit', spiral({ arms: 2, every: 0.29, spin: 3.5, active: 1.35, speed: 250, life: 1.8, range: [30, 340], dmg: 4, cd: 6 })],
  crossspray: ['Cross Spray', 'orbit', bolt({ count: 5, spread: 0.26, speed: 268, dmg: 5, cd: 3.6, range: [72, 330] })],
  lineBurst: ['Stitch Shot', 'kite', bolt({ burst: 3, gap: 0.17, active: 0.4, speed: 430, tell: 390, lead: true, dmg: 5, range: [110, 420], cd: 3.8 })],
  longShot: ['Pinpoint', 'kite', bolt({ speed: 620, tell: 520, lead: true, windup: 1, range: [150, 525], dmg: 10, cd: 4 })],
  bankShot: ['Bending Shot', 'kite', bolt({ count: 2, spread: 0.65, turn: 1.55, speed: 215, life: 2.15, dmg: 6, range: [135, 420], cd: 4.2 })],
  ricochetFan: ['Hooked Fan', 'orbit', bolt({ count: 3, spread: 0.68, turn: 0.78, speed: 300, life: 1.6, dmg: 5, range: [100, 440], cd: 3.9 })],
  stingingFan: ['Fan Breath', 'kite', cone({ reach: 245, range: [25, 245], arc: 1.38, windup: 0.78, active: 0.78, track: 0.35, tick: 0.24, dmg: 4 })],
  doubleBeam: ['Crossed Sweep', 'orbit', beam({ arms: 2, len: 275, sweep: 1.3, width: 17, tick: 0.32, active: 0.92, range: [80, 265], dmg: 5, cd: 5.8 })],
  pendulum: ['Pendulum', 'orbit', lance({ len: 280, width: 32, repeat: 2, windup: 0.81, range: [95, 275], dmg: 8, cd: 5.1 })],
  fork: ['Forked Thrust', 'chase', spikes({ dirs: 2, fan: 0.63, n: 5, gap: 47, r: 23, step: 0.1, range: [55, 248], dmg: 8, cd: 4.2 })],
  fault: ['Trip Lines', 'chase', spikes({ dirs: 3, fan: 0.46, n: 4, gap: 62, r: 23, step: 0.16, range: [45, 250], dmg: 7, cd: 5.5 })],
  furrow: ['Running Furrow', 'chase', spikes({ n: 7, gap: 42, r: 24, step: 0.06, range: [70, 285], dmg: 8 })],
  sandwake: ['Underfoot', 'wander', burrow({ speed: 230, active: 0.74, r: 48, range: [90, 285], dmg: 9, cd: 4.8 })],
  mudring: ['Eruption Ring', 'wander', burrow({ speed: 178, active: 0.85, r: 62, nova: { count: 5, speed: 175, dmg: 4, life: 1.4 }, range: [50, 240], dmg: 8, cd: 5.6 })],
  staggerRain: ['Delayed Fall', 'kite', rain({ count: 4, scatter: 85, r: 42, delay: 0.65, stagger: 0.27, range: [115, 470], dmg: 7, cd: 5.3 })],
  fallingArc: ['Heavy Lob', 'kite', lob({ count: 2, scatter: 54, flight: 1.02, r: 62, range: [105, 410], dmg: 8, cd: 4.4 })],
  lobPool: ['Lingering Spill', 'kite', lob({ r: 45, windup: 0.64, flight: 0.8, dmg: 6, cd: 5, pool: { r: 56, life: 2.8, dps: 4, slow: 0.65, look: 'web' } })],
  sporeTrail: ['Following Haze', 'orbit', zone({ follow: 46, r: 49, life: 3.5, slow: 0.8, dps: 5, cd: 6.8, range: [65, 345] })],
  boilingPool: ['Pressure Pool', 'chase', zone({ r: 84, life: 2.6, slow: 0.87, dps: 7, range: [0, 235], cd: 6.4 })],
  guardBreak: ['Weight Drop', 'chase', slam({ r: 74, at: 60, range: [0, 128], windup: 0.94, dmg: 12, kb: 350, cd: 3.7 })],
  sweepingSpin: ['Walking Wheel', 'chase', spin({ speed: 165, reach: 49, active: 0.98, tick: 0.32, dmg: 5, range: [0, 105], cd: 4.5 })],
  lungeThrough: ['Hook Turn', 'chase', charge({ repeat: 2, dist: 168, speed: 435, range: [85, 235], dmg: 8, wallStun: 0.75, cd: 4.4 })],
  trail: ['Bristle Run', 'chase', charge({ thornPath: true, dist: 218, speed: 386, range: [85, 250], dmg: 7, wallStun: 0.65, cd: 5.1 })],
  emberTrack: ['Ember Run', 'chase', charge({ fire: true, dist: 240, speed: 370, range: [100, 260], dmg: 8, wallStun: 0.72, cd: 5.1 })],
  blast: ['Short Fuse', 'chase', explode({ windup: 0.95, r: 86, dmg: 12 })],
};

const wildlifeBodies = {
  limpet: [58, 19, 102], siphon: [46, 17, 109], skater: [32, 15, 173, true],
  mimic: [59, 19, 105], burrower: [42, 15, 146], piper: [39, 16, 143],
  spinner: [43, 16, 151], leaper: [36, 15, 158], stalker: [42, 16, 168],
  bat: [31, 15, 166, true], bulwark: [66, 21, 112], lantern: [37, 15, 128, true],
  marionette: [47, 17, 132], shoal: [32, 14, 143, true], stinger: [32, 14, 170, true],
};

function wildlifeDistance(move, [near, far]) {
  // Attack range is measured from the target's body edge. Leave room for
  // the windup after a chase, including the hop that closes half the gap.
  if (move === 'hop') return Math.max(110, (near + 48) * 2);
  if (move === 'chase') return Math.max(75, near + 55);
  if (move === 'wander') return 150;
  return Math.max(near + 45, Math.min(move === 'kite' ? 285 : 180, far * 0.78));
}

function wildlifeAttack(key, theme, name) {
  const [label, , attack] = wildlifeMoves[key];
  const look = attack.kind === 'zone' ? theme.zone : missiles.has(attack.kind) ? theme.shot : theme.impact;
  return { ...attack, id: key, name: name ?? label, ...(look && { look }), ...(attack.nova && { nova: { ...attack.nova, look: theme.shot } }) };
}

const FIELD_CREATURES = Object.fromEntries(Object.entries(QUEST_WILDLIFE).flatMap(([area, species]) => {
  const frontier = QUEST_ENCOUNTERS[area];
  const local = QUEST_COAST_WILDLIFE[area] ?? {
    motif: frontier.motif, colors: frontier.colors, shot: QUEST_SHOTS[frontier.motif], impact: QUEST_IMPACTS[frontier.motif],
  };
  const zone = ['fire', 'ice'].includes(local.impact) ? local.impact : 'web';
  return species.map(({ id, name, body, detail, primary, secondary, signature }) => {
    const [hp, r, speed, flies = false] = wildlifeBodies[body];
    const attacks = [wildlifeAttack(primary, { ...local, zone }, signature), wildlifeAttack(secondary, { ...local, zone })];
    if (primary === 'blinkCut' || secondary === 'blinkCut') attacks.push(bite({
      id: 'blink-rake', name: 'Blind-Side Rake', dmg: 9, reach: 62, windup: 0.36, range: [0, 80], lunge: 220, cd: 2,
    }));
    const move = wildlifeMoves[primary][1];
    return [id, {
      name, biome: 'bog', hp, r, speed, flies, move, keep: wildlifeDistance(move, attacks[0].range), blood: local.colors[1], attacks,
      line: attacks.slice(0, 2).map((attack) => attack.name).join(' · '),
      art: { wildlife: true, shape: body, detail, motif: local.motif, colors: local.colors },
    }];
  });
}));

export const ALL = { ...MONSTERS, ...BOSSES, ...COAST_CREATURES, ...FRONTIER_CREATURES, ...FIELD_CREATURES, ...EXPANSION_CREATURES };
export const MONSTER_IDS = Object.keys(MONSTERS);
export const BOSS_IDS = Object.keys(BOSSES);
// Stable type numbers for network snapshots.
export const TYPE_LIST = [
  ...MONSTER_IDS, ...BOSS_IDS, ...Object.keys(COAST_CREATURES), ...Object.keys(FRONTIER_CREATURES),
  ...Object.keys(FIELD_CREATURES), ...Object.keys(EXPANSION_CREATURES),
];
export const TYPE_INDEX = Object.fromEntries(TYPE_LIST.map((t, i) => [t, i]));
