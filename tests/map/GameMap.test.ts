import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/gameplay/Random';
import {
  besideTile,
  blockTile,
  floorPacks,
  isWalkable,
  obstacleClusters,
  parseAsciiMap,
} from '../../src/map/GameMap';
import { findPath } from '../../src/map/Pathfinder';

describe('parseAsciiMap', () => {
  it('without a legend blocks only # and has no sets', () => {
    const map = parseAsciiMap(['#.~', 'T.o']);
    expect(map.grid).toEqual([
      [1, 0, 0],
      [0, 0, 0],
    ]);
    expect(map.sets).toBeUndefined();
  });

  it('with a legend blocks only its characters and records their sets', () => {
    const map = parseAsciiMap(['#.~N', 'oWPS'], { '#': 'rocks', '~': 'water' });
    expect(map.grid).toEqual([
      [1, 0, 1, 0],
      [0, 0, 0, 0],
    ]);
    expect(map.sets).toEqual([
      ['rocks', null, 'water', null],
      [null, null, null, null],
    ]);
  });
});

describe('besideTile', () => {
  it('returns the first walkable neighbor in order, skipping blocked ones', () => {
    const map = parseAsciiMap(['...', '...', '...']);
    expect(besideTile(map, { x: 1.5, y: 1.5 })).toEqual({ x: 1.5, y: 0.5 });
    const walled = parseAsciiMap(['.##', '.##', '...']);
    expect(besideTile(walled, { x: 1.2, y: 1.7 })).toEqual({ x: 1.5, y: 2.5 });
  });

  it('is null when every neighbor is blocked', () => {
    expect(besideTile(parseAsciiMap(['###', '#.#', '###']), { x: 1.5, y: 1.5 })).toBeNull();
  });
});

describe('blockTile', () => {
  it('makes the tile unwalkable for isWalkable and findPath', () => {
    const map = parseAsciiMap(['...', '...', '...']);
    expect(findPath(map, { x: 0.5, y: 0.5 }, { x: 1.5, y: 1.5 })).not.toBeNull();
    blockTile(map, { x: 1.5, y: 1.5 });
    expect(isWalkable(map, 1, 1)).toBe(false);
    expect(findPath(map, { x: 0.5, y: 0.5 }, { x: 1.5, y: 1.5 })).toBeNull();
    const path = findPath(map, { x: 0.5, y: 1.5 }, { x: 2.5, y: 1.5 }) ?? [];
    expect(path.some((p) => Math.floor(p.x) === 1 && Math.floor(p.y) === 1)).toBe(false);
  });
});

describe('obstacleClusters', () => {
  it('groups edge-connected blocked tiles, not diagonal ones', () => {
    const map = parseAsciiMap(['##.', '.#.', '..#']);
    const c = obstacleClusters(map);
    expect([...c]).toEqual([0, 0, -1, -1, 0, -1, -1, -1, 8]);
  });
});

describe('floorPacks', () => {
  const map = parseAsciiMap(
    Array.from({ length: 30 }, (_, y) => (y === 15 ? '#'.repeat(30) : '.'.repeat(30))),
  );
  const opts = {
    count: 6,
    minSize: 3,
    maxSize: 5,
    radius: 2.5,
    spacing: 6,
    avoid: { x: 5.5, y: 5.5 },
    minDist: 3,
  };

  it('returns non-overlapping packs of walkable tiles near their center, away from avoid', () => {
    const packs = floorPacks(map, opts, mulberry32(1));
    expect(packs.length).toBe(6);
    const all = packs.flat();
    expect(new Set(all.map((t) => `${t.x},${t.y}`)).size).toBe(all.length);
    for (const pack of packs) {
      expect(pack.length).toBeGreaterThanOrEqual(3);
      expect(pack.length).toBeLessThanOrEqual(5);
      for (const t of pack) {
        expect(isWalkable(map, t.x, t.y)).toBe(true);
        expect(Math.hypot(t.x - 5.5, t.y - 5.5)).toBeGreaterThan(3);
        // A wall row at y = 15 must never split a pack.
        expect(t.y < 15).toBe(pack[0].y < 15);
        for (const u of pack) expect(Math.hypot(t.x - u.x, t.y - u.y)).toBeLessThanOrEqual(5);
      }
    }
  });

  it('is reproducible for the same seed', () => {
    const pick = () => floorPacks(map, opts, mulberry32(7));
    expect(pick()).toEqual(pick());
  });

  it('fills the lairs first with packs of min(maxSize, reachable)', () => {
    // A lair in a 2-tile nook (walls around) and one in the open.
    const nook = parseAsciiMap(
      Array.from({ length: 30 }, (_, y) =>
        y === 20
          ? '#'.repeat(30)
          : y === 21
            ? '#..' + '#'.repeat(27)
            : y === 22
              ? '#'.repeat(30)
              : '.'.repeat(30),
      ),
    );
    const lairs = [
      { x: 1.5, y: 21.5 },
      { x: 20.5, y: 10.5 },
    ];
    const packs = floorPacks(nook, { ...opts, lairs }, mulberry32(3));
    expect(packs.length).toBe(6);
    expect(packs[0].length).toBe(2);
    expect(packs[0]).toContainEqual({ x: 1.5, y: 21.5 });
    expect(packs[1].length).toBe(opts.maxSize);
    for (const t of packs[1]) expect(Math.hypot(t.x - 20.5, t.y - 10.5)).toBeLessThanOrEqual(2.5);
  });
});
