import type { Equipped } from '../gameplay/Equipment';
import type { Item } from '../gameplay/Items';
import type { HeroProgress } from '../gameplay/Leveling';

/** Synchronous key-value backend; `localStorage` in the game, an in-memory map in tests. */
export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const GOLD_KEY = 'nevendaar.gold';
const INVENTORY_KEY = 'nevendaar.inventory';
const EQUIPMENT_KEY = 'nevendaar.equipment';
const HERO_KEY = 'nevendaar.hero';
const WAYSTONES_KEY = 'nevendaar.waystones';

/**
 * The only access point to persistent storage. The API is async so the backend can move to
 * IndexedDB (AGENTS.md §2) without changing any caller.
 */
export function createStorage(backend: StorageBackend) {
  /** Parsed JSON under `key`, or null if missing or corrupt. */
  async function load(key: string): Promise<unknown> {
    const raw = backend.getItem(key);
    if (raw === null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async function save(key: string, value: unknown): Promise<void> {
    backend.setItem(key, JSON.stringify(value));
  }

  return {
    load,
    save,
    /** Saved wallet amount; anything but a non-negative whole number reads as 0. */
    async loadGold(): Promise<number> {
      const v = await load(GOLD_KEY);
      return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;
    },
    saveGold: (gold: number) => save(GOLD_KEY, gold),
    /** Saved artifact list as raw JSON entries (checked by restoreItems); not an array reads as []. */
    async loadInventory(): Promise<unknown[]> {
      const v = await load(INVENTORY_KEY);
      return Array.isArray(v) ? v : [];
    },
    saveInventory: (items: readonly Item[]) => save(INVENTORY_KEY, items),
    /** Saved equipment as raw JSON (checked by restoreEquipment), or null. */
    loadEquipment: () => load(EQUIPMENT_KEY),
    saveEquipment: (eq: Equipped) => save(EQUIPMENT_KEY, eq),
    /** Saved hero progress as raw JSON (checked by restoreHero), or null. */
    loadHero: () => load(HERO_KEY),
    saveHero: (p: HeroProgress) => save(HERO_KEY, p),
    /** Ids of the woken waystones (unknown ids are dropped by the caller); not an array reads as []. */
    async loadWaystones(): Promise<string[]> {
      const v = await load(WAYSTONES_KEY);
      return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
    },
    saveWaystones: (ids: readonly string[]) => save(WAYSTONES_KEY, ids),
  };
}

export type Storage = ReturnType<typeof createStorage>;
