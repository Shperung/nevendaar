import type { InventoryDef } from './Inventory';
import { restoreItems, type Item, type ItemData } from './Items';

/** Worn artifacts by slot id; an item is either here or in the backpack, never in both. */
export type Equipped = Record<string, Item>;

/** Move target: a slot id, the backpack, or the right-click "best place". */
export type MoveTarget = string | 'pack' | 'auto';

function typeOf(data: ItemData, item: Item): string | undefined {
  return data.baseById.get(item.base)?.type;
}

function without(eq: Equipped, slotId: string): Equipped {
  return Object.fromEntries(Object.entries(eq).filter(([s]) => s !== slotId));
}

export function isTwoHanded(def: InventoryDef, data: ItemData, item: Item): boolean {
  const type = typeOf(data, item);
  return !!def.twoHanded && type !== undefined && def.twoHanded.types.includes(type);
}

export function canEquip(def: InventoryDef, data: ItemData, item: Item, slotId: string): boolean {
  const type = typeOf(data, item);
  return type !== undefined && !!def.slots.find((s) => s.id === slotId)?.accepts.includes(type);
}

/** Right-click slot: the first empty fitting slot in inventory.json order, else the first fitting. */
export function autoSlot(
  def: InventoryDef,
  data: ItemData,
  eq: Equipped,
  item: Item,
): string | null {
  const fits = def.slots.filter((s) => canEquip(def, data, item, s.id)).map((s) => s.id);
  return fits.find((id) => !eq[id]) ?? fits[0] ?? null;
}

/**
 * Moves artifact `uid` (from the backpack or a slot) to `to`. `pack` is mutated in place (other code
 * holds the same array); the result is a new Equipped, or null when nothing changed.
 * Swap: the displaced item takes the dragged item's backpack index, or goes to the end when the
 * dragged item came from a slot (or back to that slot when it fits, e.g. ring1 ↔ ring2).
 * A two-handed weapon and the blocked slot push each other out to the end of the backpack.
 */
export function moveItem(
  pack: Item[],
  eq: Equipped,
  def: InventoryDef,
  data: ItemData,
  uid: number,
  to: MoveTarget,
): Equipped | null {
  const index = pack.findIndex((i) => i.uid === uid);
  const from = index >= 0 ? null : Object.keys(eq).find((s) => eq[s].uid === uid);
  if (index < 0 && from === undefined) return null;
  const item = index >= 0 ? pack[index] : eq[from as string];
  let target = to;
  if (to === 'auto') target = from ? 'pack' : (autoSlot(def, data, eq, item) ?? 'pack');

  if (target === 'pack') {
    if (!from) return null;
    pack.push(item);
    return without(eq, from);
  }
  if (target === from || !canEquip(def, data, item, target)) return null;

  const old = eq[target];
  let next = { ...(from ? without(eq, from) : eq), [target]: item };
  if (from) {
    if (old && canEquip(def, data, old, from)) next[from] = old;
    else if (old) pack.push(old);
  } else {
    pack.splice(index, 1, ...(old ? [old] : []));
  }

  const th = def.twoHanded;
  if (th) {
    const off = next[th.blocks];
    const main = next[th.slot];
    if (target === th.slot && off && isTwoHanded(def, data, item)) {
      next = without(next, th.blocks);
      pack.push(off);
    } else if (target === th.blocks && main && isTwoHanded(def, data, main)) {
      next = without(next, th.slot);
      pack.push(main);
    }
  }
  return next;
}

/**
 * Saved equipment checked against the current tables: broken items are dropped (restoreItems
 * warns), items that no longer fit their slot (or the slot blocked by a two-handed weapon) go to the
 * end of `pack`, and a uid present in both keeps the worn copy. Mutates `pack` in place.
 */
export function restoreEquipment(
  raw: unknown,
  data: ItemData,
  def: InventoryDef,
  pack: Item[],
): Equipped {
  let eq: Equipped = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return eq;
  const toPack: Item[] = [];
  const seen = new Set<number>();
  for (const [slotId, value] of Object.entries(raw)) {
    const item = restoreItems([value], data)[0];
    if (!item || seen.has(item.uid)) continue;
    seen.add(item.uid);
    if (canEquip(def, data, item, slotId)) eq[slotId] = item;
    else toPack.push(item);
  }
  const th = def.twoHanded;
  if (th && eq[th.slot] && eq[th.blocks] && isTwoHanded(def, data, eq[th.slot])) {
    toPack.push(eq[th.blocks]);
    eq = without(eq, th.blocks);
  }
  const kept = pack.filter((i) => !seen.has(i.uid));
  pack.splice(0, pack.length, ...kept, ...toPack);
  return eq;
}
