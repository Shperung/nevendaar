// Pure geometry and formatting of the inventory window (no DOM or Pixi, so it is unit-tested).
import { armorReduction, type HeroStatBlock } from '../gameplay/StatCalc';

/** Window design size in CSS pixels. */
export const INV = { w: 960, h: 640 };

/** Window scale: fits 92 % of the screen, never enlarged past the design size. */
export function inventoryScale(screenW: number, screenH: number): number {
  return Math.min(1, (screenW * 0.92) / INV.w, (screenH * 0.92) / INV.h);
}

/** Gap between the cursor and the artifact card, in screen pixels. */
const CARD_OFFSET = 16;

/**
 * Top-left corner of the artifact card in screen pixels: right of and below the cursor, flipped to
 * the left / above when it would cross the right / bottom screen edge, never past 0.
 */
export function cardPosition(
  cursor: { x: number; y: number },
  card: { w: number; h: number },
  view: { w: number; h: number },
): { x: number; y: number } {
  let x = cursor.x + CARD_OFFSET;
  let y = cursor.y + CARD_OFFSET;
  if (x + card.w > view.w) x = cursor.x - CARD_OFFSET - card.w;
  if (y + card.h > view.h) y = cursor.y - CARD_OFFSET - card.h;
  return { x: Math.max(0, x), y: Math.max(0, y) };
}

/**
 * Hero panel data: the final stats (StatCalc) plus name, current health, level, experience within
 * the level and to the next one (0 at the max level), gold and depth (null in the town).
 */
export interface HeroStats extends HeroStatBlock {
  name: string;
  hp: number;
  level: number;
  xp: number;
  xpNext: number;
  gold: number;
  depth: number | null;
}

export interface StatRow {
  label: string;
  value: string;
  /** Differs from the stats with nothing worn (drawn in magic ink). */
  changed: boolean;
  /** Zero-valued optional stat; the row stays in the DOM but is not shown. */
  hidden: boolean;
}

/**
 * Hero panel rows in display order (the name is the panel title, not a row); `bare` is the hero
 * with nothing worn, used to mark the stats changed by equipment.
 */
export function heroStatRows(s: HeroStats, bare: HeroStatBlock): StatRow[] {
  const fmt = {
    maxHp: (b: HeroStatBlock) => String(b.maxHp),
    damage: (b: HeroStatBlock) => `${b.min}–${b.max}`,
    armor: (b: HeroStatBlock) => String(b.armor),
    lifeSteal: (b: HeroStatBlock) => `${b.lifeSteal} %`,
    lifeOnKill: (b: HeroStatBlock) => `+${b.lifeOnKill}`,
    attackSpeed: (b: HeroStatBlock) => `${(1 / b.cooldown).toFixed(1)} / с`,
    range: (b: HeroStatBlock) => `${b.range.toFixed(1)} тайла`,
    speed: (b: HeroStatBlock) => `${b.speed.toFixed(1)} тайла/с`,
  };
  const row = (label: string, f: (b: HeroStatBlock) => string, hidden = false): StatRow => ({
    label,
    value: f(s),
    changed: f(s) !== f(bare),
    hidden,
  });
  const num = (v: number) => v.toLocaleString('uk-UA');
  const plain = (label: string, value: string): StatRow => ({
    label,
    value,
    changed: false,
    hidden: false,
  });
  return [
    { ...row("Здоров'я", fmt.maxHp), value: `${Math.ceil(s.hp)} / ${s.maxHp}` },
    row('Шкода', fmt.damage),
    row('Броня', fmt.armor),
    row('Вампіризм', fmt.lifeSteal, s.lifeSteal === 0),
    row("Здоров'я за вбивство", fmt.lifeOnKill, s.lifeOnKill === 0),
    row('Швидкість атаки', fmt.attackSpeed),
    row('Дальність атаки', fmt.range),
    row('Швидкість руху', fmt.speed),
    plain('Рівень', String(s.level)),
    plain('Досвід', s.xpNext > 0 ? `${num(s.xp)} / ${num(s.xpNext)}` : '—'),
    plain('Золото', num(s.gold)),
    plain('Глибина', s.depth === null ? '—' : String(s.depth)),
  ];
}

/** Tooltip of the armor row: «Зменшення шкоди: 33 % від монстра рівня 1». */
export function armorHint(armor: number): string {
  return `Зменшення шкоди: ${Math.round(armorReduction(armor, 1) * 100)} % від монстра рівня 1`;
}
