import { describe, expect, it } from 'vitest';
import PORTALS from '../../public/assets/data/portals.json';
import {
  castInterrupted,
  parsePortals,
  resolveTravel,
  tileCenter,
  type MapPoints,
} from '../../src/gameplay/Travel';
import type { MapId } from '../../src/map/Maps';

const DEF = parsePortals(PORTALS);
const zone = (name: string, n: number, passages: MapPoints['passages']): MapPoints => ({
  name,
  spawn: { x: n + 0.5, y: n + 0.5 },
  portal: null,
  beside: { x: n + 0.5, y: n + 0.5 },
  passages,
});
const POINTS: Record<MapId, MapPoints> = {
  town: {
    name: 'Притулок',
    spawn: { x: 16.5, y: 10.5 },
    portal: { x: 15.5, y: 9.5 },
    beside: { x: 15.5, y: 17.5 },
    passages: {},
  },
  heath: zone('Вересовий Діл', 10, { wilds: { x: 100.5, y: 50.5 } }),
  wilds: zone('Пустка', 20, { heath: { x: 26.5, y: 20.5 }, barrows: { x: 120.5, y: 50.5 } }),
  barrows: zone('Тлінні Кургани', 30, {
    wilds: { x: 36.5, y: 30.5 },
    cinders: { x: 120.5, y: 40.5 },
  }),
  cinders: zone('Згарище', 40, {}),
};
const points = (id: MapId) => POINTS[id];

describe('parsePortals', () => {
  it('reads the real file', () => {
    expect(DEF).toEqual({ castTime: 3, enterRadius: 0.8, fade: 0.4, interruptOnDamage: true });
  });

  it('rejects a negative castTime and a non-numeric enterRadius', () => {
    expect(() => parsePortals({ ...PORTALS, castTime: -1 })).toThrow(/^portals\.json: .*castTime/);
    expect(() => parsePortals({ ...PORTALS, enterRadius: 'far' })).toThrow(
      /^portals\.json: .*enterRadius/,
    );
  });
});

describe('tileCenter', () => {
  it('snaps to the center of the tile', () => {
    expect(tileCenter({ x: 3.9, y: 7.1 })).toEqual({ x: 3.5, y: 7.5 });
  });
});

describe('castInterrupted', () => {
  const none = { ordered: false, damaged: false, dead: false, cancel: false };

  it('stops on an order, death or cancel', () => {
    expect(castInterrupted({ ...none, ordered: true }, DEF)).toBe(true);
    expect(castInterrupted({ ...none, dead: true }, DEF)).toBe(true);
    expect(castInterrupted({ ...none, cancel: true }, DEF)).toBe(true);
    expect(castInterrupted(none, DEF)).toBe(false);
  });

  it('stops on damage only with interruptOnDamage', () => {
    expect(castInterrupted({ ...none, damaged: true }, DEF)).toBe(true);
    expect(castInterrupted({ ...none, damaged: true }, { ...DEF, interruptOnDamage: false })).toBe(
      false,
    );
  });
});

