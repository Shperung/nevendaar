// Location templates and terrain structures from public/assets/data/terrain.json (no Pixi, unit-tested).

export type Side = 'N' | 'E' | 'S' | 'W';

/** A structure placed `count` [min, max] times. */
export interface StructureRef {
  id: string;
  count: [number, number];
}

/** Biome-independent layout of a generated location (TerrainGen). */
export interface TerrainTemplate {
  size: { w: number; h: number };
  /** Side of the entrance; the exit is near the opposite side. */
  entry: Side;
  border: { size: number; wobble: number };
  road: { width: number; wiggle: number };
  rivers: { width: number }[];
  structures: StructureRef[];
  /** Lone obstacles: `density` × noise per free tile, role by weight; `patches` = decal noise threshold. */
  scatter: { density: number; roles: Record<string, number>; patches: number };
  /** Allowed walkable share [min, max]; outside it the map is regenerated with the next seed. */
  walkable: [number, number];
  packs: { per1000: number };
}

/** Legend cell: a tile role with the chance to become an obstacle, or forced floor. */
export interface StampCell {
  role: string;
  chance: number;
}

/** ASCII stamp: legend char → role (`floor` = forced floor), space = leave the tile alone. */
export interface Structure {
  tags: string[];
  legend: Record<string, StampCell>;
  rows: string[];
}

export interface TerrainData {
  templates: Record<string, TerrainTemplate>;
  /** Biome id → structures added to every template in that biome. */
  accents: Record<string, StructureRef[]>;
  structures: Record<string, Structure>;
}

export const TERRAIN_URL = 'assets/data/terrain.json';
export const FLOOR = 'floor';
const SIDES: readonly Side[] = ['N', 'E', 'S', 'W'];

function fail(message: string): never {
  throw new Error(`terrain.json: ${message}`);
}

