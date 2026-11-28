import { defineComponent, Types } from 'bitecs';

/** Gate the hero walks to after a click on it; removed by any other click. */
export const GateTarget = defineComponent({
  eid: Types.ui32,
});
