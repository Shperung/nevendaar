import type { Equipped as Worn } from '../../gameplay/Equipment';

/**
 * The hero's worn artifacts by slot id; a side map like Backpack. The value is replaced (never
 * mutated) on every change, so a changed reference means "rebuild and save".
 */
export const Equipped = new Map<number, Worn>();
