// The card catalog is shared by the room simulation and the Delve HUD.
import { hashString, makeRng } from './rng.js';

const cards = (entries) => entries.map(([id, name, text, effects]) => ({ id, name, text, effects }));

export const PARTY_MODIFIERS = cards([
  ['windstep', 'Windstep', 'The party moves twice as fast.', { speed: 2 }],
  ['iron-oath', 'Iron Oath', 'The party deals 50% more damage.', { damage: 1.5 }],
  ['open-well', 'Open Well', 'Spells cost no spirit.', { spiritCost: 0 }],
  ['stone-skin', 'Stone Skin', 'The party takes 30% less damage.', { guard: 0.7 }],
  ['second-heart', 'Second Heart', 'Each vessel gains 60 health and max health for this room.', { bonusHealth: 60 }],
  ['warm-welcome', 'Warm Welcome', 'Each vessel heals 30 health on entry.', { entryHeal: 30 }],
  ['heart-bloom', 'Heartbloom', 'Picked-up hearts heal twice as much.', { heartHeal: 2 }],
  ['heart-call', 'Heartcall', 'Hearts fly to the party from three times as far away.', { heartRange: 3 }],
  ['spirit-spring', 'Spirit Spring', 'The party regenerates spirit twice as fast.', { spiritRegen: 2 }],
  ['full-chalice', 'Full Chalice', 'Each vessel enters with full spirit.', { fullSpirit: true }],
  ['silver-tithe', 'Silver Tithe', 'Spells cost half as much spirit.', { spiritCost: 0.5 }],
  ['quick-chant', 'Quick Chant', 'Spell windups are 35% shorter.', { castWindup: 0.65 }],
  ['echo-bell', 'Echo Bell', 'Spell cooldowns are 35% shorter.', { spellCooldown: 0.65 }],
  ['first-light', 'First Light', 'Weapon windups are 30% shorter.', { attackWindup: 0.7 }],
  ['silken-chain', 'Silken Chain', 'Weapons recover 35% sooner after swings.', { attackRecovery: 0.65 }],
  ['longthorn', 'Longthorn', 'Melee swings reach 25% farther.', { reach: 1.25 }],
  ['harvest-moon', 'Harvest Moon', 'Melee swings cover a 35% wider arc.', { arc: 1.35 }],
  ['ram-horn', 'Ram Horn', 'The party knocks enemies back 60% harder.', { push: 1.6 }],
  ['thunder-hand', 'Thunder Hand', 'The party’s hits stun enemies 40% longer.', { stagger: 1.4 }],
  ['deep-roots', 'Deep Roots', 'Enemies knock the party back 65% less.', { brace: 0.35 }],
  ['steadfast', 'Steadfast', 'The party recovers from stuns twice as fast.', { stun: 0.5 }],
  ['duskmantle', 'Duskmantle', 'Closing darkness deals two-thirds less damage to the party.', { darkGuard: 1 / 3 }],
  ['soft-tread', 'Soft Tread', 'Room traps deal 70% less damage to the party.', { trapGuard: 0.3 }],
  ['patient-flame', 'Patient Flame', 'The darkness takes twice as long to close.', { darkDuration: 2 }],
  ['borrowed-light', 'Borrowed Light', 'The darkness starts 30 seconds later.', { darkDelay: 30 }],
  ['wide-sanctum', 'Wide Sanctum', 'The safe circle ends 80 units wider in radius.', { darkRadius: 80 }],
  ['green-sap', 'Green Sap', 'Each vessel heals 1.5 health per second during combat.', { regen: 1.5 }],
  ['vampire-knot', 'Vampire Knot', 'Vessels heal for 12% of the damage they deal.', { lifeSteal: 0.12 }],
  ['last-petal', 'Last Petal', 'Landing a finishing blow restores 8 health.', { killHeal: 8 }],
  ['soul-catcher', 'Soul Catcher', 'Landing a finishing blow restores 18 spirit.', { killSpirit: 18 }],
  ['rising-bough', 'Rising Bough', 'Fallen vessels rise with 75% health on entry.', { reviveShare: 0.75 }],
  ['hearth-song', 'Hearth Song', 'Each survivor heals 90 health on clearing the room.', { clearHeal: 2 }],
  ['traitor-tiles', 'Traitor Tiles', 'Room traps deal twice as much damage to enemies.', { enemyTrapDamage: 2 }],
  ['tower-guard', 'Tower Guard', 'Hits from ahead deal 40% less damage to the party.', { frontGuard: 0.6 }],
  ['last-stand', 'Last Stand', 'Below one-third health, vessels take half damage.', { lowGuard: 0.5 }],
  ['red-resolve', 'Red Resolve', 'Below one-third health, vessels deal 50% more damage.', { lowDamage: 1.5 }],
  ['white-flame', 'White Flame', 'Above two-thirds health, vessels deal 35% more damage.', { highDamage: 1.35 }],
  ['opening-cut', 'Opening Cut', 'Hits against enemies above two-thirds health deal 40% more damage.', { vsHigh: 1.4 }],
  ['reapers-due', 'Reaper’s Due', 'Hits against enemies below one-third health deal 50% more damage.', { vsLow: 1.5 }],
  ['crack-the-shell', 'Crack the Shell', 'Hits against staggered enemies deal 45% more damage.', { vsHurt: 1.45 }],
  ['gilded-edge', 'Gilded Edge', 'Melee hits deal 60% more damage.', { meleeDamage: 1.6 }],
  ['star-script', 'Star Script', 'Damaging spells deal 50% more damage.', { spellDamage: 1.5 }],
  ['quiet-moss', 'Quiet Moss', 'After 4 seconds without taking damage, vessels heal 5 health per second.', { calmRegen: 5 }],
  ['sleepy-gears', 'Sleepy Gears', 'Room traps cycle at two-thirds speed.', { trapPace: 2 / 3 }],
  ['free-reed', 'Free Reed', 'Temporary movement slows are half as strong on the party.', { slowResist: 0.5 }],
  ['braided-ward', 'Braided Ward', 'Vessels within 140 units of an ally take 30% less damage.', { allyGuard: 0.7 }],
  ['far-veil', 'Far Veil', 'Hits from enemies over 180 units away deal half damage to the party.', { farGuard: 0.5 }],
  ['close-quarters', 'Close Quarters', 'Hits against enemies within 80 units deal 40% more damage.', { nearDamage: 1.4 }],
  ['keen-siphon', 'Keen Siphon', 'Weapon hits grant twice as much spirit.', { spiritOnHit: 2 }],
  ['doorward', 'Doorward', 'The party takes 55% less damage for the first 12 seconds of combat.', { openingGuard: 0.45 }],
]);

