// Combat hooks shared by vessels and monsters in a modified Delve room.
import { DT, SPIRIT_MAX } from './constants.js';
import { ABYSS_SPELL_KINDS } from './abyss-kinds.js';

const low = (f) => f.hp < f.maxHp / 3;
const high = (f) => f.hp > 2 * f.maxHp / 3;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const SPELL_DAMAGE = new Set([
  'blast', 'wall', 'grasp', 'dash', 'bloom', 'seeker', 'frost', 'gale', 'totem', 'hush',
  'well', 'spark', 'leech', 'blink', 'meteor', 'pyre', 'ward', 'cage', 'link', ...ABYSS_SPELL_KINDS,
]);

export function delveDamageMul(world, target, source, kind) {
  if (source === target && kind === 'burn') return 1;
  const defense = target.delve;
  const offense = source?.delve;
  let mul = defense?.guard ?? 1;
  if (defense?.lowGuard && low(target)) mul *= defense.lowGuard;
  if (defense?.highGuard && high(target)) mul *= defense.highGuard;
  if (defense?.firstGuard && !target.delveWasHit) mul *= defense.firstGuard;
  if (defense?.openingGuard && world.delveCombatTime < 12) mul *= defense.openingGuard;
  if (defense?.meleeGuard && kind === 'melee') mul *= defense.meleeGuard;
  if (defense?.allyGuard || defense?.loneGuard) {
    const hasAlly = world.fighters.some((f) =>
      f !== target && f.team === target.team && f.st !== 'dead' && !f.hidden && distance(f, target) <= 140);
    mul *= (hasAlly ? defense.allyGuard : defense.loneGuard) ?? 1;
  }
  if (!source || source.team === target.team) return mul;

  if (defense?.frontGuard) {
    const dx = source.x - target.x, dy = source.y - target.y;
    if (dx * Math.cos(target.aim) + dy * Math.sin(target.aim) > Math.hypot(dx, dy) * 0.5) mul *= defense.frontGuard;
  }
  if (defense?.farGuard && distance(target, source) > 180) mul *= defense.farGuard;
  if (!offense) return mul;

  // Monster base damage also covers effects without a fighter source, so it is
  // applied in monsters.js when the attack is made.
  if (!source.mon) mul *= offense.damage ?? 1;
  if (offense.lowDamage && low(source)) mul *= offense.lowDamage;
  if (offense.highDamage && high(source)) mul *= offense.highDamage;
  if (offense.vsLow && low(target)) mul *= offense.vsLow;
  if (offense.vsHigh && high(target)) mul *= offense.vsHigh;
  if (offense.vsHurt && target.st === 'hurt') mul *= offense.vsHurt;
  if (offense.nearDamage && distance(source, target) <= 80) mul *= offense.nearDamage;
  if (offense.farDamage && distance(source, target) > 180) mul *= offense.farDamage;
  if (offense.meleeDamage && kind === 'melee') mul *= offense.meleeDamage;
  if (offense.spellDamage && SPELL_DAMAGE.has(kind)) mul *= offense.spellDamage;
  return mul;
}

export function delveOnHit(target, source, damage) {
  if (target.delve?.firstGuard) target.delveWasHit = true;
  if (!source?.delve || source.st === 'dead' || source.team === target.team) return;
  const { lifeSteal, spiritDrain } = source.delve;
  if (lifeSteal) source.hp = Math.min(source.maxHp, source.hp + damage * lifeSteal);
  if (spiritDrain) target.spirit = Math.max(0, target.spirit - spiritDrain);
}

export function delveOnKnockout(source, target) {
  if (!source?.delve || source.st === 'dead' || source.team === target.team) return;
  const { killHeal, killSpirit } = source.delve;
  if (killHeal) source.hp = Math.min(source.maxHp, source.hp + killHeal);
  if (killSpirit) source.spirit = Math.min(SPIRIT_MAX, source.spirit + killSpirit);
}

export function delveRegen(f) {
  if (!f.delve || f.hidden || f.st === 'dead' || f.hp >= f.maxHp) return;
  const { regen = 0, lowRegen = 0, calmRegen = 0 } = f.delve;
  const rate = regen + (low(f) ? lowRegen : 0) + (f.calmT >= 4 ? calmRegen : 0);
  if (rate) f.hp = Math.min(f.maxHp, f.hp + rate * DT);
}

// Copy only the room's effective weapon, keeping the equipment catalog shared.
export function delveWeapon(weapon, effects) {
  const { reach = 1, arc = 1, attackWindup = 1, attackRecovery = 1 } = effects;
  if (reach === 1 && arc === 1 && attackWindup === 1 && attackRecovery === 1) return weapon;
  return {
    ...weapon,
    reach: weapon.reach * reach,
    arc: weapon.arc * arc,
    combo: attackWindup === 1 && attackRecovery === 1 ? weapon.combo : weapon.combo.map((move) => ({
      ...move, windup: move.windup * attackWindup, recover: move.recover * attackRecovery,
    })),
  };
}

export function delveSpell(spell, { castWindup = 1, spellCooldown = 1 }) {
  if (castWindup === 1 && spellCooldown === 1) return spell;
  return { ...spell, windup: spell.windup * castWindup, cd: spell.cd * spellCooldown };
}
