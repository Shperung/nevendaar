import { defineComponent, Types } from 'bitecs';

/** Monster's base kill experience; its level is Attack.level. */
export const XpReward = defineComponent({
  xp: Types.f32,
});
