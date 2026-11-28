import { addComponent, defineQuery, hasComponent, removeComponent, type IWorld } from 'bitecs';
import { ClipId, hasClip } from '../../assets/manifest';
import { FIXED_DT } from '../../config';
import { addXp, xpGain, type LevelingDef } from '../../gameplay/Leveling';
import type { Rng } from '../../gameplay/Random';
import { damageTaken, rollDamage } from '../../gameplay/StatCalc';
import type { GameMap } from '../../map/GameMap';
import { directionFromDelta } from '../../map/IsoMath';
import { findPath } from '../../map/Pathfinder';
import { Attack } from '../components/Attack';
import { AttackTarget } from '../components/AttackTarget';
import { CombatStats } from '../components/CombatStats';
import { Dead } from '../components/Dead';
import { Experience } from '../components/Experience';
import { Health } from '../components/Health';
import { MoveTarget } from '../components/MoveTarget';
import { followPath, Path } from '../components/Path';
import { Position } from '../components/Position';
import { Sprite } from '../components/Sprite';
import { XpReward } from '../components/XpReward';

const attackerQuery = defineQuery([Attack]);
const chasingQuery = defineQuery([Position, Attack, AttackTarget]);

/**
 * Walks attackers up to their target, then hits it every `cooldown` seconds until it dies.
 * A target with CombatStats (the hero) takes less by armor; an attacker with them heals by life
 * steal and life on kill, never above its max. A kill by an attacker with Experience (the hero)
 * of a target with XpReward adds experience.
 */
export function createCombatSystem(
  map: GameMap,
  rng: Rng,
  leveling: LevelingDef,
): (world: IWorld) => void {
  return (world) => {
    for (const eid of attackerQuery(world)) {
      Attack.timer[eid] = Math.max(0, Attack.timer[eid] - FIXED_DT);
    }

    for (const eid of chasingQuery(world)) {
      const t = AttackTarget.eid[eid];
      if (!hasComponent(world, Health, t) || hasComponent(world, Dead, t)) {
        removeComponent(world, AttackTarget, eid);
        continue;
      }

      const dx = Position.x[t] - Position.x[eid];
      const dy = Position.y[t] - Position.y[eid];
      if (Math.hypot(dx, dy) > Attack.range[eid]) {
        if (!hasComponent(world, MoveTarget, eid)) {
          const to = { x: Position.x[t], y: Position.y[t] };
          followPath(world, eid, findPath(map, { x: Position.x[eid], y: Position.y[eid] }, to));
        }
        continue;
      }

      removeComponent(world, MoveTarget, eid);
      Path.delete(eid);
      Sprite.dir[eid] = directionFromDelta(dx, dy);
      if (Attack.timer[eid] > 0) continue;

      Attack.timer[eid] = Attack.cooldown[eid];
      if (hasClip(Sprite.unit[eid], ClipId.Attack)) {
        Sprite.clip[eid] = ClipId.Attack;
        Sprite.time[eid] = -FIXED_DT;
      }
      let dealt = rollDamage(Attack.min[eid], Attack.max[eid], rng);
      if (hasComponent(world, CombatStats, t)) {
        dealt = damageTaken(dealt, CombatStats.armor[t], Attack.level[eid]);
      }
      Health.current[t] -= dealt;
      if (Health.current[t] <= 0) addComponent(world, Dead, t);
      if (hasComponent(world, CombatStats, eid)) {
        let heal = (dealt * CombatStats.lifeSteal[eid]) / 100;
        if (Health.current[t] <= 0) heal += CombatStats.lifeOnKill[eid];
        Health.current[eid] = Math.min(Health.max[eid], Health.current[eid] + heal);
      }
      if (
        Health.current[t] <= 0 &&
        hasComponent(world, Experience, eid) &&
        hasComponent(world, XpReward, t)
      ) {
        const gain = xpGain(XpReward.xp[t], Attack.level[t], Experience.level[eid], leveling);
        const p = addXp({ level: Experience.level[eid], xp: Experience.xp[eid] }, gain, leveling);
        Experience.level[eid] = p.level;
        Experience.xp[eid] = p.xp;
      }
      if (Health.current[t] <= 0 || !AttackTarget.repeat[eid]) {
        removeComponent(world, AttackTarget, eid);
      }
    }
  };
}
