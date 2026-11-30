import { UNITS } from '../assets/manifest';
import type { Biome } from './Biome';
import { isWalkable, parseAsciiMap, type Tile } from './GameMap';
import { structureRoles, type TerrainData } from './Terrain';

/** Town first, then the zones in chain order; `Gate.to` stores an index into this list. */
export const MAP_IDS = ['town', 'heath', 'wilds', 'barrows', 'cinders'] as const;
export type MapId = (typeof MAP_IDS)[number];

/**
 * One location from public/assets/data/maps.json. A map with `rows` is an ASCII layout whose legend
 * names the biome obstacle set of each blocked character, with the waystone on its W tile; without
 * rows it is a combat zone generated from the terrain template `gen`.
 */
export interface MapDef {
  name: string;
  /** Key in biomes.json. */
  biome: string;
  /** No monsters, loot or town portal cast. */
  safe: boolean;
  /** Zone depth (ilvl, depth plaque); null in the town. */
  depth: number | null;
  /** Key in terrain.json → templates. */
  gen?: string;
  /** Unit names the zone's packs roll from. */
  monsters: string[];
  /** Unit name of the zone's single boss, placed in the lair farthest from the entrance. */
  boss?: string;
  /** Target of the passage at the far edge / the passage back beside the entrance. */
  exit?: { to: MapId };
  back?: { to: MapId };
  /** Waystone awake from the start. */
  unlocked: boolean;
  /** World map pin, fractions of the picture size. */
  pin: { x: number; y: number };
  waystone?: Tile;
  rows?: string[];
  legend?: Record<string, string>;
  spawn?: Tile;
  portal?: Tile;
}

export const MAPS_URL = 'assets/data/maps.json';

function fail(message: string): never {
  throw new Error(`maps.json: ${message}`);
}

function obj(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${path} must be an object`);
  }
  return value as Record<string, unknown>;
}

function num(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`invalid ${path}: ${JSON.stringify(value)}`);
  }
  return value;
}

function point(value: unknown, path: string): Tile {
  const p = obj(value, path);
  return { x: num(p.x, `${path}.x`), y: num(p.y, `${path}.y`) };
}

function mapId(value: unknown, path: string): MapId {
  if (!MAP_IDS.includes(value as MapId)) fail(`invalid ${path}: ${JSON.stringify(value)}`);
  return value as MapId;
}

function link(value: unknown, path: string): { to: MapId } | undefined {
  return value === undefined ? undefined : { to: mapId(obj(value, path).to, `${path}.to`) };
}

/**
 * Validates maps.json against the biomes and terrain templates: every map id present, ASCII layouts
 * consistent, zones with a known template, depth, monsters, passage targets and a pin inside [0, 1].
 * A structure needing a role the zone's biome lacks is only a warning (the generator skips it).
 */
export function parseMaps(
  json: unknown,
  biomes: Record<string, Biome>,
  terrain: TerrainData,
): Record<MapId, MapDef> {
  const root = obj(json, 'root');
  const maps = {} as Record<MapId, MapDef>;
  for (const id of MAP_IDS) {
    const e = obj(root[id], id);
    if (typeof e.name !== 'string') fail(`${id}.name must be a string`);
    if (typeof e.biome !== 'string' || !biomes[e.biome]) {
      fail(`unknown ${id}.biome: ${JSON.stringify(e.biome)}`);
    }
    const pin = point(e.pin, `${id}.pin`);
    if (pin.x < 0 || pin.x > 1 || pin.y < 0 || pin.y > 1) {
      fail(`${id}.pin (${pin.x}, ${pin.y}) is outside [0, 1]`);
    }
    const def: MapDef = {
      name: e.name,
      biome: e.biome,
      safe: e.safe === true,
      depth: null,
      monsters: [],
      exit: link(e.exit, `${id}.exit`),
      back: link(e.back, `${id}.back`),
      unlocked: e.unlocked === true,
      pin,
    };
    if (e.rows !== undefined) parseLayout(id, e, def, biomes[e.biome]);
    else parseZone(id, e, def, biomes[e.biome], terrain);
    maps[id] = def;
  }
  return maps;
}

function parseZone(
  id: string,
  e: Record<string, unknown>,
  def: MapDef,
  biome: Biome,
  terrain: TerrainData,
): void {
  if (typeof e.gen !== 'string' || !terrain.templates[e.gen]) {
    fail(`unknown ${id}.gen: ${JSON.stringify(e.gen)}`);
  }
  const depth = num(e.depth, `${id}.depth`);
  if (!Number.isInteger(depth) || depth < 1) fail(`invalid ${id}.depth: ${depth}`);
  const monsters = e.monsters;
  if (!Array.isArray(monsters) || monsters.length === 0) {
    fail(`${id}.monsters must be a non-empty array`);
  }
  const isMonster = (m: unknown) => m !== 'hero' && (UNITS as readonly unknown[]).includes(m);
  for (const m of monsters) {
    if (!isMonster(m)) fail(`unknown monster in ${id}.monsters: ${JSON.stringify(m)}`);
  }
  if (e.boss !== undefined && !isMonster(e.boss)) {
    fail(`unknown ${id}.boss: ${JSON.stringify(e.boss)}`);
  }
  def.gen = e.gen;
  def.depth = depth;
  def.monsters = monsters as string[];
  def.boss = e.boss as string | undefined;

  const t = terrain.templates[e.gen];
  for (const ref of [...t.structures, ...(terrain.accents[def.biome] ?? [])]) {
    const missing = structureRoles(terrain.structures[ref.id]).filter((r) => !biome.obstacles[r]);
    if (missing.length > 0) {
      console.warn(
        `maps.json: ${id}: biome ${def.biome} has no ${missing.join(', ')}; ${ref.id} is skipped`,
      );
    }
  }
}

function parseLayout(id: string, e: Record<string, unknown>, def: MapDef, biome: Biome): void {
  const rows = e.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.some((r) => typeof r !== 'string')) {
    fail(`${id}.rows must be a non-empty array of strings`);
  }
  const width = (rows[0] as string).length;
  rows.forEach((r: string, i) => {
    if (r.length !== width) fail(`${id}.rows[${i}] is ${r.length} wide, expected ${width}`);
  });
  const legend = obj(e.legend, `${id}.legend`);
  for (const [c, set] of Object.entries(legend)) {
    if (typeof set !== 'string' || !biome.obstacles[set]) {
      fail(`${id}.legend["${c}"]: unknown obstacle set ${JSON.stringify(set)}`);
    }
  }
  def.rows = rows as string[];
  def.legend = legend as Record<string, string>;
  def.spawn = point(e.spawn, `${id}.spawn`);
  def.portal = point(e.portal, `${id}.portal`);
  const stone = point(e.waystone, `${id}.waystone`);
  def.waystone = stone;

  const map = parseAsciiMap(def.rows, def.legend);
  for (const key of ['spawn', 'portal'] as const) {
    const p = def[key] as Tile;
    if (!isWalkable(map, p.x, p.y)) fail(`${id}.${key} (${p.x}, ${p.y}) is not walkable`);
  }
  if (def.rows[Math.floor(stone.y)]?.[Math.floor(stone.x)] !== 'W') {
    fail(`${id}.waystone (${stone.x}, ${stone.y}) is not on a W tile`);
  }
}
