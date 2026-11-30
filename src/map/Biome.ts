/** Sprite variant for a blocked tile. */
export interface ObstacleVariant {
  texture: string;
  /** On-screen width in pixels (a tile is TILE_W wide). */
  width: number;
  /** Vertical anchor: the point of the sprite (0 = top, 1 = bottom) placed on the tile's ground spot. */
  anchorY: number;
  /** CSS color multiplied into the texture (placeholder recolors of another biome's art). */
  tint?: string;
}

/** Walkable ground decal scattered over the floor. */
export interface PatchVariant {
  texture: string;
  width: number;
  tint?: string;
}

/** Faction archetype of a biome: the region caption and color on the world map. */
export interface Faction {
  name: string;
  /** `#rrggbb`. */
  color: string;
}

/** Landscape theme of a map, defined in public/assets/data/biomes.json. */
export interface Biome {
  faction?: Faction;
  /** Seamless texture repeated over the whole floor; `tint` is any CSS color. */
  ground: { texture: string; tint: string };
  /**
   * Obstacle sets by tile role (rocks, stones, forest, water, ruins, accent, graves); a generated
   * map fixes the role of every blocked tile, otherwise each connected group uses one set.
   */
  obstacles: Record<string, ObstacleVariant[]>;
  patches?: PatchVariant[];
}

export const BIOMES_URL = 'assets/data/biomes.json';

/** Texture paths in the biome are relative to public/assets/atlases. */
export function atlasPath(texture: string): string {
  return `assets/atlases/${texture}`;
}

export function biomeTextures(biome: Biome): string[] {
  const obstacles = Object.values(biome.obstacles).flat();
  return [
    biome.ground.texture,
    ...obstacles.map((o) => o.texture),
    ...(biome.patches ?? []).map((p) => p.texture),
  ].map(atlasPath);
}
