import { addComponent, addEntity, createWorld, removeComponent, type IWorld } from 'bitecs';
import { UnitId } from '../assets/manifest';
import { HERO_ATTACK, HERO_HP, HERO_SPEED, MONSTER_LEASH_FACTOR } from '../config';
import type { Equipped as Worn } from '../gameplay/Equipment';
import type { InventoryDef } from '../gameplay/Inventory';
import type { Item, ItemData } from '../gameplay/Items';
import type { HeroProgress, LevelingDef } from '../gameplay/Leveling';
import type { GoldDef, ItemDropDef, LootTable } from '../gameplay/Loot';
import type { MonsterDef } from '../gameplay/Monster';
import type { Rng } from '../gameplay/Random';
import type { PortalDef } from '../gameplay/Travel';
import type { GameMap } from '../map/GameMap';
import type { Point } from '../map/Pathfinder';
import { AI } from './components/AI';
import { Attack } from './components/Attack';
import { AttackTarget } from './components/AttackTarget';
import { Backpack } from './components/Backpack';
import { Casting } from './components/Casting';
import { CombatStats } from './components/CombatStats';
import { Dead } from './components/Dead';
import { Equipped } from './components/Equipped';
import { Experience } from './components/Experience';
import { Gate } from './components/Gate';
import { GateTarget } from './components/GateTarget';
import { GoldDrop } from './components/GoldDrop';
import { GoldPile } from './components/GoldPile';
import { Health } from './components/Health';
import { ItemDrop } from './components/ItemDrop';
import { MoveTarget } from './components/MoveTarget';
import { Path } from './components/Path';
import { Player } from './components/Player';
import { Position } from './components/Position';
import { SackItems } from './components/SackItems';
import { Speed } from './components/Speed';
import { Sprite } from './components/Sprite';
import { Wallet } from './components/Wallet';
import { XpReward } from './components/XpReward';
import { aiSystem } from './systems/ai';
import { animationSystem } from './systems/animation';
import { createCleanupSystem } from './systems/cleanup';
import { createCombatSystem } from './systems/combat';
import { createEquipmentSystem } from './systems/equipment';
import { createInputSystem } from './systems/input';
import { createLootSystem } from './systems/loot';
import { movementSystem } from './systems/movement';
import { createPortalSystem } from './systems/portal';

export function createGameWorld(): IWorld {
  return createWorld();
}

/**
 * Fixed-step systems, in order: input → equipment → ai → movement → combat → portal → loot → ...
 * (AGENTS.md §4). `safe` maps refuse the town portal cast.
 */
export function createStep(
  map: GameMap,
  rng: Rng,
  loot: LootTable,
  items: ItemData,
  firstUid: number,
  inventory: InventoryDef,
  leveling: LevelingDef,
  portals: PortalDef,
  safe: boolean,
): (world: IWorld) => void {
  const inputSystem = createInputSystem(map);
  const equipmentSystem = createEquipmentSystem(inventory, items, leveling);
  const combatSystem = createCombatSystem(map, rng, leveling);
  const portalSystem = createPortalSystem(portals, safe);
  const lootSystem = createLootSystem(map, rng, loot, items, firstUid);
  const cleanupSystem = createCleanupSystem();
  return (world) => {
    inputSystem(world);
    equipmentSystem(world);
    aiSystem(world);
    movementSystem(world);
    combatSystem(world);
    portalSystem(world);
    lootSystem(world);
    animationSystem(world);
    cleanupSystem(world);
  };
}

export function spawnGate(
  world: IWorld,
  kind: number,
  x: number,
  y: number,
  approach: Point,
  to = 0,
): number {
  const eid = addEntity(world);
  addComponent(world, Position, eid);
  addComponent(world, Gate, eid);
  Position.x[eid] = Position.prevX[eid] = x;
  Position.y[eid] = Position.prevY[eid] = y;
  Gate.kind[eid] = kind;
  Gate.approachX[eid] = approach.x;
  Gate.approachY[eid] = approach.y;
  Gate.to[eid] = to;
  Gate.awake[eid] = 0;
  return eid;
}

/**
 * Moves the hero state of entity `from` (another world) onto hero `to` of `world`, standing at `at`
 * with no path or targets. The backpack and equipment are the same objects; the equipment system of
 * `world` recomputes the derived stats. Every new piece of hero state must be copied here.
 */
