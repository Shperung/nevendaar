import { addComponent, defineQuery, Not, type IWorld } from 'bitecs';
import { Container, type Renderer } from 'pixi.js';
import { UNITS } from '../assets/manifest';
import { MONSTER_PACKS, MONSTER_SPAWN_CLEARANCE } from '../config';
import { Boss } from '../ecs/components/Boss';
import { Dead } from '../ecs/components/Dead';
import { Gate, GateKind } from '../ecs/components/Gate';
import { Position } from '../ecs/components/Position';
import { createGameWorld, createStep, spawnGate, spawnHero, spawnMonster } from '../ecs/world';
import {
  createRenderSystem,
  drawDecal,
  drawMap,
  type GateLabel,
  type ViewRect,
} from '../ecs/systems/render';
import type { Equipped as Worn } from '../gameplay/Equipment';
import type { InventoryDef } from '../gameplay/Inventory';
import type { Item, ItemData } from '../gameplay/Items';
import type { HeroProgress, LevelingDef } from '../gameplay/Leveling';
import type { LootTable } from '../gameplay/Loot';
import type { MonsterDef } from '../gameplay/Monster';
import { seedFor, type Rng } from '../gameplay/Random';
import type { MapPoints, PortalDef } from '../gameplay/Travel';
import type { Biome } from '../map/Biome';
import {
  besideTile,
  blockTile,
  floorPacks,
  parseAsciiMap,
  type GameMap,
  type Tile,
} from '../map/GameMap';
import { MAP_IDS, type MapDef, type MapId } from '../map/Maps';
import type { TerrainData } from '../map/Terrain';
import { generateLocation } from '../map/TerrainGen';
import { Minimap } from '../ui/Minimap';

const gateQuery = defineQuery([Position, Gate, Not(Dead)]);
const bossQuery = defineQuery([Position, Boss, Not(Dead)]);

export interface LocationOptions {
  id: MapId;
  def: MapDef;
  biome: Biome;
  terrain: TerrainData;
  /** The zone map comes from seedFor(runSeed, id), independent of the visiting order. */
  runSeed: number;
  /** The waystone starts awake. */
  awake: boolean;
  gateLabel: GateLabel;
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

/** The ASCII town or a generated zone, with its waystone and passages (target, tile). */
function layout(o: LocationOptions): {
  map: GameMap;
  stone: Tile;
  passages: [MapId, Tile][];
  lairs: Tile[];
  per1000: number;
} {
  const { def } = o;
  if (def.rows) {
    return {
      map: parseAsciiMap(def.rows, def.legend),
      stone: def.waystone as Tile,
      passages: [],
      lairs: [],
      per1000: 0,
    };
  }
  const gen = def.gen as string;
  const g = generateLocation(
    o.terrain,
    gen,
    def.biome,
    Object.keys(o.biome.obstacles),
    seedFor(o.runSeed, o.id),
  );
  const passages: [MapId, Tile][] = [];
  if (def.exit) passages.push([def.exit.to, g.exit]);
  if (def.back) passages.push([def.back.to, g.back]);
  return {
    map: g.map,
    stone: g.entrance,
    passages,
    lairs: g.lairs,
    per1000: o.terrain.templates[gen].packs.per1000,
  };
}

/**
 * Builds the world, layer, map visuals and minimap of a map; puts its waystone and passages on
 * blocked tiles and spawns the hero next to the waystone (or on the town spawn). Unsafe maps also
 * get the monster packs, lairs first.
 */
export function createLocation(o: LocationOptions): Location {
  const { def } = o;
  const { map, stone, passages, lairs, per1000 } = layout(o);
  const world = createGameWorld();
  const layer = new Container({ sortableChildren: true });
  const updateMap = drawMap(layer, map, o.biome);
  // After drawMap: a gate tile has no obstacle role, so it stays bare ground under the gate.
  for (const p of [stone, ...passages.map(([, p]) => p)]) blockTile(map, p);
  const near = (p: Tile) => {
    const b = besideTile(map, p);
    if (!b) throw new Error(`${o.id}: no walkable tile next to the gate at (${p.x}, ${p.y})`);
    return b;
  };
  const beside = near(stone);
  const points: MapPoints = {
    name: def.name,
    spawn: def.spawn ?? beside,
    portal: def.portal ?? null,
    beside,
    passages: {},
  };
  const waystone = spawnGate(world, GateKind.Waystone, stone.x, stone.y, beside);
  Gate.awake[waystone] = o.awake ? 1 : 0;
  for (const [to, p] of passages) {
    const b = near(p);
    points.passages[to] = b;
    spawnGate(world, GateKind.Passage, p.x, p.y, b, MAP_IDS.indexOf(to));
  }
  if (points.portal) drawDecal(layer, points.portal, 'portal_circle');

  const { gold, items, equipped, progress } = o.hero;
  const hero = spawnHero(world, points.spawn.x, points.spawn.y, gold, items, equipped, progress);
  if (!def.safe) spawnPacks(world, map, stone, lairs, per1000, o);
  if (!def.safe && def.boss) {
    const at = farthest(lairs.length > 0 ? lairs : floorTiles(map), stone);
    addComponent(world, Boss, spawnUnit(world, def.boss, at.x, at.y, o));
  }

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
    render: createRenderSystem(layer, o.gateLabel, o.portals.castTime),
    updateMap,
    minimap,
    points,
  };
  refreshMarks(loc);
  return loc;
}

