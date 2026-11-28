import { addComponent, defineQuery, Not, type IWorld } from 'bitecs';
import { Container, type Renderer } from 'pixi.js';
import { UnitId, UNITS } from '../assets/manifest';
import { MONSTER_PACKS, MONSTER_SPAWN_CLEARANCE } from '../config';
import { Dead } from '../ecs/components/Dead';
import { Gate, GateKind } from '../ecs/components/Gate';
import { Position } from '../ecs/components/Position';
import { createGameWorld, createStep, spawnGate, spawnHero, spawnMonster } from '../ecs/world';
import { createRenderSystem, drawDecal, drawMap, type ViewRect } from '../ecs/systems/render';
import type { Equipped as Worn } from '../gameplay/Equipment';
import type { InventoryDef } from '../gameplay/Inventory';
import type { Item, ItemData } from '../gameplay/Items';
import type { HeroProgress, LevelingDef } from '../gameplay/Leveling';
import type { LootTable } from '../gameplay/Loot';
import type { MonsterDef } from '../gameplay/Monster';
import type { Rng } from '../gameplay/Random';
import { tileCenter, type MapPoints, type PortalDef } from '../gameplay/Travel';
import type { Biome } from '../map/Biome';
import { besideTile, blockTile, floorPacks, parseAsciiMap, type GameMap } from '../map/GameMap';
import type { MapDef, MapId } from '../map/Maps';
import { TEST_MAP, TEST_MAP_SPAWN } from '../map/testMap';
import { Minimap } from '../ui/Minimap';

const gateQuery = defineQuery([Position, Gate, Not(Dead)]);

export interface LocationOptions {
  id: MapId;
  def: MapDef;
  biome: Biome;
  /** Name of the map this location's gates lead to (hover labels). */
  dest: string;
  renderer: Renderer;
  rng: Rng;
  loot: LootTable;
  itemData: ItemData;
  firstUid: number;
  inventory: InventoryDef;
  leveling: LevelingDef;
  portals: PortalDef;
  monsterDefs: Record<string, MonsterDef>;
  hero: { gold: number; items: Item[]; equipped: Worn; progress: HeroProgress };
}

/** One map of the run: its own bitECS world with its own hero, Pixi layer and minimap. */
export interface Location {
  id: MapId;
  def: MapDef;
  map: GameMap;
  world: IWorld;
  step: (world: IWorld) => void;
  hero: number;
  layer: Container;
  render: (world: IWorld, alpha: number, cam: ViewRect) => void;
  updateMap: (view: ViewRect) => void;
  minimap: Minimap;
  points: MapPoints;
}

/**
 * Builds the world, layer, map visuals and minimap of a map; puts its waystone on a blocked tile and
 * spawns the hero next to it (or on the town spawn). Unsafe maps also get the monster packs.
 * A map without ASCII rows is the test map, with the waystone on TEST_MAP_SPAWN.
 */
export function createLocation(o: LocationOptions): Location {
  const { def } = o;
  const map = def.rows ? parseAsciiMap(def.rows, def.legend) : TEST_MAP;
  const stone =
    def.waystone.x !== undefined && def.waystone.y !== undefined
      ? { x: def.waystone.x, y: def.waystone.y }
      : tileCenter(TEST_MAP_SPAWN);
  const beside = besideTile(map, stone);
  if (!beside) throw new Error(`${o.id}: no walkable tile next to the waystone`);
  const points: MapPoints = {
    name: def.name,
    spawn: def.spawn ?? beside,
    portal: def.portal ?? null,
    beside,
    waystoneTo: def.waystone.to,
  };

  const world = createGameWorld();
  const layer = new Container({ sortableChildren: true });
  const updateMap = drawMap(layer, map, o.biome);
  // After drawMap: on a map without fixed sets the blocked tile would grow a biome obstacle.
  blockTile(map, stone);
  spawnGate(world, GateKind.Waystone, stone.x, stone.y, beside);
  if (points.portal) drawDecal(layer, points.portal, 'portal_circle');

  const { gold, items, equipped, progress } = o.hero;
  const hero = spawnHero(world, points.spawn.x, points.spawn.y, gold, items, equipped, progress);
  if (!def.safe) spawnPacks(world, map, stone, o);

  const step = createStep(
    map,
    o.rng,
    o.loot,
    o.itemData,
    o.firstUid,
    o.inventory,
    o.leveling,
    o.portals,
    def.safe,
  );
  const minimap = new Minimap(o.renderer, map);
  const loc: Location = {
    id: o.id,
    def,
    map,
    world,
    step,
    hero,
    layer,
    render: createRenderSystem(layer, o.dest, o.portals.castTime),
    updateMap,
    minimap,
    points,
  };
  refreshMarks(loc);
  return loc;
}

function spawnPacks(
  world: IWorld,
  map: GameMap,
  avoid: { x: number; y: number },
  o: LocationOptions,
): void {
  const packs = floorPacks(
    map,
    { ...MONSTER_PACKS, avoid, minDist: MONSTER_SPAWN_CLEARANCE },
    o.rng,
  );
  const monsters = [UnitId.Skeleton, UnitId.NecroWarrior, UnitId.Zombie];
  // Each monster rolls its own type, so packs come out mixed (or uniform by chance).
  for (const { x, y } of packs.flat()) {
    const unit = monsters[Math.floor(o.rng() * monsters.length)];
    const name = UNITS[unit];
    spawnMonster(
      world,
      unit,
      x,
      y,
      Math.floor(o.rng() * 8),
      o.monsterDefs[name],
      o.loot.monsters[name]?.gold,
      o.loot.monsters[name]?.items,
    );
  }
}

/** Minimap dots of the location's live portals and waystone. */
export function refreshMarks(loc: Location): void {
  loc.minimap.setMarks(
    gateQuery(loc.world).map((eid) => ({ x: Position.x[eid], y: Position.y[eid] })),
  );
}

/** Marks every portal of the world dead; its cleanup removes them on the world's next step. */
export function closePortals(world: IWorld): void {
  for (const eid of gateQuery(world)) {
    if (Gate.kind[eid] === GateKind.Portal) addComponent(world, Dead, eid);
  }
}
