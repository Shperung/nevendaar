import { addComponent, hasComponent } from 'bitecs';
import { describe, expect, it } from 'vitest';
import AFFIXES from '../../public/assets/data/affixes.json';
import INVENTORY from '../../public/assets/data/inventory.json';
import ITEMS from '../../public/assets/data/items.json';
import LEVELING from '../../public/assets/data/leveling.json';
import { Attack } from '../../src/ecs/components/Attack';
import { AttackTarget } from '../../src/ecs/components/AttackTarget';
import { Backpack } from '../../src/ecs/components/Backpack';
import { CombatStats } from '../../src/ecs/components/CombatStats';
import { Equipped } from '../../src/ecs/components/Equipped';
import { Experience } from '../../src/ecs/components/Experience';
import { Health } from '../../src/ecs/components/Health';
import { MoveTarget } from '../../src/ecs/components/MoveTarget';
import { Path } from '../../src/ecs/components/Path';
import { Position } from '../../src/ecs/components/Position';
import { Wallet } from '../../src/ecs/components/Wallet';
import { createEquipmentSystem } from '../../src/ecs/systems/equipment';
import { ItemDrop } from '../../src/ecs/components/ItemDrop';
import { createGameWorld, spawnHero, spawnMonster, syncHero } from '../../src/ecs/world';
import MONSTERS from '../../public/assets/data/monsters.json';
import { parseInventory } from '../../src/gameplay/Inventory';
import { parseItemData, type Item } from '../../src/gameplay/Items';
import { parseLeveling } from '../../src/gameplay/Leveling';

const DATA = parseItemData(ITEMS, AFFIXES);
const DEF = parseInventory(INVENTORY);
const LEVELS = parseLeveling(LEVELING);
const HELM: Item = {
  uid: 1,
  base: 'rusted_helm',
  rarity: 'magic',
  ilvl: 1,
  affixes: [{ id: 'hallowed', tier: 0, value: 15 }],
};
const CLEAVER: Item = { uid: 2, base: 'notched_cleaver', rarity: 'common', ilvl: 1, affixes: [] };

describe('spawnMonster', () => {
  it('drops artifacts at ilvl = monster level + depth − 1', () => {
    const world = createGameWorld();
    const def = MONSTERS.skeleton;
    const drop = { rolls: 1, chance: 0.5 };
    expect(ItemDrop.ilvl[spawnMonster(world, 1, 1, 1, 0, def, undefined, drop)]).toBe(def.level);
    const deep = spawnMonster(world, 1, 1, 1, 0, def, undefined, drop, 3);
    expect(ItemDrop.ilvl[deep]).toBe(def.level + 2);
  });
});

describe('syncHero', () => {
  it('moves gold, progress, health and the same inventory objects to the other world hero', () => {
    const town = createGameWorld();
    const wilds = createGameWorld();
    const from = spawnHero(town, 2.5, 2.5, 50, [CLEAVER], { head: HELM }, { level: 3, xp: 7 });
    const to = spawnHero(wilds, 9.5, 9.5, 0);
    createEquipmentSystem(DEF, DATA, LEVELS)(town);
    Health.current[from] = 33;
    addComponent(wilds, MoveTarget, to);
    addComponent(wilds, AttackTarget, to);
    Path.set(to, [{ x: 1, y: 1 }]);

    syncHero(wilds, from, to, { x: 4.5, y: 6.5 });
    expect(Wallet.gold[to]).toBe(50);
    expect([Experience.level[to], Experience.xp[to]]).toEqual([3, 7]);
    expect(Health.current[to]).toBe(33);
    expect(Backpack.get(to)).toBe(Backpack.get(from));
    expect(Equipped.get(to)).toBe(Equipped.get(from));
    expect([Position.x[to], Position.y[to], Position.prevX[to], Position.prevY[to]]).toEqual([
      4.5, 6.5, 4.5, 6.5,
    ]);
    expect(hasComponent(wilds, MoveTarget, to)).toBe(false);
    expect(hasComponent(wilds, AttackTarget, to)).toBe(false);
    expect(Path.has(to)).toBe(false);

    createEquipmentSystem(DEF, DATA, LEVELS)(wilds);
    expect(Health.max[to]).toBe(Health.max[from]);
    expect([Attack.min[to], Attack.max[to]]).toEqual([Attack.min[from], Attack.max[from]]);
    expect(CombatStats.armor[to]).toBe(CombatStats.armor[from]);
  });
});
