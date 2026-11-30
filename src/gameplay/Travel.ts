import type { MapId } from '../map/Maps';

// Pure travel rules between locations (no ECS or Pixi, so they are unit-tested).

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

/** Where the hero is and the far end of the open portal pair: its map and point (null = no pair). */
export interface TravelState {
  at: MapId;
  pair: { at: MapId; p: Point } | null;
}

export type TravelEvent =
  | { kind: 'cast'; at: Point }
  | { kind: 'portal' }
  | { kind: 'waystone'; to: MapId }
  | { kind: 'passage'; to: MapId }
  | { kind: 'death' };

/**
 * Fixed points of a map: arrival spot, town portal spot, arrival next to the waystone and next to
 * each passage, keyed by the map that passage leads to.
 */
export interface MapPoints {
  name: string;
  spawn: Point;
  portal: Point | null;
  beside: Point;
  passages: Partial<Record<MapId, Point>>;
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
  /** Far end of a new pair (in `state.pair.at`); the town end goes to the town `portal` point. */
  openPair: Point | null;
}

/**
 * Resolves a travel event. A cast or death brings the hero to the town spawn (a cast replaces the
 * pair, a death keeps it); the town portal returns to the pair point and closes the pair (a portal
 * entered outside the town leads back to the town spawn); a waystone leads next to the waystone of
 * the picked map; a passage leads next to the target's passage back here, or its waystone if it has
 * none. Entering the town heals. `points` may build the target location on first use.
 */
export function resolveTravel(
  state: TravelState,
  ev: TravelEvent,
  points: (id: MapId) => MapPoints,
): Travel {
  let to: MapId = 'town';
  let arrive: Point | null = null;
  let pair = state.pair;
  let closePair = false;
  let openPair: Point | null = null;
  if (ev.kind === 'cast') {
    closePair = state.pair !== null;
    openPair = tileCenter(ev.at);
    pair = { at: state.at, p: openPair };
  } else if (ev.kind === 'portal') {
    if (state.at === 'town' && state.pair) {
      to = state.pair.at;
      arrive = state.pair.p;
    }
    closePair = state.pair !== null;
    pair = null;
  } else if (ev.kind === 'waystone') {
    to = ev.to;
    arrive = points(to).beside;
  } else if (ev.kind === 'passage') {
    to = ev.to;
    const target = points(to);
    arrive = target.passages[state.at] ?? target.beside;
  }
  const target = points(to);
  return {
    state: { at: to, pair },
    to,
    arrive: arrive ?? target.spawn,
    heal: to === 'town',
    log: target.name,
    closePair,
    openPair,
  };
}
