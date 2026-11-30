import { describe, expect, it } from 'vitest';
import TERRAIN from '../../public/assets/data/terrain.json';
import { parseTerrain, stampCells, structureRoles, type Structure } from '../../src/map/Terrain';

const terrain = parseTerrain(TERRAIN);
const clone = () => JSON.parse(JSON.stringify(TERRAIN)) as typeof TERRAIN & Record<string, unknown>;

describe('terrain.json', () => {
  it('parses the real file with both templates and lair tags', () => {
    expect(Object.keys(terrain.templates).sort()).toEqual(['field', 'valley']);
    expect(terrain.structures.clearing.tags).toContain('lair');
    expect(terrain.structures.obelisk_ring.tags).toContain('lair');
    expect(terrain.structures.ruins.legend.r).toEqual({ role: 'ruins', chance: 0.5 });
    expect(terrain.structures.ruins.legend['#']).toEqual({ role: 'ruins', chance: 1 });
  });

  it('has stamps with rows of equal width', () => {
    for (const s of Object.values(terrain.structures)) {
      expect(new Set(s.rows.map((r) => r.length)).size).toBe(1);
    }
  });

  it('lists the obstacle roles of a structure without floor', () => {
    expect(structureRoles(terrain.structures.pond).sort()).toEqual(['stones', 'water']);
    expect(structureRoles(terrain.structures.obelisk_ring)).toEqual(['accent']);
  });
});

describe('parseTerrain errors', () => {
  it('rejects an unknown structure in a template or an accent', () => {
    const a = clone();
    a.templates.field.structures.push({ id: 'castle', count: [1, 1] });
    expect(() => parseTerrain(a)).toThrow(/^terrain\.json: .*castle/);
    const b = clone();
    b.accents.vale = [{ id: 'castle', count: [1, 1] }];
    expect(() => parseTerrain(b)).toThrow(/^terrain\.json: .*castle/);
  });

  it('rejects count min > max', () => {
    const a = clone();
    a.templates.field.structures[0].count = [3, 1];
    expect(() => parseTerrain(a)).toThrow(/^terrain\.json: .*min 3 > max 1/);
  });

  it('rejects a char that is not in the legend', () => {
    const a = clone();
    a.structures.ruins.rows[0] = '##X# ##';
    expect(() => parseTerrain(a)).toThrow(/^terrain\.json: .*"X" is not in the legend/);
  });

  it('rejects walkable outside [0, 1]', () => {
    const a = clone();
    a.templates.field.walkable = [0.5, 1.2];
    expect(() => parseTerrain(a)).toThrow(/^terrain\.json: .*walkable/);
  });

  it('rejects rows of different width', () => {
    const a = clone();
    a.structures.ruins.rows[1] = '#....r';
    expect(() => parseTerrain(a)).toThrow(/^terrain\.json: .*wide/);
  });
});

describe('stampCells', () => {
  const s: Structure = {
    tags: [],
    legend: { R: { role: 'rocks', chance: 1 }, '.': { role: 'floor', chance: 1 } },
    rows: ['R. ', ' .R'],
  };
  const key = (cells: ReturnType<typeof stampCells>) =>
    cells.map((c) => `${c.dx},${c.dy},${c.kind}`).sort();

  it('skips spaces and offsets cells from the middle char', () => {
    expect(key(stampCells(s, 0, false))).toEqual([
      '-1,-1,rocks',
      '0,-1,floor',
      '0,0,floor',
      '1,0,rocks',
    ]);
  });

  it('four turns give the original stamp', () => {
    expect(key(stampCells(s, 4, false))).toEqual(key(stampCells(s, 0, false)));
    expect(key(stampCells(s, 4, true))).toEqual(key(stampCells(s, 0, true)));
  });

  it('a 90° turn maps (dx, dy) to (−dy, dx)', () => {
    const base = stampCells(s, 0, false);
    const turned = stampCells(s, 1, false);
    expect(key(turned)).toEqual(key(base.map((c) => ({ ...c, dx: -c.dy + 0, dy: c.dx }))));
  });

  it('a mirror flips the sign of dx', () => {
    const base = stampCells(s, 0, false);
    expect(key(stampCells(s, 0, true))).toEqual(key(base.map((c) => ({ ...c, dx: -c.dx + 0 }))));
  });
});
