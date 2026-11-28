import { defineComponent, Types } from 'bitecs';

/**
 * Town portal channel: `time` elapsed (s), `hp` health at the last step (a drop is damage),
 * `fail` > 0 while the interrupted ring flashes red (s left); the channel is idle then.
 */
export const Casting = defineComponent({
  time: Types.f32,
  hp: Types.f32,
  fail: Types.f32,
});
