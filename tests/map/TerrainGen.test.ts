import { describe, expect, it } from 'vitest';
import BIOMES from '../../public/assets/data/biomes.json';
import MAPS from '../../public/assets/data/maps.json';
import TERRAIN from '../../public/assets/data/terrain.json';
import type { Biome } from '../../src/map/Biome';
import { besideTile, isWalkable, type Tile } from '../../src/map/GameMap';
import { MAP_IDS, parseMaps } from '../../src/map/Maps';
import { findPath } from '../../src/map/Pathfinder';
import { parseTerrain, structureRoles } from '../../src/map/Terrain';
import { generateLocation, type GeneratedLocation } from '../../src/map/TerrainGen';

const biomes = BIOMES as Record<string, Biome>;
const terrain = parseTerrain(TERRAIN);
const maps = parseMaps(MAPS, biomes, terrain);
const zones = MAP_IDS.filter((id) => maps[id].gen).map((id) => ({
  id,
  gen: maps[id].gen as string,
  biome: maps[id].biome,
  roles: Object.keys(biomes[maps[id].biome].obstacles),
}));
const SEEDS = Array.from({ length: 10 }, (_, i) => 1000 + i * 7919);

/** Tiles 4-reachable from `from`. */
function reachable(g: GeneratedLocation, from: Tile): Set<number> {
  const { map } = g;
  const start = Math.floor(from.y) * map.width + Math.floor(from.x);
  const seen = new Set([start]);
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const x = queue[q] % map.width;
    const y = Math.floor(queue[q] / map.width);
    for (const [nx, ny] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ]) {
      const n = ny * map.width + nx;
      if (seen.has(n) || !isWalkable(map, nx, ny)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen;
}

describe.each(zones)('generateLocation: $id ($gen × $biome)', ({ gen, biome, roles }) => {
  const t = terrain.templates[gen];
  const runs = SEEDS.map((seed) => ({
    seed,
    g: generateLocation(terrain, gen, biome, roles, seed),
  }));

  it('is deterministic per seed and differs between seeds', () => {
    const again = generateLocation(terrain, gen, biome, roles, SEEDS[0]);
    expect(again).toEqual(runs[0].g);
    expect(runs[1].g.map.grid).not.toEqual(runs[0].g.map.grid);
  });

  it('has the template size and a blocked perimeter', () => {
    for (const { g } of runs) {
      expect([g.map.width, g.map.height]).toEqual([t.size.w, t.size.h]);
      for (let x = 0; x < t.size.w; x++) {
        expect(isWalkable(g.map, x, 0) || isWalkable(g.map, x, t.size.h - 1)).toBe(false);
      }
      for (let y = 0; y < t.size.h; y++) {
        expect(isWalkable(g.map, 0, y) || isWalkable(g.map, t.size.w - 1, y)).toBe(false);
      }
    }
  });

  it('connects the gates, reaches all floor and keeps the walkable share', () => {
    for (const { g } of runs) {
      const from = besideTile(g.map, g.entrance) as Tile;
      expect(findPath(g.map, from, besideTile(g.map, g.exit) as Tile)).not.toBeNull();
      expect(findPath(g.map, from, besideTile(g.map, g.back) as Tile)).not.toBeNull();
      const floor = g.map.grid.flat().filter((v) => v === 0).length;
      expect(reachable(g, g.entrance).size).toBe(floor);
      const share = floor / (t.size.w * t.size.h);
      expect(share).toBeGreaterThanOrEqual(t.walkable[0]);
      expect(share).toBeLessThanOrEqual(t.walkable[1]);
    }
  });

  it('keeps the gate tiles and a radius of 4 around them as floor', () => {
    for (const { g } of runs) {
      for (const p of [g.entrance, g.exit, g.back]) {
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            if (Math.hypot(dx, dy) > 3.5) continue;
            expect(isWalkable(g.map, p.x + dx, p.y + dy)).toBe(true);
          }
        }
      }
    }
  });

  it('gives every blocked tile a role of the biome, accents only in their biome', () => {
    const accents = new Set(
      Object.entries(terrain.accents)
        .filter(([b]) => b !== biome)
        .flatMap(([, refs]) => refs.flatMap((r) => structureRoles(terrain.structures[r.id])))
        .filter((r) => !roles.includes(r)),
    );
    for (const { g } of runs) {
      g.map.grid.forEach((row, y) =>
        row.forEach((v, x) => {
          const role = g.map.sets?.[y][x];
          if (v === 1) expect(roles).toContain(role);
          else expect(role).toBeNull();
          if (role) expect(accents.has(role)).toBe(false);
        }),
      );
    }
  });

  it('puts patches and lairs on walkable tiles only', () => {
    for (const { g } of runs) {
      for (const p of g.map.patches ?? []) expect(isWalkable(g.map, p.x, p.y)).toBe(true);
      for (const l of g.lairs) expect(isWalkable(g.map, l.x, l.y)).toBe(true);
    }
  });
});

describe('generateLocation without water', () => {
  it('makes no river or pond and stays valid', () => {
    const roles = ['rocks', 'stones', 'forest', 'ruins'];
    for (const seed of SEEDS.slice(0, 3)) {
      const g = generateLocation(terrain, 'valley', 'vale', roles, seed);
      expect(g.map.sets?.flat().includes('water')).toBe(false);
      const from = besideTile(g.map, g.entrance) as Tile;
      expect(findPath(g.map, from, besideTile(g.map, g.exit) as Tile)).not.toBeNull();
    }
  });

  it('has blight accents in blight', () => {
    const roles = Object.keys(biomes.blight.obstacles);
    const sets = SEEDS.map((s) =>
      generateLocation(terrain, 'field', 'blight', roles, s).map.sets?.flat(),
    );
    expect(sets.some((s) => s?.includes('accent'))).toBe(true);
    expect(sets.some((s) => s?.includes('graves'))).toBe(true);
  });
});
