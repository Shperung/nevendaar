import { describe, expect, it } from 'vitest';
import BIOMES from '../../public/assets/data/biomes.json';
import MAPS from '../../public/assets/data/maps.json';
import type { Biome } from '../../src/map/Biome';
import { besideTile, isWalkable, parseAsciiMap, type Tile } from '../../src/map/GameMap';
import { parseMaps } from '../../src/map/Maps';
import { findPath } from '../../src/map/Pathfinder';

const biomes = BIOMES as Record<string, Biome>;
const maps = parseMaps(MAPS, biomes);
const town = maps.town;
const rows = town.rows as string[];
const map = parseAsciiMap(rows, town.legend);
const spawn = town.spawn as Tile;
const portal = town.portal as Tile;
const stone = { x: town.waystone.x as number, y: town.waystone.y as number };
const at = (p: Tile) => rows[Math.floor(p.y)][Math.floor(p.x)];

describe('maps.json', () => {
  it('has a 32 × 22 town with rows of equal width', () => {
    expect(map.width).toBe(32);
    expect(map.height).toBe(22);
    expect(rows.every((r) => r.length === 32)).toBe(true);
    expect(maps.wilds.rows).toBeUndefined();
    expect(maps.wilds.waystone.to).toBe('town');
    expect(town.waystone.to).toBe('wilds');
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
  const broken = (patch: Record<string, unknown>) => ({
    ...MAPS,
    town: { ...MAPS.town, ...patch },
  });

  it('rejects rows of different width', () => {
    const r = [...MAPS.town.rows];
    r[3] = r[3].slice(1);
    expect(() => parseMaps(broken({ rows: r }), biomes)).toThrow(/^maps\.json: .*wide/);
  });

  it('rejects spawn on an obstacle', () => {
    expect(() => parseMaps(broken({ spawn: { x: 0.5, y: 0.5 } }), biomes)).toThrow(
      /^maps\.json: town\.spawn/,
    );
  });

  it('rejects an unknown obstacle set', () => {
    expect(() => parseMaps(broken({ legend: { '#': 'lava' } }), biomes)).toThrow(
      /^maps\.json: .*lava/,
    );
  });
});
