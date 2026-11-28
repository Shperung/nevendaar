import { describe, expect, it } from 'vitest';
import LEVELING from '../../public/assets/data/leveling.json';
import MONSTERS from '../../public/assets/data/monsters.json';
import { HERO_BASE } from '../../src/ecs/systems/equipment';
import {
  addXp,
  levelBase,
  parseLeveling,
  restoreHero,
  xpGain,
  xpMult,
  xpToNext,
} from '../../src/gameplay/Leveling';

const DEF = parseLeveling(LEVELING);

describe('parseLeveling', () => {
  it('reads the real file', () => {
    expect(DEF.maxLevel).toBe(50);
    expect(DEF.xpCurve).toEqual({ base: 50, power: 2 });
    expect(DEF.perLevel).toEqual({ hp: 10, damage: 1 });
  });

  it('rejects invalid parameters', () => {
    const bad = (patch: (j: typeof LEVELING) => void) => {
      const j = structuredClone(LEVELING);
      patch(j);
      return () => parseLeveling(j);
    };
    expect(bad((j) => (j.perLevel.hp = -1))).toThrow(/^leveling\.json: /);
    expect(bad((j) => ((j.xpCurve as { base: unknown }).base = 'x'))).toThrow(/^leveling\.json: /);
    expect(bad((j) => (j.maxLevel = 0))).toThrow(/^leveling\.json: /);
    expect(bad((j) => (j.maxLevel = 2.5))).toThrow(/^leveling\.json: /);
    expect(bad((j) => (j.levelDiff.minMult = 1.2))).toThrow(/^leveling\.json: /);
    expect(() => parseLeveling(null)).toThrow(/^leveling\.json: /);
  });
});

describe('xpToNext', () => {
  it('follows base × L²', () => {
    expect(xpToNext(1, DEF)).toBe(50);
    expect(xpToNext(2, DEF)).toBe(200);
    expect(xpToNext(10, DEF)).toBe(5000);
  });

  it('sums to the totals of the design table', () => {
    const total = (to: number) => {
      let sum = 0;
      for (let l = 1; l < to; l++) sum += xpToNext(l, DEF);
      return sum;
    };
    expect(total(5)).toBe(1500);
    expect(total(50)).toBe(2_021_250);
  });
});

describe('xpMult', () => {
  it('is 1 within the grace levels', () => {
    for (const d of [0, -1, -2]) expect(xpMult(d, DEF)).toBe(1);
  });

  it('drops 15 % per level below the grace, down to 5 %', () => {
    expect(xpMult(-3, DEF)).toBeCloseTo(0.85);
    expect(xpMult(-8, DEF)).toBeCloseTo(0.1);
    expect(xpMult(-20, DEF)).toBe(0.05);
  });

  it('adds 10 % per level above, up to 50 %', () => {
    expect(xpMult(1, DEF)).toBeCloseTo(1.1);
    expect(xpMult(5, DEF)).toBeCloseTo(1.5);
    expect(xpMult(9, DEF)).toBe(1.5);
  });
});

describe('xpGain', () => {
  it('scales the monster xp by the level difference', () => {
    expect(xpGain(25, 3, 8, DEF)).toBe(14);
    // diff −7 → 0.25 → round(2.5) = 3 (design.md's example says 1; the formula wins).
    expect(xpGain(10, 1, 8, DEF)).toBe(3);
    expect(xpGain(10, 1, 20, DEF)).toBe(1);
    expect(xpGain(15, 2, 1, DEF)).toBe(17);
  });
});

describe('addXp', () => {
  it('adds within the level', () => {
    expect(addXp({ level: 1, xp: 10 }, 20, DEF)).toEqual({ level: 1, xp: 30 });
  });

  it('levels up exactly at the threshold', () => {
    expect(addXp({ level: 1, xp: 40 }, 10, DEF)).toEqual({ level: 2, xp: 0 });
  });

  it('carries a big gain over several levels', () => {
    // 50 + 200 + 450 = 700 to reach level 4.
    expect(addXp({ level: 1, xp: 0 }, 720, DEF)).toEqual({ level: 4, xp: 20 });
  });

  it('ignores gains at the max level', () => {
    expect(addXp({ level: 50, xp: 0 }, 1000, DEF)).toEqual({ level: 50, xp: 0 });
  });

  it('drops the excess on reaching the max level', () => {
    const next = xpToNext(49, DEF);
    expect(addXp({ level: 49, xp: next - 1 }, 500, DEF)).toEqual({ level: 50, xp: 0 });
  });
});

describe('levelBase', () => {
  it('keeps the base at level 1', () => {
    expect(levelBase(HERO_BASE, 1, DEF)).toEqual(HERO_BASE);
  });

  it('adds hp and damage per level, nothing else', () => {
    expect(levelBase(HERO_BASE, 10, DEF)).toEqual({ ...HERO_BASE, hp: 190, damage: 19 });
  });
});

describe('restoreHero', () => {
  it('keeps a valid record', () => {
    expect(restoreHero({ level: 5, xp: 340 }, DEF)).toEqual({ level: 5, xp: 340 });
  });

  it('reads a missing or corrupt record as level 1', () => {
    for (const raw of [
      null,
      5,
      'x',
      [],
      { level: '5', xp: 1 },
      { level: 5 },
      { level: NaN, xp: 0 },
    ]) {
      expect(restoreHero(raw, DEF)).toEqual({ level: 1, xp: 0 });
    }
  });

  it('clips values into range', () => {
    expect(restoreHero({ level: 2.7, xp: 99999 }, DEF)).toEqual({ level: 2, xp: 199 });
    expect(restoreHero({ level: 99, xp: 5 }, DEF)).toEqual({ level: 50, xp: 0 });
    expect(restoreHero({ level: 50, xp: 5 }, DEF)).toEqual({ level: 50, xp: 0 });
    expect(restoreHero({ level: -3, xp: -10 }, DEF)).toEqual({ level: 1, xp: 0 });
  });
});

describe('monsters.json', () => {
  it('gives every monster a positive whole xp', () => {
    for (const m of Object.values(MONSTERS)) {
      expect(Number.isInteger(m.xp) && m.xp > 0).toBe(true);
    }
  });
});
