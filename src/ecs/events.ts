import type { TravelEvent } from '../gameplay/Travel';

/** `denied`: the town portal was requested on a safe map. */
export type GameEvent = TravelEvent | { kind: 'denied' };

/** Typed event queue: systems push, Game reads and clears it after every fixed step. */
export const Events: GameEvent[] = [];
