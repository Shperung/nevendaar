import { describe, expect, it } from 'vitest';
import BIOMES from '../../public/assets/data/biomes.json';
import MAPS from '../../public/assets/data/maps.json';
import TERRAIN from '../../public/assets/data/terrain.json';
import type { Biome } from '../../src/map/Biome';
import { besideTile, isWalkable, parseAsciiMap, type Tile } from '../../src/map/GameMap';
import { MAP_IDS, parseMaps, type MapId } from '../../src/map/Maps';
import { findPath } from '../../src/map/Pathfinder';
import { parseTerrain } from '../../src/map/Terrain';

const biomes = BIOMES as Record<string, Biome>;
const terrain = parseTerrain(TERRAIN);
const maps = parseMaps(MAPS, biomes, terrain);
const town = maps.town;
const rows = town.rows as string[];
const map = parseAsciiMap(rows, town.legend);
const spawn = town.spawn as Tile;
const portal = town.portal as Tile;
const stone = town.waystone as Tile;
const at = (p: Tile) => rows[Math.floor(p.y)][Math.floor(p.x)];

describe('maps.json', () => {
  it('has a 32 × 22 town with rows of equal width', () => {
    expect(map.width).toBe(32);
    expect(map.height).toBe(22);
    expect(rows.every((r) => r.length === 32)).toBe(true);
    expect(town.depth).toBeNull();
    expect(maps.wilds.rows).toBeUndefined();
  });

  it('has 5 locations chained by exit with depths 1–4 and a paired back passage', () => {
    expect(MAP_IDS.length).toBe(5);
    expect(maps.heath.unlocked).toBe(true);
    expect(maps.heath.back).toBeUndefined();
    const chain: MapId[] = ['heath'];
    for (let id = maps.heath.exit?.to; id; id = maps[id].exit?.to) chain.push(id);
    expect(chain).toEqual(['heath', 'wilds', 'barrows', 'cinders']);
    expect(chain.map((id) => maps[id].depth)).toEqual([1, 2, 3, 4]);
    for (const id of chain) {
      const next = maps[id].exit?.to;
      if (next) expect(maps[next].back?.to).toBe(id);
      expect(maps[id].gen).toBeDefined();
      expect(maps[id].monsters.length).toBeGreaterThan(0);
      expect(maps[id].boss).toBe('dracolich');
    }
  });

  it('puts spawn on S, portal on P and the waystone on W, spawn and portal walkable', () => {
    expect(at(spawn)).toBe('S');
    expect(at(portal)).toBe('P');
    expect(at(stone)).toBe('W');
    expect(isWalkable(map, spawn.x, spawn.y)).toBe(true);
    expect(isWalkable(map, portal.x, portal.y)).toBe(true);
  });

  it('closes the town: a flood fill from spawn never reaches the map edge', () => {
    const seen = new Set([`${Math.floor(spawn.x)},${Math.floor(spawn.y)}`]);
    const queue = [{ x: Math.floor(spawn.x), y: Math.floor(spawn.y) }];
    for (let q = 0; q < queue.length; q++) {
      const { x, y } = queue[q];
      expect(x > 0 && y > 0 && x < map.width - 1 && y < map.height - 1).toBe(true);
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ]) {
        if (seen.has(`${nx},${ny}`) || !isWalkable(map, nx, ny)) continue;
        seen.add(`${nx},${ny}`);
        queue.push({ x: nx, y: ny });
      }
    }
  });

  it('reaches the portal and the waystone from spawn', () => {
    expect(findPath(map, spawn, portal)).not.toBeNull();
    const beside = besideTile(map, stone);
    expect(beside).not.toBeNull();
    expect(findPath(map, spawn, beside as Tile)).not.toBeNull();
  });

  it('names only obstacle sets of the vale biome in the legend', () => {
    expect(town.biome).toBe('vale');
    for (const set of Object.values(town.legend ?? {})) {
      expect(biomes.vale.obstacles[set]).toBeDefined();
    }
  });
});

describe('parseMaps errors', () => {
  const broken = (patch: Record<string, unknown>, id: MapId = 'town') => ({
    ...MAPS,
    [id]: { ...MAPS[id], ...patch },
  });
  const parse = (json: unknown) => () => parseMaps(json, biomes, terrain);

  it('rejects rows of different width', () => {
    const r = [...MAPS.town.rows];
    r[3] = r[3].slice(1);
    expect(parse(broken({ rows: r }))).toThrow(/^maps\.json: .*wide/);
  });

  it('rejects spawn on an obstacle', () => {
    expect(parse(broken({ spawn: { x: 0.5, y: 0.5 } }))).toThrow(/^maps\.json: town\.spawn/);
  });

  it('rejects an unknown obstacle set', () => {
    expect(parse(broken({ legend: { '#': 'lava' } }))).toThrow(/^maps\.json: .*lava/);
  });

  it('rejects an unknown template, passage target or monster', () => {
    expect(parse(broken({ gen: 'maze' }, 'wilds'))).toThrow(/^maps\.json: unknown wilds\.gen/);
    expect(parse(broken({ exit: { to: 'moon' } }, 'wilds'))).toThrow(
      /^maps\.json: .*wilds\.exit\.to/,
    );
    expect(parse(broken({ monsters: ['dragon'] }, 'wilds'))).toThrow(/^maps\.json: .*dragon/);
    expect(parse(broken({ boss: 'hero' }, 'wilds'))).toThrow(/^maps\.json: unknown wilds\.boss/);
  });

  it('rejects a pin outside the picture', () => {
    expect(parse(broken({ pin: { x: 1.2, y: 0.5 } }, 'barrows'))).toThrow(
      /^maps\.json: barrows\.pin/,
    );
  });
});
