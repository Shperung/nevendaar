import { defineQuery, enterQuery, exitQuery, hasComponent, type IWorld } from 'bitecs';
import {
  Assets,
  Container,
  FillPattern,
  Graphics,
  Sprite as PixiSprite,
  Text,
  type Texture,
} from 'pixi.js';
import { CLIPS, frameAlias, unitBodyH, unitSize } from '../../assets/manifest';
import { GOLD_PILE_PICK, TILE_H, UNIT_HEIGHT } from '../../config';
import { Input } from '../../core/Input';
import { pileTier } from '../../gameplay/Loot';
import { atlasPath, type Biome } from '../../map/Biome';
import { obstacleClusters, type GameMap } from '../../map/GameMap';
import { toScreen, toTile } from '../../map/IsoMath';
import { RARITY_GLOW, sackLabel, topRarity } from '../../ui/ItemText';
import { Casting } from '../components/Casting';
import { Gate, GateKind } from '../components/Gate';
import { GoldPile } from '../components/GoldPile';
import { Health } from '../components/Health';
import { Player } from '../components/Player';
import { Position } from '../components/Position';
import { SackItems } from '../components/SackItems';
import { Sprite } from '../components/Sprite';

const spriteQuery = defineQuery([Position, Sprite]);
const enterSprites = enterQuery(spriteQuery);
const exitSprites = exitQuery(spriteQuery);
const pileQuery = defineQuery([Position, GoldPile]);
const enterPiles = enterQuery(pileQuery);
const exitPiles = exitQuery(pileQuery);
const gateQuery = defineQuery([Position, Gate]);
const enterGates = enterQuery(gateQuery);
const exitGates = exitQuery(gateQuery);
const heroQuery = defineQuery([Player, Position]);
/** Gold pouch sprite width per pileTier, in pixels. */
const PILE_SIZES = [32, 44, 58];
/** Loot sack sprite width in pixels; its rarity aura pulses with this period (ms). */
const SACK_SIZE = 48;
const AURA_PERIOD = 1500;

/** Sack sprite, or a brown diamond with a tie while loot_sack.png is missing; feet at (0, 0). */
function sackGraphic(): Container {
  if (Assets.cache.has('loot_sack')) {
    const sack = new PixiSprite({ texture: Assets.get('loot_sack'), anchor: { x: 0.5, y: 0.85 } });
    sack.scale.set(SACK_SIZE / sack.texture.width);
    return sack;
  }
  return new Graphics()
    .poly([0, -30, 18, -14, 0, 2, -18, -14])
    .fill(0x6b4a2b)
    .stroke({ color: 0x2a1a0e, width: 2 })
    .rect(-6, -34, 12, 5)
    .fill(0x3a2716);
}

