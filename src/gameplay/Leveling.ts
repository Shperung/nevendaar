import type { HeroBase } from './StatCalc';

/** Hero leveling rules from public/assets/data/leveling.json. */
export interface LevelingDef {
  maxLevel: number;
  /** Experience from level L to L + 1 = base × L^power. */
  xpCurve: { base: number; power: number };
  /** Hero base stats added per level above 1. */
  perLevel: { hp: number; damage: number };
  /** Kill experience multiplier by monster level − hero level (see xpMult). */
  levelDiff: {
    grace: number;
    penaltyPerLevel: number;
    minMult: number;
    bonusPerLevel: number;
    maxMult: number;
  };
}

/** Hero progress: `xp` is collected within the current level, 0 ≤ xp < xpToNext(level). */
export interface HeroProgress {
  level: number;
  xp: number;
}

export const LEVELING_URL = 'assets/data/leveling.json';

function num(value: unknown, path: string, min: number, max = Infinity): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`leveling.json: invalid ${path}: ${JSON.stringify(value)}`);
  }
  return value;
}

function obj(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`leveling.json: ${path} must be an object`);
  }
  return value as Record<string, unknown>;
}

/** Validates leveling.json; maxLevel fits the ui8 level fields. */
export function parseLeveling(json: unknown): LevelingDef {
  const root = obj(json, 'root');
  const maxLevel = num(root.maxLevel, 'maxLevel', 1, 255);
  if (!Number.isInteger(maxLevel))
    throw new Error('leveling.json: maxLevel must be a whole number');
  const c = obj(root.xpCurve, 'xpCurve');
  const p = obj(root.perLevel, 'perLevel');
  const d = obj(root.levelDiff, 'levelDiff');
  return {
    maxLevel,
    xpCurve: { base: num(c.base, 'xpCurve.base', 1), power: num(c.power, 'xpCurve.power', 0) },
    perLevel: { hp: num(p.hp, 'perLevel.hp', 0), damage: num(p.damage, 'perLevel.damage', 0) },
    levelDiff: {
      grace: num(d.grace, 'levelDiff.grace', 0),
      penaltyPerLevel: num(d.penaltyPerLevel, 'levelDiff.penaltyPerLevel', 0),
      minMult: num(d.minMult, 'levelDiff.minMult', 0, 1),
      bonusPerLevel: num(d.bonusPerLevel, 'levelDiff.bonusPerLevel', 0),
      maxMult: num(d.maxMult, 'levelDiff.maxMult', 1),
    },
  };
}

/** Experience needed to go from `level` to the next one. */
export function xpToNext(level: number, def: LevelingDef): number {
  return Math.round(def.xpCurve.base * level ** def.xpCurve.power);
}

/**
 * Kill experience multiplier by diff = monster level − hero level: +bonusPerLevel per level above
 * (up to maxMult), 1 within `grace` levels below, then −penaltyPerLevel per extra level (down to minMult).
 */
export function xpMult(diff: number, def: LevelingDef): number {
  const d = def.levelDiff;
  if (diff > 0) return Math.min(d.maxMult, 1 + d.bonusPerLevel * diff);
  if (diff >= -d.grace) return 1;
  return Math.max(d.minMult, 1 - d.penaltyPerLevel * (-diff - d.grace));
}

/** Experience a kill gives: at least 1, rounded half up. */
export function xpGain(
  monsterXp: number,
  monsterLevel: number,
  heroLevel: number,
  def: LevelingDef,
): number {
  return Math.max(1, Math.round(monsterXp * xpMult(monsterLevel - heroLevel, def)));
}

/** Adds `gain`, carrying the excess over as many levels as it covers; at maxLevel xp stays 0. */
export function addXp(p: HeroProgress, gain: number, def: LevelingDef): HeroProgress {
  let { level, xp } = p;
  if (level >= def.maxLevel) return { level: def.maxLevel, xp: 0 };
  xp += gain;
  while (level < def.maxLevel && xp >= xpToNext(level, def)) {
    xp -= xpToNext(level, def);
    level++;
  }
  return { level, xp: level >= def.maxLevel ? 0 : xp };
}

/** Hero base stats at `level`: hp and damage grow by perLevel per level above 1. */
export function levelBase(base: HeroBase, level: number, def: LevelingDef): HeroBase {
  const n = level - 1;
  return {
    ...base,
    hp: base.hp + n * def.perLevel.hp,
    damage: base.damage + n * def.perLevel.damage,
  };
}

/** Saved progress clipped to valid values; anything but `{ level, xp }` numbers reads as level 1. */
export function restoreHero(raw: unknown, def: LevelingDef): HeroProgress {
  const fresh = { level: 1, xp: 0 };
  if (typeof raw !== 'object' || raw === null) return fresh;
  const { level, xp } = raw as Record<string, unknown>;
  if (typeof level !== 'number' || !Number.isFinite(level)) return fresh;
  if (typeof xp !== 'number' || !Number.isFinite(xp)) return fresh;
  const l = Math.min(def.maxLevel, Math.max(1, Math.floor(level)));
  if (l === def.maxLevel) return { level: l, xp: 0 };
  return { level: l, xp: Math.min(xpToNext(l, def) - 1, Math.max(0, Math.floor(xp))) };
}
