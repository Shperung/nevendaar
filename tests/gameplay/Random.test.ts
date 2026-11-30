import { describe, expect, it } from 'vitest';
import { mulberry32, seedFor } from '../../src/gameplay/Random';

describe('mulberry32', () => {
  it('is deterministic per seed and stays in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const values = Array.from({ length: 1000 }, () => a());
    expect(values).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(mulberry32(43)()).not.toBe(values[0]);
  });
});

describe('seedFor', () => {
  it('is deterministic and gives a uint32', () => {
    const s = seedFor(12345, 'wilds');
    expect(seedFor(12345, 'wilds')).toBe(s);
    expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
  });

  it('changes with the id or the run seed', () => {
    const s = seedFor(12345, 'wilds');
    expect(seedFor(12345, 'heath')).not.toBe(s);
    expect(seedFor(12346, 'wilds')).not.toBe(s);
  });
});
