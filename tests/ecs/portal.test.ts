import { addComponent, defineQuery, hasComponent, Not, type IWorld } from 'bitecs';
import { beforeEach, describe, expect, it } from 'vitest';
import PORTALS from '../../public/assets/data/portals.json';
import { FIXED_DT } from '../../src/config';
import { Input } from '../../src/core/Input';
import { Casting } from '../../src/ecs/components/Casting';
import { Dead } from '../../src/ecs/components/Dead';
import { Gate, GateKind } from '../../src/ecs/components/Gate';
import { GateTarget } from '../../src/ecs/components/GateTarget';
import { Health } from '../../src/ecs/components/Health';
import { MoveTarget } from '../../src/ecs/components/MoveTarget';
import { Path } from '../../src/ecs/components/Path';
import { Position } from '../../src/ecs/components/Position';
import { Events } from '../../src/ecs/events';
import { createPortalSystem } from '../../src/ecs/systems/portal';
import { createGameWorld, spawnGate, spawnHero } from '../../src/ecs/world';
import { parsePortals, type PortalDef } from '../../src/gameplay/Travel';

const DEF = parsePortals(PORTALS);
// One extra step absorbs the f32 rounding of the accumulated channel time.
const CAST_STEPS = Math.ceil(DEF.castTime / FIXED_DT) + 1;
const gateQuery = defineQuery([Gate]);
const liveGates = defineQuery([Gate, Not(Dead)]);

function setup(def: PortalDef = DEF, safe = false) {
  const world = createGameWorld();
  const hero = spawnHero(world, 3.7, 4.2, 0);
  const system = createPortalSystem(def, safe);
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) system(world);
  };
  return { world, hero, step };
}

function target(world: IWorld, hero: number, gate: number) {
  addComponent(world, GateTarget, hero);
  GateTarget.eid[hero] = gate;
}

describe('portal system: cast', () => {
  beforeEach(() => {
    Events.length = 0;
    Input.portal = false;
  });

  it('T starts the channel and stops the hero; after castTime it opens a portal and pushes cast', () => {
    const { world, hero, step } = setup();
    addComponent(world, MoveTarget, hero);
    Path.set(hero, [{ x: 9, y: 9 }]);
    Input.portal = true;
    step();
    expect(Input.portal).toBe(false);
    expect(hasComponent(world, Casting, hero)).toBe(true);
    expect(hasComponent(world, MoveTarget, hero)).toBe(false);
    expect(Path.has(hero)).toBe(false);
    step(CAST_STEPS);
    expect(Events).toEqual([{ kind: 'cast', at: { x: 3.5, y: 4.5 } }]);
    expect(hasComponent(world, Casting, hero)).toBe(false);
    const gates = gateQuery(world);
    expect(gates.length).toBe(1);
    expect(Gate.kind[gates[0]]).toBe(GateKind.Portal);
    expect([Position.x[gates[0]], Position.y[gates[0]]]).toEqual([3.5, 4.5]);
  });

  it('a second T cancels the channel with a red flash and no event', () => {
    const { world, hero, step } = setup();
    Input.portal = true;
    step(10);
    Input.portal = true;
    step();
    expect(Casting.fail[hero]).toBeGreaterThan(0);
    step(CAST_STEPS);
    expect(Events).toEqual([]);
    expect(hasComponent(world, Casting, hero)).toBe(false);
  });

  it('an order, damage or death interrupts the channel', () => {
    const interrupt: ((w: IWorld, eid: number) => void)[] = [
      (w, eid) => addComponent(w, MoveTarget, eid),
      (_, eid) => (Health.current[eid] -= 5),
      (w, eid) => addComponent(w, Dead, eid),
    ];
    for (const hit of interrupt) {
      const { world, hero, step } = setup();
      Input.portal = true;
      step(5);
      hit(world, hero);
      step();
      expect(Casting.fail[hero]).toBeGreaterThan(0);
      step(CAST_STEPS);
      expect(Events).toEqual([]);
    }
  });

  it('damage does not interrupt without interruptOnDamage', () => {
    const { hero, step } = setup({ ...DEF, interruptOnDamage: false });
    Input.portal = true;
    step(5);
    Health.current[hero] -= 5;
    step(CAST_STEPS);
    expect(Events.map((e) => e.kind)).toEqual(['cast']);
  });

  it('a second cast kills the old portal and opens a new one', () => {
    const { world, hero, step } = setup();
    Input.portal = true;
    step(CAST_STEPS + 1);
    const [first] = gateQuery(world);
    Position.x[hero] = 8.2;
    Input.portal = true;
    step(CAST_STEPS + 1);
    expect(hasComponent(world, Dead, first)).toBe(true);
    const live = liveGates(world);
    expect(live.length).toBe(1);
    expect(Position.x[live[0]]).toBe(8.5);
  });

  it('on a safe map T only pushes denied', () => {
    const { world, hero, step } = setup(DEF, true);
    Input.portal = true;
    step();
    expect(Events).toEqual([{ kind: 'denied' }]);
    expect(hasComponent(world, Casting, hero)).toBe(false);
  });
});

