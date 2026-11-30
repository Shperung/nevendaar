// Pure content of the world map window: pins, roads and regions (no DOM or Pixi, so it is unit-tested).
import type { Biome } from '../map/Biome';
import { MAP_IDS, type MapDef, type MapId } from '../map/Maps';

/** `view`: Tab / medallion, nothing clickable. `travel`: opened from a waystone. */
export type WorldMapMode = 'view' | 'travel';

export interface WorldMapState {
  /** Location of the hero. */
  here: MapId;
  /** Locations whose waystone is awake (the town always is). */
  awake: ReadonlySet<MapId>;
  /** Location of the far end of the open portal pair. */
  pairAt: MapId | null;
}

export interface WorldPin {
  id: MapId;
  /** Fractions of the picture size. */
  x: number;
  y: number;
  look: 'town' | 'zone' | 'unknown';
  here: boolean;
  /** The return portal of the pair stands here. */
  portal: boolean;
  clickable: boolean;
  label: string;
  hint: string;
  /** Region color (#rrggbb). */
  color: string;
}

export interface WorldRoad {
  from: MapId;
  to: MapId;
  /** Leads to a sleeping location. */
  dashed: boolean;
}

export interface WorldRegion {
  biome: string;
  /** Faction name. */
  name: string;
  color: string;
  /** Center: the mean of the biome's pins. */
  x: number;
  y: number;
  /** Any location of the biome is awake. */
  known: boolean;
}

const FALLBACK_COLOR = '#808080';
type Maps = Record<MapId, MapDef>;
type Biomes = Record<string, Biome>;

/** Zone whose exit passage leads to `id` (the way there), or null. */
function before(maps: Maps, id: MapId): MapId | null {
  return MAP_IDS.find((m) => maps[m].exit?.to === id) ?? null;
}

export function worldPins(
  maps: Maps,
  biomes: Biomes,
  s: WorldMapState,
  mode: WorldMapMode,
): WorldPin[] {
  return MAP_IDS.map((id) => {
    const def = maps[id];
    const awake = id === 'town' || s.awake.has(id);
    const via = before(maps, id);
    const known = def.depth === null ? def.name : `${def.name} · Глибина ${def.depth}`;
    return {
      id,
      x: def.pin.x,
      y: def.pin.y,
      look: def.safe ? 'town' : awake ? 'zone' : 'unknown',
      here: id === s.here,
      portal: id === s.pairAt,
      clickable: mode === 'travel' && awake && id !== s.here,
      label: awake ? known : 'Невідома земля',
      hint: awake ? '' : via ? `Шлях лежить через ${maps[via].name}` : '',
      color: biomes[def.biome]?.faction?.color ?? FALLBACK_COLOR,
    };
  });
}

/** From the town to each unlocked zone, then along every exit passage. */
export function worldRoads(maps: Maps, awake: ReadonlySet<MapId>): WorldRoad[] {
  const roads: WorldRoad[] = [];
  for (const id of MAP_IDS) {
    const def = maps[id];
    if (def.unlocked) roads.push({ from: 'town', to: id, dashed: !awake.has(id) });
    if (def.exit) roads.push({ from: id, to: def.exit.to, dashed: !awake.has(def.exit.to) });
  }
  return roads;
}

/** One region per biome, in the order the biomes first appear in MAP_IDS. */
export function worldRegions(maps: Maps, biomes: Biomes, awake: ReadonlySet<MapId>): WorldRegion[] {
  const groups = new Map<string, MapId[]>();
  for (const id of MAP_IDS) {
    const b = maps[id].biome;
    groups.set(b, [...(groups.get(b) ?? []), id]);
  }
  return [...groups].map(([biome, ids]) => ({
    biome,
    name: biomes[biome]?.faction?.name ?? '',
    color: biomes[biome]?.faction?.color ?? FALLBACK_COLOR,
    x: ids.reduce((s, id) => s + maps[id].pin.x, 0) / ids.length,
    y: ids.reduce((s, id) => s + maps[id].pin.y, 0) / ids.length,
    known: ids.some((id) => id === 'town' || awake.has(id)),
  }));
}
