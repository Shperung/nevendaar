/** Unit names; `Sprite.unit` stores an index into this list. */
export const UNITS = ['hero', 'skeleton', 'necro_warrior', 'zombie', 'dracolich'] as const;

/**
 * Per-unit art: `size` multiplies the on-screen height (sprite, shadow, health bar, click box);
 * `bodyH` is the body height in frame pixels for frames with headroom (tools/alignFrames.ts),
 * otherwise the whole frame height is the body; `frames` overrides the clip frame counts of CLIPS
 * (3D-rendered units have more), the clip duration stays the same.
 */
const UNIT_ART: Partial<
  Record<
    (typeof UNITS)[number],
    { size: number; bodyH?: number; frames?: Partial<Record<ClipName, number>> }
  >
> = {
  hero: { size: 1, frames: { walk: 8, attack: 8 } },
  skeleton: { size: 1, bodyH: 146, frames: { walk: 12, attack: 12 } },
  dracolich: { size: 1.8, bodyH: 160 },
};

type ClipName = (typeof CLIPS)[number]['name'];

export function unitSize(unit: number): number {
  return UNIT_ART[UNITS[unit]]?.size ?? 1;
}

export function unitBodyH(unit: number): number | undefined {
  return UNIT_ART[UNITS[unit]]?.bodyH;
}

export const UnitId = {
  Hero: UNITS.indexOf('hero'),
  Skeleton: UNITS.indexOf('skeleton'),
  NecroWarrior: UNITS.indexOf('necro_warrior'),
  Zombie: UNITS.indexOf('zombie'),
  Dracolich: UNITS.indexOf('dracolich'),
} as const;

/** Animation clips; `Sprite.clip` stores an index into this list. `units` limits who has the frames. */
export const CLIPS = [
  { name: 'idle', frames: 1, fps: 1 },
  { name: 'walk', frames: 4, fps: 8 },
  { name: 'attack', frames: 4, fps: 10 },
] as const;

export const ClipId = { Idle: 0, Walk: 1, Attack: 2 } as const;

/** Frame count of the clip for the unit. */
export function clipFrames(unit: number, clip: number): number {
  const c = CLIPS[clip];
  return UNIT_ART[UNITS[unit]]?.frames?.[c.name] ?? c.frames;
}

/** Clip length in seconds, the same for every unit. */
export function clipDuration(clip: number): number {
  return CLIPS[clip].frames / CLIPS[clip].fps;
}

/** Whether the unit has frames for the clip. */
export function hasClip(unit: number, clip: number): boolean {
  const c = CLIPS[clip];
  return !('units' in c) || (c.units as readonly string[]).includes(UNITS[unit]);
}

/** Texture alias following the atlas naming `{unit}_{anim}_{dir}_{frame}`. */
export function frameAlias(unit: number, anim: string, dir: number, frame: number): string {
  return `${UNITS[unit]}_${anim}_${dir}_${String(frame).padStart(2, '0')}`;
}

const DIRS = [0, 1, 2, 3, 4, 5, 6, 7];

/** Units packed by tools/pack_atlas.ts into `{unit}.json`; the rest load one PNG per frame. */
const ATLAS_UNITS: readonly string[] = ['hero', 'skeleton', 'necro_warrior', 'zombie', 'dracolich'];

/** Side panel textures in public/assets/ui/ (built by tools/uiArt.ts); the stone tile is a .jpg. */
export const UI_ART = [
  'panel_stone',
  'panel_edge',
  'panel_band',
  'panel_crown',
  'frame_minimap',
  'panel_niche',
  'frame_portrait',
  'parchment',
  'panel_depth',
  'panel_dial',
  'gem_mount',
  'panel_finial',
  'medallion_normal',
  'medallion_hover',
  'medallion_pressed',
  'medallion_disabled',
  ...[
    'menu',
    'bell',
    'fullscreen',
    'collapse',
    'helmet',
    'sack',
    'book',
    'scroll',
    'compass',
    'flask',
    'sword',
    'portal',
  ].map((n) => `icon_${n}`),
];

export function uiAlias(name: string): string {
  return `ui_${name}`;
}

export const manifest = {
  bundles: [
    {
      name: 'game',
      assets: [
        { alias: 'gold_pouch', src: 'assets/atlases/loot/gold_pouch.png' },
        ...UI_ART.map((name) => ({
          alias: uiAlias(name),
          src: `assets/ui/${name}.${name === 'panel_stone' ? 'jpg' : 'png'}`,
          // Drawn at 0.35–0.7 of the file size, so mipmaps keep fine detail from shimmering.
          data: { autoGenerateMipmaps: true },
        })),
        ...UNITS.flatMap((name, unit) =>
          ATLAS_UNITS.includes(name)
            ? [{ alias: `${name}_atlas`, src: `assets/atlases/${name}.json` }]
            : CLIPS.filter((_, clip) => hasClip(unit, clip)).flatMap((clip) =>
                DIRS.flatMap((dir) =>
                  Array.from({ length: clipFrames(unit, CLIPS.indexOf(clip)) }, (_, frame) => {
                    const alias = frameAlias(unit, clip.name, dir, frame);
                    return { alias, src: `assets/atlases/${alias}.png` };
                  }),
                ),
              ),
        ),
      ],
    },
  ],
};