describe('resolveTravel', () => {
  it('a cast in the barrows goes to the town spawn, heals and opens a pair there', () => {
    const r = resolveTravel(
      { at: 'barrows', pair: null },
      { kind: 'cast', at: { x: 40.2, y: 50.9 } },
      points,
    );
    expect(r.to).toBe('town');
    expect(r.arrive).toEqual(POINTS.town.spawn);
    expect(r.heal).toBe(true);
    expect(r.state).toEqual({ at: 'town', pair: { at: 'barrows', p: { x: 40.5, y: 50.5 } } });
    expect(r.openPair).toEqual({ x: 40.5, y: 50.5 });
    expect(r.closePair).toBe(false);
    expect(r.log).toBe('Притулок');
  });

  it('a second cast in another zone closes the old pair and opens a new one', () => {
    const r = resolveTravel(
      { at: 'wilds', pair: { at: 'barrows', p: { x: 1.5, y: 1.5 } } },
      { kind: 'cast', at: { x: 9.5, y: 9.5 } },
      points,
    );
    expect(r.closePair).toBe(true);
    expect(r.state.pair).toEqual({ at: 'wilds', p: { x: 9.5, y: 9.5 } });
  });

  it('the town portal returns to the pair point in its zone and closes the pair, no heal', () => {
    const r = resolveTravel(
      { at: 'town', pair: { at: 'barrows', p: { x: 40.5, y: 50.5 } } },
      { kind: 'portal' },
      points,
    );
    expect(r.to).toBe('barrows');
    expect(r.arrive).toEqual({ x: 40.5, y: 50.5 });
    expect(r.state).toEqual({ at: 'barrows', pair: null });
    expect(r.closePair).toBe(true);
    expect(r.heal).toBe(false);
    expect(r.log).toBe('Тлінні Кургани');
  });

  it('a portal entered outside the town leads to the town spawn and closes the pair', () => {
    const r = resolveTravel(
      { at: 'wilds', pair: { at: 'wilds', p: { x: 4.5, y: 4.5 } } },
      { kind: 'portal' },
      points,
    );
    expect(r.to).toBe('town');
    expect(r.arrive).toEqual(POINTS.town.spawn);
    expect(r.closePair).toBe(true);
    expect(r.state.pair).toBeNull();
  });

  it('a waystone leads next to the waystone of the picked map and keeps the pair', () => {
    const pair = { at: 'barrows' as const, p: { x: 40.5, y: 50.5 } };
    const r = resolveTravel({ at: 'town', pair }, { kind: 'waystone', to: 'wilds' }, points);
    expect(r.to).toBe('wilds');
    expect(r.arrive).toEqual(POINTS.wilds.beside);
    expect(r.state.pair).toBe(pair);
    expect(r.closePair).toBe(false);
    expect(r.heal).toBe(false);
  });

  it('a waystone into the town heals', () => {
    const r = resolveTravel({ at: 'wilds', pair: null }, { kind: 'waystone', to: 'town' }, points);
    expect(r.to).toBe('town');
    expect(r.arrive).toEqual(POINTS.town.beside);
    expect(r.heal).toBe(true);
  });

  it('a passage leads next to the target passage back here, or its waystone', () => {
    const fwd = resolveTravel(
      { at: 'wilds', pair: null },
      { kind: 'passage', to: 'barrows' },
      points,
    );
    expect(fwd.to).toBe('barrows');
    expect(fwd.arrive).toEqual({ x: 36.5, y: 30.5 });
    expect(fwd.heal).toBe(false);
    const back = resolveTravel(
      { at: 'barrows', pair: null },
      { kind: 'passage', to: 'wilds' },
      points,
    );
    expect(back.arrive).toEqual({ x: 120.5, y: 50.5 });
    const none = resolveTravel(
      { at: 'barrows', pair: null },
      { kind: 'passage', to: 'cinders' },
      points,
    );
    expect(none.arrive).toEqual(POINTS.cinders.beside);
  });

  it('death in a zone brings the hero to the town spawn, heals and keeps the pair', () => {
    const pair = { at: 'wilds' as const, p: { x: 40.5, y: 50.5 } };
    const r = resolveTravel({ at: 'wilds', pair }, { kind: 'death' }, points);
    expect(r.to).toBe('town');
    expect(r.arrive).toEqual(POINTS.town.spawn);
    expect(r.heal).toBe(true);
    expect(r.state).toEqual({ at: 'town', pair });
    expect(r.closePair).toBe(false);
    expect(r.openPair).toBeNull();
  });

  it('builds only the target location', () => {
    const asked: MapId[] = [];
    resolveTravel({ at: 'heath', pair: null }, { kind: 'passage', to: 'wilds' }, (id) => {
      asked.push(id);
      return POINTS[id];
    });
    expect(new Set(asked)).toEqual(new Set(['wilds']));
  });
});
