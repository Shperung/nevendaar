import { addComponent, defineQuery, hasComponent, Not, removeComponent, type IWorld } from 'bitecs';
import { CAST_FAIL_FLASH, FIXED_DT } from '../../config';
import { castInterrupted, tileCenter, type PortalDef } from '../../gameplay/Travel';
import { Input } from '../../core/Input';
import { MAP_IDS } from '../../map/Maps';
import { AttackTarget } from '../components/AttackTarget';
import { Casting } from '../components/Casting';
import { Dead } from '../components/Dead';
import { Gate, GateKind } from '../components/Gate';
import { GateTarget } from '../components/GateTarget';
import { Health } from '../components/Health';
import { MoveTarget } from '../components/MoveTarget';
import { Path } from '../components/Path';
import { Player } from '../components/Player';
import { Position } from '../components/Position';
import { Events } from '../events';
import { spawnGate } from '../world';

const heroQuery = defineQuery([Player, Position, Health]);
const gateQuery = defineQuery([Gate, Not(Dead)]);

function stop(world: IWorld, eid: number): void {
  removeComponent(world, MoveTarget, eid);
  removeComponent(world, AttackTarget, eid);
  removeComponent(world, GateTarget, eid);
  Path.delete(eid);
}

/** Whether the hero stands on the gate's tile or one of its 8 neighbors. */
function besideGate(hero: number, g: number): boolean {
  return (
    Math.max(
      Math.abs(Math.floor(Position.x[g]) - Math.floor(Position.x[hero])),
      Math.abs(Math.floor(Position.y[g]) - Math.floor(Position.y[hero])),
    ) <= 1
  );
}

/**
 * Town portal channel, waystones and gate entry. Input.portal starts the channel (the hero stops) or
 * cancels it; on a safe map it only pushes `denied`. An order, damage (per def) or death interrupts
 * it; after `castTime` the old return portal dies, a new one opens on the hero's tile center and
 * `cast` is pushed. A living hero next to a sleeping waystone wakes it (`wake`, once). A hero walking
 * to a gate (GateTarget) enters a portal within `enterRadius` (`portal`), a waystone (`atlas`) or a
 * passage (`passage`) from a tile next to it. Input.travel (picked on the world map) becomes a
 * `waystone` trip. Runs after combat, so this step's damage is already applied.
 */
export function createPortalSystem(def: PortalDef, safe: boolean): (world: IWorld) => void {
  return (world) => {
    const request = Input.portal;
    Input.portal = false;
    const travel = Input.travel;
    Input.travel = null;
    for (const eid of heroQuery(world)) {
      const dead = hasComponent(world, Dead, eid);
      if (travel && !dead) {
        stop(world, eid);
        removeComponent(world, Casting, eid);
        Events.push({ kind: 'waystone', to: travel });
        continue;
      }
      if (!dead) {
        for (const g of gateQuery(world)) {
          if (Gate.kind[g] !== GateKind.Waystone || Gate.awake[g] || !besideGate(eid, g)) continue;
          Gate.awake[g] = 1;
          Events.push({ kind: 'wake' });
        }
      }
      const casting = hasComponent(world, Casting, eid) && Casting.fail[eid] <= 0;
      if (request && safe) {
        Events.push({ kind: 'denied' });
      } else if (request && !dead && !casting) {
        stop(world, eid);
        addComponent(world, Casting, eid);
        Casting.time[eid] = 0;
        Casting.hp[eid] = Health.current[eid];
        Casting.fail[eid] = 0;
        continue;
      }

      if (hasComponent(world, Casting, eid)) {
        if (!casting) {
          Casting.fail[eid] -= FIXED_DT;
          if (Casting.fail[eid] <= 0) removeComponent(world, Casting, eid);
        } else if (
          castInterrupted(
            {
              ordered:
                hasComponent(world, MoveTarget, eid) ||
                hasComponent(world, AttackTarget, eid) ||
                hasComponent(world, GateTarget, eid),
              damaged: Health.current[eid] < Casting.hp[eid],
              dead,
              cancel: request,
            },
            def,
          )
        ) {
          Casting.fail[eid] = CAST_FAIL_FLASH;
        } else {
          Casting.hp[eid] = Health.current[eid];
          Casting.time[eid] += FIXED_DT;
          if (Casting.time[eid] >= def.castTime) {
            removeComponent(world, Casting, eid);
            for (const g of gateQuery(world)) {
              if (Gate.kind[g] === GateKind.Portal) addComponent(world, Dead, g);
            }
            const at = tileCenter({ x: Position.x[eid], y: Position.y[eid] });
            spawnGate(world, GateKind.Portal, at.x, at.y, at);
            Events.push({ kind: 'cast', at });
          }
        }
        continue;
      }

      if (!hasComponent(world, GateTarget, eid) || dead) continue;
      const g = GateTarget.eid[eid];
      if (!hasComponent(world, Gate, g) || hasComponent(world, Dead, g)) {
        removeComponent(world, GateTarget, eid);
        continue;
      }
      const kind = Gate.kind[g];
      const entered =
        kind === GateKind.Portal
          ? Math.hypot(Position.x[g] - Position.x[eid], Position.y[g] - Position.y[eid]) <=
            def.enterRadius
          : besideGate(eid, g);
      if (!entered) continue;
      stop(world, eid);
      if (kind === GateKind.Portal) Events.push({ kind: 'portal' });
      else if (kind === GateKind.Waystone) Events.push({ kind: 'atlas' });
      else Events.push({ kind: 'passage', to: MAP_IDS[Gate.to[g]] });
    }
  };
}