function obj(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${path} must be an object`);
  }
  return value as Record<string, unknown>;
}

function num(value: unknown, path: string, min = 0, max = Infinity): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(`invalid ${path}: ${JSON.stringify(value)}`);
  }
  return value;
}

function range(value: unknown, path: string, max = Infinity): [number, number] {
  if (!Array.isArray(value) || value.length !== 2) fail(`${path} must be [min, max]`);
  const r: [number, number] = [
    num(value[0], `${path}[0]`, 0, max),
    num(value[1], `${path}[1]`, 0, max),
  ];
  if (r[0] > r[1]) fail(`${path}: min ${r[0]} > max ${r[1]}`);
  return r;
}

function refs(value: unknown, path: string, structures: Record<string, unknown>): StructureRef[] {
  if (!Array.isArray(value)) fail(`${path} must be an array`);
  return value.map((v, i) => {
    const e = obj(v, `${path}[${i}]`);
    if (typeof e.id !== 'string' || !structures[e.id]) {
      fail(`unknown structure ${path}[${i}]: ${JSON.stringify(e.id)}`);
    }
    return { id: e.id, count: range(e.count, `${path}[${i}].count`) };
  });
}

function parseStructure(id: string, value: unknown): Structure {
  const e = obj(value, `structures.${id}`);
  const legend: Record<string, StampCell> = {};
  for (const [c, v] of Object.entries(obj(e.legend, `structures.${id}.legend`))) {
    const path = `structures.${id}.legend["${c}"]`;
    if (typeof v === 'string') {
      legend[c] = { role: v, chance: 1 };
    } else {
      const cell = obj(v, path);
      if (typeof cell.role !== 'string') fail(`${path}.role must be a string`);
      legend[c] = { role: cell.role, chance: num(cell.chance, `${path}.chance`, 0, 1) };
    }
  }
  const rows = e.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.some((r) => typeof r !== 'string')) {
    fail(`structures.${id}.rows must be a non-empty array of strings`);
  }
  const width = (rows[0] as string).length;
  rows.forEach((r: string, i) => {
    if (r.length !== width)
      fail(`structures.${id}.rows[${i}] is ${r.length} wide, expected ${width}`);
    for (const c of r) {
      if (c !== ' ' && !legend[c]) fail(`structures.${id}.rows[${i}]: "${c}" is not in the legend`);
    }
  });
  const tags = e.tags ?? [];
  if (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string')) {
    fail(`structures.${id}.tags must be an array of strings`);
  }
  return { tags: tags as string[], legend, rows: rows as string[] };
}

function parseTemplate(
  id: string,
  value: unknown,
  structures: Record<string, unknown>,
): TerrainTemplate {
  const p = `templates.${id}`;
  const e = obj(value, p);
  const size = obj(e.size, `${p}.size`);
  const border = obj(e.border, `${p}.border`);
  const road = obj(e.road, `${p}.road`);
  const scatter = obj(e.scatter, `${p}.scatter`);
  const packs = obj(e.packs, `${p}.packs`);
  if (!SIDES.includes(e.entry as Side)) fail(`invalid ${p}.entry: ${JSON.stringify(e.entry)}`);
  if (!Array.isArray(e.rivers)) fail(`${p}.rivers must be an array`);
  const roles: Record<string, number> = {};
  for (const [role, w] of Object.entries(obj(scatter.roles, `${p}.scatter.roles`))) {
    roles[role] = num(w, `${p}.scatter.roles.${role}`);
  }
  return {
    size: { w: num(size.w, `${p}.size.w`, 32), h: num(size.h, `${p}.size.h`, 32) },
    entry: e.entry as Side,
    border: {
      size: num(border.size, `${p}.border.size`, 1),
      wobble: num(border.wobble, `${p}.border.wobble`),
    },
    road: {
      width: num(road.width, `${p}.road.width`, 1),
      wiggle: num(road.wiggle, `${p}.road.wiggle`),
    },
    rivers: e.rivers.map((r, i) => ({
      width: num(obj(r, `${p}.rivers[${i}]`).width, `${p}.rivers[${i}].width`, 1),
    })),
    structures: refs(e.structures, `${p}.structures`, structures),
    scatter: {
      density: num(scatter.density, `${p}.scatter.density`, 0, 1),
      roles,
      patches: num(scatter.patches, `${p}.scatter.patches`, 0, 1),
    },
    walkable: range(e.walkable, `${p}.walkable`, 1),
    packs: { per1000: num(packs.per1000, `${p}.packs.per1000`) },
  };
}

/** Validates terrain.json: equal-width stamps with known legend chars, known structure ids, ranges. */
export function parseTerrain(json: unknown): TerrainData {
  const root = obj(json, 'root');
  const rawStructures = obj(root.structures, 'structures');
  const structures: Record<string, Structure> = {};
  for (const [id, s] of Object.entries(rawStructures)) structures[id] = parseStructure(id, s);
  const templates: Record<string, TerrainTemplate> = {};
  for (const [id, t] of Object.entries(obj(root.templates, 'templates'))) {
    templates[id] = parseTemplate(id, t, rawStructures);
  }
  const accents: Record<string, StructureRef[]> = {};
  for (const [biome, list] of Object.entries(obj(root.accents, 'accents'))) {
    accents[biome] = refs(list, `accents.${biome}`, rawStructures);
  }
  return { templates, accents, structures };
}

/** Obstacle roles a structure needs (forced floor excluded). */
export function structureRoles(s: Structure): string[] {
  return [...new Set(Object.values(s.legend).map((c) => c.role))].filter((r) => r !== FLOOR);
}

export interface StampOffset {
  dx: number;
  dy: number;
  /** `floor` or an obstacle role. */
  kind: string;
  chance: number;
}

/**
 * Stamp cells as offsets from its middle char, mirrored (dx → −dx) and then turned `rot` × 90°
 * clockwise in tile space ((dx, dy) → (−dy, dx)); spaces are skipped.
 */
export function stampCells(s: Structure, rot: number, mirror: boolean): StampOffset[] {
  const cx = Math.floor(s.rows[0].length / 2);
  const cy = Math.floor(s.rows.length / 2);
  const cells: StampOffset[] = [];
  s.rows.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c === ' ') return;
      let dx = mirror ? cx - x : x - cx;
      let dy = y - cy;
      for (let i = 0; i < ((rot % 4) + 4) % 4; i++) [dx, dy] = [-dy, dx];
      const { role, chance } = s.legend[c];
      // `+ 0` turns −0 into 0, so equal offsets compare equal.
      cells.push({ dx: dx + 0, dy: dy + 0, kind: role, chance });
    });
  });
  return cells;
}
