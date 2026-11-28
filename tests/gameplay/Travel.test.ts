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
const POINTS: Record<MapId, MapPoints> = {
  town: {
    name: 'Притулок',
    spawn: { x: 16.5, y: 10.5 },
    portal: { x: 15.5, y: 9.5 },
    beside: { x: 15.5, y: 17.5 },
    waystoneTo: 'wilds',
  },
  wilds: {
    name: 'Пустка',
    spawn: { x: 167.5, y: 166.5 },
    portal: null,
    beside: { x: 167.5, y: 166.5 },
    waystoneTo: 'town',
  },
};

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
  it('a cast in the wilds goes to the town spawn, heals and opens a pair', () => {
    const r = resolveTravel(
      { at: 'wilds', pair: null },
      { kind: 'cast', at: { x: 40.2, y: 50.9 } },
      POINTS,
    );
    expect(r.to).toBe('town');
    expect(r.arrive).toEqual(POINTS.town.spawn);
    expect(r.heal).toBe(true);
    expect(r.state).toEqual({ at: 'town', pair: { x: 40.5, y: 50.5 } });
    expect(r.openPair).toEqual({ x: 40.5, y: 50.5 });
    expect(r.closePair).toBe(false);
    expect(r.log).toBe('Притулок');
  });

  it('a second cast closes the old pair and opens a new one', () => {
    const r = resolveTravel(
      { at: 'wilds', pair: { x: 1.5, y: 1.5 } },
      { kind: 'cast', at: { x: 9.5, y: 9.5 } },
      POINTS,
    );
    expect(r.closePair).toBe(true);
    expect(r.state.pair).toEqual({ x: 9.5, y: 9.5 });
  });

  it('the town portal returns to the pair point and closes the pair, no heal', () => {
    const r = resolveTravel({ at: 'town', pair: { x: 40.5, y: 50.5 } }, { kind: 'portal' }, POINTS);
    expect(r.to).toBe('wilds');
    expect(r.arrive).toEqual({ x: 40.5, y: 50.5 });
    expect(r.state).toEqual({ at: 'wilds', pair: null });
    expect(r.closePair).toBe(true);
    expect(r.heal).toBe(false);
    expect(r.log).toBe('Пустка');
  });

  it('the town waystone leads next to the wilds waystone and keeps the pair', () => {
    const pair = { x: 40.5, y: 50.5 };
    const r = resolveTravel({ at: 'town', pair }, { kind: 'waystone' }, POINTS);
    expect(r.to).toBe('wilds');
    expect(r.arrive).toEqual(POINTS.wilds.beside);
    expect(r.state.pair).toBe(pair);
    expect(r.closePair).toBe(false);
    expect(r.heal).toBe(false);
  });

  it('the wilds waystone leads next to the town waystone and heals', () => {
    const r = resolveTravel({ at: 'wilds', pair: null }, { kind: 'waystone' }, POINTS);
    expect(r.to).toBe('town');
    expect(r.arrive).toEqual(POINTS.town.beside);
    expect(r.heal).toBe(true);
  });

  it('death in the wilds brings the hero to the town spawn, heals and keeps the pair', () => {
    const pair = { x: 40.5, y: 50.5 };
    const r = resolveTravel({ at: 'wilds', pair }, { kind: 'death' }, POINTS);
    expect(r.to).toBe('town');
    expect(r.arrive).toEqual(POINTS.town.spawn);
    expect(r.heal).toBe(true);
    expect(r.state).toEqual({ at: 'town', pair });
    expect(r.closePair).toBe(false);
    expect(r.openPair).toBeNull();
  });
});
