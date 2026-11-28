import type { Biome } from './Biome';
import { isWalkable, parseAsciiMap, type Tile } from './GameMap';

export const MAP_IDS = ['town', 'wilds'] as const;
export type MapId = (typeof MAP_IDS)[number];

/**
 * One location from public/assets/data/maps.json. A map with `rows` is an ASCII layout whose legend
 * names the biome obstacle set of each blocked character; without rows it is the test map, and its
 * waystone stands on TEST_MAP_SPAWN.
 */
export interface MapDef {
  name: string;
  /** Key in biomes.json. */
  biome: string;
  /** No monsters, loot or town portal cast. */
  safe: boolean;
  waystone: { x?: number; y?: number; to: MapId };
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

/** Validates maps.json against the biomes: every map id present, ASCII layouts consistent. */
export function parseMaps(json: unknown, biomes: Record<string, Biome>): Record<MapId, MapDef> {
  const root = obj(json, 'root');
  const maps = {} as Record<MapId, MapDef>;
  for (const id of MAP_IDS) {
    const e = obj(root[id], id);
    if (typeof e.name !== 'string') fail(`${id}.name must be a string`);
    if (typeof e.biome !== 'string' || !biomes[e.biome]) {
      fail(`unknown ${id}.biome: ${JSON.stringify(e.biome)}`);
    }
    const w = obj(e.waystone, `${id}.waystone`);
    const def: MapDef = {
      name: e.name,
      biome: e.biome,
      safe: e.safe === true,
      waystone: { to: mapId(w.to, `${id}.waystone.to`) },
    };
    if (e.rows !== undefined) parseLayout(id, e, w, def, biomes[e.biome]);
    maps[id] = def;
  }
  return maps;
}

function parseLayout(
  id: string,
  e: Record<string, unknown>,
  w: Record<string, unknown>,
  def: MapDef,
  biome: Biome,
): void {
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
  const stone = point(w, `${id}.waystone`);
  def.waystone = { ...stone, to: def.waystone.to };

  const map = parseAsciiMap(def.rows, def.legend);
  for (const key of ['spawn', 'portal'] as const) {
    const p = def[key] as Tile;
    if (!isWalkable(map, p.x, p.y)) fail(`${id}.${key} (${p.x}, ${p.y}) is not walkable`);
  }
  if (def.rows[Math.floor(stone.y)]?.[Math.floor(stone.x)] !== 'W') {
    fail(`${id}.waystone (${stone.x}, ${stone.y}) is not on a W tile`);
  }
}
