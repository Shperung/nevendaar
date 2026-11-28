import { defineQuery, hasComponent, removeComponent, removeEntity, type IWorld } from 'bitecs';
import { AttackTarget } from '../components/AttackTarget';
import { Casting } from '../components/Casting';
import { Dead } from '../components/Dead';
import { GateTarget } from '../components/GateTarget';
import { Health } from '../components/Health';
import { MoveTarget } from '../components/MoveTarget';
import { Path } from '../components/Path';
import { Player } from '../components/Player';
import { SackItems } from '../components/SackItems';
import { Events } from '../events';

const deadQuery = defineQuery([Dead]);

/**
 * Last step of the frame: the only place entities are removed (AGENTS.md §4).
 * A dead hero is not removed but revives in place with full health and pushes `death`;
 * Game moves it to the town.
 */
export function createCleanupSystem(): (world: IWorld) => void {
  return (world) => {
    for (const eid of deadQuery(world)) {
      Path.delete(eid);
      SackItems.delete(eid);
      if (!hasComponent(world, Player, eid)) {
        removeEntity(world, eid);
        continue;
      }
      for (const c of [Dead, AttackTarget, MoveTarget, Casting, GateTarget]) {
        removeComponent(world, c, eid);
      }
      Health.current[eid] = Health.max[eid];
      Events.push({ kind: 'death' });
    }
  };
}
