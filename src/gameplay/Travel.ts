import type { MapId } from '../map/Maps';

// Pure travel rules between the town and the wilds (no ECS or Pixi, so they are unit-tested).

type Point = { x: number; y: number };

/** Town portal tuning from public/assets/data/portals.json; times in seconds, distances in tiles. */
export interface PortalDef {
  castTime: number;
  enterRadius: number;
  fade: number;
  interruptOnDamage: boolean;
}

export const PORTALS_URL = 'assets/data/portals.json';

function num(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`portals.json: invalid ${path}: ${JSON.stringify(value)}`);
  }
  return value;
}

export function parsePortals(json: unknown): PortalDef {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new Error('portals.json: root must be an object');
  }
  const r = json as Record<string, unknown>;
  if (typeof r.interruptOnDamage !== 'boolean') {
    throw new Error('portals.json: interruptOnDamage must be a boolean');
  }
  return {
    castTime: num(r.castTime, 'castTime'),
    enterRadius: num(r.enterRadius, 'enterRadius'),
    fade: num(r.fade, 'fade'),
    interruptOnDamage: r.interruptOnDamage,
  };
}

/** Center of the tile under `p`. */
export function tileCenter(p: Point): Point {
  return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
}

/** A channel stops on any order, death or a second T; damage stops it only with interruptOnDamage. */
export function castInterrupted(
  s: { ordered: boolean; damaged: boolean; dead: boolean; cancel: boolean },
  def: PortalDef,
): boolean {
  return s.ordered || s.dead || s.cancel || (s.damaged && def.interruptOnDamage);
}

/** Where the hero is and the wilds end of the open portal pair (null = no pair). */
export interface TravelState {
  at: MapId;
  pair: Point | null;
}

export type TravelEvent =
  { kind: 'cast'; at: Point } | { kind: 'portal' } | { kind: 'waystone' } | { kind: 'death' };

/** Fixed points of a map: arrival spot, town portal spot, arrival next to the waystone and its target. */
export interface MapPoints {
  name: string;
  spawn: Point;
  portal: Point | null;
  beside: Point;
  waystoneTo: MapId;
}

export interface Travel {
  state: TravelState;
  to: MapId;
  arrive: Point;
  heal: boolean;
  /** Log line: the name of the map the hero arrives at. */
  log: string;
  /** Remove the portals of the old pair. */
  closePair: boolean;
  /** Wilds end of a new pair; the town end goes to `points.town.portal`. */
  openPair: Point | null;
}

/**
 * Resolves a travel event. A cast or death brings the hero to the town spawn (a cast replaces the
 * pair, a death keeps it); the town portal returns to the pair point and closes the pair; a waystone
 * leads next to the waystone of its target map. Entering the town heals.
 */
export function resolveTravel(
  state: TravelState,
  ev: TravelEvent,
  points: Record<MapId, MapPoints>,
): Travel {
  let to: MapId = 'town';
  let arrive = points.town.spawn;
  let pair = state.pair;
  let closePair = false;
  let openPair: Point | null = null;
  if (ev.kind === 'cast') {
    closePair = state.pair !== null;
    openPair = pair = tileCenter(ev.at);
  } else if (ev.kind === 'portal') {
    to = 'wilds';
    arrive = state.pair ?? points.wilds.beside;
    closePair = state.pair !== null;
    pair = null;
  } else if (ev.kind === 'waystone') {
    to = points[state.at].waystoneTo;
    arrive = points[to].beside;
  }
  return {
    state: { at: to, pair },
    to,
    arrive,
    heal: to === 'town',
    log: points[to].name,
    closePair,
    openPair,
  };
}
