import { mulberry32, type Rng } from '../gameplay/Random';
import type { GameMap, Tile } from './GameMap';
import {
  FLOOR,
  stampCells,
  structureRoles,
  type Side,
  type TerrainData,
  type TerrainTemplate,
} from './Terrain';

// "Field + structures" location generator (design.md, algorithm A). Pure TS, unit-tested.

export interface GeneratedLocation {
  /** Every blocked tile has its role in `sets`; `patches` are walkable decal tiles. */
  map: GameMap;
  /** Tile centers of the waystone, the forward passage and the passage back (all left walkable). */
  entrance: Tile;
  exit: Tile;
  back: Tile;
  /** Centers of `lair` structures (walkable). */
  lairs: Tile[];
}

/** Radius of the floor kept free around every gate (tiles). */
const GATE_CLEARANCE = 4;
/** Distance along the entry side between the waystone and the passage back. */
const BACK_OFFSET = 6;
/** Node spacing of the value noise (tiles). */
const NOISE_STEP = 8;
const PLACE_TRIES = 30;
const MAX_ATTEMPTS = 5;

/**
 * Smooth 2D value noise in [0, 1): random values on a grid every NOISE_STEP tiles, blended with a
 * cosine curve, so neighboring tiles get similar values (obstacles come in clumps, not salt).
 */
function valueNoise(rng: Rng, w: number, h: number): (x: number, y: number) => number {
  const cols = Math.ceil(w / NOISE_STEP) + 2;
  const rows = Math.ceil(h / NOISE_STEP) + 2;
  const nodes = Array.from({ length: cols * rows }, () => rng());
  const smooth = (t: number) => (1 - Math.cos(t * Math.PI)) / 2;
  return (x, y) => {
    const gx = x / NOISE_STEP;
    const gy = y / NOISE_STEP;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const tx = smooth(gx - x0);
    const ty = smooth(gy - y0);
    const n = (i: number, j: number) => nodes[j * cols + i];
    const top = n(x0, y0) + (n(x0 + 1, y0) - n(x0, y0)) * tx;
    const bottom = n(x0, y0 + 1) + (n(x0 + 1, y0 + 1) - n(x0, y0 + 1)) * tx;
    return top + (bottom - top) * ty;
  };
}

/** Unit vectors: `along` points from the entry side to the opposite one, `across` along the side. */
function axes(entry: Side): { along: Tile; across: Tile } {
  switch (entry) {
    case 'N':
      return { along: { x: 0, y: 1 }, across: { x: 1, y: 0 } };
    case 'S':
      return { along: { x: 0, y: -1 }, across: { x: 1, y: 0 } };
    case 'E':
      return { along: { x: -1, y: 0 }, across: { x: 0, y: 1 } };
    default:
      return { along: { x: 1, y: 0 }, across: { x: 0, y: 1 } };
  }
}

/** Picks a key by weight. */
function weighted(rng: Rng, weights: [string, number][]): string {
  const total = weights.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [k, w] of weights) {
    r -= w;
    if (r < 0) return k;
  }
  return weights[weights.length - 1][0];
}

function int(rng: Rng, [min, max]: [number, number]): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Generates a location from `templateId` for a biome with obstacle `roles`. Structures needing a
 * missing role are skipped. The same seed gives the same map; a walkable share outside the template
 * range retries with seed + 1 (up to 5 attempts, the last one is kept).
 */
export function generateLocation(
  terrain: TerrainData,
  templateId: string,
  biomeId: string,
  roles: readonly string[],
  seed: number,
): GeneratedLocation {
  const t = terrain.templates[templateId];
  if (!t) throw new Error(`unknown terrain template ${JSON.stringify(templateId)}`);
  let result: GeneratedLocation | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const r = build(terrain, t, biomeId, roles, mulberry32(seed + attempt));
    result = r.location;
    if (r.walkable >= t.walkable[0] && r.walkable <= t.walkable[1]) break;
  }
  return result as GeneratedLocation;
}

