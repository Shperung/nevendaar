import { defineComponent, Types } from 'bitecs';

/**
 * Melee attack: each hit rolls a whole number in [min, max]; `range` in tiles, `cooldown` in
 * seconds, `timer` counts down to the next hit. `level` of the attacker weakens the target's armor.
 */
export const Attack = defineComponent({
  min: Types.f32,
  max: Types.f32,
  level: Types.ui8,
  range: Types.f32,
  cooldown: Types.f32,
  timer: Types.f32,
});
