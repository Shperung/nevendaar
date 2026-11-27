import { defineComponent, Types } from 'bitecs';

/** Hero-only combat stats from equipment: armor, life steal in % of dealt damage, life per kill. */
export const CombatStats = defineComponent({
  armor: Types.f32,
  lifeSteal: Types.f32,
  lifeOnKill: Types.f32,
});
