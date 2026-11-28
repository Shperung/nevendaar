import { addComponent, hasComponent, type IWorld } from 'bitecs';
import { describe, expect, it } from 'vitest';
import { Attack } from '../../src/ecs/components/Attack';
import { AttackTarget } from '../../src/ecs/components/AttackTarget';
import { CombatStats } from '../../src/ecs/components/CombatStats';
import { Dead } from '../../src/ecs/components/Dead';
import { Health } from '../../src/ecs/components/Health';
import { Experience } from '../../src/ecs/components/Experience';
import { XpReward } from '../../src/ecs/components/XpReward';
import { createCombatSystem } from '../../src/ecs/systems/combat';
import { createGameWorld, spawnHero, spawnMonster } from '../../src/ecs/world';
import { parseLeveling } from '../../src/gameplay/Leveling';
import { mulberry32 } from '../../src/gameplay/Random';
import { parseAsciiMap } from '../../src/map/GameMap';
import LEVELING from '../../public/assets/data/leveling.json';

const MAP = parseAsciiMap(['.....', '.....', '.....', '.....', '.....']);
const SKELETON = { level: 1, hp: 30, xp: 10, speed: 1, damage: 4, range: 1, cooldown: 1, aggro: 0 };

function target(world: IWorld, eid: number, t: number) {
  addComponent(world, AttackTarget, eid);
  AttackTarget.eid[eid] = t;
  AttackTarget.repeat[eid] = 1;
}

function setup(monsterHp = 1000) {
  const world = createGameWorld();
  const combat = createCombatSystem(MAP, mulberry32(1), parseLeveling(LEVELING));
  const hero = spawnHero(world, 2.5, 2.5, 0);
  const monster = spawnMonster(world, 1, 3.2, 2.5, 0, { ...SKELETON, hp: monsterHp });
  // One hit per call: the cooldown timer is reset before every step.
  const hit = (eid: number) => {
    Attack.timer[eid] = 0;
    combat(world);
  };
  return { world, hero, monster, hit };
}

describe('combat system', () => {
  it('armor reduces the damage the hero takes', () => {
    const { world, hero, monster, hit } = setup();
    CombatStats.armor[hero] = 15;
    target(world, monster, hero);
    hit(monster);
    expect(Health.current[hero]).toBe(97);
  });

  it('hero hits roll within [min, max]', () => {
    const { world, hero, monster, hit } = setup();
    Attack.min[hero] = 14;
    Attack.max[hero] = 18;
    target(world, hero, monster);
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const before = Health.current[monster];
      hit(hero);
      seen.add(before - Health.current[monster]);
    }
    for (const d of seen) expect(d >= 14 && d <= 18).toBe(true);
    expect(seen.size).toBeGreaterThan(1);
  });

  it('life steal heals by a share of the dealt damage, never above max', () => {
    const { world, hero, monster, hit } = setup();
    Attack.min[hero] = Attack.max[hero] = 20;
    CombatStats.lifeSteal[hero] = 10;
    Health.current[hero] = 50;
    target(world, hero, monster);
    hit(hero);
    expect(Health.current[hero]).toBeCloseTo(52);
    Health.current[hero] = 99.5;
    hit(hero);
    expect(Health.current[hero]).toBe(100);
  });

  it('a kill adds life on kill', () => {
    const { world, hero, monster, hit } = setup(5);
    Attack.min[hero] = Attack.max[hero] = 10;
    CombatStats.lifeOnKill[hero] = 4;
    Health.current[hero] = 50;
    target(world, hero, monster);
    hit(hero);
    expect(hasComponent(world, Dead, monster)).toBe(true);
    expect(Health.current[hero]).toBe(54);
  });

  it('a kill by the hero adds the monster xp', () => {
    const { world, hero, monster, hit } = setup(5);
    Attack.min[hero] = Attack.max[hero] = 10;
    target(world, hero, monster);
    hit(hero);
    expect([Experience.level[hero], Experience.xp[hero]]).toEqual([1, 10]);
  });

  it('a big reward levels the hero up', () => {
    const { world, hero, monster, hit } = setup(5);
    Attack.min[hero] = Attack.max[hero] = 10;
    XpReward.xp[monster] = 60;
    target(world, hero, monster);
    hit(hero);
    expect([Experience.level[hero], Experience.xp[hero]]).toEqual([2, 10]);
  });

  it('a monster hitting the hero gives no xp', () => {
    const { world, hero, monster, hit } = setup();
    Health.current[hero] = 1;
    target(world, monster, hero);
    hit(monster);
    expect(hasComponent(world, Dead, hero)).toBe(true);
    expect(Experience.xp[hero]).toBe(0);
  });

  it('the hero still gets xp when both die in the same step', () => {
    const { world, hero, monster, hit } = setup(5);
    Attack.min[hero] = Attack.max[hero] = 10;
    Health.current[hero] = 1;
    target(world, monster, hero);
    target(world, hero, monster);
    Attack.timer[monster] = 0;
    hit(hero);
    expect(hasComponent(world, Dead, hero)).toBe(true);
    expect(hasComponent(world, Dead, monster)).toBe(true);
    expect(Experience.xp[hero]).toBe(10);
  });
});