function build(
  terrain: TerrainData,
  t: TerrainTemplate,
  biomeId: string,
  roles: readonly string[],
  rng: Rng,
): { location: GeneratedLocation; walkable: number } {
  const { w, h } = t.size;
  const has = (role: string) => roles.includes(role);
  const wall = has('rocks') ? 'rocks' : roles[0];
  const grid = Array.from({ length: h }, () => new Array<number>(w).fill(0));
  const sets = Array.from({ length: h }, () => new Array<string | null>(w).fill(null));
  // Road and gate circles: rivers become fords there, nothing else is placed on them.
  const reserved = new Uint8Array(w * h);
  // Structure footprints (with no spacing); a new structure keeps 1 tile away from them.
  const taken = new Uint8Array(w * h);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const block = (x: number, y: number, role: string) => {
    grid[y][x] = 1;
    sets[y][x] = role;
  };
  const clear = (x: number, y: number) => {
    grid[y][x] = 0;
    sets[y][x] = null;
  };

  // 1. Border: a band of rocks whose inner edge wobbles with the noise.
  const edgeNoise = valueNoise(rng, w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.min(x, y, w - 1 - x, h - 1 - y);
      const thick = t.border.size + Math.round((edgeNoise(x, y) * 2 - 1) * t.border.wobble);
      if (d < Math.max(1, thick)) block(x, y, wall);
    }
  }

  // 2. Gates: the waystone near the middle of the entry side, the passage back beside it, the exit
  // passage near the middle of the opposite side.
  const { along, across } = axes(t.entry);
  const inset = t.border.size + t.border.wobble + GATE_CLEARANCE + 1;
  const center = { x: (w - 1) / 2, y: (h - 1) / 2 };
  const halfAlong = Math.abs(along.x) * center.x + Math.abs(along.y) * center.y;
  const at = (a: number, c: number): Tile => ({
    x: Math.floor(center.x + along.x * a + across.x * c) + 0.5,
    y: Math.floor(center.y + along.y * a + across.y * c) + 0.5,
  });
  const entrance = at(-(halfAlong - inset), -BACK_OFFSET / 2);
  const back = at(-(halfAlong - inset), BACK_OFFSET / 2);
  const exit = at(halfAlong - inset, 0);
  const reserve = (p: Tile, radius: number) => {
    for (let y = Math.floor(p.y - radius); y <= p.y + radius; y++) {
      for (let x = Math.floor(p.x - radius); x <= p.x + radius; x++) {
        if (!inside(x, y) || Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > radius) continue;
        reserved[y * w + x] = 1;
        if (x > 0 && y > 0 && x < w - 1 && y < h - 1) clear(x, y);
      }
    }
  };
  for (const g of [entrance, back, exit]) reserve(g, GATE_CLEARANCE);

  // 3. Road: a polyline through 3–5 control points shifted sideways up to `wiggle`.
  const half = Math.abs(across.x) * center.x + Math.abs(across.y) * center.y;
  const sideRoom = Math.max(0, half - inset);
  const polyline = (from: Tile, to: Tile, points: number, wiggle: number): Tile[] => {
    const line = [from];
    for (let i = 1; i <= points; i++) {
      const f = i / (points + 1);
      const shift = Math.max(-sideRoom, Math.min(sideRoom, (rng() * 2 - 1) * wiggle));
      line.push({
        x: from.x + (to.x - from.x) * f + across.x * shift,
        y: from.y + (to.y - from.y) * f + across.y * shift,
      });
    }
    line.push(to);
    return line;
  };
  /** Calls `paint` on every tile within width / 2 of the polyline. */
  const stroke = (line: Tile[], width: number, paint: (x: number, y: number) => void) => {
    const r = width / 2;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4);
      for (let s = 0; s <= steps; s++) {
        const px = a.x + ((b.x - a.x) * s) / steps;
        const py = a.y + ((b.y - a.y) * s) / steps;
        for (let y = Math.floor(py - r); y <= py + r; y++) {
          for (let x = Math.floor(px - r); x <= px + r; x++) {
            if (inside(x, y) && Math.hypot(x + 0.5 - px, y + 0.5 - py) <= r + 0.5) paint(x, y);
          }
        }
      }
    }
  };
  const mid = (a: Tile, b: Tile): Tile => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  stroke(
    polyline(mid(entrance, back), exit, int(rng, [3, 5]), t.road.wiggle),
    t.road.width,
    (x, y) => {
      reserved[y * w + x] = 1;
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) clear(x, y);
    },
  );

  // 4. Rivers: edge to edge across the road; the road reserve leaves a ford.
  if (has('water')) {
    for (const river of t.rivers) {
      const a = (rng() * 0.4 - 0.2) * halfAlong;
      const from = {
        x: center.x + along.x * a - across.x * (half + 1),
        y: center.y + along.y * a - across.y * (half + 1),
      };
      const to = {
        x: center.x + along.x * a + across.x * (half + 1),
        y: center.y + along.y * a + across.y * (half + 1),
      };
      // The river wiggles along the road axis, so it is shifted by `along`, not `across`.
      const line = [from];
      for (let i = 1; i <= 4; i++) {
        const f = i / 5;
        const shift = (rng() * 2 - 1) * halfAlong * 0.15;
        line.push({
          x: from.x + (to.x - from.x) * f + along.x * shift,
          y: from.y + (to.y - from.y) * f + along.y * shift,
        });
      }
      line.push(to);
      stroke(line, river.width, (x, y) => {
        if (!reserved[y * w + x]) block(x, y, 'water');
      });
    }
  }

  // 5. Structures: the template's, then the biome accents; random spot, turn and mirror.
  const lairs: Tile[] = [];
  const all = [...t.structures, ...(terrain.accents[biomeId] ?? [])];
  for (const ref of all) {
    const s = terrain.structures[ref.id];
    if (!structureRoles(s).every(has)) continue;
    const count = int(rng, ref.count);
    for (let n = 0; n < count; n++) {
      for (let tryNo = 0; tryNo < PLACE_TRIES; tryNo++) {
        const cells = stampCells(s, Math.floor(rng() * 4), rng() < 0.5);
        const ax = Math.floor(rng() * w);
        const ay = Math.floor(rng() * h);
        const fits = cells.every(({ dx, dy }) => {
          const x = ax + dx;
          const y = ay + dy;
          if (!inside(x, y) || grid[y][x] !== 0 || reserved[y * w + x]) return false;
          for (let j = -1; j <= 1; j++) {
            for (let i = -1; i <= 1; i++) {
              if (inside(x + i, y + j) && taken[(y + j) * w + x + i]) return false;
            }
          }
          return true;
        });
        if (!fits) continue;
        for (const c of cells) {
          const x = ax + c.dx;
          const y = ay + c.dy;
          taken[y * w + x] = 1;
          if (c.kind !== FLOOR && rng() < c.chance) block(x, y, c.kind);
        }
        if (s.tags.includes('lair')) lairs.push({ x: ax + 0.5, y: ay + 0.5 });
        break;
      }
    }
  }

  // 6. Scatter: lone obstacles in noise clumps; decal patches where the same noise is highest.
  const noise = valueNoise(rng, w, h);
  const scatterRoles = Object.entries(t.scatter.roles).filter(([r]) => has(r));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (grid[y][x] !== 0 || reserved[i] || taken[i] || scatterRoles.length === 0) continue;
      // Noise averages 0.5, so × 2 keeps the mean density at `density`.
      if (rng() < t.scatter.density * noise(x, y) * 2) block(x, y, weighted(rng, scatterRoles));
    }
  }

  // 7. Connectivity: floor not reachable from the entrance takes the role of a neighboring obstacle.
  const reached = new Uint8Array(w * h);
  const start = Math.floor(entrance.y) * w + Math.floor(entrance.x);
  const queue = [start];
  reached[start] = 1;
  for (let q = 0; q < queue.length; q++) {
    const x = queue[q] % w;
    const y = Math.floor(queue[q] / w);
    for (const [nx, ny] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ]) {
      const n = ny * w + nx;
      if (!inside(nx, ny) || reached[n] || grid[ny][nx] !== 0) continue;
      reached[n] = 1;
      queue.push(n);
    }
  }
  let pockets: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!reached[i] && grid[Math.floor(i / w)][i % w] === 0) pockets.push(i);
  }
  // Fill pockets from their rims inward, so each takes the look of what surrounds it.
  while (pockets.length > 0) {
    const fills: [number, string][] = [];
    for (const i of pockets) {
      const x = i % w;
      const y = Math.floor(i / w);
      const role = [sets[y]?.[x - 1], sets[y]?.[x + 1], sets[y - 1]?.[x], sets[y + 1]?.[x]].find(
        (r) => typeof r === 'string',
      );
      if (role) fills.push([i, role]);
    }
    if (fills.length === 0) {
      for (const i of pockets) block(i % w, Math.floor(i / w), wall);
      break;
    }
    for (const [i, role] of fills) block(i % w, Math.floor(i / w), role);
    pockets = pockets.filter((i) => grid[Math.floor(i / w)][i % w] === 0);
  }

  const patches: Tile[] = [];
  let floor = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (grid[y][x] !== 0) continue;
      floor++;
      if (noise(x, y) > 1 - t.scatter.patches) patches.push({ x, y });
    }
  }
  return {
    location: {
      map: { width: w, height: h, grid, sets, patches },
      entrance,
      exit,
      back,
      lairs: lairs.filter((l) => grid[Math.floor(l.y)][Math.floor(l.x)] === 0),
    },
    walkable: floor / (w * h),
  };
}