describe('portal system: gates', () => {
  beforeEach(() => {
    Events.length = 0;
    Input.portal = false;
    Input.travel = null;
  });

  it('enters a targeted portal within enterRadius only', () => {
    const { world, hero, step } = setup();
    const portal = spawnGate(world, GateKind.Portal, 5.5, 4.2, { x: 5.5, y: 4.2 });
    target(world, hero, portal);
    step();
    expect(Events).toEqual([]);
    Position.x[hero] = 5.0;
    step();
    expect(Events).toEqual([{ kind: 'portal' }]);
    expect(hasComponent(world, GateTarget, hero)).toBe(false);
  });

  it('enters a targeted waystone from a neighboring tile only and opens the atlas', () => {
    const { world, hero, step } = setup();
    const stone = spawnGate(world, GateKind.Waystone, 6.5, 4.5, { x: 5.5, y: 4.5 });
    Gate.awake[stone] = 1;
    target(world, hero, stone);
    Position.x[hero] = 4.5;
    Position.y[hero] = 4.5;
    step();
    expect(Events).toEqual([]);
    Position.x[hero] = 5.5;
    step();
    expect(Events).toEqual([{ kind: 'atlas' }]);
  });

  it('enters a targeted passage and pushes its target', () => {
    const { world, hero, step } = setup();
    const passage = spawnGate(world, GateKind.Passage, 4.5, 4.5, { x: 3.5, y: 4.5 }, 3);
    target(world, hero, passage);
    step();
    expect(Events).toEqual([{ kind: 'passage', to: 'barrows' }]);
    expect(hasComponent(world, GateTarget, hero)).toBe(false);
  });

  it('wakes a sleeping waystone once when the hero comes next to it', () => {
    const { world, hero, step } = setup();
    const stone = spawnGate(world, GateKind.Waystone, 6.5, 4.5, { x: 5.5, y: 4.5 });
    step();
    expect(Gate.awake[stone]).toBe(0);
    expect(Events).toEqual([]);
    Position.x[hero] = 5.5;
    step(3);
    expect(Gate.awake[stone]).toBe(1);
    expect(Events).toEqual([{ kind: 'wake' }]);
  });

  it('a dead hero wakes nothing', () => {
    const { world, hero, step } = setup();
    const stone = spawnGate(world, GateKind.Waystone, 4.5, 4.5, { x: 3.5, y: 4.5 });
    addComponent(world, Dead, hero);
    step();
    expect(Gate.awake[stone]).toBe(0);
  });

  it('a travel pick becomes a waystone trip for a living hero only', () => {
    const { world, hero, step } = setup();
    Input.travel = 'wilds';
    step();
    expect(Input.travel).toBeNull();
    expect(Events).toEqual([{ kind: 'waystone', to: 'wilds' }]);
    Events.length = 0;
    addComponent(world, Dead, hero);
    Input.travel = 'heath';
    step();
    expect(Input.travel).toBeNull();
    expect(Events).toEqual([]);
  });

  it('ignores a gate the hero is not walking to', () => {
    const { world, step } = setup();
    spawnGate(world, GateKind.Portal, 3.7, 4.2, { x: 3.7, y: 4.2 });
    step();
    expect(Events).toEqual([]);
  });
});
