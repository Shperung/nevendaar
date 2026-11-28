import { describe, expect, it } from 'vitest';
import type { HeroStatBlock } from '../../src/gameplay/StatCalc';
import {
  armorHint,
  cardPosition,
  heroStatRows,
  inventoryScale,
  type HeroStats,
  type StatRow,
} from '../../src/ui/InventoryLayout';

describe('inventoryScale', () => {
  it('keeps the design size on a large screen', () => {
    expect(inventoryScale(1920, 1080)).toBe(1);
  });

  it('shrinks to the tighter side', () => {
    expect(inventoryScale(800, 900)).toBeCloseTo((800 * 0.92) / 960);
    expect(inventoryScale(1600, 500)).toBeCloseTo((500 * 0.92) / 640);
  });

  it('is never above 1', () => {
    for (const [w, h] of [
      [3840, 2160],
      [10000, 10000],
      [960, 640],
    ])
      expect(inventoryScale(w, h)).toBeLessThanOrEqual(1);
  });
});

describe('cardPosition', () => {
  const card = { w: 300, h: 200 };
  const view = { w: 1000, h: 800 };

  it('puts the card right of and below the cursor', () => {
    expect(cardPosition({ x: 100, y: 100 }, card, view)).toEqual({ x: 116, y: 116 });
  });

  it('flips left / up near the right / bottom edge', () => {
    expect(cardPosition({ x: 900, y: 700 }, card, view)).toEqual({ x: 584, y: 484 });
  });

  it('never goes past 0', () => {
    expect(cardPosition({ x: 200, y: 150 }, card, { w: 400, h: 300 })).toEqual({ x: 0, y: 0 });
  });
});

describe('heroStatRows', () => {
  const bare: HeroStatBlock = {
    maxHp: 100,
    min: 10,
    max: 10,
    armor: 0,
    cooldown: 0.5,
    range: 1.2,
    speed: 4,
    lifeSteal: 0,
    lifeOnKill: 0,
  };
  const stats: HeroStats = {
    ...bare,
    name: 'Вотан',
    hp: 86.4,
    maxHp: 107,
    min: 14,
    max: 18,
    armor: 15,
    level: 5,
    xp: 340,
    xpNext: 1250,
    gold: 12345,
    depth: 1,
  };
  const show = (rows: StatRow[]) =>
    rows.filter((r) => !r.hidden).map((r) => [r.label, r.value, r.changed]);

  it('formats every row in order and marks the changed ones', () => {
    expect(show(heroStatRows(stats, bare))).toEqual([
      ["Здоров'я", '87 / 107', true],
      ['Шкода', '14–18', true],
      ['Броня', '15', true],
      ['Швидкість атаки', '2.0 / с', false],
      ['Дальність атаки', '1.2 тайла', false],
      ['Швидкість руху', '4.0 тайла/с', false],
      ['Рівень', '5', false],
      ['Досвід', `340 / ${(1250).toLocaleString('uk-UA')}`, false],
      ['Золото', (12345).toLocaleString('uk-UA'), false],
      ['Глибина', '1', false],
    ]);
  });

  it('shows a dash for experience at the max level', () => {
    const rows = heroStatRows({ ...stats, level: 50, xp: 0, xpNext: 0 }, bare);
    expect(rows.find((r) => r.label === 'Досвід')?.value).toBe('—');
  });

  it('shows a dash for depth in the town', () => {
    const rows = heroStatRows({ ...stats, depth: null }, bare);
    expect(rows.find((r) => r.label === 'Глибина')?.value).toBe('—');
  });

  it('keeps zero life steal / life on kill rows hidden, shows them otherwise', () => {
    expect(heroStatRows(stats, bare).length).toBe(12);
    const rows = heroStatRows({ ...stats, lifeSteal: 3, lifeOnKill: 4 }, bare);
    expect(rows[3]).toEqual({ label: 'Вампіризм', value: '3 %', changed: true, hidden: false });
    expect(rows[4]).toEqual({
      label: "Здоров'я за вбивство",
      value: '+4',
      changed: true,
      hidden: false,
    });
  });

  it('nothing is changed with nothing worn', () => {
    const rows = heroStatRows(
      { ...bare, name: 'Вотан', hp: 100, level: 1, xp: 0, xpNext: 50, gold: 0, depth: 1 },
      bare,
    );
    expect(rows.some((r) => r.changed)).toBe(false);
  });
});

describe('armorHint', () => {
  it('shows the reduction against a level 1 monster', () => {
    expect(armorHint(15)).toBe('Зменшення шкоди: 33 % від монстра рівня 1');
    expect(armorHint(0)).toBe('Зменшення шкоди: 0 % від монстра рівня 1');
  });
});
