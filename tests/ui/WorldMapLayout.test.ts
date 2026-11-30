import { describe, expect, it } from 'vitest';
import BIOMES from '../../public/assets/data/biomes.json';
import MAPS from '../../public/assets/data/maps.json';
import TERRAIN from '../../public/assets/data/terrain.json';
import type { Biome } from '../../src/map/Biome';
import { parseMaps, type MapId } from '../../src/map/Maps';
import { parseTerrain } from '../../src/map/Terrain';
import {
  worldPins,
  worldRegions,
  worldRoads,
  type WorldMapState,
} from '../../src/ui/WorldMapLayout';

const biomes = BIOMES as Record<string, Biome>;
const maps = parseMaps(MAPS, biomes, parseTerrain(TERRAIN));
const START = new Set<MapId>(['town', 'heath']);
const state = (patch: Partial<WorldMapState> = {}): WorldMapState => ({
  here: 'town',
  awake: START,
  pairAt: null,
  ...patch,
});
const pin = (pins: ReturnType<typeof worldPins>, id: MapId) =>
  pins.find((p) => p.id === id) as ReturnType<typeof worldPins>[number];

describe('worldPins', () => {
  it('in view mode nothing is clickable', () => {
    expect(worldPins(maps, biomes, state(), 'view').some((p) => p.clickable)).toBe(false);
  });

  it('in travel mode the awake pins but the current one are clickable', () => {
    const awake = new Set<MapId>(['town', 'heath', 'wilds']);
    const pins = worldPins(maps, biomes, state({ here: 'heath', awake }), 'travel');
    expect(pins.filter((p) => p.clickable).map((p) => p.id)).toEqual(['town', 'wilds']);
    expect(pin(pins, 'heath').here).toBe(true);
  });

  it('shows sleeping zones as unknown land with the way there', () => {
    const pins = worldPins(maps, biomes, state(), 'view');
    const barrows = pin(pins, 'barrows');
    expect(barrows.look).toBe('unknown');
    expect(barrows.label).toBe('Невідома земля');
    expect(barrows.hint).toBe('Шлях лежить через Пустка');
    expect(pin(pins, 'town').look).toBe('town');
    expect(pin(pins, 'heath')).toMatchObject({ look: 'zone', label: 'Вересовий Діл · Глибина 1' });
    expect(pin(pins, 'heath').color).toBe(biomes.vale.faction?.color);
  });

  it('marks the pin of the portal pair', () => {
    const pins = worldPins(maps, biomes, state({ pairAt: 'heath' }), 'view');
    expect(pins.filter((p) => p.portal).map((p) => p.id)).toEqual(['heath']);
  });
});

describe('worldRoads', () => {
  it('draws roads to sleeping zones dashed', () => {
    const roads = worldRoads(maps, START);
    expect(roads).toContainEqual({ from: 'town', to: 'heath', dashed: false });
    expect(roads).toContainEqual({ from: 'heath', to: 'wilds', dashed: true });
    expect(roads).toContainEqual({ from: 'barrows', to: 'cinders', dashed: true });
    expect(roads.length).toBe(4);
  });
});

describe('worldRegions', () => {
  it('has one region per biome with the faction color; vale known from the start', () => {
    const regions = worldRegions(maps, biomes, START);
    expect(regions.map((r) => r.biome)).toEqual(['vale', 'snow', 'blight', 'cinder']);
    const vale = regions[0];
    expect(vale.known).toBe(true);
    expect(vale.color).toBe(biomes.vale.faction?.color);
    expect(vale.x).toBeCloseTo((maps.town.pin.x + maps.heath.pin.x) / 2);
    expect(regions.find((r) => r.biome === 'cinder')?.known).toBe(false);
  });
});
