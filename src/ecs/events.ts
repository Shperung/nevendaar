import type { TravelEvent } from '../gameplay/Travel';

/**
 * `denied`: the town portal was requested on a safe map. `wake`: the hero woke the waystone of the
 * current location. `atlas`: the hero entered a waystone (the world map opens for travel).
 */
export type GameEvent = TravelEvent | { kind: 'denied' } | { kind: 'wake' } | { kind: 'atlas' };

/** Typed event queue: systems push, Game reads and clears it after every fixed step. */
export const Events: GameEvent[] = [];
