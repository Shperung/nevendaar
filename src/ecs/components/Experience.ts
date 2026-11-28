import { defineComponent, Types } from 'bitecs';

/** Hero level and experience collected within it (see gameplay/Leveling.ts). */
export const Experience = defineComponent({
  level: Types.ui8,
  xp: Types.ui32,
});
