import type { MapId } from '../map/Maps';

/** Snapshot written by Pixi event handlers, consumed by the input system each fixed step. */
export const Input = {
  /** Last click in world-container screen space (origin = world (0,0)), or null. */
  click: null as { x: number; y: number } | null,
  /** Primary button / touch is held down. */
  held: false,
  /** Current pointer position in world-container screen space. */
  pointer: { x: 0, y: 0 },
  /** The pointer is over the side panel (`pointer` then keeps its last position in the game area). */
  overPanel: false,
  /** Equipment moves from the inventory window: artifact uid → slot id, 'pack' or 'auto'. */
  equip: [] as { uid: number; to: string }[],
  /** Town portal requested (T or the panel medallion); the portal system starts or cancels the cast. */
  portal: false,
  /** Location picked on the world map in travel mode; the portal system turns it into a waystone trip. */
  travel: null as MapId | null,
};
