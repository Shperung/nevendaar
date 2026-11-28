import { defineQuery, type IWorld } from 'bitecs';
import { HERO_ATTACK, HERO_HP, HERO_SPEED } from '../../config';
import { Input } from '../../core/Input';
import { moveItem, type Equipped as Worn } from '../../gameplay/Equipment';
import type { InventoryDef } from '../../gameplay/Inventory';
import type { ItemData } from '../../gameplay/Items';
import { levelBase, type LevelingDef } from '../../gameplay/Leveling';
import { compute, type HeroBase } from '../../gameplay/StatCalc';
import { Attack } from '../components/Attack';
import { Backpack } from '../components/Backpack';
import { CombatStats } from '../components/CombatStats';
import { Equipped } from '../components/Equipped';
import { Experience } from '../components/Experience';
import { Health } from '../components/Health';
import { Player } from '../components/Player';
import { Speed } from '../components/Speed';

export const HERO_BASE: HeroBase = {
  hp: HERO_HP,
  damage: HERO_ATTACK.damage,
  range: HERO_ATTACK.range,
  cooldown: HERO_ATTACK.cooldown,
  speed: HERO_SPEED,
};

const heroQuery = defineQuery([Player, Experience, Health, Attack, Speed, CombatStats]);

/**
 * Applies the inventory window's moves from Input.equip and recomputes the hero stats when the
 * equipment or the level changed (and on the hero's first step). A raised max keeps the current
 * health, a lowered one clips it; the first recompute and a level-up fill health to the new max.
 */
export function createEquipmentSystem(
  def: InventoryDef,
  data: ItemData,
  leveling: LevelingDef,
): (world: IWorld) => void {
  /** Hero level and equipment at the last recompute. */
  const applied = new Map<number, number>();
  const appliedEq = new Map<number, Worn>();
  return (world) => {
    const moves = Input.equip.splice(0);
    for (const eid of heroQuery(world)) {
      let pack = Backpack.get(eid);
      if (!pack) Backpack.set(eid, (pack = []));
      let eq = Equipped.get(eid) ?? {};
      const level = Experience.level[eid];
      const refill = applied.get(eid) !== level;
      // Another reference: the equipment was changed in another world (the hero travelled).
      let changed = refill || appliedEq.get(eid) !== eq;
      for (const m of moves) {
        const next = moveItem(pack, eq, def, data, m.uid, m.to);
        if (next) [eq, changed] = [next, true];
      }
      if (!changed) continue;
      applied.set(eid, level);
      appliedEq.set(eid, eq);
      Equipped.set(eid, eq);

      const s = compute(levelBase(HERO_BASE, level, leveling), Object.values(eq), data);
      Health.max[eid] = s.maxHp;
      Health.current[eid] = refill ? s.maxHp : Math.min(Health.current[eid], s.maxHp);
      Attack.level[eid] = level;
      Attack.min[eid] = s.min;
      Attack.max[eid] = s.max;
      Attack.cooldown[eid] = s.cooldown;
      Attack.range[eid] = s.range;
      Speed.value[eid] = s.speed;
      CombatStats.armor[eid] = s.armor;
      CombatStats.lifeSteal[eid] = s.lifeSteal;
      CombatStats.lifeOnKill[eid] = s.lifeOnKill;
    }
  };
}
