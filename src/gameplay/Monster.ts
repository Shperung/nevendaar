/**
 * Monster stats by unit name, defined in public/assets/data/monsters.json.
 * `speed` in tiles/s, `range` and `aggro` in tiles, `cooldown` in seconds between hits.
 * `level` sets the item level of its drops; `xp` is the experience it gives a hero of the same level.
 */
export interface MonsterDef {
  level: number;
  hp: number;
  xp: number;
  speed: number;
  damage: number;
  range: number;
  cooldown: number;
  aggro: number;
}

export const MONSTERS_URL = 'assets/data/monsters.json';
