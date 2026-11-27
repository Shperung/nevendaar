import { describe, expect, it } from 'vitest';
import AFFIXES from '../../public/assets/data/affixes.json';
import ITEMS from '../../public/assets/data/items.json';
import { parseItemData, type Item, type ItemAffix } from '../../src/gameplay/Items';
import { mulberry32 } from '../../src/gameplay/Random';
import { compute, damageTaken, rollDamage } from '../../src/gameplay/StatCalc';

const DATA = parseItemData(ITEMS, AFFIXES);
const BASE = { hp: 100, damage: 10, range: 1.2, cooldown: 0.5, speed: 4 };
let uid = 1;
const item = (base: string, ...affixes: ItemAffix[]): Item => ({
  uid: uid++,
  base,
  rarity: affixes.length > 0 ? 'magic' : 'common',
  ilvl: 1,
  affixes,
});
const affix = (id: string, value: number): ItemAffix => ({ id, tier: 0, value });

describe('compute', () => {
  it('is the hero base with nothing worn', () => {
    expect(compute(BASE, [], DATA)).toEqual({
      maxHp: 100,
      min: 10,
      max: 10,
      armor: 0,
      cooldown: 0.5,
      range: 1.2,
      speed: 4,
      lifeSteal: 0,
      lifeOnKill: 0,
    });
  });

  it('matches the design.md example', () => {
    const s = compute(
      BASE,
      [
        item('notched_cleaver', affix('cruel', 8)),
        item('leather_gloves', affix('sturdy', 3)),
        item('rusted_helm', affix('hallowed', 15)),
        item('padded_gambeson'),
        item('rope_girdle', affix('stalwart', 7)),
      ],
      DATA,
    );
    expect([s.min, s.max, s.armor, s.maxHp]).toEqual([14, 18, 15, 107]);
  });

  it('applies speed percents and sums life steal and life on kill', () => {
    const s = compute(
      BASE,
      [
        item('leather_gloves', affix('hasty', 25)),
        item('worn_boots', affix('of_flight', 10)),
        item('iron_band', affix('ghoulish', 3), affix('of_wake', 2)),
        item('fang_charm', affix('ghoulish', 2), affix('of_wake', 4)),
      ],
      DATA,
    );
    expect(s.cooldown).toBeCloseTo(0.4);
    expect(s.speed).toBeCloseTo(4.4);
    expect(s.lifeSteal).toBe(5);
    expect(s.lifeOnKill).toBe(6);
  });

  it('counts unique stats and the base stats of the unique base', () => {
    const helm: Item = {
      uid: 99,
      base: 'rusted_helm',
      rarity: 'unique',
      unique: 'hollow_sockets',
      ilvl: 3,
      affixes: [
        { stat: 'armor', value: 5 },
        { stat: 'lifeOnKill', value: 2 },
      ],
    };
    const sword: Item = {
      uid: 100,
      base: 'headsman_sword',
      rarity: 'unique',
      unique: 'ashen_oath',
      ilvl: 3,
      affixes: [{ stat: 'damagePct', value: 50 }],
    };
    const s = compute(BASE, [helm, sword], DATA);
    expect(s.armor).toBe(8);
    expect(s.lifeOnKill).toBe(2);
    expect([s.min, s.max]).toEqual([29, 41]);
  });
});

describe('damageTaken', () => {
  it('reduces by armor / (armor + 30 × level)', () => {
    expect(damageTaken(4, 15, 1)).toBe(3);
    expect(damageTaken(8, 15, 3)).toBe(7);
  });

  it('keeps the damage without armor', () => {
    expect(damageTaken(8, 0, 3)).toBe(8);
  });

  it('caps the reduction at 75 % and never goes below 1', () => {
    expect(damageTaken(100, 1e6, 1)).toBe(25);
    expect(damageTaken(1, 1e6, 1)).toBe(1);
  });
});

describe('rollDamage', () => {
  it('stays in [min, max] and hits both ends', () => {
    const rng = mulberry32(7);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const d = rollDamage(14, 18, rng);
      expect(d).toBeGreaterThanOrEqual(14);
      expect(d).toBeLessThanOrEqual(18);
      seen.add(d);
    }
    expect(seen.has(14) && seen.has(18)).toBe(true);
  });

  it('repeats with the same seed and is constant for min = max', () => {
    const a = mulberry32(3);
    const b = mulberry32(3);
    for (let i = 0; i < 20; i++) expect(rollDamage(1, 9, a)).toBe(rollDamage(1, 9, b));
    for (let i = 0; i < 20; i++) expect(rollDamage(4, 4, a)).toBe(4);
  });
});
