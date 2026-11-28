import { addComponent, defineQuery, hasComponent, Not, removeComponent, type IWorld } from 'bitecs';
import { CAST_FAIL_FLASH, FIXED_DT } from '../../config';
import { castInterrupted, tileCenter, type PortalDef } from '../../gameplay/Travel';
import { Input } from '../../core/Input';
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

/**
 * Town portal channel and gate entry. Input.portal starts the channel (the hero stops) or cancels it;
 * on a safe map it only pushes `denied`. An order, damage (per def) or death interrupts it; after
 * `castTime` the old return portal dies, a new one opens on the hero's tile center and `cast` is
 * pushed. A hero walking to a gate (GateTarget) enters a portal within `enterRadius` and a waystone
 * from a tile next to it. Runs after combat, so this step's damage is already applied.
 */
export function createPortalSystem(def: PortalDef, safe: boolean): (world: IWorld) => void {
  return (world) => {
    const request = Input.portal;
    Input.portal = false;
    for (const eid of heroQuery(world)) {
      const dead = hasComponent(world, Dead, eid);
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
      const portal = Gate.kind[g] === GateKind.Portal;
      const entered = portal
        ? Math.hypot(Position.x[g] - Position.x[eid], Position.y[g] - Position.y[eid]) <=
          def.enterRadius
        : Math.max(
            Math.abs(Math.floor(Position.x[g]) - Math.floor(Position.x[eid])),
            Math.abs(Math.floor(Position.y[g]) - Math.floor(Position.y[eid])),
          ) <= 1;
      if (!entered) continue;
      stop(world, eid);
      Events.push({ kind: portal ? 'portal' : 'waystone' });
    }
  };
}
