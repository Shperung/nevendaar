import { describe, expect, it, vi } from 'vitest';
import AFFIXES from '../../public/assets/data/affixes.json';
import INVENTORY from '../../public/assets/data/inventory.json';
import ITEMS from '../../public/assets/data/items.json';
import {
  autoSlot,
  canEquip,
  moveItem,
  restoreEquipment,
  type Equipped,
} from '../../src/gameplay/Equipment';
import { parseInventory } from '../../src/gameplay/Inventory';
import { parseItemData, type Item } from '../../src/gameplay/Items';

const DATA = parseItemData(ITEMS, AFFIXES);
const DEF = parseInventory(INVENTORY);
const item = (uid: number, base: string): Item => ({
  uid,
  base,
  rarity: 'common',
  ilvl: 1,
  affixes: [],
});
const HELM = item(1, 'rusted_helm');
const HELM2 = item(2, 'visored_bascinet');
const SWORD = item(3, 'notched_cleaver');
const SCYTHE = item(4, 'war_scythe');
const SHIELD = item(5, 'iron_buckler');
const RING_A = item(6, 'iron_band');
const RING_B = item(7, 'iron_band');
const BOOTS = item(8, 'worn_boots');
const uids = (list: Item[]) => list.map((i) => i.uid);
const slots = (eq: Equipped | null) =>
  eq && Object.fromEntries(Object.entries(eq).map(([s, i]) => [s, i.uid]));

describe('canEquip', () => {
  it('checks the slot accepts list', () => {
    expect(canEquip(DEF, DATA, HELM, 'head')).toBe(true);
    expect(canEquip(DEF, DATA, HELM, 'offhand')).toBe(false);
    expect(canEquip(DEF, DATA, SWORD, 'offhand')).toBe(false);
    expect(canEquip(DEF, DATA, SHIELD, 'offhand')).toBe(true);
    expect(canEquip(DEF, DATA, HELM, 'nope')).toBe(false);
  });
});

describe('moveItem', () => {
  it('equips from the backpack into an empty slot', () => {
    const pack = [BOOTS, HELM];
    const eq = moveItem(pack, {}, DEF, DATA, HELM.uid, 'head');
    expect(slots(eq)).toEqual({ head: 1 });
    expect(uids(pack)).toEqual([8]);
  });

  it('swaps into an occupied slot: the old item takes the dragged index', () => {
    const pack = [BOOTS, HELM2, SWORD];
    const eq = moveItem(pack, { head: HELM }, DEF, DATA, HELM2.uid, 'head');
    expect(slots(eq)).toEqual({ head: 2 });
    expect(uids(pack)).toEqual([8, 1, 3]);
  });

  it('unequips to the end of the backpack', () => {
    const pack = [BOOTS];
    const eq = moveItem(pack, { head: HELM }, DEF, DATA, HELM.uid, 'pack');
    expect(slots(eq)).toEqual({});
    expect(uids(pack)).toEqual([8, 1]);
  });

  it('returns null and changes nothing on an invalid move', () => {
    const pack = [HELM, BOOTS];
    const eq = { weapon: SWORD };
    expect(moveItem(pack, eq, DEF, DATA, HELM.uid, 'boots')).toBeNull();
    expect(moveItem(pack, eq, DEF, DATA, 999, 'head')).toBeNull();
    expect(moveItem(pack, eq, DEF, DATA, HELM.uid, 'pack')).toBeNull();
    expect(moveItem(pack, eq, DEF, DATA, SWORD.uid, 'weapon')).toBeNull();
    expect(uids(pack)).toEqual([1, 8]);
    expect(slots(eq)).toEqual({ weapon: 3 });
  });

  it('moves and swaps rings between ring1 and ring2', () => {
    const pack: Item[] = [];
    expect(slots(moveItem(pack, { ring1: RING_A }, DEF, DATA, RING_A.uid, 'ring2'))).toEqual({
      ring2: 6,
    });
    const both = { ring1: RING_A, ring2: RING_B };
    expect(slots(moveItem(pack, both, DEF, DATA, RING_A.uid, 'ring2'))).toEqual({
      ring1: 7,
      ring2: 6,
    });
    expect(pack).toEqual([]);
  });

  it('a two-handed weapon pushes the shield out and back', () => {
    const pack = [SCYTHE, BOOTS];
    const eq = moveItem(pack, { offhand: SHIELD }, DEF, DATA, SCYTHE.uid, 'weapon');
    expect(slots(eq)).toEqual({ weapon: 4 });
    expect(uids(pack)).toEqual([8, 5]);
    const back = moveItem(pack, eq as Equipped, DEF, DATA, SHIELD.uid, 'offhand');
    expect(slots(back)).toEqual({ offhand: 5 });
    expect(uids(pack)).toEqual([8, 4]);
  });

  it('auto: empty slot, free ring, else swap; worn items go to the backpack', () => {
    const pack = [HELM, RING_A, RING_B, HELM2];
    let eq = moveItem(pack, {}, DEF, DATA, HELM.uid, 'auto') as Equipped;
    eq = moveItem(pack, eq, DEF, DATA, RING_A.uid, 'auto') as Equipped;
    eq = moveItem(pack, eq, DEF, DATA, RING_B.uid, 'auto') as Equipped;
    expect(slots(eq)).toEqual({ head: 1, ring1: 6, ring2: 7 });
    eq = moveItem(pack, eq, DEF, DATA, HELM2.uid, 'auto') as Equipped;
    expect(slots(eq)).toEqual({ head: 2, ring1: 6, ring2: 7 });
    expect(uids(pack)).toEqual([1]);
    eq = moveItem(pack, eq, DEF, DATA, RING_B.uid, 'auto') as Equipped;
    expect(slots(eq)).toEqual({ head: 2, ring1: 6 });
    expect(uids(pack)).toEqual([1, 7]);
  });
});

describe('autoSlot', () => {
  it('prefers the free ring, else ring1', () => {
    expect(autoSlot(DEF, DATA, {}, RING_A)).toBe('ring1');
    expect(autoSlot(DEF, DATA, { ring1: RING_B }, RING_A)).toBe('ring2');
    expect(autoSlot(DEF, DATA, { ring1: RING_B, ring2: RING_B }, RING_A)).toBe('ring1');
  });
});

describe('restoreEquipment', () => {
  it('restores a valid save', () => {
    const pack = [BOOTS];
    const eq = restoreEquipment({ head: HELM, weapon: SWORD }, DATA, DEF, pack);
    expect(slots(eq)).toEqual({ head: 1, weapon: 3 });
    expect(uids(pack)).toEqual([8]);
  });

  it('skips broken items with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const eq = restoreEquipment({ head: { ...HELM, base: 'gone' } }, DATA, DEF, []);
    expect(eq).toEqual({});
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('moves misfits to the backpack and drops backpack duplicates', () => {
    const pack = [BOOTS, HELM];
    const eq = restoreEquipment(
      { head: HELM, nope: HELM2, gloves: SWORD, weapon: SCYTHE, offhand: SHIELD },
      DATA,
      DEF,
      pack,
    );
    expect(slots(eq)).toEqual({ head: 1, weapon: 4 });
    expect(uids(pack)).toEqual([8, 2, 3, 5]);
  });

  it('reads anything but an object as empty', () => {
    for (const raw of [null, 5, [HELM], 'x'])
      expect(restoreEquipment(raw, DATA, DEF, [])).toEqual({});
  });
});
