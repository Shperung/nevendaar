import { describe, expect, it } from 'vitest';
import BIOMES from '../../public/assets/data/biomes.json';
import { biomeTextures, type Biome } from '../../src/map/Biome';

const biomes = BIOMES as Record<string, Biome>;
// Vite lists the matching files at build time (no Node fs types in this project); nothing is loaded.
const FILES = new Set(
  Object.keys(import.meta.glob('/public/assets/atlases/**/*.{png,jpg}')).map((p) =>
    p.replace('/public/', ''),
  ),
);

describe('biomes.json', () => {
  it('points every texture at an existing file in public/', () => {
    expect(FILES.size).toBeGreaterThan(0);
    for (const biome of Object.values(biomes)) {
      for (const path of biomeTextures(biome)) expect(FILES.has(path), path).toBe(true);
    }
  });

  it('gives every biome the shared roles and a faction with a #rrggbb color', () => {
    for (const [id, biome] of Object.entries(biomes)) {
      for (const role of ['rocks', 'stones', 'forest', 'water', 'ruins']) {
        expect(biome.obstacles[role]?.length, `${id}.${role}`).toBeGreaterThan(0);
      }
      expect(biome.faction?.name).toBeTruthy();
      expect(biome.faction?.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('has the biome accents: blight accent and graves, cinder accent', () => {
    expect(biomes.blight.obstacles.accent).toBeDefined();
    expect(biomes.blight.obstacles.graves).toBeDefined();
    expect(biomes.cinder.obstacles.accent).toBeDefined();
  });

  it('lists patch textures with the obstacles', () => {
    const b: Biome = {
      ground: { texture: 'g.jpg', tint: '#fff' },
      obstacles: { rocks: [{ texture: 'r.png', width: 1, anchorY: 1 }] },
      patches: [{ texture: 'p.png', width: 1 }],
    };
    expect(biomeTextures(b)).toEqual([
      'assets/atlases/g.jpg',
      'assets/atlases/r.png',
      'assets/atlases/p.png',
    ]);
  });
});
