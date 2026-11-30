import { defineComponent, Types } from 'bitecs';

export const GateKind = { Portal: 0, Waystone: 1, Passage: 2 } as const;

/**
 * Portal, waystone or passage; a click walks the hero to (approachX, approachY) and enters it.
 * `to`: index in MAP_IDS of the passage target. `awake`: the waystone has been woken (rune lit).
 */
export const Gate = defineComponent({
  kind: Types.ui8,
  approachX: Types.f32,
  approachY: Types.f32,
  to: Types.ui8,
  awake: Types.ui8,
});