export const ENEMY_MODIFIERS = cards([
  ['hunting-wind', 'Hunting Wind', 'Enemies move 45% faster between attacks.', { speed: 1.45 }],
  ['jagged-fang', 'Jagged Fang', 'Enemy attacks deal 30% more damage.', { damage: 1.3 }],
  ['marrow-crown', 'Marrow Crown', 'Enemies enter with 35% more health.', { health: 1.35 }],
  ['black-iron', 'Black Iron', 'Enemies take 20% less damage.', { guard: 0.8 }],
  ['adamant', 'Adamant', 'Enemies recover from stuns 55% sooner.', { stun: 0.45 }],
  ['anchor-bones', 'Anchor Bones', 'Enemies resist 70% of knockback.', { brace: 0.3 }],
  ['nightborn', 'Nightborn', 'The closing darkness deals 80% less damage to enemies.', { darkGuard: 0.2 }],
  ['grave-tread', 'Grave Tread', 'Room traps deal 75% less damage to enemies.', { trapGuard: 0.25 }],
  ['lights-out', 'Lights Out', 'The darkness starts closing as soon as combat begins.', { darkNow: true }],
  ['dying-wick', 'Dying Wick', 'The darkness starts 20 seconds sooner.', { darkDelay: -20 }],
  ['hungry-night', 'Hungry Night', 'The darkness closes in half the usual time.', { darkDuration: 0.5 }],
  ['pinched-circle', 'Pinched Circle', 'The safe circle ends 50 units smaller in radius.', { darkRadius: -50 }],
  ['cold-night', 'Cold Night', 'Closing darkness deals 75% more damage to the party.', { partyDarkDamage: 1.75 }],
  ['restless-gears', 'Restless Gears', 'Room traps cycle 50% faster.', { trapPace: 1.5 }],
  ['barbed-floor', 'Barbed Floor', 'Room traps deal 75% more damage to the party.', { partyTrapDamage: 1.75 }],
  ['grave-sap', 'Grave Sap', 'Enemies heal 1.5 health per second during combat.', { regen: 1.5 }],
  ['refuse-the-grave', 'Refuse the Grave', 'Below one-third health, enemies heal 4 health per second.', { lowRegen: 4 }],
  ['funeral-feast', 'Funeral Feast', 'When an enemy falls, surviving enemies heal 8 health.', { allyDeathHeal: 8 }],
  ['wake-the-pack', 'Wake the Pack', 'After the first enemy falls, the rest move 35% faster between attacks.', { allyDeathSpeed: 1.35 }],
  ['first-bastion', 'First Bastion', 'Each enemy takes 70% less damage from its first hit.', { firstGuard: 0.3 }],
  ['blood-fury', 'Blood Fury', 'Below one-third health, enemy hits deal 50% more damage.', { lowDamage: 1.5 }],
  ['pale-aegis', 'Pale Aegis', 'Hits from ahead deal 40% less damage to enemies.', { frontGuard: 0.6 }],
  ['proud-hide', 'Proud Hide', 'Above two-thirds health, enemies take 30% less damage.', { highGuard: 0.7 }],
  ['last-hide', 'Last Hide', 'Below one-third health, enemies take 40% less damage.', { lowGuard: 0.6 }],
  ['pack-knot', 'Pack Knot', 'Enemies within 140 units of an ally take 25% less damage.', { allyGuard: 0.75 }],
  ['lone-shade', 'Lone Shade', 'Enemies with no ally within 140 units take 30% less damage.', { loneGuard: 0.7 }],
  ['giants-palm', 'Giant’s Palm', 'Enemies knock the party back 60% harder.', { push: 1.6 }],
  ['clapper-jaw', 'Clapper Jaw', 'Enemy hits stun the party 45% longer.', { stagger: 1.45 }],
  ['far-hunter', 'Far Hunter', 'Enemy hits deal 50% more damage from over 180 units away.', { farDamage: 1.5 }],
  ['crushing-coil', 'Crushing Coil', 'Enemy hits deal 35% more damage within 80 units.', { nearDamage: 1.35 }],
  ['spirit-moth', 'Spirit Moth', 'Enemy hits drain 6 spirit from the vessel they strike.', { spiritDrain: 6 }],
  ['hollow-feast', 'Hollow Feast', 'Enemies heal for 15% of the damage they deal with hits.', { lifeSteal: 0.15 }],
  ['swift-stingers', 'Swift Stingers', 'Enemy bolts travel 40% faster.', { boltSpeed: 1.4 }],
  ['swollen-stars', 'Swollen Stars', 'Enemy bolts are 50% wider.', { boltSize: 1.5 }],
  ['no-respite', 'No Respite', 'Enemy attack cooldowns run 60% faster.', { cooldownRate: 1.6 }],
  ['drumbeat', 'Drumbeat', 'Enemies move and cycle through attacks 20% faster.', { pace: 1.2 }],
  ['break-the-bright', 'Break the Bright', 'Enemy hits deal 35% more damage to vessels above two-thirds health.', { vsHigh: 1.35 }],
  ['smell-weakness', 'Smell Weakness', 'Enemy hits deal 40% more damage to vessels below one-third health.', { vsLow: 1.4 }],
  ['one-more-mouth', 'One More Mouth', 'Room waves carry an extra enemy. Bosses open with a minion.', { extraEnemy: true }],
  ['short-summons', 'Short Summons', 'Enemies take half as long to materialize.', { spawnTime: 0.5 }],
  ['slick-hide', 'Slick Hide', 'Temporary movement slows are 65% weaker on enemies.', { slowResist: 0.65 }],
  ['withered-hearts', 'Withered Hearts', 'Picked-up hearts heal the party half as much.', { heartHeal: 0.5 }],
  ['ashen-hearth', 'Ashen Hearth', 'The party gets half the usual healing when the room is cleared.', { clearHeal: 0.5 }],
  ['spirit-famine', 'Spirit Famine', 'The party regenerates spirit half as fast.', { partySpiritRegen: 0.5 }],
  ['echo-tax', 'Echo Tax', 'The party’s spell cooldowns are 50% longer.', { partySpellCooldown: 1.5 }],
  ['frostbite', 'Frostbite', 'Enemy hits slow the party by 25% for 1.5 seconds.', { hitSlow: 0.75 }],
  ['toll-keeper', 'Toll Keeper', 'The party’s spells cost 30% more spirit.', { partySpiritCost: 1.3 }],
  ['lingering-miasma', 'Lingering Miasma', 'Enemy pools and storms linger 60% longer.', { zoneLife: 1.6 }],
  ['needle-hide', 'Needle Hide', 'Enemies take 40% less damage from melee hits.', { meleeGuard: 0.6 }],
  ['gathering-wrath', 'Gathering Wrath', 'Attacks launched after 25 seconds of combat deal 30% more damage.', { lateDamage: 1.3 }],
]);