const HP_BAR_W = 50;
const HP_BAR_H = 6;
/** Deterministic per-tile pseudo-random value in [0, 1), so the map looks the same every run. */
function tileHash(tx: number, ty: number, salt: number): number {
  let h = Math.imul(tx * 374761393 + ty * 668265263 + salt * 2246822519, 1274126177);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Visible part of the world layer, in layer-local (world screen) pixels. */
export type ViewRect = { x: number; y: number; width: number; height: number };

/** Obstacle chunk size in tiles: the unit of adding/removing map sprites to the layer. */
const CHUNK = 16;
/** Extra pixels around the view, so tall sprites at the edge never pop in visibly. */
const VIEW_MARGIN = 256;

function inView(v: ViewRect, x: number, y: number): boolean {
  return (
    x > v.x - VIEW_MARGIN &&
    x < v.x + v.width + VIEW_MARGIN &&
    y > v.y - VIEW_MARGIN &&
    y < v.y + v.height + VIEW_MARGIN
  );
}

/**
 * Static map visuals: biome floor below everything, obstacle sprites depth-sorted with units.
 * Returns an updater that keeps only obstacle chunks under the view in the layer
 * (the map has ~17k obstacles; sorting and rendering all of them every frame is what lagged).
 */
export function drawMap(layer: Container, map: GameMap, biome: Biome): (view: ViewRect) => void {
  const ground = Assets.get<Texture>(atlasPath(biome.ground.texture));
  const floor = new Graphics()
    .poly([
      toScreen(0, 0),
      toScreen(map.width, 0),
      toScreen(map.width, map.height),
      toScreen(0, map.height),
    ])
    .fill({ fill: new FillPattern(ground, 'repeat') });
  // A pattern fill ignores the fill color, so the biome tint goes on the whole Graphics.
  floor.tint = biome.ground.tint;
  floor.zIndex = -Infinity;
  layer.addChild(floor);

  // Each connected obstacle group gets one set (a whole rock ridge or a whole tree line),
  // unless the map fixes the set per tile (a blocked tile without one draws nothing).
  const sets = Object.values(biome.obstacles);
  const clusters = obstacleClusters(map);
  const cols = Math.ceil(map.width / CHUNK);
  const rows = Math.ceil(map.height / CHUNK);
  const chunks: PixiSprite[][] = Array.from({ length: cols * rows }, () => []);
  for (let ty = 0; ty < map.height; ty++) {
    for (let tx = 0; tx < map.width; tx++) {
      const cluster = clusters[ty * map.width + tx];
      if (cluster < 0) continue;
      const fixed = map.sets?.[ty][tx];
      if (map.sets && !fixed) continue;
      const set = fixed
        ? biome.obstacles[fixed]
        : sets[
            Math.floor(
              tileHash(cluster % map.width, Math.floor(cluster / map.width), 4) * sets.length,
            )
          ];
      const variant = set[Math.floor(tileHash(tx, ty, 1) * set.length)];
      const obstacle = new PixiSprite({ texture: Assets.get(atlasPath(variant.texture)) });
      obstacle.anchor.set(0.5, variant.anchorY);
      if (variant.tint) obstacle.tint = variant.tint;
      const scale = (variant.width / obstacle.texture.width) * (0.85 + tileHash(tx, ty, 2) * 0.3);
      obstacle.scale.set(tileHash(tx, ty, 3) < 0.5 ? scale : -scale, scale);
      const center = toScreen(tx + 0.5, ty + 0.5);
      const jitterX = (tileHash(tx, ty, 5) - 0.5) * TILE_H * 0.4;
      obstacle.position.set(center.x + jitterX, center.y + TILE_H * 0.3);
      // Sort by tile center depth so the hero is hidden when standing behind (north of) an obstacle.
      obstacle.zIndex = center.y;
      chunks[Math.floor(ty / CHUNK) * cols + Math.floor(tx / CHUNK)].push(obstacle);
    }
  }
  // Ground decals lie flat between the floor and the stone circle decal (zIndex -1e9).
  const patches = biome.patches ?? [];
  for (const { x: tx, y: ty } of patches.length > 0 ? (map.patches ?? []) : []) {
    const variant = patches[Math.floor(tileHash(tx, ty, 6) * patches.length)];
    const patch = new PixiSprite({ texture: Assets.get(atlasPath(variant.texture)), anchor: 0.5 });
    if (variant.tint) patch.tint = variant.tint;
    const scale = (variant.width / patch.texture.width) * (0.8 + tileHash(tx, ty, 7) * 0.4);
    patch.scale.set(tileHash(tx, ty, 8) < 0.5 ? scale : -scale, scale);
    const center = toScreen(tx + 0.5, ty + 0.5);
    patch.position.set(center.x, center.y);
    patch.zIndex = -2e9;
    chunks[Math.floor(ty / CHUNK) * cols + Math.floor(tx / CHUNK)].push(patch);
  }

  let shown = new Set<number>();
  return (view) => {
    const x0 = view.x - VIEW_MARGIN;
    const x1 = view.x + view.width + VIEW_MARGIN;
    const y0 = view.y - VIEW_MARGIN;
    const y1 = view.y + view.height + VIEW_MARGIN;
    // Tile x = (a + b) / 2 and tile y = (b - a) / 2 (see toTile), so on an axis-aligned screen rect
    // tile x is smallest at the top-left corner and largest at the bottom-right,
    // tile y is smallest at the top-right corner and largest at the bottom-left.
    const cx0 = Math.max(0, Math.floor(toTile(x0, y0).x / CHUNK));
    const cx1 = Math.min(cols - 1, Math.floor(toTile(x1, y1).x / CHUNK));
    const cy0 = Math.max(0, Math.floor(toTile(x1, y0).y / CHUNK));
    const cy1 = Math.min(rows - 1, Math.floor(toTile(x0, y1).y / CHUNK));
    const next = new Set<number>();
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = cy * cols + cx;
        if (chunks[k].length > 0) next.add(k);
      }
    }
    for (const k of next) if (!shown.has(k)) layer.addChild(...chunks[k]);
    for (const k of shown) if (!next.has(k)) layer.removeChild(...chunks[k]);
    shown = next;
  };
}

