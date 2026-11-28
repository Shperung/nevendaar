import { defineComponent, Types } from 'bitecs';

export const GateKind = { Portal: 0, Waystone: 1 } as const;

/** Portal or waystone; a click walks the hero to (approachX, approachY) and enters it. */
export const Gate = defineComponent({
  kind: Types.ui8,
  approachX: Types.f32,
  approachY: Types.f32,
});