export const MODIFIERS_BY_ID = Object.fromEntries(
  [...PARTY_MODIFIERS, ...ENEMY_MODIFIERS].map((card) => [card.id, card]),
);

// A card only comes up where it can do something. These need more than the
// others: a room with traps, an ally, a wound to mend, a fallen vessel, or a
// room with another one after it.
const NEEDS = {
  'soft-tread': 'traps', 'sleepy-gears': 'traps', 'traitor-tiles': 'traps',
  'grave-tread': 'traps', 'restless-gears': 'traps', 'barbed-floor': 'traps',
  'braided-ward': 'allies', 'warm-welcome': 'hurt', 'rising-bough': 'fallen',
  'hearth-song': 'onward', 'ashen-hearth': 'onward',
};
// Few rooms last until the dark comes, so help against it is only offered
// when the enemy's card brings the dark at once.
const AGAINST_DARK = new Set(['duskmantle', 'patient-flame', 'borrowed-light', 'wide-sanctum']);

// A room rolls independently of layout and combat randomness, so the cards
// never affect dungeon plans. `room` says what the cards would meet there:
// { boss, traps, allies, hurt, fallen }, with `dark` if the dark comes at once
// anyway and `idle` for cards the room has no use for. Without it any card can
// come up.
export function rollDelveModifiers(seed, roomIndex, room = null) {
  const rng = makeRng(hashString(`delve-modifiers:${seed}:${roomIndex}`));
  const has = { ...room, onward: !room?.boss };
  const useful = (card) => !room || (!room.idle?.includes(card.id) && (!NEEDS[card.id] || has[NEEDS[card.id]]));
  const enemy = rng.pick(ENEMY_MODIFIERS.filter(useful));
  const party = rng.pick(PARTY_MODIFIERS.filter((card) => useful(card)
    && (!room || !AGAINST_DARK.has(card.id) || room.dark || enemy.effects.darkNow)));
  return { party, enemy };
}
