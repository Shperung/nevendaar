import { beforeEach, describe, expect, it } from 'vitest';
import AFFIXES from '../../public/assets/data/affixes.json';
import INVENTORY from '../../public/assets/data/inventory.json';
import ITEMS from '../../public/assets/data/items.json';
import { Input } from '../../src/core/Input';
import { Attack } from '../../src/ecs/components/Attack';
import { Backpack } from '../../src/ecs/components/Backpack';
import { CombatStats } from '../../src/ecs/components/CombatStats';
import { Equipped } from '../../src/ecs/components/Equipped';
import { Health } from '../../src/ecs/components/Health';
import { createEquipmentSystem } from '../../src/ecs/systems/equipment';
import { createGameWorld, spawnHero } from '../../src/ecs/world';
import type { Equipped as Worn } from '../../src/gameplay/Equipment';
import { parseInventory } from '../../src/gameplay/Inventory';
import { parseItemData, type Item } from '../../src/gameplay/Items';

const DATA = parseItemData(ITEMS, AFFIXES);
const DEF = parseInventory(INVENTORY);
const HELM: Item = {
  uid: 1,
  base: 'rusted_helm',
  rarity: 'magic',
  ilvl: 1,
  affixes: [{ id: 'hallowed', tier: 0, value: 15 }],
};
const BELT: Item = {
  uid: 2,
  base: 'rope_girdle',
  rarity: 'magic',
  ilvl: 1,
  affixes: [{ id: 'stalwart', tier: 0, value: 7 }],
};
const CLEAVER: Item = { uid: 3, base: 'notched_cleaver', rarity: 'common', ilvl: 1, affixes: [] };

function setup(items: Item[], worn: Worn = {}) {
  const world = createGameWorld();
  const hero = spawnHero(world, 2.5, 2.5, 0, items, worn);
  const system = createEquipmentSystem(DEF, DATA);
  return { hero, step: () => system(world) };
}

describe('equipment system', () => {
  beforeEach(() => {
    Input.equip.length = 0;
  });

  it('applies the stats of the spawned equipment on the first step', () => {
    const { hero, step } = setup([], { belt: BELT, head: HELM, weapon: CLEAVER });
    Health.current[hero] = 1;
    step();
    // Armor (3 + 1) × 1.15 = 4.6 → 5; damage 10 + 3–7.
    expect(Health.max[hero]).toBe(107);
    expect(Health.current[hero]).toBe(107);
    expect([Attack.min[hero], Attack.max[hero]]).toEqual([13, 17]);
    expect(CombatStats.armor[hero]).toBe(5);
  });

  it('applies a queued move and recomputes the stats', () => {
    const { hero, step } = setup([HELM]);
    step();
    const before = Equipped.get(hero);
    Input.equip.push({ uid: HELM.uid, to: 'head' });
    step();
    expect(Input.equip).toEqual([]);
    expect(Equipped.get(hero)).not.toBe(before);
    expect(Equipped.get(hero)?.head).toBe(HELM);
    expect(Backpack.get(hero)).toEqual([]);
    expect(CombatStats.armor[hero]).toBe(3);
  });

  it('putting on life keeps the current health, taking it off clips it', () => {
    const { hero, step } = setup([BELT]);
    step();
    Input.equip.push({ uid: BELT.uid, to: 'auto' });
    step();
    expect([Health.current[hero], Health.max[hero]]).toEqual([100, 107]);
    Health.current[hero] = 107;
    Input.equip.push({ uid: BELT.uid, to: 'pack' });
    step();
    expect([Health.current[hero], Health.max[hero]]).toEqual([100, 100]);
  });

  it('an invalid move keeps the Equipped reference', () => {
    const { hero, step } = setup([HELM]);
    step();
    const before = Equipped.get(hero);
    Input.equip.push({ uid: HELM.uid, to: 'boots' });
    step();
    expect(Equipped.get(hero)).toBe(before);
    expect(Input.equip).toEqual([]);
  });
});