/** Stone circle decal width in pixels (about three tiles across). */
const DECAL_W = 400;

/** Flat ground decal under everything but the floor: the `alias` sprite, or a placeholder stone ring. */
export function drawDecal(layer: Container, point: { x: number; y: number }, alias: string): void {
  const s = toScreen(point.x, point.y);
  let decal: Container;
  if (Assets.cache.has(alias)) {
    const sprite = new PixiSprite({ texture: Assets.get(alias), anchor: 0.5 });
    sprite.scale.set(DECAL_W / sprite.texture.width);
    decal = sprite;
  } else {
    // Iso 2:1 ellipses like a tile: a slab ring with low standing stones around it.
    const r = DECAL_W / 2;
    const g = new Graphics()
      .ellipse(0, 0, r, r / 2)
      .fill({ color: 0x5e5a50, alpha: 0.85 })
      .stroke({ color: 0x2e2b26, width: 3 })
      .ellipse(0, 0, r * 0.6, r * 0.3)
      .stroke({ color: 0x3a3630, width: 2 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 2 * Math.PI;
      const x = Math.cos(a) * r * 0.92;
      const y = (Math.sin(a) * r) / 2 - 4;
      g.rect(x - 5, y - 12, 10, 14)
        .fill(0x77726a)
        .stroke({ color: 0x2e2b26, width: 1.5 });
    }
    decal = g;
  }
  decal.position.set(s.x, s.y);
  decal.zIndex = -1e9;
  layer.addChild(decal);
}

/** Portal / waystone heights in pixels and the pulse period of the portal (ms). */
const PORTAL_H = UNIT_HEIGHT * 1.15;
const WAYSTONE_H = UNIT_HEIGHT * 1.05;
const PORTAL_PERIOD = 1800;
const TEAL = 0x7fe0d8;
/** The waystone rune lights up when the hero is closer than this (tiles). */
const RUNE_NEAR = 2;

interface GateView {
  view: Container;
  /** Portal body (pulses) or the waystone rune (lights up near the hero). */
  glow: Container;
}

/** Portal: the portal_portal sprite (additive), or a pale teal oval of stacked additive ellipses. */
function portalView(): GateView {
  const view = new Container();
  const base = new Graphics({ blendMode: 'add' })
    .ellipse(0, 0, 40, 16)
    .fill({ color: TEAL, alpha: 0.25 });
  let glow: Container;
  if (Assets.cache.has('portal_portal')) {
    glow = new PixiSprite({ texture: Assets.get('portal_portal'), anchor: { x: 0.5, y: 0.95 } });
    glow.scale.set(PORTAL_H / (glow as PixiSprite).texture.height);
    glow.blendMode = 'add';
  } else {
    const h = PORTAL_H / 2;
    glow = new Graphics({ blendMode: 'add' })
      .ellipse(0, -h, 30, h)
      .fill({ color: 0x2f8f8a, alpha: 0.45 })
      .ellipse(0, -h, 22, h * 0.82)
      .fill({ color: TEAL, alpha: 0.45 })
      .ellipse(0, -h, 10, h * 0.55)
      .fill({ color: 0xe8fffc, alpha: 0.5 });
  }
  view.addChild(base, glow);
  return { view, glow };
}

/** Waystone: the portal_waystone sprite or a grey obelisk, plus a teal rune glow on its face. */
function waystoneView(): GateView {
  const view = new Container();
  if (Assets.cache.has('portal_waystone')) {
    const stone = new PixiSprite({
      texture: Assets.get('portal_waystone'),
      anchor: { x: 0.5, y: 0.92 },
    });
    stone.scale.set(WAYSTONE_H / stone.texture.height);
    view.addChild(stone);
  } else {
    const h = WAYSTONE_H;
    view.addChild(
      new Graphics()
        .ellipse(0, 0, 26, 11)
        .fill({ color: 0x000000, alpha: 0.35 })
        .poly([-16, 0, -11, -h * 0.85, 0, -h, 11, -h * 0.85, 16, 0])
        .fill(0x5d5a52)
        .stroke({ color: 0x24221e, width: 2 })
        .poly([0, -h, 11, -h * 0.85, 16, 0, 4, 0])
        .fill({ color: 0x000000, alpha: 0.25 }),
    );
  }
  const glow = new Graphics({ blendMode: 'add' })
    .poly([
      0,
      -WAYSTONE_H * 0.62,
      6,
      -WAYSTONE_H * 0.52,
      0,
      -WAYSTONE_H * 0.42,
      -6,
      -WAYSTONE_H * 0.52,
    ])
    .fill({ color: TEAL, alpha: 0.9 })
    .circle(0, -WAYSTONE_H * 0.52, 12)
    .fill({ color: TEAL, alpha: 0.2 });
  view.addChild(glow);
  return { view, glow };
}

const PASSAGE_H = UNIT_HEIGHT * 1.3;

/** Passage: the portal_passage sprite, or a leaning stone arch with dark mist between the pillars. */
function passageView(): GateView {
  const view = new Container();
  if (Assets.cache.has('portal_passage')) {
    const arch = new PixiSprite({
      texture: Assets.get('portal_passage'),
      anchor: { x: 0.5, y: 0.92 },
    });
    arch.scale.set(PASSAGE_H / arch.texture.height);
    view.addChild(arch);
  } else {
    const h = PASSAGE_H;
    view.addChild(
      new Graphics()
        .ellipse(0, 0, 50, 18)
        .fill({ color: 0x000000, alpha: 0.35 })
        .ellipse(0, -h * 0.4, 26, h * 0.42)
        .fill({ color: 0x0a0c10, alpha: 0.6 })
        .poly([-40, 0, -28, 0, -22, -h * 0.85, -36, -h * 0.82])
        .fill(0x5d5a52)
        .stroke({ color: 0x24221e, width: 2 })
        .poly([40, 0, 28, 0, 24, -h * 0.8, 38, -h * 0.84])
        .fill(0x55524a)
        .stroke({ color: 0x24221e, width: 2 })
        .poly([-42, -h * 0.82, 40, -h * 0.9, 40, -h * 0.78, -40, -h * 0.72])
        .fill(0x66625a)
        .stroke({ color: 0x24221e, width: 2 })
        .rect(-48, -8, 14, 8)
        .fill(0x4a4740)
        .rect(30, -6, 16, 6)
        .fill(0x4a4740),
    );
  }
  // Faint mist in the gap; brightens under the cursor.
  const glow = new Graphics({ blendMode: 'add' })
    .ellipse(0, -PASSAGE_H * 0.38, 18, PASSAGE_H * 0.32)
    .fill({ color: 0x9aa6b8, alpha: 0.25 });
  view.addChild(glow);
  return { view, glow };
}

/** Whether the screen point is inside the unit-sized box over the feet at `s` (same as input.ts picks). */
function inUnitBox(p: { x: number; y: number }, s: { x: number; y: number }): boolean {
  return Math.abs(p.x - s.x) <= UNIT_HEIGHT / 4 && p.y <= s.y && p.y >= s.y - UNIT_HEIGHT;
}

/** Hover label of a gate from its `Gate.kind` and `Gate.to`. */
export type GateLabel = (kind: number, to: number) => string;

/** `gateLabel` names a hovered gate; `castTime` fills the channel ring. */
export function createRenderSystem(
  layer: Container,
  gateLabel: GateLabel,
  castTime: number,
): (world: IWorld, alpha: number, cam: ViewRect) => void {
  const views = new Map<number, { view: Container; sprite: PixiSprite; hp?: Graphics }>();
  const pileViews = new Map<number, Container>();
  const auras = new Map<number, Graphics>();
  const gateViews = new Map<number, GateView>();
  const gateText = new Text({
    style: { fontSize: 15, fill: TEAL, stroke: { color: 0x000000, width: 3 } },
    anchor: { x: 0.5, y: 1 },
    visible: false,
    zIndex: Infinity,
  });
  // Channel: a glow under the hero's feet and a progress ring above the head.
  const castGlow = new Graphics({ blendMode: 'add', visible: false })
    .ellipse(0, 0, UNIT_HEIGHT * 0.45, UNIT_HEIGHT * 0.2)
    .fill({ color: TEAL, alpha: 0.35 });
  const castRing = new Graphics({ visible: false });
  layer.addChild(gateText, castGlow, castRing);
  // One shared hover label instead of a Text per pile (there can be ~1500 piles).
  const pileLabel = new Text({
    style: { fontSize: 14, fill: 0xf1c40f, stroke: { color: 0x000000, width: 3 } },
    anchor: { x: 0.5, y: 1 },
    visible: false,
    zIndex: Infinity,
  });
  layer.addChild(pileLabel);

  return (world, alpha, cam) => {
    for (const eid of enterPiles(world)) {
      const sack = SackItems.get(eid);
      const w = sack ? SACK_SIZE : PILE_SIZES[pileTier(GoldPile.amount[eid])];
      const shadow = new Graphics()
        .ellipse(0, 0, w * 0.45, w * 0.2)
        .fill({ color: 0x000000, alpha: 0.35 });
      const view = new Container();
      if (sack) {
        const rarity = topRarity(sack);
        if (rarity !== 'common') {
          const aura = new Graphics()
            .ellipse(0, -4, w * 0.75, w * 0.35)
            .fill({ color: RARITY_GLOW[rarity], alpha: 0.6 });
          aura.blendMode = 'add';
          view.addChild(aura);
          auras.set(eid, aura);
        }
        view.addChild(shadow, sackGraphic());
      } else {
        const pile = new PixiSprite({
          texture: Assets.get('gold_pouch'),
          anchor: { x: 0.5, y: 0.85 },
        });
        pile.scale.set(w / pile.texture.width);
        view.addChild(shadow, pile);
      }
      const s = toScreen(Position.x[eid], Position.y[eid]);
      view.position.set(s.x, s.y);
      // Below the feet of a unit standing on the pile.
      view.zIndex = s.y - TILE_H / 2;
      layer.addChild(view);
      pileViews.set(eid, view);
    }

    for (const eid of exitPiles(world)) {
      pileViews.get(eid)?.destroy({ children: true });
      pileViews.delete(eid);
      auras.delete(eid);
    }

    // Aura alpha swings between 0.2 and 0.6 over AURA_PERIOD.
    const pulse = 0.4 + 0.2 * Math.sin((performance.now() / AURA_PERIOD) * 2 * Math.PI);
    for (const aura of auras.values()) aura.alpha = pulse;

    let hovered = -1;
    let hoveredY = -Infinity;
    for (const eid of pileQuery(world)) {
      const view = pileViews.get(eid);
      if (!view) continue;
      view.visible = inView(cam, view.x, view.y);
      if (!view.visible) continue;
      view.alpha = GoldPile.delay[eid] > 0 ? 0.5 : 1;
      const dx = Input.pointer.x - view.x;
      const dy = Input.pointer.y - view.y;
      if (Math.hypot(dx, dy * 2) <= GOLD_PILE_PICK && view.y > hoveredY) {
        hovered = eid;
        hoveredY = view.y;
      }
    }
    if (Input.overPanel) hovered = -1;
    pileLabel.visible = hovered >= 0;
    if (hovered >= 0) {
      const view = pileViews.get(hovered) as Container;
      const sack = SackItems.get(hovered);
      pileLabel.text = sack
        ? sackLabel(GoldPile.amount[hovered], sack)
        : `${GoldPile.amount[hovered]} золота`;
      pileLabel.style.fill = sack ? RARITY_GLOW[topRarity(sack)] : 0xf1c40f;
      pileLabel.position.set(view.x, view.y - view.height);
    }

    for (const eid of enterSprites(world)) {
      // Ground shadow + sprite, anchored at the feet (0,0).
      const sprite = new PixiSprite();
      sprite.anchor.set(0.5, 1);
      const unitH = UNIT_HEIGHT * unitSize(Sprite.unit[eid]);
      const shadow = new Graphics()
        .ellipse(0, 0, unitH * 0.3, unitH * 0.15)
        .fill({ color: 0x000000, alpha: 0.35 });
      const view = new Container();
      view.addChild(shadow, sprite);
      layer.addChild(view);
      let hp: Graphics | undefined;
      if (hasComponent(world, Health, eid)) {
        // Full-width bar scaled horizontally by the health fraction, so it is drawn only once.
        const top = -unitH - HP_BAR_H - 4;
        const back = new Graphics()
          .rect(-HP_BAR_W / 2 - 1, top - 1, HP_BAR_W + 2, HP_BAR_H + 2)
          .fill(0x000000);
        const color = hasComponent(world, Player, eid) ? 0x27ae60 : 0xc0392b;
        hp = new Graphics().rect(0, 0, HP_BAR_W, HP_BAR_H).fill(color);
        hp.position.set(-HP_BAR_W / 2, top);
        view.addChild(back, hp);
      }
      views.set(eid, { view, sprite, hp });
    }

    for (const eid of exitSprites(world)) {
      views.get(eid)?.view.destroy({ children: true });
      views.delete(eid);
    }

    for (const eid of spriteQuery(world)) {
      const entry = views.get(eid);
      if (!entry) continue;
      const { view, sprite, hp } = entry;
      // Interpolate between the last two fixed steps for smooth motion at any frame rate.
      const x = Position.prevX[eid] + (Position.x[eid] - Position.prevX[eid]) * alpha;
      const y = Position.prevY[eid] + (Position.y[eid] - Position.prevY[eid]) * alpha;
      const s = toScreen(x, y);
      // Off-screen units are hidden and not updated at all (there are thousands of them).
      view.visible = inView(cam, s.x, s.y);
      if (!view.visible) continue;
      view.position.set(s.x, s.y);
      view.zIndex = s.y;

      if (hp) hp.scale.x = Math.max(0, Health.current[eid] / Health.max[eid]);
      const clip = CLIPS[Sprite.clip[eid]].name;
      sprite.texture = Assets.get(
        frameAlias(Sprite.unit[eid], clip, Sprite.dir[eid], Sprite.frame[eid]),
      );
      const unit = Sprite.unit[eid];
      sprite.scale.set((UNIT_HEIGHT * unitSize(unit)) / (unitBodyH(unit) ?? sprite.texture.height));
    }

    for (const eid of enterGates(world)) {
      const kind = Gate.kind[eid];
      const gv =
        kind === GateKind.Portal
          ? portalView()
          : kind === GateKind.Passage
            ? passageView()
            : waystoneView();
      const s = toScreen(Position.x[eid], Position.y[eid]);
      gv.view.position.set(s.x, s.y);
      gv.view.zIndex = s.y;
      layer.addChild(gv.view);
      gateViews.set(eid, gv);
    }
    for (const eid of exitGates(world)) {
      gateViews.get(eid)?.view.destroy({ children: true });
      gateViews.delete(eid);
    }
    const hero = heroQuery(world)[0];
    const now = performance.now();
    let hoveredGate = -1;
    for (const eid of gateQuery(world)) {
      const gv = gateViews.get(eid);
      if (!gv) continue;
      const { view, glow } = gv;
      view.visible = inView(cam, view.x, view.y);
      if (!view.visible) continue;
      const hovered = !Input.overPanel && inUnitBox(Input.pointer, view);
      if (hovered) hoveredGate = eid;
      if (Gate.kind[eid] === GateKind.Portal) {
        // Slow swirl: width and brightness breathe over PORTAL_PERIOD, brighter under the cursor.
        const t = Math.sin((now / PORTAL_PERIOD) * 2 * Math.PI);
        glow.scale.x = 1 + 0.06 * t;
        glow.alpha = (hovered ? 1 : 0.75) + 0.15 * t;
      } else if (Gate.kind[eid] === GateKind.Passage) {
        glow.alpha = hovered ? 1 : 0.6;
      } else {
        const near =
          hero !== undefined &&
          Math.hypot(Position.x[hero] - Position.x[eid], Position.y[hero] - Position.y[eid]) <
            RUNE_NEAR;
        // A sleeping waystone keeps its rune almost dark until the hero wakes it.
        glow.alpha = !Gate.awake[eid] ? 0.08 : near || hovered ? 1 : 0.35;
      }
    }
    gateText.visible = hoveredGate >= 0;
    if (hoveredGate >= 0) {
      const view = (gateViews.get(hoveredGate) as GateView).view;
      gateText.text = gateLabel(Gate.kind[hoveredGate], Gate.to[hoveredGate]);
      gateText.position.set(view.x, view.y - UNIT_HEIGHT - 12);
    }

    const casting = hero !== undefined && hasComponent(world, Casting, hero);
    castGlow.visible = castRing.visible = casting;
    if (casting) {
      const x = Position.prevX[hero] + (Position.x[hero] - Position.prevX[hero]) * alpha;
      const y = Position.prevY[hero] + (Position.y[hero] - Position.prevY[hero]) * alpha;
      const s = toScreen(x, y);
      castGlow.position.set(s.x, s.y);
      castGlow.zIndex = s.y - 1;
      castGlow.alpha = 0.7 + 0.3 * Math.sin(now / 150);
      castRing.position.set(s.x, s.y - UNIT_HEIGHT - HP_BAR_H - 22);
      castRing.zIndex = s.y + 1;
      const r = 11;
      castRing.clear().circle(0, 0, r).stroke({ color: 0x000000, width: 5, alpha: 0.6 });
      if (Casting.fail[hero] > 0) {
        // Interrupted: the whole ring blinks red while it fades out.
        const blink = Math.sin(now / 50) > 0 ? 1 : 0.3;
        castRing.circle(0, 0, r).stroke({ color: 0xd03020, width: 3, alpha: blink });
        castGlow.visible = false;
      } else {
        const p = Math.min(1, Casting.time[hero] / castTime);
        castRing
          .moveTo(0, -r)
          .arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + p * 2 * Math.PI)
          .stroke({ color: TEAL, width: 3 });
      }
    }
  };
}