export function syncHero(world: IWorld, from: number, to: number, at: Point): void {
  Wallet.gold[to] = Wallet.gold[from];
  Experience.level[to] = Experience.level[from];
  Experience.xp[to] = Experience.xp[from];
  Health.current[to] = Health.current[from];
  Health.max[to] = Health.max[from];
  Backpack.set(to, Backpack.get(from) ?? []);
  Equipped.set(to, Equipped.get(from) ?? {});
  Sprite.dir[to] = Sprite.dir[from];
  Position.x[to] = Position.prevX[to] = at.x;
  Position.y[to] = Position.prevY[to] = at.y;
  for (const c of [MoveTarget, AttackTarget, GateTarget, Casting, Dead]) {
    removeComponent(world, c, to);
  }
  Path.delete(to);
}

export function spawnHero(
  world: IWorld,
  x: number,
  y: number,
  gold: number,
  items: Item[] = [],
  equipped: Worn = {},
  progress: HeroProgress = { level: 1, xp: 0 },
): number {
  const eid = addEntity(world);
  addComponent(world, Player, eid);
  addComponent(world, Wallet, eid);
  Wallet.gold[eid] = gold;
  addComponent(world, Experience, eid);
  Experience.level[eid] = progress.level;
  Experience.xp[eid] = progress.xp;
  Backpack.set(eid, [...items]);
  Equipped.set(eid, equipped);
  addComponent(world, CombatStats, eid);
  addComponent(world, Position, eid);
  addComponent(world, Speed, eid);
  addComponent(world, Sprite, eid);
  addComponent(world, Attack, eid);
  addComponent(world, Health, eid);
  Position.x[eid] = Position.prevX[eid] = x;
  Position.y[eid] = Position.prevY[eid] = y;
  Speed.value[eid] = HERO_SPEED;
  Sprite.unit[eid] = UnitId.Hero;
  Sprite.dir[eid] = 4; // S, facing the camera
  // Final stats come from the equipment system on the first step.
  Attack.min[eid] = Attack.max[eid] = HERO_ATTACK.damage;
  Attack.level[eid] = progress.level;
  Attack.range[eid] = HERO_ATTACK.range;
  Attack.cooldown[eid] = HERO_ATTACK.cooldown;
  Health.current[eid] = Health.max[eid] = HERO_HP;
  return eid;
}

export function spawnMonster(
  world: IWorld,
  unit: number,
  x: number,
  y: number,
  dir: number,
  def: MonsterDef,
  gold?: GoldDef,
  items?: ItemDropDef,
  /** Zone depth: artifacts drop at ilvl = monster level + depth − 1. */
  depth = 1,
): number {
  const eid = addEntity(world);
  addComponent(world, Position, eid);
  addComponent(world, Sprite, eid);
  addComponent(world, Health, eid);
  addComponent(world, Speed, eid);
  addComponent(world, Attack, eid);
  addComponent(world, AI, eid);
  Position.x[eid] = Position.prevX[eid] = x;
  Position.y[eid] = Position.prevY[eid] = y;
  Sprite.unit[eid] = unit;
  Sprite.dir[eid] = dir;
  Health.current[eid] = Health.max[eid] = def.hp;
  Speed.value[eid] = def.speed;
  Attack.min[eid] = Attack.max[eid] = def.damage;
  Attack.level[eid] = def.level;
  Attack.range[eid] = def.range;
  Attack.cooldown[eid] = def.cooldown;
  AI.aggro[eid] = def.aggro;
  AI.leash[eid] = def.aggro * MONSTER_LEASH_FACTOR;
  addComponent(world, XpReward, eid);
  XpReward.xp[eid] = def.xp;
  if (gold) {
    addComponent(world, GoldDrop, eid);
    GoldDrop.chance[eid] = gold.chance;
    GoldDrop.base[eid] = gold.base;
    GoldDrop.spread[eid] = gold.spread;
  }
  if (items) {
    addComponent(world, ItemDrop, eid);
    ItemDrop.rolls[eid] = items.rolls;
    ItemDrop.chance[eid] = items.chance;
    ItemDrop.ilvl[eid] = def.level + depth - 1;
  }
  return eid;
}

export function spawnGoldPile(
  world: IWorld,
  x: number,
  y: number,
  amount: number,
  delay: number,
  items: Item[] = [],
): number {
  const eid = addEntity(world);
  addComponent(world, Position, eid);
  addComponent(world, GoldPile, eid);
  Position.x[eid] = Position.prevX[eid] = x;
  Position.y[eid] = Position.prevY[eid] = y;
  GoldPile.amount[eid] = amount;
  GoldPile.delay[eid] = delay;
  if (items.length > 0) SackItems.set(eid, items);
  return eid;
}
