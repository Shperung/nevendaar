import { ARMOR, MIN_HIT } from '../config';
import { STATS, type Item, type ItemData, type Stat } from './Items';
import type { Rng } from './Random';

/** Hero stats with nothing worn. */
export interface HeroBase {
  hp: number;
  damage: number;
  range: number;
  cooldown: number;
  speed: number;
}

/** Final hero stats: damage range per hit, cooldown in seconds, speed in tiles/s, lifeSteal in %. */
export interface HeroStatBlock {
  maxHp: number;
  min: number;
  max: number;
  armor: number;
  cooldown: number;
  range: number;
  speed: number;
  lifeSteal: number;
  lifeOnKill: number;
}

/**
 * Sums the worn items over the hero base. All modifiers are global, in one bucket: every flat bonus
 * first (base weapon damage and base armor included), then the summed percent. The weapon adds to
 * the hero's own damage. Only damage and armor are rounded.
 */
export function compute(base: HeroBase, items: readonly Item[], data: ItemData): HeroStatBlock {
  const sum = Object.fromEntries(STATS.map((s) => [s, 0])) as Record<Stat, number>;
  let weaponMin = 0;
  let weaponMax = 0;
  let baseArmor = 0;
  for (const item of items) {
    const b = data.baseById.get(item.base);
    if (b?.damage) {
      weaponMin += b.damage[0];
      weaponMax += b.damage[1];
    }
    baseArmor += b?.armor ?? 0;
    for (const a of item.affixes) {
      const stat = 'id' in a ? data.affixById.get(a.id)?.stat : a.stat;
      if (stat) sum[stat] += a.value;
    }
  }
  const dmg = 1 + sum.damagePct / 100;
  return {
    maxHp: base.hp + sum.life,
    min: Math.round((base.damage + weaponMin + sum.damage) * dmg),
    max: Math.round((base.damage + weaponMax + sum.damage) * dmg),
    armor: Math.round((baseArmor + sum.armor) * (1 + sum.armorPct / 100)),
    cooldown: base.cooldown / (1 + sum.attackSpeedPct / 100),
    range: base.range,
    speed: base.speed * (1 + sum.moveSpeedPct / 100),
    lifeSteal: sum.lifeSteal,
    lifeOnKill: sum.lifeOnKill,
  };
}

/**
 * Damage fraction armor blocks against an attacker of `level`: the same armor protects less against
 * stronger monsters (k × level grows the denominator), never above the cap.
 */
export function armorReduction(armor: number, level: number): number {
  return armor > 0 ? Math.min(ARMOR.cap, armor / (armor + ARMOR.k * level)) : 0;
}

/** Damage left after armor; a hit always deals at least MIN_HIT. */
export function damageTaken(damage: number, armor: number, level: number): number {
  return Math.max(MIN_HIT, Math.round(damage * (1 - armorReduction(armor, level))));
}

/** Uniform whole number in [min, max]. */
export function rollDamage(min: number, max: number, rng: Rng): number {
  return min + Math.floor(rng() * (max - min + 1));
}
