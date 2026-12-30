// The strange side of each dungeon. It opens when a player beats the dungeon,
// and bends the same rules in every room of the run, the boss's too. Plain
// data: bestiary.js turns each one into a dungeon with an id of its own.
//
// name, line      what the lobby shows
// rules           [name, text] for each rule, in the words players read
// glyph, tint     its picture, and the color its floor and doors take on
// reward, hard    as in DUNGEONS, in place of the original's
// twist           what the rules do in a room, in the terms of a door (see
//                 DOORS in delve-doors.js), on top of whatever door was picked
// skip            doors that would repeat a rule, or fight it

// Room cards that do nothing for a party that cannot cast.
export const SPELL_CARDS = ['open-well', 'spirit-spring', 'full-chalice', 'silver-tithe', 'quick-chant', 'echo-bell', 'star-script', 'keen-siphon', 'soul-catcher', 'echo-tax', 'spirit-famine', 'toll-keeper', 'spirit-moth'];

export const SIDES = {
  grove: {
    name: 'The Towering Grove', line: 'The roots grew. Or you shrank.',
    rules: [['Tiny party', 'Your party is tiny: quick and hard to hit, but with a shorter reach.'], ['Twice the monsters', 'Twice as many monsters in every room.']],
    glyph: 'pack-knot', tint: '#d9e85a', reward: 1.5, hard: { hp: 0.9, dmg: 0.55, count: 1, pace: 1, bossHp: 0.62 },
    twist: { count: 2, party: { size: 0.6, speed: 1.2, reach: 0.85 } },
    skip: ['crowded', 'tiny'],
  },
  crypt: {
    name: 'The Silent Ossuary', line: 'The choir stopped singing, and it will not let you start.',
    rules: [['No spells', 'Nobody in your party can cast.'], ['Splitting monsters', 'Each fallen monster splits into two small ones.']],
    glyph: 'far-veil', tint: '#6fd6e0', reward: 2.7, hard: { hp: 0.95, dmg: 0.54, count: 0.9, pace: 1, bossHp: 0.58 },
    twist: { brood: true, party: { silent: true }, idle: SPELL_CARDS },
    skip: ['chapel', 'hydra', 'moonwell'],
  },
  frost: {
    name: 'The Giants’ Hollow', line: 'Everything in the ice kept growing.',
    rules: [['Giants', 'Half the monsters, but huge, tough and strong.'], ['Big hits', 'Every hit sends its target flying.']],
    glyph: 'giants-palm', tint: '#b08cff', reward: 4, hard: { hp: 1.05, dmg: 0.6, count: 1, pace: 1, bossHp: 0.52 },
    twist: { count: 0.5, hp: 2.4, dmg: 1.3, size: 1.6, party: { push: 2.5 }, enemy: { push: 2.2 } },
    skip: ['giants', 'tiny', 'rubber', 'champion'],
  },
  ember: {
    name: 'The Powder Shrine', line: 'The faithful stopped walking into the fire. They packed it.',
    rules: [['Exploding monsters', 'Fallen monsters explode and hurt everyone near.'], ['Falling stars', 'Stars crash down on everyone while you fight.']],
    glyph: 'blood-fury', tint: '#ff6fb0', reward: 5.7, hard: { hp: 1.1, dmg: 0.6, count: 1, pace: 1, bossHp: 0.57 },
    twist: { blast: true, stars: true },
    skip: ['bombs', 'stars'],
  },
  bog: {
    name: 'The Mixed-Up Mire', line: 'Everything that ever got lost washes up here.',
    rules: [['Strangers', 'Every room is full of monsters from another dungeon.'], ['Double damage', 'Everyone hits twice as hard.']],
    glyph: 'rising-bough', tint: '#ff9a5a', reward: 7.5, hard: { hp: 1.22, dmg: 0.71, count: 1.05, pace: 1.03, bossHp: 0.6 },
    twist: { plan: 'strangers', party: { damage: 2 }, enemy: { damage: 2 } },
    skip: ['lost', 'glass'],
  },
};