/** Walkable tiles × per1000 / 1000 packs of the zone's monsters, lairs first. */
function spawnPacks(
  world: IWorld,
  map: GameMap,
  avoid: Tile,
  lairs: Tile[],
  per1000: number,
  o: LocationOptions,
): void {
  const floor = map.grid.reduce((n, row) => n + row.filter((v) => v === 0).length, 0);
  const packs = floorPacks(
    map,
    {
      ...MONSTER_PACKS,
      count: Math.round((floor * per1000) / 1000),
      avoid,
      minDist: MONSTER_SPAWN_CLEARANCE,
      lairs,
    },
    o.rng,
  );
  const names = o.def.monsters;
  // Each monster rolls its own type, so packs come out mixed (or uniform by chance).
  for (const { x, y } of packs.flat()) {
    spawnUnit(world, names[Math.floor(o.rng() * names.length)], x, y, o);
  }
}

function spawnUnit(world: IWorld, name: string, x: number, y: number, o: LocationOptions): number {
  return spawnMonster(
    world,
    (UNITS as readonly string[]).indexOf(name),
    x,
    y,
    Math.floor(o.rng() * 8),
    o.monsterDefs[name],
    o.loot.monsters[name]?.gold,
    o.loot.monsters[name]?.items,
    o.def.depth ?? 1,
  );
}

/** Centers of all walkable tiles. */
function floorTiles(map: GameMap): Tile[] {
  return map.grid.flatMap((row, y) =>
    row.flatMap((v, x) => (v === 0 ? [{ x: x + 0.5, y: y + 0.5 }] : [])),
  );
}

function farthest(tiles: Tile[], from: Tile): Tile {
  const d = (t: Tile) => Math.hypot(t.x - from.x, t.y - from.y);
  return tiles.reduce((best, t) => (d(t) > d(best) ? t : best));
}

/** Minimap dots of the location's live portals, waystone and passages. */
export function refreshMarks(loc: Location): void {
  loc.minimap.setMarks(
    gateQuery(loc.world).map((eid) => ({ x: Position.x[eid], y: Position.y[eid] })),
  );
}

/** Tile position of the living zone boss, or null. */
export function bossPosition(loc: Location): Tile | null {
  const [eid] = bossQuery(loc.world);
  return eid === undefined ? null : { x: Position.x[eid], y: Position.y[eid] };
}

/** Marks every portal of the world dead; its cleanup removes them on the world's next step. */
export function closePortals(world: IWorld): void {
  for (const eid of gateQuery(world)) {
    if (Gate.kind[eid] === GateKind.Portal) addComponent(world, Dead, eid);
  }
}
