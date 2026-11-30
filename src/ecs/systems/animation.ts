import { defineQuery, type IWorld } from 'bitecs';
import { clipDuration, clipFrames, ClipId } from '../../assets/manifest';
import { FIXED_DT } from '../../config';
import { directionFromDelta } from '../../map/IsoMath';
import { Position } from '../components/Position';
import { Sprite } from '../components/Sprite';

const spriteQuery = defineQuery([Position, Sprite]);

/**
 * Picks idle/walk by movement, faces the movement direction and advances the clip frame.
 * An attack clip started by combat plays once to the end before idle/walk take over.
 * A clip lasts the same for every unit; units with more frames just play them faster.
 */
export function animationSystem(world: IWorld): void {
  for (const eid of spriteQuery(world)) {
    const unit = Sprite.unit[eid];
    if (Sprite.clip[eid] === ClipId.Attack) {
      const duration = clipDuration(ClipId.Attack);
      Sprite.time[eid] += FIXED_DT;
      if (Sprite.time[eid] < duration) {
        Sprite.frame[eid] = Math.floor(
          (Sprite.time[eid] / duration) * clipFrames(unit, ClipId.Attack),
        );
        continue;
      }
    }

    const dx = Position.x[eid] - Position.prevX[eid];
    const dy = Position.y[eid] - Position.prevY[eid];
    const moving = dx !== 0 || dy !== 0;
    if (moving) Sprite.dir[eid] = directionFromDelta(dx, dy);

    const clip = moving ? ClipId.Walk : ClipId.Idle;
    const duration = clipDuration(clip);
    const frames = clipFrames(unit, clip);
    if (clip !== Sprite.clip[eid]) {
      Sprite.clip[eid] = clip;
      Sprite.time[eid] = 0;
    } else {
      Sprite.time[eid] = (Sprite.time[eid] + FIXED_DT) % duration;
    }
    Sprite.frame[eid] = Math.floor((Sprite.time[eid] / duration) * frames) % frames;
  }
}
