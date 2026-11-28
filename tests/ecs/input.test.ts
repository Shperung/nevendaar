import { hasComponent } from 'bitecs';
import { beforeEach, describe, expect, it } from 'vitest';
import { Input } from '../../src/core/Input';
import { AttackTarget } from '../../src/ecs/components/AttackTarget';
import { GateKind } from '../../src/ecs/components/Gate';
import { GateTarget } from '../../src/ecs/components/GateTarget';
import { Path } from '../../src/ecs/components/Path';
import { createInputSystem } from '../../src/ecs/systems/input';
import { createGameWorld, spawnGate, spawnHero, spawnMonster } from '../../src/ecs/world';
import { parseAsciiMap } from '../../src/map/GameMap';
import { toScreen } from '../../src/map/IsoMath';

const MAP = parseAsciiMap(Array.from({ length: 10 }, () => '.'.repeat(10)));
const DEF = { level: 1, hp: 10, xp: 1, speed: 1, damage: 1, range: 1, cooldown: 1, aggro: 0 };

/** Click a bit above the feet of something standing at tile (x, y). */
function clickAt(x: number, y: number) {
  const s = toScreen(x, y);
  Input.click = { x: s.x, y: s.y - 10 };
}

function setup() {
  const world = createGameWorld();
  const hero = spawnHero(world, 1.5, 1.5, 0);
  const gate = spawnGate(world, GateKind.Waystone, 5.5, 5.5, { x: 5.5, y: 4.5 });
  const input = createInputSystem(MAP);
  return { world, hero, gate, step: () => input(world) };
}

describe('input system: gates', () => {
  beforeEach(() => {
    Input.click = null;
    Input.held = false;
  });

  it('a click on a gate targets it and walks to its approach point', () => {
    const { world, hero, gate, step } = setup();
    clickAt(5.5, 5.5);
    step();
    expect(hasComponent(world, GateTarget, hero)).toBe(true);
    expect(GateTarget.eid[hero]).toBe(gate);
    expect(Path.get(hero)?.at(-1)).toEqual({ x: 5.5, y: 4.5 });
  });

  it('a click on the ground drops the gate target', () => {
    const { world, hero, step } = setup();
    clickAt(5.5, 5.5);
    step();
    clickAt(2.5, 8.5);
    step();
    expect(hasComponent(world, GateTarget, hero)).toBe(false);
  });

  it('a monster in front of the gate has priority', () => {
    const { world, hero, step } = setup();
    const monster = spawnMonster(world, 1, 5.5, 5.5, 0, DEF);
    clickAt(5.5, 5.5);
    step();
    expect(hasComponent(world, GateTarget, hero)).toBe(false);
    expect(AttackTarget.eid[hero]).toBe(monster);
  });
});
