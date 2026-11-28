import { addComponent, entityExists, hasComponent } from 'bitecs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AttackTarget } from '../../src/ecs/components/AttackTarget';
import { Casting } from '../../src/ecs/components/Casting';
import { Dead } from '../../src/ecs/components/Dead';
import { Health } from '../../src/ecs/components/Health';
import { Position } from '../../src/ecs/components/Position';
import { Events } from '../../src/ecs/events';
import { createCleanupSystem } from '../../src/ecs/systems/cleanup';
import { createGameWorld, spawnHero, spawnMonster } from '../../src/ecs/world';

const DEF = { level: 1, hp: 10, xp: 1, speed: 1, damage: 1, range: 1, cooldown: 1, aggro: 0 };

describe('cleanup system', () => {
  beforeEach(() => {
    Events.length = 0;
  });

  it('revives a dead hero in place with full health and pushes death', () => {
    const world = createGameWorld();
    const hero = spawnHero(world, 3.2, 4.8, 0);
    const monster = spawnMonster(world, 1, 4, 4, 0, DEF);
    for (const c of [Dead, AttackTarget, Casting]) addComponent(world, c, hero);
    AttackTarget.eid[hero] = monster;
    Health.current[hero] = -3;
    createCleanupSystem()(world);
    expect([Position.x[hero], Position.y[hero]]).toEqual([Math.fround(3.2), Math.fround(4.8)]);
    expect(Health.current[hero]).toBe(Health.max[hero]);
    for (const c of [Dead, AttackTarget, Casting]) expect(hasComponent(world, c, hero)).toBe(false);
    expect(Events).toEqual([{ kind: 'death' }]);
  });

  it('removes a dead monster without events', () => {
    const world = createGameWorld();
    const monster = spawnMonster(world, 1, 4, 4, 0, DEF);
    addComponent(world, Dead, monster);
    createCleanupSystem()(world);
    expect(entityExists(world, monster)).toBe(false);
    expect(Events).toEqual([]);
  });
});
